import type { Collection, UpdateOptions } from "mongodb";
import { randomUUID } from "node:crypto";
import { getDatabase } from "@/lib/mongodb";
import {
  assertChapterIsUnlocked,
  assertLectureCanBeCompleted,
  TrackerRuleError,
} from "@/lib/discipline";
import { createSeedTracker } from "@/lib/seed";
import type { TrackerAction, TrackerState } from "@/lib/types";

const COLLECTION_NAME = "trackers";
const TRACKER_ID = "neet-physics-2027";

export async function getTracker(): Promise<TrackerState> {
  const collection = (await getDatabase()).collection<TrackerState>(
    COLLECTION_NAME,
  );
  const seed = createSeedTracker();

  await collection.updateOne(
    { _id: TRACKER_ID },
    { $setOnInsert: seed },
    { upsert: true },
  );

  let tracker = await collection.findOne({ _id: TRACKER_ID });

  if (!tracker) {
    throw new Error("Tracker was not available after initialization.");
  }

  if (typeof tracker.revision !== "number") {
    await collection.updateOne(
      { _id: TRACKER_ID, revision: { $exists: false } },
      { $set: { revision: 0 } },
    );
    tracker = await collection.findOne({ _id: TRACKER_ID });
    if (!tracker) {
      throw new Error("Tracker was not available after schema normalization.");
    }
  }

  if (
    "notificationsEnabled" in tracker ||
    "pushSubscription" in tracker ||
    "lastReminderAt" in tracker ||
    "lastReminderOn" in tracker
  ) {
    await collection.updateOne(
      { _id: TRACKER_ID },
      {
        $unset: {
          notificationsEnabled: "",
          pushSubscription: "",
          lastReminderAt: "",
          lastReminderOn: "",
        },
      },
    );
    tracker = await collection.findOne({ _id: TRACKER_ID });
    if (!tracker) {
      throw new Error("Tracker was not available after removing old reminder data.");
    }
  }

  return {
    ...tracker,
    scheduleTasks: tracker.scheduleTasks ?? [],
    testRecords: tracker.testRecords ?? [],
    cbtAttempts: tracker.cbtAttempts ?? [],
    dailyLectureLimitEnabled: tracker.dailyLectureLimitEnabled !== false,
    chapters: tracker.chapters.map((chapter) => ({
      ...chapter,
      lectures: chapter.lectures.map((lecture) => ({
        ...lecture,
        completedOn: lecture.completedOn ?? undefined,
      })),
    })),
    unlockedChapterIds:
      Array.isArray(tracker.unlockedChapterIds) &&
      tracker.unlockedChapterIds.length === 1
        ? tracker.unlockedChapterIds
        : [],
    revision: tracker.revision,
  };
}

async function updateIfCurrent(
  collection: Collection<TrackerState>,
  revision: number,
  update: Record<string, unknown>,
  options?: UpdateOptions,
) {
  const result = await collection.updateOne(
    { _id: TRACKER_ID, revision },
    { ...update, $inc: { revision: 1 } },
    options,
  );
  if (result.matchedCount === 0) {
    throw new TrackerRuleError(
      "The tracker changed on another device. Refresh and try again.",
      409,
    );
  }
}

function resizeChapterLectures(
  existing: TrackerState["chapters"][number],
  lectureCount: number,
) {
  const lectures = existing.lectures.slice(0, lectureCount);
  const missingCount = lectureCount - lectures.length;

  if (missingCount > 0) {
    const dayCount = existing.dayEnd - existing.dayStart + 1;
    const maxLectures = dayCount * 2;

    if (lectureCount > maxLectures) {
      throw new RangeError(
        `This chapter can have at most ${maxLectures} lectures within its current day range.`,
      );
    }

    const scheduledCounts = new Map<number, number>();
    for (const lecture of lectures) {
      scheduledCounts.set(
        lecture.scheduledDay,
        (scheduledCounts.get(lecture.scheduledDay) ?? 0) + 1,
      );
    }

    for (let index = lectures.length; index < lectureCount; index += 1) {
      const scheduledDay = Array.from(
        { length: dayCount },
        (_, dayIndex) => existing.dayStart + dayIndex,
      ).find((day) => (scheduledCounts.get(day) ?? 0) < 2);

      if (scheduledDay === undefined) {
        throw new RangeError(
          "No lecture slots remain in this chapter’s day range.",
        );
      }

      lectures.push({
        number: index + 1,
        scheduledDay,
        completed: false,
      });
      scheduledCounts.set(
        scheduledDay,
        (scheduledCounts.get(scheduledDay) ?? 0) + 1,
      );
    }
  }

  return lectures.map((lecture, index) => ({
    ...lecture,
    number: index + 1,
  }));
}

