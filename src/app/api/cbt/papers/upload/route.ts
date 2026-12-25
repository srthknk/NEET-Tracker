import { NextResponse } from "next/server";
import { getDateKey } from "@/lib/discipline";
import {
  PRACTICE_PAPER_MAX_IMAGE_SIZE,
  PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
  practicePaperSchema,
  type PracticePaperUploadData,
} from "@/lib/cbt-paper-schema";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type StoredPracticePaper = Omit<PracticePaperUploadData, "id"> & {
  _id: string;
  imageFileId: import("mongodb").ObjectId;
};

type UploadSession = {
  _id: string;
  paper: PracticePaperUploadData;
  imageSize: number;
  chunkCount: number;
  expiresAt: Date;
};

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
    ...(paper.chapterWiseDetails
      ? { chapterWiseDetails: paper.chapterWiseDetails }
      : {}),
    ...(paper.answerKeyVerification
      ? { answerKeyVerification: paper.answerKeyVerification }
      : {}),
    questions: paper.questions,
    createdAt: paper.createdAt,
    ...(paper.scheduledAttemptDate
      ? { scheduledAttemptDate: paper.scheduledAttemptDate }
      : {}),
    ...(paper.attemptStartedOn
      ? { attemptStartedOn: paper.attemptStartedOn }
      : {}),
    remoteImagesAvailable: true,
  };
}

export async function POST(request: Request) {
  const session = await getSession();
  if (session.isLoggedIn !== true) {
    return NextResponse.json(
      { error: "Sign in to save practice papers." },
      { status: 401 },
    );
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI to save practice papers." },
      { status: 503 },
    );
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The practice paper data was invalid." },
      { status: 400 },
    );
  }
  const parsed = practicePaperSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The practice paper data was not valid." },
      { status: 400 },
    );
  }

  const paper = parsed.data;
  if (
    paper.scheduledAttemptDate &&
    paper.scheduledAttemptDate < getDateKey(new Date())
  ) {
    return NextResponse.json(
      { error: "The scheduled attempt date has passed." },
      { status: 400 },
    );
  }
  const imageSize = paper.questions.reduce(
    (total, question) => total + question.imageSize,
    0,
  );
  if (
    imageSize <= 0 ||
    imageSize > PRACTICE_PAPER_MAX_IMAGE_SIZE ||
    (paper.answerKeyVerification !== undefined &&
      (paper.answerKeyVerification.expectedCount !== paper.questions.length ||
        paper.answerKeyVerification.matchedCount !== paper.questions.length))
  ) {
    return NextResponse.json(
      { error: "The practice paper image sizes or answer verification do not match." },
      { status: 400 },
    );
  }

  try {
    const database = await getDatabase();
    const paperCollection =
      database.collection<StoredPracticePaper>("cbt-papers");
    const existing = await paperCollection.findOne({ _id: paper.id });
    if (existing) {
      if (existing.scheduledAttemptDate !== paper.scheduledAttemptDate) {
        return NextResponse.json(
          { error: "The attempt date for this paper cannot be changed." },
          { status: 409 },
        );
      }
      return NextResponse.json(serializePaper(existing));
    }

    const sessions = database.collection<UploadSession>("cbt-paper-upload-sessions");
    const chunks = database.collection<{
      _id: string;
      uploadId: string;
      index: number;
      data: Buffer;
      expiresAt: Date;
    }>("cbt-paper-upload-chunks");
    await Promise.all([
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      chunks.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]);

    const chunkCount = Math.ceil(imageSize / PRACTICE_PAPER_UPLOAD_CHUNK_SIZE);
    let existingSession = await sessions.findOne({ _id: paper.id });
    if (existingSession && existingSession.expiresAt <= new Date()) {
      await Promise.all([
        chunks.deleteMany({ uploadId: paper.id }),
        sessions.deleteOne({ _id: paper.id }),
      ]);
      existingSession = null;
    }
    if (
      existingSession &&
      (existingSession.imageSize !== imageSize ||
        JSON.stringify(existingSession.paper) !== JSON.stringify(paper))
    ) {
      return NextResponse.json(
        { error: "A different upload for this paper is already in progress." },
        { status: 409 },
      );
    }
    if (!existingSession) {
      const uploadSession: UploadSession = {
        _id: paper.id,
        paper,
        imageSize,
        chunkCount,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      };
      await sessions.insertOne(uploadSession);
    }
    return NextResponse.json({
      uploadId: paper.id,
      chunkSize: PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
      chunkCount,
    });
  } catch (error) {
    console.error("Could not start practice-paper upload:", error);
    return NextResponse.json(
      { error: "Could not start saving this practice paper." },
      { status: 500 },
    );
  }
}
