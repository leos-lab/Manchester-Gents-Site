import { NextResponse } from "next/server";
import { format } from "date-fns";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getBaseUrl } from "@/lib/appUrl";
import { sendRsvpReminderEmail, sendAdminMessageEmail, emailNight } from "@/lib/email";
import { unsubscribeUrl } from "@/lib/unsubscribe";
import { pushToUsers, hasPushToken } from "@/lib/expoPush";
import { relayWebPush } from "@/lib/webPushRelay";
import { ACCOUNT_BLOCKED } from "@/lib/under18";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function normalizeHandle(handle) {
  return (handle || "").replace(/^@/, "").trim().toLowerCase();
}

function getFriendlyFirstName(member) {
  const preferred = member.preferredName?.trim();
  if (preferred) return preferred;
  const first = member.firstName?.trim();
  if (first) return first;
  return normalizeHandle(member.instagramHandle) || "there";
}

export async function POST(request) {
  const session = await requireAuth("ADMIN");
  if (!session.user) {
    return session;
  }

  let payload;
  try {
    payload = await request.json();
  } catch (error) {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const userId = typeof payload?.userId === "string" ? payload.userId : "";
  const eventId = typeof payload?.eventId === "string" ? payload.eventId : "";
  // "rsvp" (default): ask someone who hasn't replied. "going": remind someone
  // on the guest list about the night (Admin → a night's guest list).
  const kind = payload?.kind === "going" ? "going" : "rsvp";

  if (!userId || !eventId) {
    return NextResponse.json(
      { error: "Missing userId or eventId." },
      { status: 400 }
    );
  }

  try {
    const [member, event] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          instagramHandle: true,
          email: true,
          firstName: true,
          lastName: true,
          preferredName: true,
          shareFirstName: true,
          role: true,
          isPlaceholder: true,
          emailNews: true,
          under18At: true,
        },
      }),
      prisma.event.findUnique({
        where: { id: eventId },
        select: {
          id: true,
          slug: true,
          title: true,
          startTime: true,
          location: true,
          published: true,
        },
      }),
    ]);

    if (member?.under18At) {
      return NextResponse.json({ error: ACCOUNT_BLOCKED }, { status: 409 });
    }

    if (kind === "going") {
      return remindGoing(member, event);
    }

    // Anyone who hasn't replied can be reminded, organisers included
    // (lib/memberCounts.js notRepliedWhere): the same people as the lists.
    if (!member || member.isPlaceholder) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    if (!event || !event.published) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    const memberName = getFriendlyFirstName(member);

    // Members with the app get a push notification that opens the event;
    // everyone else still gets the Instagram DM.
    // (The admin table always sends its message template; that text is for the
    // Instagram DM, so app users get the short push version instead.)
    const dateLabel = format(new Date(event.startTime), "EEE d MMM");
    const push = {
      title: `Are you coming to ${event.title}?`,
      body: `Hi ${memberName}, are you joining us on ${dateLabel}? Tap to count yourself in.`,
    };
    const onApp = await hasPushToken(member.id);
    if (onApp) {
      const delivered = await pushToUsers([member.id], {
        ...push,
        data: { eventId: event.id, url: `mcrgents://event/${event.id}` },
      });
      if (delivered > 0) {
        return NextResponse.json({ ok: true, via: "push" });
      }
    }

    // Everyone else gets an email (replaces the old Instagram DM).
    if (!member.email || !member.emailNews) {
      return NextResponse.json(
        { error: member.email ? "They haven't said yes to emails about nights and aren't on the app." : "Member has no email address and isn't on the app." },
        { status: 400 }
      );
    }
    const emailResult = await sendRsvpReminderEmail({
      to: member.email,
      name: memberName,
      eventTitle: event.title,
      dateLabel: format(new Date(event.startTime), "EEEE d MMMM"),
      eventUrl: `${getBaseUrl()}/events/${event.slug}`,
      night: emailNight(event),
      unsubscribeUrl: unsubscribeUrl(member.id),
    });
    if (!emailResult.sent) {
      return NextResponse.json(
        { error: "Email isn't set up on the website (SMTP settings missing)." },
        { status: 503 }
      );
    }
    // Not on the app: his browsers get it too, alongside the email (an app
    // member's browsers already had it from pushToUsers).
    if (!onApp) await browserReminder(member.id, { ...push, path: `/events/${event.slug}` });
    return NextResponse.json({ ok: true, via: "email" });
  } catch (error) {
    console.error("Admin RSVP reminder send error:", error);
    return NextResponse.json(
      { error: error?.message || "Unable to send reminder right now." },
      { status: 500 }
    );
  }
}

// A reminder to a gent who is going: a push if he has the app, else an email.
async function remindGoing(member, event) {
  if (!member || member.isPlaceholder) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }
  if (!event) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }
  const signup = await prisma.eventSignup.findUnique({
    where: { eventId_userId: { eventId: event.id, userId: member.id } },
    select: { status: true },
  });
  if (signup?.status !== "CONFIRMED") {
    return NextResponse.json({ error: "He isn't going to this night." }, { status: 409 });
  }
  const name = getFriendlyFirstName(member);
  const when = format(new Date(event.startTime), "EEEE d MMMM");
  const venue = event.location ? ` at ${event.location.split(",")[0].trim()}` : "";
  const title = `See you at ${event.title}`;
  const body = `Hi ${name}, a reminder that you're going on ${when}${venue}. If you can't make it any more, give your place back so someone on the waiting list can come.`;
  const onApp = await hasPushToken(member.id);
  if (onApp) {
    const delivered = await pushToUsers([member.id], {
      title,
      body,
      data: { eventId: event.id, path: `/event/${event.id}` },
    });
    if (delivered > 0) return NextResponse.json({ ok: true, via: "push" });
  }
  if (!member.email) {
    return NextResponse.json({ error: "He has no email address and isn't on the app." }, { status: 400 });
  }
  const result = await sendAdminMessageEmail({
    to: member.email,
    name,
    title,
    body: `A reminder that you're going on ${when}${venue}.\n\nIf you can't make it any more, give your place back so someone on the waiting list can come.`,
    action: { label: "See the night", url: `${getBaseUrl()}/events/${event.slug}` },
    night: emailNight(event),
  });
  if (!result.sent) {
    return NextResponse.json({ error: "Email isn't set up on the website (SMTP settings missing)." }, { status: 503 });
  }
  if (!onApp) await browserReminder(member.id, { title, body, path: `/events/${event.slug}` });
  return NextResponse.json({ ok: true, via: "email" });
}

// Browser notifications never replace the email: a browser can't confirm
// anyone saw it. A failure here doesn't fail the reminder.
async function browserReminder(userId, message) {
  await relayWebPush([userId], message).catch((error) => console.error("Browser reminder failed", error?.code || error?.message));
}
