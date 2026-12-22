import type { Chapter, TrackerState } from "@/lib/types";

export const STUDY_TIME_ZONE = "Asia/Kolkata";
export const DAILY_LECTURE_LIMIT = 2;

export class TrackerRuleError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "TrackerRuleError";
  }
}

export function getDateKey(date: Date, timeZone = STUDY_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function getPlanDay(startDate: string, today: string) {
  const toUtcDay = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };

  return Math.floor((toUtcDay(today) - toUtcDay(startDate)) / 86_400_000) + 1;
}

export function isChapterComplete(chapter: Chapter) {
  return (
    chapter.lectures.length > 0 &&
    chapter.lectures.every((lecture) => lecture.completed) &&
    chapter.wrapUp.notesRevised &&
    chapter.wrapUp.pyqsSolved
  );
}

export function getNextIncompleteLectures(tracker: TrackerState) {
  return tracker.chapters
    .filter((chapter) => !isChapterLocked(tracker, chapter.id))
    .flatMap((chapter) =>
      chapter.lectures
        .filter((lecture) => !lecture.completed)
        .map((lecture) => ({ chapter, lecture })),
    )
    .slice(0, DAILY_LECTURE_LIMIT);
}

export function isChapterLocked(tracker: TrackerState, chapterId: string) {
  const chapterIndex = tracker.chapters.findIndex(
    (chapter) => chapter.id === chapterId,
  );

  if (chapterIndex < 0) {
    return true;
  }
  if (chapterIndex === 0) {
    return false;
  }

  return (
    !(
      tracker.unlockedChapterIds.length === 1 &&
      tracker.unlockedChapterIds[0] === chapterId
    ) &&
    !tracker.chapters
      .slice(0, chapterIndex)
      .every((chapter) => isChapterComplete(chapter))
  );
}

export function getFirstIncompletePrerequisite(
  tracker: TrackerState,
  chapterId: string,
) {
  const chapterIndex = tracker.chapters.findIndex(
    (chapter) => chapter.id === chapterId,
  );

  if (chapterIndex <= 0) {
    return undefined;
  }

  return tracker.chapters
    .slice(0, chapterIndex)
    .find((chapter) => !isChapterComplete(chapter));
}

export function countLecturesCompletedOn(
  tracker: TrackerState,
  dateKey: string,
) {
  return tracker.chapters.reduce(
    (total, chapter) =>
      total +
      chapter.lectures.filter((lecture) => lecture.completedOn === dateKey)
        .length,
    0,
  );
}

export function assertChapterIsUnlocked(
  tracker: TrackerState,
  chapterId: string,
) {
  if (isChapterLocked(tracker, chapterId)) {
    const prerequisite = getFirstIncompletePrerequisite(tracker, chapterId);
    throw new TrackerRuleError(
      `${prerequisite?.name ?? "The previous chapter"} must be completed first. Use the chapter unlock confirmation to continue anyway.`,
      423,
    );
  }
}

export function assertLectureCanBeCompleted(
  tracker: TrackerState,
  chapterId: string,
  lectureNumber: number,
  completedOn: string,
  today = getDateKey(new Date()),
) {
  if (completedOn !== today) {
    throw new TrackerRuleError(
      "The study date changed. Refresh the tracker and try again.",
      409,
    );
  }

  assertChapterIsUnlocked(tracker, chapterId);

  const chapter = tracker.chapters.find((item) => item.id === chapterId);
  const lecture = chapter?.lectures.find(
    (item) => item.number === lectureNumber,
  );
  if (!chapter || !lecture) {
    throw new TrackerRuleError("That lecture could not be found.", 404);
  }

  const earlierLectures = chapter.lectures.filter(
    (item) => item.number < lectureNumber,
  );
  if (earlierLectures.some((item) => !item.completed)) {
    throw new TrackerRuleError(
      "Complete the earlier lectures in this chapter first.",
      409,
    );
  }

  if (
    tracker.dailyLectureLimitEnabled !== false &&
    lecture.completedOn !== completedOn &&
    countLecturesCompletedOn(tracker, completedOn) >= DAILY_LECTURE_LIMIT
  ) {
    throw new TrackerRuleError(
      "You’ve reached today’s limit of two lectures. Continue tomorrow.",
      409,
    );
  }
}
