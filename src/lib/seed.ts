import type { BufferDay, Chapter, TrackerState } from "@/lib/types";

type ChapterPlan = {
  name: string;
  dayStart: number;
  dayEnd: number;
  dailyLectureCounts: number[];
};

const chapterPlans: ChapterPlan[] = [
  {
    name: "Electric Potential and Dipole",
    dayStart: 1,
    dayEnd: 7,
    dailyLectureCounts: [2, 2, 2, 2, 2, 2, 2],
  },
  {
    name: "Current Electricity",
    dayStart: 8,
    dayEnd: 15,
    dailyLectureCounts: [2, 2, 2, 2, 2, 2, 2, 1],
  },
  {
    name: "Capacitance",
    dayStart: 15,
    dayEnd: 21,
    dailyLectureCounts: [1, 2, 2, 2, 2, 2, 1],
  },
  {
    name: "Moving Charges and Magnetism",
    dayStart: 21,
    dayEnd: 28,
    dailyLectureCounts: [1, 2, 2, 2, 2, 2, 2, 1],
  },
  {
    name: "Electromagnetic Induction",
    dayStart: 28,
    dayEnd: 34,
    dailyLectureCounts: [1, 2, 2, 2, 2, 2, 1],
  },
  {
    name: "Magnetism and Matter",
    dayStart: 34,
    dayEnd: 35,
    dailyLectureCounts: [1, 1],
  },
  {
    name: "Alternating Current",
    dayStart: 35,
    dayEnd: 38,
    dailyLectureCounts: [1, 2, 2, 2],
  },
  {
    name: "Ray Optics",
    dayStart: 39,
    dayEnd: 49,
    dailyLectureCounts: Array.from({ length: 11 }, () => 2),
  },
  {
    name: "Wave Optics",
    dayStart: 50,
    dayEnd: 53,
    dailyLectureCounts: [2, 2, 2, 2],
  },
  {
    name: "Dual Nature of Radiation and Matter",
    dayStart: 54,
    dayEnd: 55,
    dailyLectureCounts: [2, 2],
  },
  {
    name: "Nuclei + Atoms + Semiconductor",
    dayStart: 56,
    dayEnd: 60,
    dailyLectureCounts: [2, 2, 2, 2, 2],
  },
];

function createChapter(plan: ChapterPlan, index: number): Chapter {
  let lectureNumber = 0;
  const lectures = plan.dailyLectureCounts.flatMap((count, dayIndex) =>
    Array.from({ length: count }, () => ({
      number: ++lectureNumber,
      scheduledDay: plan.dayStart + dayIndex,
      completed: false,
    })),
  );

  return {
    id: `chapter-${String(index + 1).padStart(2, "0")}`,
    number: index + 1,
    name: plan.name,
    dayStart: plan.dayStart,
    dayEnd: plan.dayEnd,
    lectures,
    wrapUp: {
      notesRevised: false,
      pyqsSolved: false,
    },
  };
}

export function createSeedTracker(): TrackerState {
  const chapters = chapterPlans.map(createChapter);
  const bufferDays: BufferDay[] = Array.from({ length: 7 }, (_, index) => ({
    day: index + 1,
    completed: false,
    task: "",
    chapterName: "",
  }));

  return {
    _id: "neet-physics-2027",
    startDate: "2026-12-16",
    chapters,
    bufferDays,
    scheduleTasks: [],
    testRecords: [],
    cbtAttempts: [],
    dailyLectureLimitEnabled: true,
    unlockedChapterIds: [],
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}
