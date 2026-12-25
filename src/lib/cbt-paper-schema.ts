import { z } from "zod";
import { isAttemptDateWithinScheduledWindow } from "./cbt-paper-scheduling";
import {
  chapterWiseChapterList,
  chapterWiseSubjects,
  getChapterWisePracticeSubject,
} from "./cbt-chapters";

const subjectSchema = z.enum([
  "Physics",
  "Chemistry",
  "Biology",
  "Botany",
  "Zoology",
  "Other",
]);

export const chapterWiseDetailsSchema = z.object({
  subject: z.enum(chapterWiseSubjects),
  chapters: z.array(z.string().min(1).max(100)).min(1).max(40),
});

export const practicePaperSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  testType: z.enum(["part-test", "custom", "full-syllabus", "chapter-wise"]).optional(),
  durationMinutes: z.number().int().min(1).max(180),
  marksPerCorrect: z.number().int().min(0).max(10),
  negativeMarksPerWrong: z.number().int().min(0).max(10),
  chapterNamesBySubject: z.record(z.string(), z.string().max(180)).optional(),
  chapterWiseDetails: chapterWiseDetailsSchema.optional(),
  answerKeyVerification: z.object({
    verified: z.literal(true),
    method: z.literal("system"),
    expectedCount: z.number().int().min(1).max(300),
    matchedCount: z.number().int().min(1).max(300),
    verifiedAt: z.iso.datetime(),
  }).optional(),
  questions: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.number().int().min(1).max(300),
      subject: subjectSchema,
      correctAnswer: z.enum(["A", "B", "C", "D"]).nullable(),
      imageSize: z.number().int().positive().max(60 * 1024 * 1024),
      imageType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    }),
  ).min(1).max(300),
  createdAt: z.iso.datetime(),
  scheduledAttemptDate: z.iso.date().optional(),
  attemptStartedOn: z.iso.date().optional(),
}).superRefine((paper, context) => {
  if (paper.testType === "chapter-wise") {
    const details = paper.chapterWiseDetails;
    if (!details) {
      context.addIssue({
        code: "custom",
        message: "Chapter-wise papers must include a subject and selected chapters.",
        path: ["chapterWiseDetails"],
      });
    } else {
      const availableChapters = Object.values(
        chapterWiseChapterList[details.subject],
      ).flat();
      if (new Set(details.chapters).size !== details.chapters.length) {
        context.addIssue({
          code: "custom",
          message: "Selected chapters must be unique.",
          path: ["chapterWiseDetails", "chapters"],
        });
      }
      if (details.chapters.some((chapter) => !availableChapters.includes(chapter))) {
        context.addIssue({
          code: "custom",
          message: "One or more selected chapters are not in the chapter list.",
          path: ["chapterWiseDetails", "chapters"],
        });
      }
      const requiredSubject = getChapterWisePracticeSubject(details.subject);
      if (paper.questions.some((question) => question.subject !== requiredSubject)) {
        context.addIssue({
          code: "custom",
          message: "Every question in a chapter-wise paper must belong to its selected subject.",
          path: ["questions"],
        });
      }
    }
  } else if (paper.chapterWiseDetails) {
    context.addIssue({
      code: "custom",
      message: "Chapter-wise details can only be used with a chapter-wise paper.",
      path: ["chapterWiseDetails"],
    });
  }

  if (
    paper.attemptStartedOn &&
    paper.scheduledAttemptDate &&
    !isAttemptDateWithinScheduledWindow(
      paper.scheduledAttemptDate,
      paper.attemptStartedOn,
    )
  ) {
    context.addIssue({
      code: "custom",
      message: "The recorded attempt date must be on the scheduled date or the following day.",
      path: ["attemptStartedOn"],
    });
  }
});

export type PracticePaperUploadData = z.infer<typeof practicePaperSchema>;

export const PRACTICE_PAPER_UPLOAD_CHUNK_SIZE = 2 * 1024 * 1024;
export const PRACTICE_PAPER_MAX_IMAGE_SIZE = 60 * 1024 * 1024;
