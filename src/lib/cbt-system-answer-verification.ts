import { z } from "zod";
import type { PracticeAnswer } from "@/lib/types";

const ANSWER_OPTIONS: PracticeAnswer[] = ["A", "B", "C", "D"];

export type SystemAnswerEntry = {
  questionNumber: number;
  answer: PracticeAnswer | null;
};

export const systemAnswerVerificationResultSchema = z.object({
  verified: z.boolean(),
  expectedCount: z.number().int().min(0),
  matchedCount: z.number().int().min(0),
  unexpectedQuestionNumbers: z.array(z.number().int().min(1).max(300)),
  rows: z.array(
    z.object({
      questionNumber: z.number().int().min(1).max(300),
      answer: z.enum(["A", "B", "C", "D"]).nullable(),
      status: z.enum(["detected", "missing", "duplicate", "unreadable"]),
    }),
  ),
});

export type SystemAnswerVerificationResult = z.infer<
  typeof systemAnswerVerificationResultSchema
>;
export type SystemAnswerVerificationRow =
  SystemAnswerVerificationResult["rows"][number];

export function normalizeAnswerOption(value: string): PracticeAnswer | null {
  const normalized = value.trim().toUpperCase();
  if (/^[1-4]$/.test(normalized)) {
    return ANSWER_OPTIONS[Number(normalized) - 1] ?? null;
  }
  return ANSWER_OPTIONS.find((answer) => answer === normalized) ?? null;
}

export function createSystemAnswerVerificationResult(
  expectedQuestionNumbers: number[],
  systemEntries: SystemAnswerEntry[],
): SystemAnswerVerificationResult {
  const expectedCounts = new Map<number, number>();
  const entriesByQuestion = new Map<number, SystemAnswerEntry[]>();

  for (const questionNumber of expectedQuestionNumbers) {
    expectedCounts.set(
      questionNumber,
      (expectedCounts.get(questionNumber) ?? 0) + 1,
    );
  }
  for (const entry of systemEntries) {
    const entries = entriesByQuestion.get(entry.questionNumber) ?? [];
    entries.push(entry);
    entriesByQuestion.set(entry.questionNumber, entries);
  }

  const questionNumbers = [...expectedCounts.keys()].sort((a, b) => a - b);
  const rows = questionNumbers.map((questionNumber): SystemAnswerVerificationRow => {
    const entries = entriesByQuestion.get(questionNumber) ?? [];
    let status: SystemAnswerVerificationRow["status"];
    if (expectedCounts.get(questionNumber) !== 1 || entries.length > 1) {
      status = "duplicate";
    } else if (entries.length === 0) {
      status = "missing";
    } else if (entries[0].answer === null) {
      status = "unreadable";
    } else {
      status = "detected";
    }

    return {
      questionNumber,
      answer: entries[0]?.answer ?? null,
      status,
    };
  });

  const expectedSet = new Set(questionNumbers);
  const unexpectedQuestionNumbers = [...new Set(
    systemEntries
      .filter((entry) => !expectedSet.has(entry.questionNumber))
      .map((entry) => entry.questionNumber),
  )].sort((a, b) => a - b);
  const matchedCount = rows.filter((row) => row.status === "detected").length;
  const verified =
    expectedQuestionNumbers.length === questionNumbers.length &&
    systemEntries.length === expectedQuestionNumbers.length &&
    unexpectedQuestionNumbers.length === 0 &&
    matchedCount === expectedQuestionNumbers.length;

  return {
    verified,
    expectedCount: expectedQuestionNumbers.length,
    matchedCount,
    unexpectedQuestionNumbers,
    rows,
  };
}
