import assert from "node:assert/strict";
import test from "node:test";
import { createCbtResultPdf } from "../src/lib/cbt-result-pdf.ts";

test("creates a downloadable report PDF with summary and question-level pages", async () => {
  const attempt = {
    id: "attempt-1",
    paperId: "paper-1",
    paperName: "Breathing and Exchange",
    attemptedOn: "2026-12-20",
    timeLimitSeconds: 3000,
    timeTakenSeconds: 1250,
    marksPerCorrect: 4,
    negativeMarksPerWrong: 1,
    correctCount: 1,
    incorrectCount: 1,
    skippedCount: 1,
    negativeMarks: 1,
    score: 3,
    questionResults: [
      {
        questionId: "q1",
        questionNumber: 1,
        subject: "Biology",
        selectedAnswer: "A",
        correctAnswer: "A",
        timeSpentSeconds: 20,
        markedForReview: false,
      },
      {
        questionId: "q2",
        questionNumber: 2,
        subject: "Biology",
        selectedAnswer: "B",
        correctAnswer: "C",
        timeSpentSeconds: 30,
        markedForReview: true,
      },
      {
        questionId: "q3",
        questionNumber: 3,
        subject: "Biology",
        selectedAnswer: null,
        correctAnswer: "D",
        timeSpentSeconds: 10,
        markedForReview: false,
      },
    ],
    createdAt: "2026-12-20T12:00:00.000Z",
  };
  const pdf = await createCbtResultPdf({
    candidateName: "Sarthak",
    attempt,
    testType: "custom",
  });
  const content = new TextDecoder().decode(pdf.output("arraybuffer"));

  assert.match(content, /^%PDF-/);
  assert.match(content, /Breathing and Exchange/);
  assert.match(content, /Sarthak/);
  assert.match(content, /Custom test/);
  assert.match(content, /Biology: Q1-3/);
  assert.match(content, /Detailed question responses/);
  assert.equal(pdf.getNumberOfPages(), 2);
});
