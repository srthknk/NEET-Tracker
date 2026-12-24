import assert from "node:assert/strict";
import test from "node:test";
import {
  listPracticePaperNotifications,
  markAllPracticePaperNotificationsRead,
  markPracticePaperNotificationRead,
} from "../src/lib/cbt-paper-notifications.ts";

const notification = {
  id: "c1be5f04-1097-4ffc-9a7f-5439214a893e",
  paperId: "c1be5f04-1097-4ffc-9a7f-5439214a893e",
  paperTitle: "Scheduled practice paper",
  scheduledAttemptDate: "2026-12-25",
  deletedAt: "2026-12-26T01:30:00.000Z",
  reason: "The paper was not started on its scheduled attempt date.",
};

test("loads persistent deletion notices with unread status", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json([notification]);
  try {
    const [loaded] = await listPracticePaperNotifications();
    assert.equal(loaded.id, notification.id);
    assert.equal(loaded.readAt, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("marks a notification as read in the database", async () => {
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return Response.json({
      id: notification.id,
      readAt: "2026-12-26T02:00:00.000Z",
    });
  };
  try {
    const result = await markPracticePaperNotificationRead(notification.id);
    assert.deepEqual(requestBody, { id: notification.id });
    assert.equal(result.readAt, "2026-12-26T02:00:00.000Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("marks all notifications as read", async () => {
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return Response.json({
      markAll: true,
      readAt: "2026-12-26T02:00:00.000Z",
    });
  };
  try {
    const readAt = await markAllPracticePaperNotificationsRead();
    assert.deepEqual(requestBody, { markAll: true });
    assert.equal(readAt, "2026-12-26T02:00:00.000Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
