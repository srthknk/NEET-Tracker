import { GridFSBucket, type Collection, type ObjectId } from "mongodb";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDateKey } from "@/lib/discipline";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type StoredPracticePaper = {
  _id: string;
  title: string;
  testType?: "part-test" | "custom" | "full-syllabus";
  durationMinutes: number;
  marksPerCorrect: number;
  negativeMarksPerWrong: number;
  chapterNamesBySubject?: Record<string, string>;
  answerKeyVerification: {
    verified: true;
    method: "system";
    expectedCount: number;
    matchedCount: number;
    verifiedAt: string;
  };
  questions: Array<{
    id: string;
    number: number;
    subject: "Physics" | "Chemistry" | "Biology" | "Botany" | "Zoology" | "Other";
    correctAnswer: "A" | "B" | "C" | "D";
    imageSize: number;
  }>;
  createdAt: string;
  scheduledAttemptDate: string;
  attemptStartedOn?: string;
  imageFileId: ObjectId;
};

const subjectSchema = z.enum([
  "Physics",
  "Chemistry",
  "Biology",
  "Botany",
  "Zoology",
  "Other",
]);
const paperSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  testType: z.enum(["part-test", "custom", "full-syllabus"]).optional(),
  durationMinutes: z.number().int().min(1).max(180),
  marksPerCorrect: z.number().int().min(0).max(10),
  negativeMarksPerWrong: z.number().int().min(0).max(10),
  chapterNamesBySubject: z.record(z.string(), z.string().max(180)).optional(),
  answerKeyVerification: z.object({
    verified: z.literal(true),
    method: z.literal("system"),
    expectedCount: z.number().int().min(1).max(300),
    matchedCount: z.number().int().min(1).max(300),
    verifiedAt: z.iso.datetime(),
  }),
  questions: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.number().int().min(1).max(300),
      subject: subjectSchema,
      correctAnswer: z.enum(["A", "B", "C", "D"]),
      imageSize: z.number().int().positive().max(60 * 1024 * 1024),
    }),
  ).min(1).max(300),
  createdAt: z.iso.datetime(),
  scheduledAttemptDate: z.iso.date(),
  attemptStartedOn: z.iso.date().optional(),
}).superRefine((paper, context) => {
  if (
    paper.attemptStartedOn &&
    paper.attemptStartedOn !== paper.scheduledAttemptDate
  ) {
    context.addIssue({
      code: "custom",
      message: "The recorded attempt date must match the scheduled date.",
      path: ["attemptStartedOn"],
    });
  }
});

function getBucket(database: Awaited<ReturnType<typeof getDatabase>>) {
  return new GridFSBucket(database, { bucketName: "cbt-paper-images" });
}

function serializePaper(paper: StoredPracticePaper) {
  return {
    id: paper._id,
    title: paper.title,
    ...(paper.testType ? { testType: paper.testType } : {}),
    durationMinutes: paper.durationMinutes,
    marksPerCorrect: paper.marksPerCorrect,
    negativeMarksPerWrong: paper.negativeMarksPerWrong,
    ...(paper.chapterNamesBySubject
      ? { chapterNamesBySubject: paper.chapterNamesBySubject }
      : {}),
    answerKeyVerification: paper.answerKeyVerification,
    questions: paper.questions,
    createdAt: paper.createdAt,
    scheduledAttemptDate: paper.scheduledAttemptDate,
    ...(paper.attemptStartedOn
      ? { attemptStartedOn: paper.attemptStartedOn }
      : {}),
    remoteImagesAvailable: true,
  };
}

async function getPaperCollection() {
  const database = await getDatabase();
  return {
    database,
    bucket: getBucket(database),
    collection: database.collection<StoredPracticePaper>("cbt-papers"),
  };
}

async function requireSession() {
  const session = await getSession();
  return session.isLoggedIn === true;
}

async function removeExpiredPapers(
  collection: Collection<StoredPracticePaper>,
  bucket: GridFSBucket,
  today: string,
) {
  const expired = await collection
    .find({
      scheduledAttemptDate: { $lt: today },
      $or: [
        { attemptStartedOn: { $exists: false } },
        { $expr: { $ne: ["$attemptStartedOn", "$scheduledAttemptDate"] } },
      ],
    })
    .toArray();
  for (const paper of expired) {
    const result = await collection.deleteOne({
      _id: paper._id,
      scheduledAttemptDate: { $lt: today },
      $or: [
        { attemptStartedOn: { $exists: false } },
        { $expr: { $ne: ["$attemptStartedOn", "$scheduledAttemptDate"] } },
      ],
    });
    if (result.deletedCount > 0) {
      await bucket.delete(paper.imageFileId);
    }
  }
}

