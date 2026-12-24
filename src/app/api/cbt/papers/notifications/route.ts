import { NextResponse } from "next/server";
import { z } from "zod";
import { getDateKey } from "@/lib/discipline";
import { removeExpiredPracticePapers } from "@/lib/cbt-paper-maintenance";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type StoredPaperNotification = {
  _id: string;
  paperId: string;
  paperTitle: string;
  scheduledAttemptDate: string;
  deletedAt: string;
  reason: string;
  readAt?: string;
};

const markReadSchema = z.union([
  z.object({ id: z.string().uuid() }),
  z.object({ markAll: z.literal(true) }),
]);

async function isAuthorized() {
  const session = await getSession();
  return session.isLoggedIn === true;
}

function serializeNotification(notification: StoredPaperNotification) {
  return {
    id: notification._id,
    paperId: notification.paperId,
    paperTitle: notification.paperTitle,
    scheduledAttemptDate: notification.scheduledAttemptDate,
    deletedAt: notification.deletedAt,
    reason: notification.reason,
    ...(notification.readAt ? { readAt: notification.readAt } : {}),
  };
}

export async function GET() {
  if (!(await isAuthorized())) {
    return NextResponse.json(
      { error: "Sign in to view practice-paper notifications." },
      { status: 401 },
    );
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI to load practice-paper notifications." },
      { status: 503 },
    );
  }

  try {
    const database = await getDatabase();
    await removeExpiredPracticePapers(database, getDateKey(new Date()));
    const notifications = await database
      .collection<StoredPaperNotification>("cbt-paper-notifications")
      .find({})
      .sort({ deletedAt: -1 })
      .toArray();
    return NextResponse.json(notifications.map(serializeNotification), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not load practice-paper notifications:", error);
    return NextResponse.json(
      { error: "Could not load practice-paper notifications." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function PATCH(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json(
      { error: "Sign in to update practice-paper notifications." },
      { status: 401 },
    );
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI to update practice-paper notifications." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The notification update was invalid." },
      { status: 400 },
    );
  }
  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The notification update was not valid." },
      { status: 400 },
    );
  }

  try {
    const collection = (await getDatabase()).collection<StoredPaperNotification>(
      "cbt-paper-notifications",
    );
    const readAt = new Date().toISOString();
    if ("markAll" in parsed.data) {
      await collection.updateMany(
        { readAt: { $exists: false } },
        { $set: { readAt } },
      );
      return NextResponse.json({ markAll: true, readAt });
    }

    const notification = await collection.findOne({ _id: parsed.data.id });
    if (!notification) {
      return NextResponse.json(
        { error: "This notification is no longer available." },
        { status: 404 },
      );
    }
    await collection.updateOne(
      { _id: parsed.data.id, readAt: { $exists: false } },
      { $set: { readAt } },
    );
    return NextResponse.json({
      id: notification._id,
      readAt: notification.readAt ?? readAt,
    });
  } catch (error) {
    console.error("Could not update practice-paper notifications:", error);
    return NextResponse.json(
      { error: "Could not update practice-paper notifications." },
      { status: 500 },
    );
  }
}
