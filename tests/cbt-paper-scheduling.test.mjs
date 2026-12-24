import assert from "node:assert/strict";
import test from "node:test";
import {
  canStartScheduledAttempt,
  getScheduledAttemptWindow,
  isAttemptDateWithinScheduledWindow,
} from "../src/lib/cbt-paper-scheduling.ts";

const scheduledDate = "2026-12-27";
const opensAt = Date.UTC(2026, 11, 26, 18, 30);
const closesAt = Date.UTC(2026, 11, 28, 18, 30);

test("scheduled attempts open at midnight and remain open through the next day", () => {
  assert.equal(
    getScheduledAttemptWindow(scheduledDate, opensAt - 1).status,
    "upcoming",
  );
  assert.equal(
    getScheduledAttemptWindow(scheduledDate, opensAt).status,
    "open",
  );
  assert.equal(canStartScheduledAttempt(scheduledDate, opensAt), true);
  assert.equal(
    getScheduledAttemptWindow(scheduledDate, closesAt - 1).status,
    "open",
  );
});

test("scheduled attempts close at midnight after the following day", () => {
  assert.deepEqual(getScheduledAttemptWindow(scheduledDate, closesAt), {
    status: "closed",
    secondsRemaining: 0,
  });
  assert.equal(canStartScheduledAttempt(scheduledDate, closesAt), false);
});

test("a start date may be the scheduled date or its following day only", () => {
  assert.equal(
    isAttemptDateWithinScheduledWindow("2026-12-27", "2026-12-27"),
    true,
  );
  assert.equal(
    isAttemptDateWithinScheduledWindow("2026-12-27", "2026-12-28"),
    true,
  );
  assert.equal(
    isAttemptDateWithinScheduledWindow("2026-12-27", "2026-12-29"),
    false,
  );
});
