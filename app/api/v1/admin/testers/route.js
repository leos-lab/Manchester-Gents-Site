import { z } from 'zod';
import { v1 } from '@/lib/apiV1';
import { chooseEmail, chooseMember, requireTestSite } from '@/lib/testers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A few at a time: each invitation is its own email. The page sends as many of
// these as it needs (components/admin/ChooseTesters.js).
const schema = z
  .object({
    userIds: z.array(z.string().min(1)).max(5, 'Choose up to five at a time.').optional().default([]),
    address: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200).optional(),
    email: z.boolean().optional().default(true)
  })
  .refine((body) => body.userIds.length || body.address, { message: 'Choose somebody first.' });

// POST { userIds?, address?, email? } → { results: [{ id, name, invited, problem }] }
// Lets members into the test at once and emails them the invitation (unless
// email is false); `address` invites someone who may not have joined yet. Doing
// it again sends the invitation again.
export const POST = v1(
  async ({ request }) => {
    requireTestSite(request);
    const { userIds, address, email } = schema.parse(await request.json().catch(() => ({})));
    const results = [];
    for (const id of new Set(userIds)) results.push(await chooseMember(id, { email }));
    if (address) results.push(await chooseEmail(address, { email }));
    return { results };
  },
  { auth: 'admin' }
);
