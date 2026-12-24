import { z } from "zod";

const notificationSchema = z.object({
  id: z.string().uuid(),
  paperId: z.string().uuid(),
  paperTitle: z.string(),
  scheduledAttemptDate: z.iso.date(),
  deletedAt: z.iso.datetime(),
  reason: z.string(),
  readAt: z.iso.datetime().optional(),
});

export type PracticePaperNotification = z.infer<typeof notificationSchema>;

async function readJsonResponse(response: Response) {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(
      `The notification service returned an unreadable response (HTTP ${response.status}).`,
    );
  }
  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : "Could not update practice-paper notifications.";
    throw new Error(message);
  }
  return body;
}

export async function listPracticePaperNotifications() {
  const response = await fetch("/api/cbt/papers/notifications", {
    cache: "no-store",
  });
  const body = await readJsonResponse(response);
  const parsed = z.array(notificationSchema).safeParse(body);
  if (!parsed.success) {
    throw new Error("The notification service returned invalid notification data.");
  }
  return parsed.data;
}

export async function markPracticePaperNotificationRead(id: string) {
  const response = await fetch("/api/cbt/papers/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  const parsed = z
    .object({ id: z.string().uuid(), readAt: z.iso.datetime() })
    .safeParse(await readJsonResponse(response));
  if (!parsed.success) {
    throw new Error("The notification service returned invalid read status.");
  }
  return parsed.data;
}

export async function markAllPracticePaperNotificationsRead() {
  const response = await fetch("/api/cbt/papers/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markAll: true }),
  });
  const parsed = z
    .object({ markAll: z.literal(true), readAt: z.iso.datetime() })
    .safeParse(await readJsonResponse(response));
  if (!parsed.success) {
    throw new Error("The notification service returned invalid read status.");
  }
  return parsed.data.readAt;
}