export async function updateTracker(
  action: TrackerAction,
): Promise<TrackerState> {
  const database = await getDatabase();
  const collection = database.collection<TrackerState>(COLLECTION_NAME);
  const updatedAt = new Date().toISOString();
  let update: Record<string, unknown>;

  switch (action.type) {
    case "toggle-lecture": {
      const tracker = await getTracker();
      const chapter = tracker.chapters.find(
        (item) => item.id === action.chapterId,
      );
      const lecture = chapter?.lectures.find(
        (item) => item.number === action.lectureNumber,
      );
      if (!chapter || !lecture) {
        throw new TrackerRuleError("That lecture could not be found.", 404);
      }

      if (action.completed) {
        assertLectureCanBeCompleted(
          tracker,
          action.chapterId,
          action.lectureNumber,
          action.completedOn,
        );
        update = {
          $set: {
            "chapters.$[chapter].lectures.$[lecture].completed": true,
            "chapters.$[chapter].lectures.$[lecture].completedOn":
              action.completedOn,
            updatedAt,
          },
        };
      } else {
        update = {
          $set: {
            "chapters.$[chapter].lectures.$[lecture].completed": false,
            updatedAt,
          },
          $unset: {
            "chapters.$[chapter].lectures.$[lecture].completedOn": "",
          },
        };
      }

      await updateIfCurrent(
        collection,
        tracker.revision,
        update,
        {
          arrayFilters: [
            { "chapter.id": action.chapterId },
            { "lecture.number": action.lectureNumber },
          ],
        },
      );
      break;
    }

    case "unlock-chapter": {
      const tracker = await getTracker();
      if (!tracker.chapters.some((chapter) => chapter.id === action.chapterId)) {
        throw new TrackerRuleError("Chapter not found.", 404);
      }
      await updateIfCurrent(
        collection,
        tracker.revision,
        {
          $set: {
            unlockedChapterIds: [action.chapterId],
            updatedAt,
          },
        },
      );
      break;
    }

    case "edit-chapter": {
      const tracker = await getTracker();
      const chapter = tracker.chapters.find(
        (item) => item.id === action.chapterId,
      );
      if (!chapter) {
        throw new TrackerRuleError("Chapter not found.", 404);
      }
      assertChapterIsUnlocked(tracker, action.chapterId);

      const lectures = resizeChapterLectures(chapter, action.lectureCount);
      update = {
        $set: {
          "chapters.$[chapter].name": action.name,
          "chapters.$[chapter].lectures": lectures,
          updatedAt,
        },
      };
      await updateIfCurrent(
        collection,
        tracker.revision,
        update,
        { arrayFilters: [{ "chapter.id": action.chapterId }] },
      );
      break;
    }

    case "toggle-wrap-up": {
      const tracker = await getTracker();
      assertChapterIsUnlocked(tracker, action.chapterId);
      update = {
        $set: {
          [`chapters.$[chapter].wrapUp.${action.field}`]: action.completed,
          updatedAt,
        },
      };
      await updateIfCurrent(
        collection,
        tracker.revision,
        update,
        { arrayFilters: [{ "chapter.id": action.chapterId }] },
      );
      break;
    }

    case "update-buffer":
      update = {
        $set: {
          "bufferDays.$[buffer].completed": action.completed,
          "bufferDays.$[buffer].task": action.task,
          "bufferDays.$[buffer].chapterName": action.chapterName,
          updatedAt,
        },
        $inc: { revision: 1 },
      };
      await collection.updateOne(
        { _id: TRACKER_ID },
        update,
        { arrayFilters: [{ "buffer.day": action.day }] },
      );
      break;

    case "update-start-date":
      await collection.updateOne(
        { _id: TRACKER_ID },
        {
          $set: { startDate: action.startDate, updatedAt },
          $inc: { revision: 1 },
        },
      );
      break;

    case "set-daily-lecture-limit": {
      const tracker = await getTracker();
      await updateIfCurrent(collection, tracker.revision, {
        $set: {
          dailyLectureLimitEnabled: action.enabled,
          updatedAt,
        },
      });
      break;
    }

    case "add-schedule-task": {
      const tracker = await getTracker();
      await updateIfCurrent(collection, tracker.revision, {
        $push: {
          scheduleTasks: {
            id: randomUUID(),
            subject: action.subject,
            lecture: action.lecture,
            date: action.date,
            time: action.time,
            completed: false,
            createdAt: updatedAt,
          },
        },
        $set: { updatedAt },
      });
      break;
    }

    case "set-schedule-task-completed": {
      const tracker = await getTracker();
      const task = tracker.scheduleTasks.find(
        (item) => item.id === action.taskId,
      );
      if (!task) {
        throw new TrackerRuleError("That schedule task could not be found.", 404);
      }

      const update = action.completed
        ? {
            $set: {
              "scheduleTasks.$[task].completed": true,
              "scheduleTasks.$[task].completedAt": updatedAt,
              updatedAt,
            },
          }
        : {
            $set: {
              "scheduleTasks.$[task].completed": false,
              updatedAt,
            },
            $unset: {
              "scheduleTasks.$[task].completedAt": "",
            },
          };

      await updateIfCurrent(collection, tracker.revision, update, {
        arrayFilters: [{ "task.id": action.taskId }],
      });
      break;
    }

    case "add-test-record": {
      const tracker = await getTracker();
      await updateIfCurrent(collection, tracker.revision, {
        $push: {
          testRecords: {
            id: randomUUID(),
            coachingTest: action.coachingTest,
            testType: action.testType,
            syllabus: action.syllabus,
            attemptedOn: action.attemptedOn,
            timeTakenMinutes: action.timeTakenMinutes,
            marks: action.marks,
            createdAt: updatedAt,
          },
        },
        $set: { updatedAt },
      });
      break;
    }

    case "save-cbt-attempt": {
      const tracker = await getTracker();
      const existing = tracker.cbtAttempts.find((item) => item.id === action.id);
      if (existing) {
        return tracker;
      }

      const correctCount = action.questionResults.filter(
        (question) => question.selectedAnswer === question.correctAnswer,
      ).length;
      const incorrectCount = action.questionResults.filter(
        (question) =>
          question.selectedAnswer !== null &&
          question.selectedAnswer !== question.correctAnswer,
      ).length;
      const skippedCount =
        action.questionResults.length - correctCount - incorrectCount;
      const negativeMarks =
        incorrectCount * action.negativeMarksPerWrong;

      await updateIfCurrent(collection, tracker.revision, {
        $push: {
          cbtAttempts: {
            id: action.id,
            paperId: action.paperId,
            paperName: action.paperName,
            ...(action.testType ? { testType: action.testType } : {}),
            ...(action.chapterNamesBySubject
              ? { chapterNamesBySubject: action.chapterNamesBySubject }
              : {}),
            ...(action.chapterWiseDetails
              ? { chapterWiseDetails: action.chapterWiseDetails }
              : {}),
            attemptedOn: action.attemptedOn,
            timeLimitSeconds: action.timeLimitSeconds,
            timeTakenSeconds: action.timeTakenSeconds,
            marksPerCorrect: action.marksPerCorrect,
            negativeMarksPerWrong: action.negativeMarksPerWrong,
            correctCount,
            incorrectCount,
            skippedCount,
            negativeMarks,
            score:
              correctCount * action.marksPerCorrect - negativeMarks,
            questionResults: action.questionResults,
            createdAt: updatedAt,
          },
        },
        $set: { updatedAt },
      });
      break;
    }

  }

  return getTracker();
}
