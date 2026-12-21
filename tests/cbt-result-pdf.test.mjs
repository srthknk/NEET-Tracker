import assert from "node:assert/strict";
import test from "node:test";
import { createCbtResultPdf } from "../src/lib/cbt-result-pdf.ts";

test("creates a report with question responses and a compact final answer-key summary", async () => {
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
  assert.match(content, /Answer key summary/);
  assert.match(content, /Q1: A/);
  assert.doesNotMatch(content, /CHAPTERS COVERED/);
  assert.equal(pdf.getNumberOfPages(), 3);
});

test("includes configured chapters in the result PDF when present", async () => {
  const pdf = await createCbtResultPdf({
    candidateName: "Sarthak",
    testType: "part-test",
    attempt: {
      id: "attempt-2",
      paperId: "paper-2",
      paperName: "Physics Part Test",
      attemptedOn: "2026-12-20",
      timeLimitSeconds: 1800,
      timeTakenSeconds: 900,
      marksPerCorrect: 4,
      negativeMarksPerWrong: 1,
      correctCount: 1,
      incorrectCount: 0,
      skippedCount: 0,
      negativeMarks: 0,
      score: 4,
      chapterNamesBySubject: {
        Physics: "Laws of Motion\nWork and Energy",
      },
      questionResults: [
        {
          questionId: "q1",
          questionNumber: 1,
          subject: "Physics",
          selectedAnswer: "B",
          correctAnswer: "B",
          timeSpentSeconds: 25,
          markedForReview: false,
        },
      ],
      createdAt: "2026-12-20T12:00:00.000Z",
    },
  });
  const content = new TextDecoder().decode(pdf.output("arraybuffer"));

  assert.match(content, /CHAPTERS/);
  assert.match(content, /Physics chapters: Laws of Motion, Work and Energy/);
});
