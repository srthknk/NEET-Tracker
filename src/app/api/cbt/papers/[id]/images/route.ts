import { GridFSBucket } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (session.isLoggedIn !== true) {
    return NextResponse.json({ error: "Sign in to load this scheduled paper." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: "Set MONGODB_URI to load scheduled papers." }, { status: 503 });
  }

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "The practice paper ID was invalid." }, { status: 400 });
  }

  const database = await getDatabase();
  const collection = database.collection<{ imageFileId: import("mongodb").ObjectId } & { _id: string }>(
    "cbt-papers",
  );
  const paper = await collection.findOne({ _id: id });
  if (!paper) {
    return NextResponse.json({ error: "This scheduled paper is no longer available." }, { status: 404 });
  }

  const bucket = new GridFSBucket(database, { bucketName: "cbt-paper-images" });
  const chunks: Buffer[] = [];
  for await (const chunk of bucket.openDownloadStream(paper.imageFileId)) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const imageBundle = Buffer.concat(chunks);
  return new Response(new Uint8Array(imageBundle), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Length": String(imageBundle.byteLength),
      "Content-Type": "application/octet-stream",
    },
  });
}
