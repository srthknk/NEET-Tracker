import assert from "node:assert/strict";
import test from "node:test";
import {
  canStartScheduledAttempt,
  getScheduledAttemptWindow,
} from "../src/lib/cbt-paper-scheduling.ts";

const scheduledDate = "2026-12-27";
const opensAt = Date.UTC(2026, 11, 26, 18, 30);
const closesAt = Date.UTC(2026, 11, 27, 6, 30);

test("scheduled attempts open at midnight India time", () => {
  assert.equal(
    getScheduledAttemptWindow(scheduledDate, opensAt - 1).status,
    "upcoming",
  );
  assert.equal(
    getScheduledAttemptWindow(scheduledDate, opensAt).status,
    "open",
  );
  assert.equal(canStartScheduledAttempt(scheduledDate, opensAt), true);
});

test("scheduled attempts close at noon India time", () => {
  assert.deepEqual(getScheduledAttemptWindow(scheduledDate, closesAt - 1), {
    status: "open",
    secondsRemaining: 1,
  });
  assert.deepEqual(getScheduledAttemptWindow(scheduledDate, closesAt), {
    status: "closed",
    secondsRemaining: 0,
  });
  assert.equal(canStartScheduledAttempt(scheduledDate, closesAt), false);
});
