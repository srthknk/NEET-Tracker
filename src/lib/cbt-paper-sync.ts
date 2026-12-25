import { z } from "zod";
import type { PracticeAnswer, PracticeSubject } from "@/lib/types";
import type { PracticePaper } from "@/lib/cbt-storage";

const remotePaperSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  testType: z.enum(["part-test", "custom", "full-syllabus", "chapter-wise"]).optional(),
  durationMinutes: z.number().int(),
  marksPerCorrect: z.number().int(),
  negativeMarksPerWrong: z.number().int(),
  chapterNamesBySubject: z.record(z.string(), z.string()).optional(),
  chapterWiseDetails: z.object({
    subject: z.enum([
      "Physics",
      "Physical Chemistry",
      "Inorganic Chemistry",
      "Organic Chemistry",
      "Botany",
      "Zoology",
    ]),
    chapters: z.array(z.string()).min(1).max(40),
  }).optional(),
  answerKeyVerification: z.object({
    verified: z.literal(true),
    method: z.literal("system"),
    expectedCount: z.number().int(),
    matchedCount: z.number().int(),
    verifiedAt: z.string(),
  }).optional(),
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
      correctAnswer: z.enum(["A", "B", "C", "D"]).nullable(),
      imageSize: z.number().int().positive(),
      imageType: z.enum(["image/png", "image/jpeg", "image/webp"]).optional(),
    }),
  ),
  createdAt: z.string(),
  scheduledAttemptDate: z.iso.date().optional(),
  attemptStartedOn: z.iso.date().optional(),
  remoteImagesAvailable: z.literal(true),
}).superRefine((paper, context) => {
  if (paper.testType !== "chapter-wise") {
    if (paper.chapterWiseDetails) {
      context.addIssue({
        code: "custom",
        message: "Chapter-wise details require a chapter-wise test type.",
      });
    }
    return;
  }
  if (!paper.chapterWiseDetails) {
    context.addIssue({
      code: "custom",
      message: "Chapter-wise paper data must include selected chapters.",
    });
    return;
  }

  const { subject, chapters } = paper.chapterWiseDetails;
  if (chapters.length === 0 || new Set(chapters).size !== chapters.length) {
    context.addIssue({
      code: "custom",
      message: "Chapter-wise paper data contains invalid chapter selections.",
    });
  }
  const requiredSubject = subject.includes("Chemistry")
    ? "Chemistry"
    : subject;
  if (paper.questions.some((question) => question.subject !== requiredSubject)) {
    context.addIssue({
      code: "custom",
      message: "Chapter-wise paper questions must use the selected subject.",
    });
  }
});

export type RemotePracticePaper = Omit<PracticePaper, "questions"> & {
  questions: Array<{
    id: string;
    number: number;
    subject: PracticeSubject;
    image: Blob;
    imageSize: number;
    correctAnswer: PracticeAnswer | null;
    imageType: string;
  }>;
  remoteImagesAvailable: true;
};

export type PracticePaperUploadProgress = {
  percentage: number;
  phase: "compressing" | "uploading" | "finalizing" | "complete";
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
    throw new Error(
      `The practice-paper service returned an unreadable response (HTTP ${response.status}).`,
    );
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
      imageType: question.imageType ?? "image/png",
    })),
  };
}

export async function listRemotePracticePapers() {
  const response = await fetch("/api/cbt/papers", {
    cache: "no-store",
  });
  const body = await readJsonResponse(
    response,
    "Could not load practice papers from the database.",
  );
  const parsed = z.array(remotePaperSchema).safeParse(body);
  if (!parsed.success) {
    throw new Error("The scheduled-paper service returned invalid paper data.");
  }
  return parsed.data.map((paper) => parseRemotePaper(paper));
}

async function compressQuestionImage(image: Blob) {
  if (image.size <= 32 * 1024) {
    return {
      image,
      imageType: image.type || "image/png",
    };
  }
  const bitmap = await createImageBitmap(image);
  const maxDimension = 3000;
  const scale = Math.min(
    1,
    maxDimension / bitmap.width,
    maxDimension / bitmap.height,
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Could not compress the question images for database storage.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const compressed = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not compress a question image."));
        }
      },
      "image/webp",
      0.9,
    );
  });
  const storedImage = compressed.size < image.size ? compressed : image;
  return {
    image: storedImage,
    imageType: storedImage.type || "image/png",
  };
}

