import type {
  CbtTestType,
  PracticeAnswer,
  PracticeSubject,
} from "@/lib/types";
import type { ChapterWiseSubject } from "@/lib/cbt-chapters";

export type PracticeQuestion = {
  id: string;
  number: number;
  subject: PracticeSubject;
  image: Blob;
  imageSize?: number;
  imageType?: string;
  correctAnswer: PracticeAnswer | null;
};

export type PracticePaperAnswerVerification = {
  verified: true;
  method: "system";
  expectedCount: number;
  matchedCount: number;
  verifiedAt: string;
};

export type PracticeTestType = CbtTestType;

export type PracticePaper = {
  id: string;
  title: string;
  testType?: PracticeTestType;
  durationMinutes: number;
  marksPerCorrect: number;
  negativeMarksPerWrong: number;
  chapterNamesBySubject?: Partial<Record<PracticeSubject, string>>;
  chapterWiseDetails?: {
    subject: ChapterWiseSubject;
    chapters: string[];
  };
  answerKeyVerification?: PracticePaperAnswerVerification;
  questions: PracticeQuestion[];
  createdAt: string;
  scheduledAttemptDate?: string;
  attemptStartedOn?: string;
  remoteImagesAvailable?: boolean;
};

const DATABASE_NAME = "neet-tracker-cbt";
const STORE_NAME = "papers";
const DATABASE_VERSION = 1;

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open the legacy practice library."));
  });
}

export function isValidPracticeDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isPracticePaperExpired(paper: PracticePaper, today: string) {
  const [year, month, day] = today.split("-").map(Number);
  const expiredBeforeDate = new Date(
    Date.UTC(year, month - 1, day - 1),
  ).toISOString().slice(0, 10);
  return (
    paper.scheduledAttemptDate !== undefined &&
    paper.scheduledAttemptDate < expiredBeforeDate &&
    !paper.attemptStartedOn
  );
}

export async function listLegacyPracticePapers() {
  const database = await openDatabase();
  return new Promise<PracticePaper[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as PracticePaper[]);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not load legacy practice papers."));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

export async function clearLegacyPracticePapers() {
  const database = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).clear();
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not remove migrated local practice papers."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Removing migrated local papers was interrupted."));
    };
  });
}
