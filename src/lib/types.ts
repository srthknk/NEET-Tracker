import type { ChapterWiseSubject } from "@/lib/cbt-chapters";

export type Lecture = {
  number: number;
  scheduledDay: number;
  completed: boolean;
  completedOn?: string;
};

export type Chapter = {
  id: string;
  number: number;
  name: string;
  dayStart: number;
  dayEnd: number;
  lectures: Lecture[];
  wrapUp: {
    notesRevised: boolean;
    pyqsSolved: boolean;
  };
};

export type BufferDay = {
  day: number;
  completed: boolean;
  task: string;
  chapterName: string;
};

export const SCHEDULE_SUBJECTS = [
  "Physics",
  "Physical Chemistry",
  "Inorganic Chemistry",
  "Organic Chemistry",
  "Botany",
  "Zoology",
] as const;

export type ScheduleSubject = (typeof SCHEDULE_SUBJECTS)[number];

export type ScheduleTask = {
  id: string;
  subject: ScheduleSubject;
  lecture: string;
  date: string;
  time: string;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
};

export type TestSyllabus = {
  physics: string[];
  chemistry: string[];
  biology: string[];
};

export type TestRecord = {
  id: string;
  coachingTest: string;
  testType: "full-syllabus" | "part-test";
  syllabus: TestSyllabus;
  attemptedOn: string;
  timeTakenMinutes: number;
  marks: number;
  createdAt: string;
};

export type PracticeAnswer = "A" | "B" | "C" | "D";
export type CbtTestType =
  | "part-test"
  | "custom"
  | "full-syllabus"
  | "chapter-wise";
export type PracticeSubject =
  | "Physics"
  | "Chemistry"
  | "Biology"
  | "Botany"
  | "Zoology"
  | "Other";

export type CbtQuestionResult = {
  questionId: string;
  questionNumber: number;
  subject: PracticeSubject;
  selectedAnswer: PracticeAnswer | null;
  correctAnswer: PracticeAnswer;
  timeSpentSeconds: number;
  markedForReview: boolean;
};

export type CbtAttempt = {
  id: string;
  paperId: string;
  paperName: string;
  testType?: CbtTestType;
  chapterNamesBySubject?: Partial<Record<PracticeSubject, string>>;
  chapterWiseDetails?: {
    subject: ChapterWiseSubject;
    chapters: string[];
  };
  attemptedOn: string;
  timeLimitSeconds: number;
  timeTakenSeconds: number;
  marksPerCorrect: number;
  negativeMarksPerWrong: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  negativeMarks: number;
  score: number;
  questionResults: CbtQuestionResult[];
  createdAt: string;
};

export type TrackerState = {
  _id: string;
  startDate: string;
  chapters: Chapter[];
  bufferDays: BufferDay[];
  scheduleTasks: ScheduleTask[];
  testRecords: TestRecord[];
  cbtAttempts: CbtAttempt[];
  dailyLectureLimitEnabled?: boolean;
  unlockedChapterIds: string[];
  revision: number;
  updatedAt: string;
};

export type TrackerAction =
  | {
      type: "toggle-lecture";
      chapterId: string;
      lectureNumber: number;
      completed: boolean;
      completedOn: string;
    }
  | {
      type: "unlock-chapter";
      chapterId: string;
      acknowledged: true;
    }
  | {
      type: "edit-chapter";
      chapterId: string;
      name: string;
      lectureCount: number;
    }
  | {
      type: "toggle-wrap-up";
      chapterId: string;
      field: "notesRevised" | "pyqsSolved";
      completed: boolean;
    }
  | {
      type: "update-buffer";
      day: number;
      completed: boolean;
      task: string;
      chapterName: string;
    }
  | {
      type: "update-start-date";
      startDate: string;
    }
  | {
      type: "set-daily-lecture-limit";
      enabled: boolean;
    }
  | {
      type: "add-schedule-task";
      subject: ScheduleSubject;
      lecture: string;
      date: string;
      time: string;
    }
  | {
      type: "set-schedule-task-completed";
      taskId: string;
      completed: boolean;
    }
  | {
      type: "add-test-record";
      coachingTest: string;
      testType: TestRecord["testType"];
      syllabus: TestSyllabus;
      attemptedOn: string;
      timeTakenMinutes: number;
      marks: number;
    }
  | {
      type: "save-cbt-attempt";
      id: string;
      paperId: string;
      paperName: string;
      testType?: CbtTestType;
      chapterNamesBySubject?: Partial<Record<PracticeSubject, string>>;
      chapterWiseDetails?: {
        subject: ChapterWiseSubject;
        chapters: string[];
      };
      attemptedOn: string;
      timeLimitSeconds: number;
      timeTakenSeconds: number;
      marksPerCorrect: number;
      negativeMarksPerWrong: number;
      questionResults: CbtQuestionResult[];
    };
