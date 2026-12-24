import { z } from "zod";
import type { PracticeAnswer, PracticeSubject } from "@/lib/types";
import type { PracticePaper } from "@/lib/cbt-storage";

const remotePaperSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  testType: z.enum(["part-test", "custom", "full-syllabus"]).optional(),
  durationMinutes: z.number().int(),
  marksPerCorrect: z.number().int(),
  negativeMarksPerWrong: z.number().int(),
  chapterNamesBySubject: z.record(z.string(), z.string()).optional(),
  answerKeyVerification: z.object({
    verified: z.literal(true),
    method: z.literal("system"),
    expectedCount: z.number().int(),
    matchedCount: z.number().int(),
    verifiedAt: z.string(),
  }),
  questions: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.number().int(),
      subject: z.enum([
        "Physics",
        "Chemistry",
        "Biology",
        "Botany",
        "Zoology",
        "Other",
      ]),
      correctAnswer: z.enum(["A", "B", "C", "D"]),
      imageSize: z.number().int().positive(),
    }),
  ),
  createdAt: z.string(),
  scheduledAttemptDate: z.iso.date(),
  attemptStartedOn: z.iso.date().optional(),
  remoteImagesAvailable: z.literal(true),
});

export type RemotePracticePaper = Omit<PracticePaper, "questions"> & {
  questions: Array<{
    id: string;
    number: number;
    subject: PracticeSubject;
    image: Blob;
    imageSize: number;
    correctAnswer: PracticeAnswer;
  }>;
  remoteImagesAvailable: true;
};

function getResponseError(body: unknown, fallback: string) {
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return fallback;
}

async function readJsonResponse(response: Response, fallback: string) {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("The scheduled-paper service returned an invalid response.");
  }
  if (!response.ok) {
    throw new Error(getResponseError(body, fallback));
  }
  return body;
}

function parseRemotePaper(value: unknown): RemotePracticePaper {
  const parsed = remotePaperSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("The scheduled-paper service returned invalid paper data.");
  }
  const paper = parsed.data;
  return {
    ...paper,
    remoteImagesAvailable: true,
    questions: paper.questions.map((question) => ({
      ...question,
      image: new Blob(),
    })),
  };
}

export async function listRemoteScheduledPapers() {
  const response = await fetch("/api/cbt/papers", {
    cache: "no-store",
  });
  const body = await readJsonResponse(
    response,
    "Could not load scheduled papers from your other devices.",
  );
  const parsed = z.array(remotePaperSchema).safeParse(body);
  if (!parsed.success) {
    throw new Error("The scheduled-paper service returned invalid paper data.");
  }
  return parsed.data.map((paper) => parseRemotePaper(paper));
}

export async function syncScheduledPracticePaper(paper: PracticePaper) {
  if (!paper.scheduledAttemptDate) {
    throw new Error("Only scheduled practice papers can be synced.");
  }
  const images = paper.questions.map((question) => question.image);
  const metadata = {
    id: paper.id,
    title: paper.title,
    ...(paper.testType ? { testType: paper.testType } : {}),
    durationMinutes: paper.durationMinutes,
    marksPerCorrect: paper.marksPerCorrect,
    negativeMarksPerWrong: paper.negativeMarksPerWrong,
    ...(paper.chapterNamesBySubject
      ? { chapterNamesBySubject: paper.chapterNamesBySubject }
      : {}),
    answerKeyVerification: paper.answerKeyVerification,
    questions: paper.questions.map((question, index) => ({
      id: question.id,
      number: question.number,
      subject: question.subject,
      correctAnswer: question.correctAnswer,
      imageSize: images[index].size,
    })),
    createdAt: paper.createdAt,
    scheduledAttemptDate: paper.scheduledAttemptDate,
    ...(paper.attemptStartedOn
      ? { attemptStartedOn: paper.attemptStartedOn }
      : {}),
  };
  const formData = new FormData();
  formData.set("paper", JSON.stringify(metadata));
  formData.set(
    "images",
    new Blob(images, { type: "application/octet-stream" }),
    `${paper.id}.bin`,
  );
  const response = await fetch("/api/cbt/papers", {
    method: "POST",
    body: formData,
  });
  return parseRemotePaper(
    await readJsonResponse(response, "Could not sync this scheduled paper."),
  );
}

export async function scheduleRemotePracticePaper(
  id: string,
  scheduledAttemptDate: string,
) {
  const response = await fetch(`/api/cbt/papers/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "schedule", scheduledAttemptDate }),
  });
  return parseRemotePaper(
    await readJsonResponse(response, "Could not schedule this paper across devices."),
  );
}

export async function recordRemotePracticePaperAttemptStart(
  id: string,
  attemptStartedOn: string,
) {
  const response = await fetch(`/api/cbt/papers/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "start", attemptStartedOn }),
  });
  return parseRemotePaper(
    await readJsonResponse(response, "Could not save this paper's attempt status."),
  );
}

export async function deleteRemotePracticePaper(id: string) {
  const response = await fetch(`/api/cbt/papers/${id}`, { method: "DELETE" });
  await readJsonResponse(response, "Could not delete the shared practice paper.");
}

export async function loadRemotePaperImages(paper: RemotePracticePaper) {
  const response = await fetch(`/api/cbt/papers/${paper.id}/images`, {
    cache: "no-store",
  });
  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error("Could not load this paper's question images.");
    }
    throw new Error(getResponseError(body, "Could not load this paper's question images."));
  }
  const bundle = await response.blob();
  const expectedSize = paper.questions.reduce(
    (total, question) => total + question.imageSize,
    0,
  );
  if (bundle.size !== expectedSize) {
    throw new Error("The shared paper's question images are incomplete.");
  }
  let offset = 0;
  return {
    ...paper,
    remoteImagesAvailable: false,
    questions: paper.questions.map((question) => {
      const image = bundle.slice(offset, offset + question.imageSize, "image/png");
      offset += question.imageSize;
      return { ...question, image };
    }),
  };
}
