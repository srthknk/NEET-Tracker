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
  imageSize?: number;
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
      reject(request.error ?? new Error("Could not open the practice library."));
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
  return (
    paper.scheduledAttemptDate !== undefined &&
    paper.scheduledAttemptDate < today &&
    paper.attemptStartedOn !== paper.scheduledAttemptDate
  );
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

async function updatePracticePaper(
  id: string,
  update: (paper: PracticePaper) => PracticePaper,
) {
  const database = await openDatabase();
  return new Promise<PracticePaper>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    let updatedPaper: PracticePaper | null = null;
    let updateError: Error | null = null;
    const request = store.get(id);

    request.onsuccess = () => {
      try {
        const paper = request.result as PracticePaper | undefined;
        if (!paper) {
          throw new Error("This practice paper is no longer in the library.");
        }
        updatedPaper = update(paper);
        store.put(updatedPaper);
      } catch (error) {
        updateError =
          error instanceof Error
            ? error
            : new Error("Could not update this practice paper.");
        transaction.abort();
      }
    };
    request.onerror = () => {
      updateError =
        request.error ?? new Error("Could not load this practice paper.");
    };
    transaction.oncomplete = () => {
      database.close();
      if (updatedPaper) {
        resolve(updatedPaper);
      } else {
        reject(new Error("Could not update this practice paper."));
      }
    };
    transaction.onerror = () => {
      database.close();
      reject(updateError ?? transaction.error ?? new Error("Could not update this practice paper."));
    };
    transaction.onabort = () => {
      database.close();
      reject(updateError ?? transaction.error ?? new Error("Updating this practice paper was interrupted."));
    };
  });
}

export async function schedulePracticePaper(
  id: string,
  scheduledAttemptDate: string,
  today: string,
) {
  if (
    !isValidPracticeDateKey(scheduledAttemptDate) ||
    !isValidPracticeDateKey(today) ||
    scheduledAttemptDate < today
  ) {
    throw new Error("Choose today or a future date for this practice paper.");
  }
  return updatePracticePaper(id, (paper) => {
    if (paper.scheduledAttemptDate) {
      throw new Error("The attempt date for this paper cannot be changed.");
    }
    if (paper.attemptStartedOn) {
      throw new Error("A paper that has already been attempted cannot be scheduled.");
    }
    return { ...paper, scheduledAttemptDate };
  });
}

export async function recordPracticePaperAttemptStart(
  id: string,
  attemptStartedOn: string,
) {
  if (!isValidPracticeDateKey(attemptStartedOn)) {
    throw new Error("Could not record an invalid attempt date.");
  }
  return updatePracticePaper(id, (paper) => {
    if (paper.attemptStartedOn) {
      return paper;
    }
    if (
      paper.scheduledAttemptDate &&
      paper.scheduledAttemptDate !== attemptStartedOn
    ) {
      throw new Error("This paper can only be attempted on its scheduled date.");
    }
    return { ...paper, attemptStartedOn };
  });
}

export async function deleteExpiredPracticePapers(today: string) {
  if (!isValidPracticeDateKey(today)) {
    throw new Error("Could not check practice-paper dates.");
  }
  const database = await openDatabase();
  return new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const deletedIds: string[] = [];
    const request = store.getAll();
    request.onsuccess = () => {
      for (const paper of request.result as PracticePaper[]) {
        if (isPracticePaperExpired(paper, today)) {
          store.delete(paper.id);
          deletedIds.push(paper.id);
        }
      }
    };
    request.onerror = () => {
      database.close();
      reject(request.error ?? new Error("Could not check scheduled practice papers."));
    };
    transaction.oncomplete = () => {
      database.close();
      resolve(deletedIds);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Could not expire missed practice papers."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Removing missed practice papers was interrupted."));
    };
  });
}

export async function savePracticePaper(paper: PracticePaper) {
  if (
    paper.scheduledAttemptDate &&
    !isValidPracticeDateKey(paper.scheduledAttemptDate)
  ) {
    throw new Error("Choose a valid attempt date for this practice paper.");
  }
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
