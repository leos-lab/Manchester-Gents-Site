import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';

const TEST_URL = process.env.TEST_DATABASE_URL;

const until = async (check, what) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`timed out: ${what}`);
};

// Everything the server says to the database goes through a door the test can
// slam, as when the database restarts.
test('a database restart doesn’t stop the server', { skip: !TEST_URL && 'needs TEST_DATABASE_URL' }, async (t) => {
  const url = new URL(TEST_URL);
  const target = { host: url.hostname, port: Number(url.port || 5432) };
  const open = new Set();
  const door = net.createServer((socket) => {
    const db = net.connect(target);
    for (const [a, b] of [[socket, db], [db, socket]]) {
      open.add(a);
      a.pipe(b);
      a.on('error', () => {});
      a.on('close', () => { open.delete(a); b.destroy(); });
    }
  });
  door.listen(0, '127.0.0.1');
  await once(door, 'listening');
  const spare = net.createServer().listen(0, '127.0.0.1');
  await once(spare, 'listening');
  const port = spare.address().port;
  spare.close();
  await once(spare, 'close');

  url.hostname = '127.0.0.1';
  url.port = String(door.address().port);
  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, DATABASE_URL: url.href, CHAT_TOKEN_SECRET: 'test-secret', PORT: String(port) }
  });
  let said = '';
  for (const out of [server.stdout, server.stderr]) out.on('data', (d) => { said += d; });
  t.after(() => {
    server.kill('SIGKILL');
    for (const s of open) s.destroy();
    door.close();
  });
  const healthy = () => fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false);

  await until(healthy, 'the server starts');
  await until(() => said.includes('listening for membership changes'), 'it listens');
  for (const s of open) s.destroy();
  await until(() => server.exitCode !== null || said.includes('listen connection lost'), 'it notices');
  await until(() => server.exitCode !== null || healthy(), 'it answers again');
  assert.equal(server.exitCode, null, said.slice(0, 400));
  await until(() => said.split('listening for membership changes').length === 3, 'it listens again');
});
