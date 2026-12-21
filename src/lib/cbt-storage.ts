import type {
  CbtTestType,
  PracticeAnswer,
  PracticeSubject,
} from "@/lib/types";

export type PracticeQuestion = {
  id: string;
  number: number;
  subject: PracticeSubject;
  image: Blob;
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
  answerKeyVerification?: PracticePaperAnswerVerification;
  questions: PracticeQuestion[];
  createdAt: string;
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
      reject(request.error ?? new Error("Could not open the practice library."));
  });
}

export async function listPracticePapers() {
  const database = await openDatabase();
  return new Promise<PracticePaper[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as PracticePaper[]);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not load saved practice papers."));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

export async function savePracticePaper(paper: PracticePaper) {
  const database = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(paper);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not save this practice paper."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Saving this practice paper was interrupted."));
    };
  });
}

export async function deletePracticePaper(id: string) {
  const database = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not remove this practice paper."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Removing this practice paper was interrupted."));
    };
  });
}
