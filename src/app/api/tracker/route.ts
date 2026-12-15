import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { getTracker, updateTracker } from "@/lib/tracker-store";
import { TrackerRuleError } from "@/lib/discipline";

const pushSubscriptionSchema = z.object({
  endpoint: z.url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    auth: z.string().min(1),
    p256dh: z.string().min(1),
  }),
});

const actionSchema = z.union([
  z.object({
    type: z.literal("toggle-lecture"),
    chapterId: z.string().min(1),
    lectureNumber: z.number().int().positive(),
    completed: z.boolean(),
    completedOn: z.iso.date(),
  }),
  z.object({
    type: z.literal("unlock-chapter"),
    chapterId: z.string().min(1),
    acknowledged: z.literal(true),
  }),
  z.object({
    type: z.literal("edit-chapter"),
    chapterId: z.string().min(1),
    name: z.string().trim().min(1).max(100),
    lectureCount: z.number().int().min(1).max(100),
  }),
  z.object({
    type: z.literal("toggle-wrap-up"),
    chapterId: z.string().min(1),
    field: z.enum(["notesRevised", "pyqsSolved"]),
    completed: z.boolean(),
  }),
  z.object({
    type: z.literal("update-buffer"),
    day: z.number().int().min(1).max(7),
    completed: z.boolean(),
    task: z.string().max(200),
    chapterName: z.string().max(100),
  }),
  z.object({
    type: z.literal("update-start-date"),
    startDate: z.iso.date(),
  }),
  z.object({
    type: z.literal("configure-notifications"),
    enabled: z.literal(true),
    subscription: pushSubscriptionSchema,
  }),
  z.object({
    type: z.literal("configure-notifications"),
    enabled: z.literal(false),
  }),
]);

async function isAuthorized() {
  const session = await getSession();
  return session.isLoggedIn === true;
}

export async function GET() {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to view your tracker." }, { status: 401 });
  }

  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI in your environment to connect the tracker." },
      { status: 503 },
    );
  }

  const tracker = await getTracker();
  return NextResponse.json(tracker);
}

export async function PATCH(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to update your tracker." }, { status: 401 });
  }

  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI in your environment to connect the tracker." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The tracker update was not valid." },
      { status: 400 },
    );
  }

  try {
    const tracker = await updateTracker(parsed.data);
    return NextResponse.json(tracker);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof TrackerRuleError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}
