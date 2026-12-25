import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { getTracker, updateTracker } from "@/lib/tracker-store";
import { TrackerRuleError } from "@/lib/discipline";
import { SCHEDULE_SUBJECTS } from "@/lib/types";
import { chapterWiseDetailsSchema } from "@/lib/cbt-paper-schema";
import { getChapterWisePracticeSubject } from "@/lib/cbt-chapters";

const testSyllabusSchema = z.object({
  physics: z.array(z.string().trim().min(1).max(100)).max(60),
  chemistry: z.array(z.string().trim().min(1).max(100)).max(60),
  biology: z.array(z.string().trim().min(1).max(100)).max(60),
});

const addTestRecordSchema = z
  .object({
    type: z.literal("add-test-record"),
    coachingTest: z.string().trim().min(1).max(120),
    testType: z.enum(["full-syllabus", "part-test"]),
    syllabus: testSyllabusSchema,
    attemptedOn: z.iso.date(),
    timeTakenMinutes: z.number().int().min(1).max(180),
    marks: z.number().int().min(0).max(720),
  })
  .superRefine((action, context) => {
    if (
      action.testType === "part-test" &&
      !Object.values(action.syllabus).some((chapters) => chapters.length > 0)
    ) {
      context.addIssue({
        code: "custom",
        message: "Add at least one chapter for a part test.",
        path: ["syllabus"],
      });
    }
  });

const answerOptionSchema = z.enum(["A", "B", "C", "D"]);
const cbtQuestionResultSchema = z.object({
  questionId: z.string().uuid(),
  questionNumber: z.number().int().min(1).max(300),
  subject: z.enum([
    "Physics",
    "Chemistry",
    "Biology",
    "Botany",
    "Zoology",
    "Other",
  ]),
  selectedAnswer: answerOptionSchema.nullable(),
  correctAnswer: answerOptionSchema,
  timeSpentSeconds: z.number().int().min(0).max(10_800),
  markedForReview: z.boolean(),
});
const cbtChapterNamesSchema = z
  .object({
    Physics: z.string().trim().max(180).optional(),
    Chemistry: z.string().trim().max(180).optional(),
    Biology: z.string().trim().max(180).optional(),
    Botany: z.string().trim().max(180).optional(),
    Zoology: z.string().trim().max(180).optional(),
    Other: z.string().trim().max(180).optional(),
  })
  .partial();

const actionSchema = z.union([
  z.object({
    type: z.literal("toggle-lecture"),
    chapterId: z.string().min(1),
    lectureNumber: z.number().int().positive(),
    completed: z.boolean(),
    completedOn: z.iso.date(),
  }),
  z.object({
    type: z.literal("unlock-chapter"),
    chapterId: z.string().min(1),
    acknowledged: z.literal(true),
  }),
  z.object({
    type: z.literal("edit-chapter"),
    chapterId: z.string().min(1),
    name: z.string().trim().min(1).max(100),
    lectureCount: z.number().int().min(1).max(100),
  }),
  z.object({
    type: z.literal("toggle-wrap-up"),
    chapterId: z.string().min(1),
    field: z.enum(["notesRevised", "pyqsSolved"]),
    completed: z.boolean(),
  }),
  z.object({
    type: z.literal("update-buffer"),
    day: z.number().int().min(1).max(7),
    completed: z.boolean(),
    task: z.string().max(200),
    chapterName: z.string().max(100),
  }),
  z.object({
    type: z.literal("update-start-date"),
    startDate: z.iso.date(),
  }),
  z.object({
    type: z.literal("set-daily-lecture-limit"),
    enabled: z.boolean(),
  }),
  z.object({
    type: z.literal("add-schedule-task"),
    subject: z.enum(SCHEDULE_SUBJECTS),
    lecture: z.string().trim().min(1).max(160),
    date: z.iso.date(),
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  }),
  z.object({
    type: z.literal("set-schedule-task-completed"),
    taskId: z.string().uuid(),
    completed: z.boolean(),
  }),
  addTestRecordSchema,
  z.object({
    type: z.literal("save-cbt-attempt"),
    id: z.string().uuid(),
    paperId: z.string().uuid(),
    paperName: z.string().trim().min(1).max(120),
    testType: z.enum(["part-test", "custom", "full-syllabus", "chapter-wise"]).optional(),
    chapterNamesBySubject: cbtChapterNamesSchema.optional(),
    chapterWiseDetails: chapterWiseDetailsSchema.optional(),
    attemptedOn: z.iso.date(),
    timeLimitSeconds: z.number().int().min(60).max(10_800),
    timeTakenSeconds: z.number().int().min(0).max(10_800),
    marksPerCorrect: z.number().int().min(0).max(10),
    negativeMarksPerWrong: z.number().int().min(0).max(10),
    questionResults: z.array(cbtQuestionResultSchema).min(1).max(300),
  }).superRefine((action, context) => {
    if (action.testType !== "chapter-wise") {
      if (action.chapterWiseDetails) {
        context.addIssue({
          code: "custom",
          message: "Chapter-wise details require a chapter-wise test type.",
          path: ["chapterWiseDetails"],
        });
      }
      return;
    }

    if (!action.chapterWiseDetails) {
      context.addIssue({
        code: "custom",
        message: "Chapter-wise test results must include the selected subject and chapters.",
        path: ["chapterWiseDetails"],
      });
      return;
    }
    const expectedSubject = getChapterWisePracticeSubject(
      action.chapterWiseDetails.subject,
    );
    if (
      action.questionResults.some(
        (question) => question.subject !== expectedSubject,
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Chapter-wise test results must contain questions from only the selected subject.",
        path: ["questionResults"],
      });
    }
  }),
]);

async function isAuthorized() {
  const session = await getSession();
  return session.isLoggedIn === true;
}

export async function GET() {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to view your tracker." }, { status: 401 });
  }

  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI in your environment to connect the tracker." },
      { status: 503 },
    );
  }

  const tracker = await getTracker();
  return NextResponse.json(tracker);
}

export async function PATCH(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Sign in to update your tracker." }, { status: 401 });
  }

  if (!process.env.MONGODB_URI) {
    return NextResponse.json(
      { error: "Set MONGODB_URI in your environment to connect the tracker." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "The tracker update was not valid." },
      { status: 400 },
    );
  }

  try {
    const tracker = await updateTracker(parsed.data);
    return NextResponse.json(tracker);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof TrackerRuleError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}