export async function syncPracticePaper(
  paper: PracticePaper,
  onProgress?: (progress: PracticePaperUploadProgress) => void,
) {
  const compressedImages: Array<{ image: Blob; imageType: string }> = [];
  const totalSourceBytes = paper.questions.reduce(
    (total, question) => total + question.image.size,
    0,
  );
  let processedSourceBytes = 0;
  onProgress?.({ percentage: 0, phase: "compressing" });
  for (const question of paper.questions) {
    compressedImages.push(await compressQuestionImage(question.image));
    processedSourceBytes += question.image.size;
    onProgress?.({
      percentage: totalSourceBytes > 0
        ? Math.round((processedSourceBytes / totalSourceBytes) * 20)
        : 20,
      phase: "compressing",
    });
  }
  const images = compressedImages.map(({ image }) => image);
  if (images.reduce((total, image) => total + image.size, 0) > 60 * 1024 * 1024) {
    throw new Error(
      "This paper's compressed question images are still over the 60 MB database limit.",
    );
  }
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
    ...(paper.chapterWiseDetails
      ? { chapterWiseDetails: paper.chapterWiseDetails }
      : {}),
    ...(paper.answerKeyVerification
      ? { answerKeyVerification: paper.answerKeyVerification }
      : {}),
    questions: paper.questions.map((question, index) => ({
      id: question.id,
      number: question.number,
      subject: question.subject,
      correctAnswer: question.correctAnswer,
      imageSize: images[index].size,
      imageType: compressedImages[index].imageType,
    })),
    createdAt: paper.createdAt,
    scheduledAttemptDate: paper.scheduledAttemptDate,
    ...(paper.attemptStartedOn
      ? { attemptStartedOn: paper.attemptStartedOn }
      : {}),
  };
  const imageBundle = new Blob(images, { type: "application/octet-stream" });
  onProgress?.({ percentage: 20, phase: "uploading" });
  const initResponse = await fetch("/api/cbt/papers/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata),
  });
  const initBody = await readJsonResponse(
    initResponse,
    "Could not start saving this practice paper.",
  );
  const alreadySaved = remotePaperSchema.safeParse(initBody);
  if (alreadySaved.success) {
    onProgress?.({ percentage: 100, phase: "complete" });
    return parseRemotePaper(alreadySaved.data);
  }
  const upload = z.object({
    uploadId: z.string().uuid(),
    chunkSize: z.number().int().positive(),
    chunkCount: z.number().int().positive(),
  }).safeParse(initBody);
  if (
    !upload.success ||
    upload.data.chunkSize > 3 * 1024 * 1024 ||
    upload.data.chunkCount !== Math.ceil(
      imageBundle.size / upload.data.chunkSize,
    )
  ) {
    throw new Error("The practice-paper service returned invalid upload details.");
  }

  let nextChunkIndex = 0;
  let chunkFailure: Error | undefined;
  let uploadedBytes = 0;
  const uploadChunkWorker = async () => {
    while (!chunkFailure) {
      const index = nextChunkIndex;
      nextChunkIndex += 1;
      if (index >= upload.data.chunkCount) {
        return;
      }
      const start = index * upload.data.chunkSize;
      const chunk = imageBundle.slice(
        start,
        Math.min(start + upload.data.chunkSize, imageBundle.size),
      );
      try {
        const response = await fetch(
          `/api/cbt/papers/upload/${upload.data.uploadId}/chunks/${index}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: chunk,
          },
        );
        const body = await readJsonResponse(
          response,
          `Could not upload question-image chunk ${index + 1}.`,
        );
        const acknowledgement = z.object({
          ok: z.literal(true),
          index: z.number().int(),
          bytes: z.number().int(),
        }).safeParse(body);
        if (
          !acknowledgement.success ||
          acknowledgement.data.index !== index ||
          acknowledgement.data.bytes !== chunk.size
        ) {
          throw new Error("The practice-paper service returned an invalid chunk acknowledgement.");
        }
        uploadedBytes += chunk.size;
        onProgress?.({
          percentage: 20 + Math.floor((uploadedBytes / imageBundle.size) * 70),
          phase: "uploading",
        });
      } catch (error) {
        chunkFailure =
          error instanceof Error
            ? error
            : new Error(`Could not upload question-image chunk ${index + 1}.`);
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(3, upload.data.chunkCount) },
      uploadChunkWorker,
    ),
  );
  if (chunkFailure) {
    throw chunkFailure;
  }

  onProgress?.({ percentage: 90, phase: "finalizing" });
  const completeResponse = await fetch(
    `/api/cbt/papers/upload/${upload.data.uploadId}/complete`,
    { method: "POST" },
  );
  const savedPaper = parseRemotePaper(
    await readJsonResponse(
      completeResponse,
      "Could not finish saving this practice paper.",
    ),
  );
  onProgress?.({ percentage: 100, phase: "complete" });
  return savedPaper;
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
      const image = bundle.slice(
        offset,
        offset + question.imageSize,
        question.imageType ?? "image/png",
      );
      offset += question.imageSize;
      return { ...question, image };
    }),
  };
}
