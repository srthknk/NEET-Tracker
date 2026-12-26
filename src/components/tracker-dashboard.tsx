"use client";

import Image from "next/image";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  BookOpenCheck,
  CalendarDays,
  Check,
  ClipboardCheck,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Flame,
  LogOut,
  LockKeyhole,
  Monitor,
  Quote,
  Save,
  Target,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { DailySchedule } from "@/components/daily-schedule";
import { TestTracker } from "@/components/test-tracker";
import type {
  BufferDay,
  Chapter,
  TrackerAction,
  TrackerState,
} from "@/lib/types";
import {
  countLecturesCompletedOn,
  getDateKey,
  getFirstIncompletePrerequisite,
  getNextIncompleteLectures,
  getPlanDay,
  isChapterLocked,
} from "@/lib/discipline";
import {
  downloadCbtPdfFormatSample,
  type CbtPdfSampleKind,
} from "@/lib/cbt-pdf-format";
import { APP_VERSION } from "@/lib/app-version";

const completionColors = ["#c99a3b", "#e8ebf0"];

const chapterChartLabels: Record<number, string> = {
  1: "Potential",
  2: "Current Elec.",
  3: "Capacitance",
  4: "Moving Charge",
  5: "EM Induction",
  6: "Magnetism",
  7: "Alt. Current",
  8: "Ray Optics",
  9: "Wave Optics",
  10: "Dual Nature",
  11: "Modern Physics",
};

const motivationalQuotes = [
  "one focused lecture at a time. Your consistency is building the result.",
  "small steps done daily become a big finish. Keep going.",
  "you do not need a perfect day; you only need to show up for this one.",
  "every concept you master today makes tomorrow's questions easier.",
];

type BufferDraft = Pick<BufferDay, "task" | "chapterName">;

function parseErrorMessage(response: Response, body: unknown) {
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return `Request failed (${response.status}). Please try again.`;
}

