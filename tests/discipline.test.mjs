import assert from "node:assert/strict";
import test from "node:test";
import { getNextIncompleteLectures } from "../src/lib/discipline.ts";
import { createSeedTracker } from "../src/lib/seed.ts";

test("today's checkpoint advances to the next two incomplete lectures", () => {
  const tracker = createSeedTracker();
  for (const lecture of tracker.chapters[0].lectures.slice(0, 4)) {
    lecture.completed = true;
  }

  assert.deepEqual(
    getNextIncompleteLectures(tracker).map(({ chapter, lecture }) => [
      chapter.id,
      lecture.number,
    ]),
    [
      ["chapter-01", 5],
      ["chapter-01", 6],
    ],
  );
});

test("today's checkpoint advances to the next chapter after wrap-up", () => {
  const tracker = createSeedTracker();
  for (const lecture of tracker.chapters[0].lectures) {
    lecture.completed = true;
  }
  tracker.chapters[0].wrapUp.notesRevised = true;
  tracker.chapters[0].wrapUp.pyqsSolved = true;

  assert.deepEqual(
    getNextIncompleteLectures(tracker).map(({ chapter, lecture }) => [
      chapter.id,
      lecture.number,
    ]),
    [
      ["chapter-02", 1],
      ["chapter-02", 2],
    ],
  );
});
