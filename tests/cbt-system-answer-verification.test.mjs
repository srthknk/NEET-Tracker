import assert from "node:assert/strict";
import test from "node:test";
import {
  createSystemAnswerVerificationResult,
  normalizeAnswerOption,
  systemAnswerVerificationResultSchema,
} from "../src/lib/cbt-system-answer-verification.ts";

test("normalizes numeric answer-key options to letter choices", () => {
  assert.equal(normalizeAnswerOption("1"), "A");
  assert.equal(normalizeAnswerOption("4"), "D");
  assert.equal(normalizeAnswerOption("c"), "C");
  assert.equal(normalizeAnswerOption("unreadable"), null);
});

test("passes when every expected question has one readable answer", () => {
  const result = createSystemAnswerVerificationResult(
    [1, 2],
    [
      { questionNumber: 1, answer: "A" },
      { questionNumber: 2, answer: "D" },
    ],
  );

  assert.equal(result.verified, true);
  assert.equal(result.matchedCount, 2);
  assert.deepEqual(result.rows.map((row) => row.status), ["detected", "detected"]);
  assert.equal(systemAnswerVerificationResultSchema.safeParse(result).success, true);
});

test("blocks missing, unreadable, duplicate, and unexpected answers", () => {
  const result = createSystemAnswerVerificationResult(
    [1, 2, 3, 4],
    [
      { questionNumber: 1, answer: "A" },
      { questionNumber: 2, answer: null },
      { questionNumber: 3, answer: "C" },
      { questionNumber: 3, answer: "D" },
      { questionNumber: 5, answer: "B" },
    ],
  );

  assert.equal(result.verified, false);
  assert.deepEqual(
    result.rows.map((row) => row.status),
    ["detected", "unreadable", "duplicate", "missing"],
  );
  assert.deepEqual(result.unexpectedQuestionNumbers, [5]);
});
