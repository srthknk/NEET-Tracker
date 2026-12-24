import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
} from "@/lib/cbt-paper-schema";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type UploadSession = {
  _id: string;
  imageSize: number;
  chunkCount: number;
  expiresAt: Date;
};

type UploadChunk = {
  _id: string;
  uploadId: string;
  index: number;
  data: Buffer;
  expiresAt: Date;
};

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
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

  const { id, index: indexText } = await params;
  const index = Number(indexText);
  if (
    !z.string().uuid().safeParse(id).success ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    String(index) !== indexText
  ) {
    return NextResponse.json(
      { error: "The paper upload chunk address was invalid." },
      { status: 400 },
    );
  }

  try {
    const database = await getDatabase();
    const sessions = database.collection<UploadSession>(
      "cbt-paper-upload-sessions",
    );
    const upload = await sessions.findOne({ _id: id });
    if (!upload || upload.expiresAt <= new Date()) {
      return NextResponse.json(
        { error: "This paper upload expired. Start saving the paper again." },
        { status: 404 },
      );
    }
    if (index >= upload.chunkCount) {
      return NextResponse.json(
        { error: "The paper upload chunk number was out of range." },
        { status: 400 },
      );
    }

    const expectedSize = Math.min(
      PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
      upload.imageSize - index * PRACTICE_PAPER_UPLOAD_CHUNK_SIZE,
    );
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > expectedSize) {
      return NextResponse.json(
        { error: "The paper upload chunk was too large." },
        { status: 413 },
      );
    }
    const body = Buffer.from(await request.arrayBuffer());
    if (body.byteLength !== expectedSize) {
      return NextResponse.json(
        { error: "The paper upload chunk did not have the expected size." },
        { status: 400 },
      );
    }

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await database.collection<UploadChunk>("cbt-paper-upload-chunks").updateOne(
      { _id: `${id}:${index}` },
      { $set: { uploadId: id, index, data: body, expiresAt } },
      { upsert: true },
    );
    await sessions.updateOne({ _id: id }, { $set: { expiresAt } });
    return NextResponse.json({ ok: true, index, bytes: body.byteLength });
  } catch (error) {
    console.error("Could not save practice-paper upload chunk:", error);
    return NextResponse.json(
      { error: "Could not save a question-image chunk." },
      { status: 500 },
    );
  }
}
