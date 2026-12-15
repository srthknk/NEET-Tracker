import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";

const loginSchema = z.object({
  password: z.string().min(1).max(256),
});

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export async function POST(request: Request) {
  const configuredPassword = process.env.APP_PASSWORD;
  if (!configuredPassword) {
    return NextResponse.json(
      { error: "Set APP_PASSWORD in your environment before signing in." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter your tracker password." },
      { status: 400 },
    );
  }

  if (!safeEqual(parsed.data.password, configuredPassword)) {
    return NextResponse.json(
      { error: "That password did not match. Try again." },
      { status: 401 },
    );
  }

  const session = await getSession();
  session.isLoggedIn = true;
  await session.save();

  return NextResponse.json({ ok: true });
}