export async function GET() {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "Sign in to view scheduled papers." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: "Set MONGODB_URI to sync scheduled papers." }, { status: 503 });
  }

  const { collection, bucket } = await getPaperCollection();
  await removeExpiredPapers(collection, bucket, getDateKey(new Date()));
  const papers = await collection.find({}).sort({ createdAt: -1 }).toArray();
  return NextResponse.json(papers.map(serializePaper), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "Sign in to sync scheduled papers." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: "Set MONGODB_URI to sync scheduled papers." }, { status: 503 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "The scheduled paper upload was invalid." }, { status: 400 });
  }
  const paperField = formData.get("paper");
  const imageField = formData.get("images");
  if (typeof paperField !== "string" || !(imageField instanceof Blob)) {
    return NextResponse.json({ error: "The scheduled paper data or images are missing." }, { status: 400 });
  }

  let input: unknown;
  try {
    input = JSON.parse(paperField);
  } catch {
    return NextResponse.json({ error: "The scheduled paper data was invalid." }, { status: 400 });
  }
  const parsed = paperSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json({ error: "The scheduled paper data was not valid." }, { status: 400 });
  }
  const paper = parsed.data;
  if (paper.scheduledAttemptDate < getDateKey(new Date())) {
    return NextResponse.json({ error: "The scheduled attempt date has passed." }, { status: 400 });
  }
  const expectedImageSize = paper.questions.reduce((total, question) => total + question.imageSize, 0);
  if (
    expectedImageSize !== imageField.size ||
    expectedImageSize > 60 * 1024 * 1024 ||
    paper.answerKeyVerification.expectedCount !== paper.questions.length ||
    paper.answerKeyVerification.matchedCount !== paper.questions.length
  ) {
    return NextResponse.json({ error: "The scheduled paper images or answer verification do not match." }, { status: 400 });
  }

  const { collection, bucket } = await getPaperCollection();
  const existing = await collection.findOne({ _id: paper.id });
  if (existing) {
    if (existing.scheduledAttemptDate !== paper.scheduledAttemptDate) {
      return NextResponse.json(
        { error: "The attempt date for this paper cannot be changed." },
        { status: 409 },
      );
    }
    return NextResponse.json(serializePaper(existing), { status: 200 });
  }

  const uploadStream = bucket.openUploadStream(`${paper.id}.bin`, {
    metadata: { paperId: paper.id },
  });
  try {
    await pipeline(
      Readable.from([Buffer.from(await imageField.arrayBuffer())]),
      uploadStream,
    );
  } catch (error) {
    if (uploadStream.id) {
      try {
        await bucket.delete(uploadStream.id);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "The paper upload failed and its incomplete image bundle could not be removed.",
        );
      }
    }
    throw error;
  }

  const storedPaper: StoredPracticePaper = {
    _id: paper.id,
    title: paper.title,
    ...(paper.testType ? { testType: paper.testType } : {}),
    durationMinutes: paper.durationMinutes,
    marksPerCorrect: paper.marksPerCorrect,
    negativeMarksPerWrong: paper.negativeMarksPerWrong,
    ...(paper.chapterNamesBySubject
      ? { chapterNamesBySubject: paper.chapterNamesBySubject }
      : {}),
    answerKeyVerification: paper.answerKeyVerification,
    questions: paper.questions,
    createdAt: paper.createdAt,
    scheduledAttemptDate: paper.scheduledAttemptDate,
    ...(paper.attemptStartedOn
      ? { attemptStartedOn: paper.attemptStartedOn }
      : {}),
    imageFileId: uploadStream.id,
  };
  try {
    await collection.insertOne(storedPaper);
  } catch (error) {
    try {
      await bucket.delete(uploadStream.id);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "The paper save failed and its uploaded image bundle could not be removed.",
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      const concurrentPaper = await collection.findOne({ _id: paper.id });
      if (concurrentPaper) {
        if (concurrentPaper.scheduledAttemptDate !== paper.scheduledAttemptDate) {
          return NextResponse.json(
            { error: "The attempt date for this paper cannot be changed." },
            { status: 409 },
          );
        }
        return NextResponse.json(serializePaper(concurrentPaper));
      }
    }
    throw error;
  }
  return NextResponse.json(serializePaper(storedPaper), { status: 201 });
}
