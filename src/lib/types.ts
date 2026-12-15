export type Lecture = {
  number: number;
  scheduledDay: number;
  completed: boolean;
  completedOn?: string;
};

export type PushSubscriptionData = {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    auth: string;
    p256dh: string;
  };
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

export type TrackerState = {
  _id: string;
  startDate: string;
  chapters: Chapter[];
  bufferDays: BufferDay[];
  unlockedChapterIds: string[];
  notificationsEnabled: boolean;
  pushSubscription: PushSubscriptionData | null;
  lastReminderAt?: string;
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
      type: "configure-notifications";
      enabled: true;
      subscription: PushSubscriptionData;
    }
  | {
      type: "configure-notifications";
      enabled: false;
    };
