import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { getDisplayName } from '@/lib/displayName';
import { sendTesterFeedbackEmail } from '@/lib/email';
import { toPinstripeRef } from '@/lib/memberPhotoRef';
import { uploadMemberPhoto } from '@/lib/pinstripeMedia';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { requireTester } from '@/lib/testers';
import { isTask } from '@/lib/testerTasks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SIZE = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

const schema = z.object({
  body: z.string().trim().min(1, 'Tell us what happened first.').max(4000, 'Keep it under 4,000 characters.'),
  task: z.string().refine(isTask, 'That’s no longer on the list. Refresh the page.').nullable(),
  kind: z.enum(['STOPPED', 'ANNOYING', 'IDEA']).nullable(),
  device: z.string().trim().max(200, 'Keep where you were under 200 characters.')
});

// POST (form data) body, task?, kind?, device?, screenshot?: what a tester has
// to say. Saved for Admin, Beta testers, and emailed to the club. The
// screenshot is private: only admins can open it.
export const POST = v1(async ({ request, user }) => {
  const tester = await requireTester(request, user);
  if (await isRateLimited(request, 'RL_UPLOAD', `tester-feedback:${tester.id}`)) return tooManyRequests();
  const form = await request.formData().catch(() => new FormData());
  const words = (name) => String(form.get(name) ?? '');
  const data = schema.parse({ body: words('body'), task: words('task') || null, kind: words('kind') || null, device: words('device') });

  const file = form.get('screenshot');
  let screenshotRef = null;
  if (file && typeof file.arrayBuffer === 'function' && file.size) {
    if (file.size > MAX_SIZE) throw new ApiError('Screenshots must be 10MB or smaller.');
    if (!TYPES.includes(file.type)) throw new ApiError('Add a JPEG, PNG, WebP or HEIC picture.');
    const photo = await uploadMemberPhoto(tester.id, 'private', {
      buffer: Buffer.from(await file.arrayBuffer()),
      filename: file.name || 'screenshot.png',
      mimeType: file.type
    }).catch((error) => {
      console.error('Tester screenshot failed', error?.message || error);
      throw new ApiError('Couldn’t add the screenshot. Try again, or take it off and send your words.', 503);
    });
    screenshotRef = toPinstripeRef(photo.id);
  }

  await prisma.betaFeedback.create({ data: { ...data, device: data.device || null, userId: tester.id, screenshotRef } });

  // It's saved, so a failed email never makes them send it twice. The automated
  // test members' feedback isn't emailed (lib/adminAlerts.js does the same).
  if (!tester.isTest) {
    await sendTesterFeedbackEmail({
      ...data,
      tester: { email: tester.email, name: getDisplayName(tester) || 'A tester', handle: tester.instagramHandle },
      screenshot: Boolean(screenshotRef)
    }).catch((error) => console.error('Tester feedback email failed', error?.message || error));
  }
  return { ok: true };
});
