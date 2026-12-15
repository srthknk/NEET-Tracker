import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import {
  getDateKey,
  getPlanDay,
  isReminderWindowOpen,
} from "@/lib/discipline";
import {
  disablePushReminders,
  getTracker,
  markReminderSent,
} from "@/lib/tracker-store";

export const runtime = "nodejs";

function isAuthorized(request: Request, secret: string) {
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "The reminder scheduler is not configured." },
      { status: 503 },
    );
  }
  if (!isAuthorized(request, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json(
      { error: "Push reminders are not configured on this server." },
      { status: 503 },
    );
  }

  const tracker = await getTracker();
  const now = new Date();
  const today = getDateKey(now);
  if (
    !tracker.notificationsEnabled ||
    !tracker.pushSubscription
  ) {
    return NextResponse.json({ sent: false, reason: "not-enabled" });
  }
  if (!isReminderWindowOpen(now)) {
    return NextResponse.json({ sent: false, reason: "outside-reminder-window" });
  }

  const lastReminderAt = tracker.lastReminderAt
    ? Date.parse(tracker.lastReminderAt)
    : Number.NaN;
  if (
    Number.isFinite(lastReminderAt) &&
    now.getTime() - lastReminderAt < 30 * 60 * 1000
  ) {
    return NextResponse.json({ sent: false, reason: "interval-not-elapsed" });
  }

  const planDay = getPlanDay(tracker.startDate, today);
  const pendingCount = tracker.chapters.reduce(
    (total, chapter) =>
      total +
      chapter.lectures.filter(
        (lecture) =>
          lecture.scheduledDay === planDay && !lecture.completed,
      ).length,
    0,
  );

  if (pendingCount === 0) {
    return NextResponse.json({ sent: false, reason: "nothing-pending" });
  }

  setVapidDetails(subject, publicKey, privateKey);
  const message =
    pendingCount === 1
      ? "1 lecture from today's plan is still pending. Take a small step toward your goal."
      : `${pendingCount} lectures from today's plan are still pending. Take a small step toward your goal.`;

  try {
    await sendNotification(
      tracker.pushSubscription,
      JSON.stringify({
        title: "Today's lectures are waiting",
        body: message,
        url: "/",
      }),
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      (error.statusCode === 404 || error.statusCode === 410)
    ) {
      await disablePushReminders();
      return NextResponse.json({
        sent: false,
        reason: "subscription-expired",
      });
    }
    throw error;
  }

  await markReminderSent(now.toISOString());
  return NextResponse.json({ sent: true, pendingCount });
}
