import assert from "node:assert/strict";
import test from "node:test";
import { applyQuestionSubjectRanges } from "../src/lib/cbt-subjects.ts";

test("maps custom question ranges without applying the standard NEET defaults", () => {
  const result = applyQuestionSubjectRanges(
    [{ number: 1 }, { number: 45 }, { number: 46 }, { number: 48 }],
    [
      { id: "physics", from: "1", to: "45", subject: "Physics" },
      { id: "biology", from: "46", to: "48", subject: "Biology" },
    ],
  );

  assert.deepEqual(
    result.questions.map(({ number, subject }) => ({ number, subject })),
    [
      { number: 1, subject: "Physics" },
      { number: 45, subject: "Physics" },
      { number: 46, subject: "Biology" },
      { number: 48, subject: "Biology" },
    ],
  );
  assert.deepEqual(result.unassignedNumbers, []);
  assert.deepEqual(result.overlappingNumbers, []);
  assert.deepEqual(result.invalidRangeIds, []);
});

test("reports question gaps, overlapping ranges, and invalid range rows", () => {
  const result = applyQuestionSubjectRanges(
    [{ number: 1 }, { number: 2 }, { number: 5 }],
    [
      { id: "first", from: "1", to: "2", subject: "Physics" },
      { id: "overlap", from: "2", to: "4", subject: "Chemistry" },
      { id: "invalid", from: "", to: "3", subject: "" },
    ],
  );

  assert.deepEqual(result.unassignedNumbers, [2, 5]);
  assert.deepEqual(result.overlappingNumbers, [2]);
  assert.deepEqual(result.invalidRangeIds, ["invalid"]);
});
