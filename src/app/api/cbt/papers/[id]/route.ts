import { GridFSBucket } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDateKey } from "@/lib/discipline";
import {
  canStartScheduledAttempt,
  isAttemptDateWithinScheduledWindow,
} from "@/lib/cbt-paper-scheduling";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

type StoredPracticePaper = {
  _id: string;
  scheduledAttemptDate?: string;
  attemptStartedOn?: string;
  imageFileId: import("mongodb").ObjectId;
  [key: string]: unknown;
};

const patchSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("schedule"),
    scheduledAttemptDate: z.iso.date(),
  }),
  z.object({
    type: z.literal("start"),
    attemptStartedOn: z.iso.date(),
  }),
]);

async function getPaperContext(id: string) {
  const database = await getDatabase();
  const bucket = new GridFSBucket(database, { bucketName: "cbt-paper-images" });
  const collection = database.collection<StoredPracticePaper>("cbt-papers");
  return { bucket, collection, paper: await collection.findOne({ _id: id }) };
}

async function isAuthorized() {
  const session = await getSession();
  return session.isLoggedIn === true;
}

function serializePaper(paper: StoredPracticePaper) {
  const { _id, ...details } = paper;
  return {
    ...details,
    imageFileId: undefined,
    id: _id,
    remoteImagesAvailable: true,
  };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to update scheduled papers." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: "Set MONGODB_URI to update practice papers." }, { status: 503 });
  }

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "The practice paper ID was invalid." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The scheduled paper update was invalid." }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "The scheduled paper update was not valid." }, { status: 400 });
  }

  const { collection, paper } = await getPaperContext(id);
  if (!paper) {
    return NextResponse.json({ error: "This scheduled paper is no longer available." }, { status: 404 });
  }
  const action = parsed.data;
  if (action.type === "schedule") {
    if (action.scheduledAttemptDate < getDateKey(new Date())) {
      return NextResponse.json({ error: "Choose today or a future date." }, { status: 400 });
    }
    if (paper.scheduledAttemptDate) {
      return NextResponse.json({ error: "The attempt date for this paper cannot be changed." }, { status: 409 });
    }
    const result = await collection.updateOne(
      { _id: id, scheduledAttemptDate: { $exists: false }, attemptStartedOn: { $exists: false } },
      { $set: { scheduledAttemptDate: action.scheduledAttemptDate } },
    );
    if (!result.modifiedCount) {
      return NextResponse.json({ error: "This paper was already scheduled or attempted on another device." }, { status: 409 });
    }
  } else {
    const today = getDateKey(new Date());
    if (paper.attemptStartedOn) {
      return NextResponse.json(serializePaper(paper));
    }
    if (
      action.attemptStartedOn !== today ||
      (paper.scheduledAttemptDate &&
        !isAttemptDateWithinScheduledWindow(
          paper.scheduledAttemptDate,
          action.attemptStartedOn,
        ))
    ) {
      return NextResponse.json({ error: "This paper can only be started during its scheduled attempt window." }, { status: 409 });
    }
    if (
      paper.scheduledAttemptDate &&
      !canStartScheduledAttempt(paper.scheduledAttemptDate, new Date())
    ) {
      return NextResponse.json(
        { error: "This scheduled test's two-day attempt window has closed." },
        { status: 409 },
      );
    }
    const result = await collection.updateOne(
      {
        _id: id,
        ...(paper.scheduledAttemptDate
          ? { scheduledAttemptDate: paper.scheduledAttemptDate }
          : { scheduledAttemptDate: { $exists: false } }),
        attemptStartedOn: { $exists: false },
      },
      { $set: { attemptStartedOn: today } },
    );
    if (!result.modifiedCount) {
      const current = await collection.findOne({ _id: id });
      if (!current?.attemptStartedOn) {
        return NextResponse.json({ error: "This paper could not be marked as started." }, { status: 409 });
      }
    }
  }

  const updatedPaper = await collection.findOne({ _id: id });
  if (!updatedPaper) {
    return NextResponse.json({ error: "This practice paper is no longer available." }, { status: 404 });
  }
  return NextResponse.json(serializePaper(updatedPaper));
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to delete scheduled papers." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: "Set MONGODB_URI to delete practice papers." }, { status: 503 });
  }

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "The practice paper ID was invalid." }, { status: 400 });
  }
  const { bucket, collection, paper } = await getPaperContext(id);
  if (!paper) {
    return NextResponse.json({ ok: true });
  }
  const result = await collection.deleteOne({ _id: id });
  if (result.deletedCount > 0) {
    await bucket.delete(paper.imageFileId);
  }
  return NextResponse.json({ ok: true });
}
