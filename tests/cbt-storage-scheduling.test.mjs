import assert from "node:assert/strict";
import test from "node:test";
import {
  isPracticePaperExpired,
  isValidPracticeDateKey,
} from "../src/lib/cbt-storage.ts";

const scheduledPaper = {
  id: "paper-1",
  title: "Practice paper",
  durationMinutes: 180,
  marksPerCorrect: 4,
  negativeMarksPerWrong: 1,
  questions: [],
  createdAt: "2026-12-23T00:00:00.000Z",
  scheduledAttemptDate: "2026-12-24",
};

test("scheduled papers remain through the following day and expire at the next midnight", () => {
  assert.equal(isPracticePaperExpired(scheduledPaper, "2026-12-23"), false);
  assert.equal(isPracticePaperExpired(scheduledPaper, "2026-12-24"), false);
  assert.equal(isPracticePaperExpired(scheduledPaper, "2026-12-25"), false);
  assert.equal(isPracticePaperExpired(scheduledPaper, "2026-12-26"), true);
});

test("a paper started on either window date is kept after the window", () => {
  assert.equal(
    isPracticePaperExpired(
      { ...scheduledPaper, attemptStartedOn: "2026-12-25" },
      "2026-12-26",
    ),
    false,
  );
});

test("attempt dates must be valid calendar dates", () => {
  assert.equal(isValidPracticeDateKey("2026-12-24"), true);
  assert.equal(isValidPracticeDateKey("2026-02-29"), false);
  assert.equal(isValidPracticeDateKey("tomorrow"), false);
});
