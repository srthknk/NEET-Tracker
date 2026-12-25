import {
  Binary,
  GridFSBucket,
  type Collection,
  type ObjectId,
} from "mongodb";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { NextResponse } from "next/server";
import { PRACTICE_PAPER_UPLOAD_CHUNK_SIZE } from "@/lib/cbt-paper-schema";
import type { PracticePaperUploadData } from "@/lib/cbt-paper-schema";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type UploadSession = {
  _id: string;
  paper: PracticePaperUploadData;
  imageSize: number;
  chunkCount: number;
  expiresAt: Date;
};

type UploadChunk = {
  _id: string;
  uploadId: string;
  index: number;
  data: Buffer | Binary;
};

type StoredPracticePaper = Omit<PracticePaperUploadData, "id"> & {
  _id: string;
  imageFileId: ObjectId;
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

function chunkBuffer(data: Buffer | Binary) {
  return Buffer.isBuffer(data)
    ? data
    : Buffer.from(data.buffer.subarray(0, data.position));
}

async function clearUpload(
  chunks: Collection<UploadChunk>,
  sessions: Collection<UploadSession>,
  id: string,
) {
  await Promise.all([
    chunks.deleteMany({ uploadId: id }),
    sessions.deleteOne({ _id: id }),
  ]);
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json(
      { error: "The practice paper ID was invalid." },
      { status: 400 },
    );
  }

  let finalImageId: ObjectId | undefined;
  try {
    const database = await getDatabase();
    const paperCollection =
      database.collection<StoredPracticePaper>("cbt-papers");
    const sessions = database.collection<UploadSession>(
      "cbt-paper-upload-sessions",
    );
    const chunks = database.collection<UploadChunk>("cbt-paper-upload-chunks");
    const existing = await paperCollection.findOne({ _id: id });
    if (existing) {
      await clearUpload(chunks, sessions, id);
      return NextResponse.json(serializePaper(existing));
    }

    const upload = await sessions.findOne({ _id: id });
    if (!upload || upload.expiresAt <= new Date()) {
      return NextResponse.json(
        { error: "This paper upload expired. Start saving the paper again." },
        { status: 404 },
      );
    }
    const activeUpload = upload;
    const expectedSize = activeUpload.paper.questions.reduce(
      (total, question) => total + question.imageSize,
      0,
    );
    const uploadedChunkCount = await chunks.countDocuments({ uploadId: id });
    if (
      expectedSize !== activeUpload.imageSize ||
      uploadedChunkCount !== activeUpload.chunkCount
    ) {
      return NextResponse.json(
        { error: "Some question-image chunks are missing. Retry the paper save." },
        { status: 409 },
      );
    }

    const bucket = new GridFSBucket(database, { bucketName: "cbt-paper-images" });
    const uploadStream = bucket.openUploadStream(`${id}.bin`, {
      metadata: { paperId: id },
    });
    finalImageId = uploadStream.id;
    async function* readUploadChunks() {
      let nextIndex = 0;
      let totalBytes = 0;
      const cursor = chunks.find({ uploadId: id }).sort({ index: 1 });
      try {
        for await (const chunk of cursor) {
          const bytes = chunkBuffer(chunk.data);
          const expectedChunkSize = Math.min(
            PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
            activeUpload.imageSize -
              nextIndex * PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
          );
          if (chunk.index !== nextIndex || bytes.byteLength !== expectedChunkSize) {
            throw new Error("The uploaded question-image chunks were incomplete.");
          }
          nextIndex += 1;
          totalBytes += bytes.byteLength;
          yield bytes;
        }
      } finally {
        await cursor.close();
      }
      if (
        nextIndex !== activeUpload.chunkCount ||
        totalBytes !== activeUpload.imageSize
      ) {
        throw new Error("The uploaded question-image chunks were incomplete.");
      }
    }

    try {
      await pipeline(Readable.from(readUploadChunks()), uploadStream);
    } catch (error) {
      if (
        finalImageId &&
        await bucket.find({ _id: finalImageId }).hasNext()
      ) {
        await bucket.delete(finalImageId);
      }
      finalImageId = undefined;
      throw error;
    }

    const storedPaper: StoredPracticePaper = {
      _id: activeUpload.paper.id,
      title: activeUpload.paper.title,
      ...(activeUpload.paper.testType ? { testType: activeUpload.paper.testType } : {}),
      durationMinutes: activeUpload.paper.durationMinutes,
      marksPerCorrect: activeUpload.paper.marksPerCorrect,
      negativeMarksPerWrong: activeUpload.paper.negativeMarksPerWrong,
      ...(activeUpload.paper.chapterNamesBySubject
        ? { chapterNamesBySubject: activeUpload.paper.chapterNamesBySubject }
        : {}),
      ...(activeUpload.paper.chapterWiseDetails
        ? { chapterWiseDetails: activeUpload.paper.chapterWiseDetails }
        : {}),
      ...(activeUpload.paper.answerKeyVerification
        ? { answerKeyVerification: activeUpload.paper.answerKeyVerification }
        : {}),
      questions: activeUpload.paper.questions,
      createdAt: activeUpload.paper.createdAt,
      ...(activeUpload.paper.scheduledAttemptDate
        ? { scheduledAttemptDate: activeUpload.paper.scheduledAttemptDate }
        : {}),
      ...(activeUpload.paper.attemptStartedOn
        ? { attemptStartedOn: activeUpload.paper.attemptStartedOn }
        : {}),
      imageFileId: uploadStream.id,
    };

    try {
      await paperCollection.insertOne(storedPaper);
      finalImageId = undefined;
    } catch (error) {
      const concurrentPaper = await paperCollection.findOne({ _id: id });
      if (concurrentPaper) {
        if (
          concurrentPaper.scheduledAttemptDate !==
          activeUpload.paper.scheduledAttemptDate
        ) {
          await bucket.delete(uploadStream.id);
          finalImageId = undefined;
          await clearUpload(chunks, sessions, id);
          return NextResponse.json(
            { error: "The attempt date for this paper cannot be changed." },
            { status: 409 },
          );
        }
        await bucket.delete(uploadStream.id);
        finalImageId = undefined;
        await clearUpload(chunks, sessions, id);
        return NextResponse.json(serializePaper(concurrentPaper));
      }
      throw error;
    }

    await clearUpload(chunks, sessions, id);
    finalImageId = undefined;
    return NextResponse.json(serializePaper(storedPaper), { status: 201 });
  } catch (error) {
    console.error("Could not complete practice-paper upload:", error);
    if (finalImageId) {
      try {
        const database = await getDatabase();
        const bucket = new GridFSBucket(database, {
          bucketName: "cbt-paper-images",
        });
        if (await bucket.find({ _id: finalImageId }).hasNext()) {
          await bucket.delete(finalImageId);
        }
      } catch (cleanupError) {
        console.error("Could not remove incomplete paper image bundle:", cleanupError);
      }
    }
    return NextResponse.json(
      { error: "Could not finish saving this practice paper." },
      { status: 500 },
    );
  }
}
