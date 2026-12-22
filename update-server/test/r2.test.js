// SigV4 against AWS's published S3 examples, and the R2 client's requests
// (with a fake fetch: no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_SHA256, signRequest } from '../src/sigv4.js';
import { createR2Storage, readBody } from '../src/r2.js';

// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
const AWS = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  region: 'us-east-1',
  date: new Date('2013-05-24T00:00:00Z')
};

test('SigV4: AWS example "GET Object"', () => {
  const h = signRequest({
    ...AWS,
    method: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/test.txt',
    headers: { Range: 'bytes=0-9' },
    payloadHash: EMPTY_SHA256
  });
  assert.equal(
    h.authorization,
    'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'
  );
  assert.equal(h['x-amz-date'], '20130524T000000Z');
});

test('SigV4: AWS example "GET Bucket (List Objects)" (sorted, encoded query)', () => {
  const h = signRequest({ ...AWS, method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/?prefix=J&max-keys=2', payloadHash: EMPTY_SHA256 });
  assert.match(h.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
});

function recordingFetch(responder) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, ...init });
    return responder(url, init);
  };
  return { fetch, requests };
}

const R2 = { endpoint: 'https://acct.eu.r2.cloudflarestorage.com/', bucket: 'mg-app-updates', accessKeyId: 'AK', secretAccessKey: 'SK' };

test('R2 client: path-style URLs, region auto, signed, 404 is null', async () => {
  const { fetch, requests } = recordingFetch((url) =>
    url.endsWith('/missing')
      ? new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 })
      : new Response('hello', { headers: { 'content-type': 'text/plain', 'content-length': '5' } })
  );
  const s = createR2Storage({ ...R2, fetch });
  const obj = await s.get('assets/abc_-');
  assert.equal((await readBody(obj.body)).toString(), 'hello');
  assert.equal(obj.contentType, 'text/plain');
  assert.equal(obj.contentLength, 5);
  assert.equal(await s.get('missing'), null);
  assert.equal(requests[0].url, 'https://acct.eu.r2.cloudflarestorage.com/mg-app-updates/assets/abc_-');
  assert.match(
    requests[0].headers.authorization,
    /^AWS4-HMAC-SHA256 Credential=AK\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
  );
  assert.equal(requests[0].headers.host, undefined, 'fetch sets host itself');
});

test('R2 client: PUT signs the payload hash and sends type and cache headers', async () => {
  const { fetch, requests } = recordingFetch(() => new Response(''));
  const s = createR2Storage({ ...R2, fetch });
  await s.put('channels/uat/ios/r1.json', Buffer.from('{}'), { contentType: 'application/json', cacheControl: 'no-store' });
  const r = requests[0];
  assert.equal(r.method, 'PUT');
  assert.equal(r.headers['x-amz-content-sha256'], '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');
  assert.equal(r.headers['content-type'], 'application/json');
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.match(r.headers.authorization, /SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date,/);
});

test('R2 client: errors carry the S3 code, not the response body', async () => {
  const { fetch } = recordingFetch(() => new Response('<Error><Code>AccessDenied</Code><Message>secret detail</Message></Error>', { status: 403 }));
  const s = createR2Storage({ ...R2, fetch });
  await assert.rejects(s.get('x'), (e) => e.message === 'R2 GET x: HTTP 403 AccessDenied');
});

test('R2 client: list follows continuation tokens', async () => {
  const pages = [
    '<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>t&amp;2</NextContinuationToken><Contents><Key>assets/a</Key><LastModified>2026-12-01T00:00:00.000Z</LastModified><Size>3</Size></Contents></ListBucketResult>',
    '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>assets/b</Key><LastModified>2026-12-02T00:00:00.000Z</LastModified><Size>4</Size></Contents></ListBucketResult>'
  ];
  const { fetch, requests } = recordingFetch(() => new Response(pages.shift()));
  const s = createR2Storage({ ...R2, fetch });
  const items = await s.list('assets/');
  assert.deepEqual(
    items.map((i) => [i.key, i.size, i.lastModified.toISOString()]),
    [
      ['assets/a', 3, '2026-12-01T00:00:00.000Z'],
      ['assets/b', 4, '2026-12-02T00:00:00.000Z']
    ]
  );
  assert.equal(new URL(requests[1].url).searchParams.get('continuation-token'), 't&2');
  assert.equal(new URL(requests[0].url).searchParams.get('list-type'), '2');
});

test('R2 client: refuses to start without credentials', () => {
  assert.throws(() => createR2Storage({ ...R2, secretAccessKey: '' }), /required/);
});
