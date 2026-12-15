import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSystemAnswerVerificationResult,
} from "@/lib/cbt-system-answer-verification";
import { getSession } from "@/lib/session";

const answerOptionSchema = z.enum(["A", "B", "C", "D"]);
const verificationRequestSchema = z.object({
  expectedQuestionNumbers: z.array(z.number().int().min(1).max(300)).min(1).max(300),
  systemEntries: z.array(
    z.object({
      questionNumber: z.number().int().min(1).max(300),
      answer: answerOptionSchema.nullable(),
    }),
  ).min(1).max(300),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (session.isLoggedIn !== true) {
    return NextResponse.json({ error: "Sign in to check an answer key." }, { status: 401 });
  }

  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json({ error: "The answer-key check request was not valid JSON." }, { status: 400 });
  }

  const parsedRequest = verificationRequestSchema.safeParse(requestBody);
  if (!parsedRequest.success) {
    return NextResponse.json({ error: "The answer-key check details were incomplete." }, { status: 400 });
  }

  const result = createSystemAnswerVerificationResult(
    parsedRequest.data.expectedQuestionNumbers,
    parsedRequest.data.systemEntries,
  );
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
