import prisma from '@/lib/prisma';
import { confirmFromOtherLink } from '@/lib/emailVerification';
import { passwordResetSchema } from '@/lib/validators';
import { findValidPasswordResetToken } from '@/lib/passwordReset';
import { hashPassword } from '@/lib/password';
import { bumpUserSessionVersion } from '@/lib/sessionVersion';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request) {
  const token = request.nextUrl.searchParams.get('token');
  if (!token) {
    return Response.json({ valid: false }, { status: 400 });
  }
  try {
    const record = await findValidPasswordResetToken(token);
    return Response.json({ valid: Boolean(record) });
  } catch (error) {
    console.error('Check reset token error:', error);
    return Response.json({ valid: false }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const parsed = passwordResetSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.errors?.[0]?.message || 'Invalid reset request.' },
        { status: 400 }
      );
    }

    const record = await findValidPasswordResetToken(parsed.data.token);
    if (!record?.userId || record.user?.isPlaceholder) {
      return Response.json(
        { error: 'This reset link is invalid or has expired.' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash, isPlaceholder: false }
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() }
      }),
      prisma.passwordResetToken.deleteMany({
        where: {
          userId: record.userId,
          NOT: { id: record.id }
        }
      })
    ]);
    // Sign this member out everywhere else (only them, not every member).
    await bumpUserSessionVersion(record.userId);
    // The link reached them at this address, so it's theirs. If this fails
    // they're only asked to confirm it.
    if (record.sentTo) {
      await confirmFromOtherLink(record.userId, record.sentTo).catch((error) =>
        console.error('Confirming the address after a password reset failed:', error?.message || error)
      );
    }

    // The reset form signs the member straight in and asks them to check their
    // details (their email may be why they couldn't reset it themselves).
    return Response.json({ success: true, identifier: record.user.email || record.user.instagramHandle });
  } catch (error) {
    console.error('Reset password error:', error);
    return Response.json(
      { error: 'Unable to reset password right now.' },
      { status: 500 }
    );
  }
}