function dateFromIso(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(value: string, days: number) {
  const result = dateFromIso(value);
  result.setDate(result.getDate() + days);
  return result;
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(value);
}

function chapterDone(chapter: Chapter) {
  return (
    chapter.lectures.length > 0 &&
    chapter.lectures.every((lecture) => lecture.completed) &&
    chapter.wrapUp.notesRevised &&
    chapter.wrapUp.pyqsSolved
  );
}

function chapterPercent(chapter: Chapter) {
  if (chapter.lectures.length === 0) {
    return 0;
  }

  const completed = chapter.lectures.filter(
    (lecture) => lecture.completed,
  ).length;
  return Math.round((completed / chapter.lectures.length) * 100);
}

export function TrackerDashboard({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [tracker, setTracker] = useState<TrackerState | null>(null);
  const [bufferDrafts, setBufferDrafts] = useState<Record<number, BufferDraft>>(
    {},
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"study" | "tests">("study");
  const [openChapterId, setOpenChapterId] = useState("chapter-01");
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterNameDraft, setChapterNameDraft] = useState("");
  const [lectureCountDraft, setLectureCountDraft] = useState("");
  const [showDateEditor, setShowDateEditor] = useState(false);
  const [startDateDraft, setStartDateDraft] = useState("");
  const [overrideChapterId, setOverrideChapterId] = useState<string | null>(
    null,
  );
  const [overrideAcknowledged, setOverrideAcknowledged] = useState(false);
  const [showPdfFormat, setShowPdfFormat] = useState(false);
  const [formatDownloadError, setFormatDownloadError] = useState("");
  const [isDownloadingFormat, setIsDownloadingFormat] = useState(false);

  useEffect(() => {
    if (!showPdfFormat) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowPdfFormat(false);
      }
    }
    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [showPdfFormat]);

  const loadTracker = useCallback(async () => {
    setError("");

    try {
      const response = await fetch("/api/tracker", { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      const body: unknown = await response.json();
      if (!response.ok) {
        setError(parseErrorMessage(response, body));
        return;
      }

      const loaded = body as TrackerState;
      setTracker(loaded);
      setStartDateDraft(loaded.startDate);
      setBufferDrafts(
        Object.fromEntries(
          loaded.bufferDays.map((buffer) => [
            buffer.day,
            { task: buffer.task, chapterName: buffer.chapterName },
          ]),
        ),
      );
    } catch {
      setError("Could not load the tracker. Check your connection and retry.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTracker();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTracker]);

  const saveAction = useCallback(async (action: TrackerAction) => {
    setIsSaving(true);
    setError("");

    try {
      const response = await fetch("/api/tracker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        setError(parseErrorMessage(response, body));
        return false;
      }

      const updated = body as TrackerState;
      setTracker(updated);
      setStartDateDraft(updated.startDate);
      setBufferDrafts(
        Object.fromEntries(
          updated.bufferDays.map((buffer) => [
            buffer.day,
            { task: buffer.task, chapterName: buffer.chapterName },
          ]),
        ),
      );
      return true;
    } catch {
      setError("Could not save your update. Check your connection and retry.");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const chapterChartData = useMemo(
    () =>
      tracker?.chapters.map((chapter) => ({
        name: `${String(chapter.number).padStart(2, "0")} ${chapter.name}`,
        shortName: `${String(chapter.number).padStart(2, "0")} ${chapterChartLabels[chapter.number] ?? chapter.name}`,
        percent: chapterPercent(chapter),
      })) ?? [],
    [tracker],
  );

  const totalLectures =
    tracker?.chapters.reduce(
      (total, chapter) => total + chapter.lectures.length,
      0,
    ) ?? 0;
  const completedLectures =
    tracker?.chapters.reduce(
      (total, chapter) =>
        total +
        chapter.lectures.filter((lecture) => lecture.completed).length,
      0,
    ) ?? 0;
  const completedChapters =
    tracker?.chapters.filter(chapterDone).length ?? 0;
  const completionPercent =
    totalLectures > 0
      ? Math.round((completedLectures / totalLectures) * 100)
      : 0;
  const completeBufferDays =
    tracker?.bufferDays.filter((buffer) => buffer.completed).length ?? 0;

  const todayKey = getDateKey(new Date());
  const planDay = tracker ? getPlanDay(tracker.startDate, todayKey) : 1;
  const todayCompletedCount = tracker
    ? countLecturesCompletedOn(tracker, todayKey)
    : 0;
  const dailyLectureLimitEnabled =
    tracker?.dailyLectureLimitEnabled !== false;

  const todayLectures = tracker ? getNextIncompleteLectures(tracker) : [];

  const quote =
    motivationalQuotes[new Date().getUTCDate() % motivationalQuotes.length];
  const greetingName =
    displayName.replace(/^NEET Tracker\s+/i, "").trim() || "Sarthak";
  const today = new Date();
  const dueDate = tracker ? addDays(tracker.startDate, 59) : today;
  const targetDate = tracker ? addDays(tracker.startDate, 66) : today;
  const dayLabel =
    planDay < 1
      ? `Starts in ${Math.abs(planDay) + 1} day${Math.abs(planDay) === 0 ? "" : "s"}`
      : planDay <= 60
        ? `Day ${planDay} of 60`
        : planDay <= 67
          ? `Buffer day ${planDay - 60} of 7`
          : "Plan complete";
  const todayDate = tracker
    ? formatDate(dateFromIso(todayKey))
    : formatDate(today);

  async function confirmChapterOverride() {
    if (!overrideChapterId || !overrideAcknowledged) {
      return;
    }
    const saved = await saveAction({
      type: "unlock-chapter",
      chapterId: overrideChapterId,
      acknowledged: true,
    });
    if (saved) {
      setOpenChapterId(overrideChapterId);
      setOverrideChapterId(null);
      setOverrideAcknowledged(false);
    }
  }

  function beginEdit(chapter: Chapter) {
    setEditingChapterId(chapter.id);
    setChapterNameDraft(chapter.name);
    setLectureCountDraft(String(chapter.lectures.length));
  }

  async function submitChapterEdit(
    event: FormEvent<HTMLFormElement>,
    chapterId: string,
  ) {
    event.preventDefault();
    const saved = await saveAction({
      type: "edit-chapter",
      chapterId,
      name: chapterNameDraft.trim(),
      lectureCount: Number(lectureCountDraft),
    });

    if (saved) {
      setEditingChapterId(null);
    }
  }

  async function submitStartDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await saveAction({
      type: "update-start-date",
      startDate: startDateDraft,
    });

    if (saved) {
      setShowDateEditor(false);
    }
  }

  async function signOut() {
    setError("");
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (!response.ok) {
        setError("Could not sign out. Please try again.");
        return;
      }
      router.replace("/login");
    } catch {
      setError("Could not sign out. Check your connection and retry.");
    }
  }

  async function downloadFormatSample(kind: CbtPdfSampleKind) {
    setFormatDownloadError("");
    setIsDownloadingFormat(true);
    try {
      await downloadCbtPdfFormatSample(kind);
    } catch {
      setFormatDownloadError(
        "Could not create the sample PDF. Please try again.",
      );
    } finally {
      setIsDownloadingFormat(false);
    }
  }

  if (isLoading) {
    return (
      <main aria-busy="true" className="loading-state">
        <div aria-live="polite" className="loading-card" role="status">
          <div aria-hidden="true" className="loading-emblem">
            <span className="loading-logo">
              <Image
                alt=""
                height={48}
                priority
                src="/icons/icon-192.png"
                width={48}
              />
            </span>
          </div>
          <p className="loading-kicker">NEET 2027 · STUDY TRACKER</p>
          <h1 className="loading-title">Getting things ready</h1>
          <p className="loading-copy">
            Loading your tracker and today’s study plan…
          </p>
          <div aria-hidden="true" className="loading-progress">
            <span />
          </div>
        </div>
      </main>
    );
  }

  if (!tracker) {
    return (
      <main className="app-shell">
        <div className="main-content">
          <div className="alert">{error || "Your tracker could not be loaded."}</div>
          <button className="primary-button" onClick={() => void loadTracker()}>
            Retry
          </button>
        </div>
      </main>
    );
  }

  const donutData = [
    { name: "Completed", value: completedLectures },
    { name: "Remaining", value: Math.max(totalLectures - completedLectures, 0) },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Image
              alt=""
              height={42}
              priority
              src="/icons/icon-192.png"
              width={42}
            />
          </div>
          <div>
            <p className="brand-name">NEET Tracker {greetingName}</p>
            <p className="brand-caption">NEET 2027 · Study Tracker</p>
          </div>
        </div>
        <div className="profile-area">
          <details className="profile-menu">
            <summary
              aria-label={`Profile menu for ${greetingName}`}
              className="profile-menu-trigger"
            >
              <span className="profile-name">{greetingName}</span>
              <span className="avatar" aria-hidden="true">
                {greetingName.charAt(0).toUpperCase()}
              </span>
              <ChevronDown aria-hidden="true" size={15} />
            </summary>
            <div className="profile-menu-panel">
              <p className="profile-menu-heading">{greetingName}</p>
              <button
                className="profile-menu-item"
                onClick={(event) => {
                  setFormatDownloadError("");
                  setShowPdfFormat(true);
                  event.currentTarget.closest("details")?.removeAttribute("open");
                }}
                type="button"
              >
                <FileText aria-hidden="true" size={16} />
                Expected PDF format
              </button>
              <label className="profile-menu-setting">
                <span>
                  <strong>Daily lecture limit</strong>
                  <small>Limit completions to 2 per day</small>
                </span>
                <input
                  aria-label="Enable two-lecture daily limit"
                  checked={dailyLectureLimitEnabled}
                  disabled={isSaving}
                  onChange={(event) =>
                    void saveAction({
                      type: "set-daily-lecture-limit",
                      enabled: event.target.checked,
                    })
                  }
                  role="switch"
                  type="checkbox"
                />
              </label>
              <button
                className="profile-menu-item"
                onClick={() => void signOut()}
                type="button"
              >
                <LogOut aria-hidden="true" size={16} />
                Sign out
              </button>
            </div>
          </details>
          <Link
            aria-label={`Version ${APP_VERSION}. View version history`}
            className="app-version"
            href="/versions"
          >
            v{APP_VERSION}
          </Link>
        </div>
      </header>

      {showPdfFormat && (
        <div
          className="pdf-format-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowPdfFormat(false);
            }
          }}
        >
          <section
            aria-describedby="pdf-format-description"
            aria-labelledby="pdf-format-title"
            aria-modal="true"
            className="pdf-format-dialog"
            role="dialog"
          >
            <div className="pdf-format-heading">
              <div>
                <p className="eyebrow">Practice CBT upload guide</p>
                <h2 id="pdf-format-title">Expected PDF format</h2>
                <p id="pdf-format-description">
                  Follow these layouts for the most reliable question detection,
                  subject mapping, and answer matching.
                </p>
              </div>
              <button
                aria-label="Close PDF format guide"
                className="icon-button pdf-format-close"
                onClick={() => setShowPdfFormat(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>

            <div className="pdf-format-grid">
              <article className="pdf-format-card">
                <div className="pdf-format-card-title">
                  <FileText aria-hidden="true" size={19} />
                  <h3>Question paper</h3>
                </div>
                <ul>
                  <li>
                    Use a text-based PDF with selectable text, not scanned
                    images.
                  </li>
                  <li>
                    Prefer one column. Put each unique question label on its own
                    line, in order, from the first question onward.
                  </li>
                  <li>
                    Put the stem and A-D options below its label. Keep solutions
                    and the answer key out of these pages.
                  </li>
                  <li>
                    Add subject names on separate lines: PHYSICS, CHEMISTRY,
                    BOTANY, ZOOLOGY, or BIOLOGY. For custom papers, set the
                    subject number ranges during test creation.
                  </li>
                </ul>
                <pre>{`BIOLOGY
Q1.
Question stem goes here.
(A) First option
(B) Second option
(C) Third option
(D) Fourth option`}</pre>
                <button
                  className="outline-button pdf-format-download"
                  disabled={isDownloadingFormat}
                  onClick={() => void downloadFormatSample("questions")}
                  type="button"
                >
                  <Download aria-hidden="true" size={16} />
                  Download question sample
                </button>
              </article>

              <article className="pdf-format-card">
                <div className="pdf-format-card-title">
                  <FileText aria-hidden="true" size={19} />
                  <h3>Answer key</h3>
                </div>
                <ul>
                  <li>
                    Use the same question numbers as the paper, with one answer
                    per line.
                  </li>
                  <li>
                    Use A, B, C, or D. Numeric choices 1-4 are also accepted,
                    but letters are clearest.
                  </li>
                  <li>
                    Keep this PDF to the answer key only. Do not mix in
                    explanations, duplicate keys, or worked solutions.
                  </li>
                </ul>
                <pre>{`Q1. A
Q2. C
Q3. B
Q4. D`}</pre>
                <button
                  className="outline-button pdf-format-download"
                  disabled={isDownloadingFormat}
                  onClick={() => void downloadFormatSample("answer-key")}
                  type="button"
                >
                  <Download aria-hidden="true" size={16} />
                  Download answer-key sample
                </button>
              </article>
            </div>

            <p className="pdf-format-note">
              The app can read common numbered formats too, but this layout
              avoids ambiguity. For a biology-only paper, label it BIOLOGY or
              assign all its question numbers to Biology when creating a custom
              test. Choose Part, Custom, or Full syllabus separately in the
              test setup.
            </p>
            {formatDownloadError && (
              <p className="alert" role="alert">
                {formatDownloadError}
              </p>
            )}
          </section>
        </div>
      )}

      <main className="main-content dashboard-grid-surface">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">Your NEET 2027 plan</p>
            <h1 className="page-title">Let’s keep moving, {greetingName}.</h1>
            <p className="page-subtitle">
              One lecture at a time. Your progress is saved automatically.
            </p>
          </div>
          <button
            className="outline-button"
            onClick={() => setShowDateEditor((visible) => !visible)}
            type="button"
          >
            <CalendarDays size={16} />
            Plan dates
          </button>
        </section>

        <nav aria-label="Tracker sections" className="dashboard-tabs">
          <div
            aria-label="Tracker data views"
            className="dashboard-tab-list"
            role="tablist"
          >
            <button
              aria-controls="study-tab-panel"
              aria-selected={activeTab === "study"}
              className={`dashboard-tab${activeTab === "study" ? " is-active" : ""}`}
              id="study-tab"
              onClick={() => setActiveTab("study")}
              role="tab"
              type="button"
            >
              <BookOpenCheck aria-hidden="true" size={17} />
              Study plan
            </button>
            <button
              aria-controls="tests-tab-panel"
              aria-selected={activeTab === "tests"}
              className={`dashboard-tab${activeTab === "tests" ? " is-active" : ""}`}
              id="tests-tab"
              onClick={() => setActiveTab("tests")}
              role="tab"
              type="button"
            >
              <ClipboardCheck aria-hidden="true" size={17} />
              Tests
            </button>
          </div>
          <Link className="dashboard-tab" href="/practicecbt">
            <Monitor aria-hidden="true" size={17} />
            Practice CBT
          </Link>
        </nav>

        {error && <div className="alert" role="alert">{error}</div>}
        {isSaving && (
          <p className="success-message" aria-live="polite">
            Saving your progress…
          </p>
        )}

        <div
          aria-labelledby="study-tab"
          className="dashboard-tab-panel"
          hidden={activeTab !== "study"}
          id="study-tab-panel"
          role="tabpanel"
        >
        <aside className="quote-card">
          <Quote className="quote-icon" size={22} />
          <div>
            <p className="quote-text">{greetingName}, {quote}</p>
            <p className="quote-credit">Keep showing up for your goal.</p>
          </div>
          <Flame className="quote-icon" size={20} />
        </aside>

        {showDateEditor && (
          <form className="date-form" onSubmit={submitStartDate}>
            <label className="field" htmlFor="plan-start-date">
              Plan start date
              <input
                id="plan-start-date"
                onChange={(event) => setStartDateDraft(event.target.value)}
                required
                type="date"
                value={startDateDraft}
              />
            </label>
            <button className="primary-button" disabled={isSaving} type="submit">
              <Save size={16} />
              Save date
            </button>
          </form>
        )}

        <section aria-label="Study progress" className="metric-grid">
          <article className="metric-card">
            <div className="metric-label"><BookOpenCheck size={15} /> Lectures done</div>
            <p className="metric-value">{completedLectures}<span className="metric-note"> / {totalLectures}</span></p>
            <p className="metric-note">{totalLectures - completedLectures} still to go</p>
          </article>
          <article className="metric-card">
            <div className="metric-label"><Target size={15} /> Syllabus progress</div>
            <p className="metric-value">{completionPercent}%</p>
            <p className="metric-note">Based on completed lectures</p>
          </article>
          <article className="metric-card">
            <div className="metric-label"><Check size={15} /> Chapters complete</div>
            <p className="metric-value">{completedChapters}<span className="metric-note"> / {tracker.chapters.length}</span></p>
            <p className="metric-note">Lectures, notes and PYQs finished</p>
          </article>
          <article className="metric-card">
            <div className="metric-label"><CalendarDays size={15} /> Target finish</div>
            <p className="metric-value">{formatDate(targetDate)}</p>
            <p className="metric-note">Lectures finish {formatDate(dueDate)} · includes buffer week</p>
          </article>
        </section>

        <section aria-label="Progress graphs" className="progress-section">
          <div className="section-heading graph-section-heading">
            <div>
              <p className="eyebrow">Progress overview</p>
              <h2 className="section-title">Your study progress</h2>
              <p className="section-description">
                See how far you’ve come and which chapters need attention.
              </p>
            </div>
          </div>
          <div className="dashboard-grid">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">Whole syllabus</p>
                  <h3 className="panel-title">Overall completion</h3>
                  <p className="panel-description">
                    Your completed lectures out of {totalLectures}
                  </p>
                </div>
                <span className="chapter-count-badge">{totalLectures} lectures</span>
              </div>
              <div className="overall-chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      innerRadius={72}
                      outerRadius={94}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {donutData.map((item, index) => (
                        <Cell key={item.name} fill={completionColors[index]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="chart-center">
                  <span className="chart-percent">{completionPercent}%</span>
                  <span className="chart-caption">complete</span>
                </div>
              </div>
              <div className="chart-legend">
                <span className="legend-item"><i className="legend-dot" /> Completed</span>
                <span className="legend-item"><i className="legend-dot remaining" /> Remaining</span>
              </div>
              <p className="chart-summary">
                <strong>{completedLectures} of {totalLectures}</strong> lectures complete
              </p>
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">Chapter breakdown</p>
                  <h3 className="panel-title">Completion by chapter</h3>
                  <p className="panel-description">
                    Compare lecture progress across your chapters
                  </p>
                </div>
                <span className="chapter-count-badge">
                  {tracker.chapters.length} chapters
                </span>
              </div>
              <div className="chapter-chart">
                <div aria-label="Lecture completion by chapter" className="chapter-bars" role="list">
                  <div aria-hidden="true" className="chapter-axis">
                    <span>Chapter</span>
                    <div className="chapter-scale">
                      <span>0%</span>
                      <span>50%</span>
                      <span>100%</span>
                    </div>
                    <span>Done</span>
                  </div>
                  {chapterChartData.map((chapter) => (
                    <div
                      aria-label={`${chapter.name}: ${chapter.percent}% complete`}
                      className="chapter-bar-row"
                      key={chapter.name}
                      role="listitem"
                    >
                      <span className="chapter-bar-name" title={chapter.name}>
                        {chapter.shortName}
                      </span>
                      <span aria-hidden="true" className="chapter-bar-track">
                        <span
                          className="chapter-bar-fill"
                          style={{ width: `${chapter.percent}%` }}
                        />
                      </span>
                      <span className="chapter-bar-value">{chapter.percent}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </section>

        <DailySchedule
          isSaving={isSaving}
          onAction={saveAction}
          tasks={tracker.scheduleTasks}
          today={todayKey}
        />

        <section className="today-card" aria-label="Today's schedule">
          <div className="today-summary">
            <p className="today-label">Today’s checkpoint</p>
            <h2 className="today-title">{dayLabel}</h2>
            <p className="today-date">{todayDate}</p>
            {dailyLectureLimitEnabled ? (
              <p className="daily-limit-copy">
                Daily limit: {todayCompletedCount} of 2 lectures completed
              </p>
            ) : (
              <p className="daily-limit-copy">
                Daily lecture limit is off
              </p>
            )}
            {dailyLectureLimitEnabled && todayCompletedCount >= 2 && (
              <p className="daily-limit-copy">
                Limit reached. Your next lecture unlocks tomorrow.
              </p>
            )}
          </div>
          <div className="today-tasks">
            {todayLectures.length > 0 ? (
              todayLectures.map(({ chapter, lecture }) => (
                <label className="today-task" key={`${chapter.id}-${lecture.number}`}>
                  <input
                    checked={lecture.completed}
                    disabled={
                      isSaving ||
                      (!lecture.completed &&
                        (isChapterLocked(tracker, chapter.id) ||
                          (dailyLectureLimitEnabled &&
                            todayCompletedCount >= 2) ||
                          chapter.lectures.some(
                            (earlier) =>
                              earlier.number < lecture.number &&
                              !earlier.completed,
                          )))
                    }
                    onChange={(event) =>
                      void saveAction({
                        type: "toggle-lecture",
                        chapterId: chapter.id,
                        lectureNumber: lecture.number,
                        completed: event.target.checked,
                        completedOn: todayKey,
                      })
                    }
                    type="checkbox"
                  />
                  <span>{chapter.name} · Lecture {lecture.number}</span>
                </label>
              ))
            ) : (
              <p className="page-subtitle">
                {planDay > 60
                  ? `${completeBufferDays} of 7 buffer days checked off.`
                  : "No lectures scheduled for this day."}
              </p>
            )}
          </div>
        </section>

        <section>
          <div className="section-heading">
            <div>
              <h2 className="section-title">Your chapters</h2>
              <p className="section-description">
                Check off a lecture when you’ve watched it and made notes.
              </p>
            </div>
            <span className="metric-note">
              {completedChapters} of {tracker.chapters.length} complete
            </span>
          </div>

          <div className="chapter-list">
            {tracker.chapters.map((chapter) => {
              const isOpen = openChapterId === chapter.id;
              const isLocked = isChapterLocked(tracker, chapter.id);
              const prerequisite = getFirstIncompletePrerequisite(
                tracker,
                chapter.id,
              );
              const completedCount = chapter.lectures.filter(
                (lecture) => lecture.completed,
              ).length;
              const percent = chapterPercent(chapter);

              return (
                <article className="chapter-card" key={chapter.id}>
                  <div className="chapter-header">
                    <button
                      aria-expanded={isLocked ? false : isOpen}
                      aria-label={
                        isLocked
                          ? `Unlock ${chapter.name}`
                          : `${isOpen ? "Collapse" : "Expand"} ${chapter.name}`
                      }
                      className={`chapter-open${isLocked ? " is-locked" : ""}`}
                      onClick={() => {
                        if (isLocked) {
                          setOverrideAcknowledged(false);
                          setOverrideChapterId(chapter.id);
                        } else {
                          setOpenChapterId(isOpen ? "" : chapter.id);
                        }
                      }}
                      type="button"
                    >
                      <span className="chapter-number">
                        {String(chapter.number).padStart(2, "0")}
                      </span>
                      <span className="chapter-heading-copy">
                        <span className="chapter-name">{chapter.name}</span>
                        <span className="chapter-meta">
                          {chapter.lectures.length} lectures · Days {chapter.dayStart}–{chapter.dayEnd}
                          {chapterDone(chapter) ? " · Chapter complete" : ""}
                          {isLocked ? ` · Locked: finish ${prerequisite?.name ?? "the previous chapter"}` : ""}
                        </span>
                      </span>
                      {isLocked ? (
                        <LockKeyhole aria-hidden="true" size={17} />
                      ) : isOpen ? (
                        <ChevronDown size={18} />
                      ) : (
                        <ChevronRight size={18} />
                      )}
                    </button>
                    <div className="chapter-header-actions">
                      <span className="chapter-progress-copy">
                        {completedCount}/{chapter.lectures.length} · {percent}%
                      </span>
                      <div
                        aria-label={`${percent}% lecture progress`}
                        className="chapter-progress-track"
                      >
                        <div
                          className="chapter-progress-fill"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <button
                        aria-label={`Edit ${chapter.name}`}
                        className="text-button"
                        disabled={isSaving || isLocked}
                        onClick={() => beginEdit(chapter)}
                        type="button"
                      >
                        <Edit3 size={15} />
                        Edit
                      </button>
                    </div>
                  </div>

                  {isOpen && !isLocked && (
                    <div className="chapter-body">
                      {editingChapterId === chapter.id && (
                        <form
                          className="chapter-edit-form"
                          onSubmit={(event) =>
                            void submitChapterEdit(event, chapter.id)
                          }
                        >
                          <label className="field">
                            Chapter name
                            <input
                              maxLength={100}
                              onChange={(event) =>
                                setChapterNameDraft(event.target.value)
                              }
                              required
                              value={chapterNameDraft}
                            />
                          </label>
                          <label className="field">
                            Lecture count
                            <input
                              max={chapter.dayEnd - chapter.dayStart + 1 > 0
                                ? (chapter.dayEnd - chapter.dayStart + 1) * 2
                                : 1}
                              min={1}
                              onChange={(event) =>
                                setLectureCountDraft(event.target.value)
                              }
                              required
                              type="number"
                              value={lectureCountDraft}
                            />
                          </label>
                          <button
                            className="primary-button"
                            disabled={isSaving}
                            type="submit"
                          >
                            <Save size={15} />
                            Save
                          </button>
                          <button
                            className="outline-button"
                            onClick={() => setEditingChapterId(null)}
                            type="button"
                          >
                            Cancel
                          </button>
                        </form>
                      )}

                      <div className="lecture-grid">
                        {chapter.lectures.map((lecture) => (
                          <label
                            className={`lecture-row${lecture.completed ? " is-complete" : ""}`}
                            key={lecture.number}
                          >
                            <input
                              checked={lecture.completed}
                              disabled={
                                isSaving ||
                                isLocked ||
                                (!lecture.completed &&
                                  ((dailyLectureLimitEnabled &&
                                    todayCompletedCount >= 2) ||
                                    chapter.lectures.some(
                                      (earlier) =>
                                        earlier.number < lecture.number &&
                                        !earlier.completed,
                                    )))
                              }
                              onChange={(event) =>
                                void saveAction({
                                  type: "toggle-lecture",
                                  chapterId: chapter.id,
                                  lectureNumber: lecture.number,
                                  completed: event.target.checked,
                                  completedOn: todayKey,
                                })
                              }
                              type="checkbox"
                            />
                            <span className="lecture-title">
                              Lecture {lecture.number}
                            </span>
                            <span className="lecture-day">
                              Day {lecture.scheduledDay}
                            </span>
                          </label>
                        ))}
                      </div>

                      <div className="wrap-up">
                        <span className="wrap-up-label">Chapter wrap-up</span>
                        <label className="wrap-up-row">
                          <input
                            checked={chapter.wrapUp.notesRevised}
                            disabled={isSaving || isLocked}
                            onChange={(event) =>
                              void saveAction({
                                type: "toggle-wrap-up",
                                chapterId: chapter.id,
                                field: "notesRevised",
                                completed: event.target.checked,
                              })
                            }
                            type="checkbox"
                          />
                          Notes revised
                        </label>
                        <label className="wrap-up-row">
                          <input
                            checked={chapter.wrapUp.pyqsSolved}
                            disabled={isSaving || isLocked}
                            onChange={(event) =>
                              void saveAction({
                                type: "toggle-wrap-up",
                                chapterId: chapter.id,
                                field: "pyqsSolved",
                                completed: event.target.checked,
                              })
                            }
                            type="checkbox"
                          />
                          PYQs solved
                        </label>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {overrideChapterId && (
          <div className="modal-backdrop">
            <section
              aria-labelledby="override-title"
              aria-modal="true"
              className="override-dialog"
              role="dialog"
            >
              <p className="eyebrow">Discipline check</p>
              <h2 className="section-title" id="override-title">
                {tracker.chapters.find(
                  (chapter) => chapter.id === overrideChapterId,
                )?.name ?? "This chapter"} is locked
              </h2>
              <p className="override-copy">
                {getFirstIncompletePrerequisite(tracker, overrideChapterId)
                  ?.name ?? "The earlier chapter"} is not finished yet. Moving
                ahead can leave gaps in the concepts that later NEET questions
                build on. You can stay on track and finish the prerequisite
                first, or make a deliberate exception. Unlocking this chapter
                will re-lock any other chapter you previously overrode.
              </p>
              <label className="override-acknowledgement">
                <input
                  checked={overrideAcknowledged}
                  onChange={(event) =>
                    setOverrideAcknowledged(event.target.checked)
                  }
                  type="checkbox"
                />
                I understand the risk and choose to unlock this chapter anyway.
              </label>
              <div className="override-actions">
                <button
                  className="outline-button"
                  disabled={isSaving}
                  onClick={() => {
                    setOverrideChapterId(null);
                    setOverrideAcknowledged(false);
                  }}
                  type="button"
                >
                  Stay locked
                </button>
                <button
                  className="primary-button"
                  disabled={!overrideAcknowledged || isSaving}
                  onClick={() => void confirmChapterOverride()}
                  type="button"
                >
                  Unlock this chapter
                </button>
              </div>
            </section>
          </div>
        )}

        <section>
          <div className="section-heading">
            <div>
              <h2 className="section-title">Buffer week</h2>
              <p className="section-description">
                Use these seven spare days for backlog lectures or revision.
              </p>
            </div>
            <span className="metric-note">
              {completeBufferDays} of {tracker.bufferDays.length} done
            </span>
          </div>
          <div className="buffer-list">
            {tracker.bufferDays.map((buffer) => {
              const draft = bufferDrafts[buffer.day] ?? {
                task: buffer.task,
                chapterName: buffer.chapterName,
              };
              return (
                <div className="buffer-row" key={buffer.day}>
                  <label className="buffer-check">
                    <input
                      checked={buffer.completed}
                      disabled={isSaving}
                      onChange={(event) =>
                        void saveAction({
                          type: "update-buffer",
                          day: buffer.day,
                          completed: event.target.checked,
                          task: draft.task,
                          chapterName: draft.chapterName,
                        })
                      }
                      type="checkbox"
                    />
                    Buffer day {buffer.day}
                  </label>
                  <input
                    aria-label={`Buffer day ${buffer.day} task`}
                    className="buffer-input"
                    maxLength={200}
                    onChange={(event) =>
                      setBufferDrafts((current) => ({
                        ...current,
                        [buffer.day]: {
                          ...draft,
                          task: event.target.value,
                        },
                      }))
                    }
                    placeholder="Backlog lecture / revision"
                    value={draft.task}
                  />
                  <input
                    aria-label={`Buffer day ${buffer.day} chapter`}
                    className="buffer-input"
                    maxLength={100}
                    onChange={(event) =>
                      setBufferDrafts((current) => ({
                        ...current,
                        [buffer.day]: {
                          ...draft,
                          chapterName: event.target.value,
                        },
                      }))
                    }
                    placeholder="Chapter (optional)"
                    value={draft.chapterName}
                  />
                  <button
                    aria-label={`Save buffer day ${buffer.day}`}
                    className="text-button buffer-save"
                    disabled={isSaving}
                    onClick={() =>
                      void saveAction({
                        type: "update-buffer",
                        day: buffer.day,
                        completed: buffer.completed,
                        task: draft.task,
                        chapterName: draft.chapterName,
                      })
                    }
                    type="button"
                  >
                    <Save size={15} />
                    Save
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <footer className="page-footer">
          NEET Tracker · Version {APP_VERSION}  {isSaving ? "Saving…" : "All changes saved"}
        </footer>
        </div>

        <div
          aria-labelledby="tests-tab"
          className="dashboard-tab-panel"
          hidden={activeTab !== "tests"}
          id="tests-tab-panel"
          role="tabpanel"
        >
          <TestTracker
            isSaving={isSaving}
            onSave={saveAction}
            records={tracker.testRecords}
            today={todayKey}
          />
        </div>
      </main>
    </div>
  );
}
