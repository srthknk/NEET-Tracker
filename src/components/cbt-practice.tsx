"use client";

import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock3,
  FileDown,
  FileText,
  Flag,
  Maximize2,
  Minus,
  Minimize2,
  PanelRight,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import type {
  CbtAttempt,
  CbtQuestionResult,
  PracticeAnswer,
  PracticeSubject,
  TrackerAction,
} from "@/lib/types";
import {
  systemAnswerVerificationResultSchema,
  type SystemAnswerVerificationResult,
} from "@/lib/cbt-system-answer-verification";
import {
  buildQuestionImages,
  getPracticeAnswerOptions,
  renderPdfPagePreviews,
  type PdfPagePreview,
} from "@/lib/cbt-pdf";
import {
  clearLegacyPracticePapers,
  isPracticePaperExpired,
  isValidPracticeDateKey,
  listLegacyPracticePapers,
  type PracticePaper,
  type PracticeQuestion,
  type PracticeTestType,
} from "@/lib/cbt-storage";
import {
  canStartScheduledAttempt,
  getScheduledAttemptWindow,
} from "@/lib/cbt-paper-scheduling";
import {
  listPracticePaperNotifications,
  markAllPracticePaperNotificationsRead,
  markPracticePaperNotificationRead,
  type PracticePaperNotification,
} from "@/lib/cbt-paper-notifications";
import {
  deleteRemotePracticePaper,
  listRemotePracticePapers,
  loadRemotePaperImages,
  recordRemotePracticePaperAttemptStart,
  scheduleRemotePracticePaper,
  syncPracticePaper,
  type PracticePaperUploadProgress,
  type RemotePracticePaper,
} from "@/lib/cbt-paper-sync";
import { getDateKey } from "@/lib/discipline";
import {
  applyQuestionSubjectRanges,
  type SubjectQuestionRange,
} from "@/lib/cbt-subjects";
import { downloadCbtResultPdf } from "@/lib/cbt-result-pdf";
import {
  chapterWiseChapterList,
  chapterWiseSubjects,
  getChapterWisePracticeSubject,
  type ChapterWiseClass,
  type ChapterWiseSubject,
} from "@/lib/cbt-chapters";

type CbtAction = Extract<TrackerAction, { type: "save-cbt-attempt" }>;
type View =
  | "library"
  | "setup"
  | "import"
  | "review"
  | "instructions"
  | "test-details"
  | "attempt"
  | "result";
type PaperFileKind = "questions" | "answerKey";
type UploadDraft = {
  file: File | null;
  pages: PdfPagePreview[];
  selectedPages: number[];
  loading: boolean;
  progress: string;
};
type DraftQuestion = PracticeQuestion;
type SubjectFilter = "All" | PracticeSubject;
type ResultSubjectFilter = "All" | "Physics" | "Chemistry" | "Biology" | "Other";
type ResultSection = "summary" | "subjects" | "comparison" | "questions";
type VerifiedAnswerResult = SystemAnswerVerificationResult & {
  answerSignature: string;
};
type VerificationStatus = SystemAnswerVerificationResult["rows"][number]["status"];

const subjectNames: PracticeSubject[] = [
  "Physics",
  "Chemistry",
  "Biology",
  "Botany",
  "Zoology",
  "Other",
];
const resultSubjectFilters: ResultSubjectFilter[] = [
  "All",
  "Physics",
  "Chemistry",
  "Biology",
  "Other",
];
const practiceTestTypeOptions: {
  value: PracticeTestType;
  label: string;
  description: string;
}[] = [
  {
    value: "part-test",
    label: "Part test",
    description: "A test covering selected subjects or a portion of the syllabus.",
  },
  {
    value: "custom",
    label: "Custom test",
    description: "A test with your own subject and question-number arrangement.",
  },
  {
    value: "full-syllabus",
    label: "Full-syllabus test",
    description: "A complete NEET-style paper using the standard subject sections.",
  },
  {
    value: "chapter-wise",
    label: "Chapter-wise test",
    description: "Build a focused test from selected chapters in one subject.",
  },
];
const practiceTestTypeTrendOrder: Record<PracticeTestType, number> = {
  "part-test": 0,
  "full-syllabus": 1,
  custom: 2,
  "chapter-wise": 3,
};
const answerOptions = getPracticeAnswerOptions();

function getAttemptTestTypeLabel(
  attempt: CbtAttempt,
  papers: PracticePaper[],
) {
  const testType = getAttemptTestType(attempt, papers);
  return (
    practiceTestTypeOptions.find((option) => option.value === testType)?.label ??
    "Legacy Test"
  );
}

function getAttemptTestType(
  attempt: CbtAttempt,
  papers: PracticePaper[],
): PracticeTestType | undefined {
  return (
    attempt.testType ??
    papers.find((paper) => paper.id === attempt.paperId)?.testType
  );
}

function getResultSubject(subject: PracticeSubject): Exclude<ResultSubjectFilter, "All"> {
  if (subject === "Botany" || subject === "Zoology") {
    return "Biology";
  }
  return subject;
}

function getQuestionResultStatus(
  item: CbtQuestionResult,
): "correct" | "incorrect" | "skipped" {
  if (item.selectedAnswer === null) {
    return "skipped";
  }
  return item.selectedAnswer === item.correctAnswer ? "correct" : "incorrect";
}

function timerDeadlineAfter(seconds: number) {
  return Date.now() + seconds * 1000;
}

function secondsUntil(deadline: number) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

const emptyUpload = (): UploadDraft => ({
  file: null,
  pages: [],
  selectedPages: [],
  loading: false,
  progress: "",
});

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The PDF could not be processed.";
}

function getApiErrorMessage(value: unknown) {
  if (typeof value !== "object" || value === null || !("error" in value)) {
    return null;
  }
  return typeof value.error === "string" ? value.error : null;
}

function getVerificationStatusLabel(status: VerificationStatus) {
  const labels: Record<VerificationStatus, string> = {
    detected: "Detected",
    missing: "Missing",
    duplicate: "Duplicate",
    unreadable: "Could not read",
  };
  return labels[status];
}

function getAnswerSignature(questions: DraftQuestion[]) {
  const entries: [string, number, PracticeAnswer | null][] = questions.map(
    (question) => [question.id, question.number, question.correctAnswer],
  );
  entries.sort(([leftId], [rightId]) => leftId.localeCompare(rightId));
  return JSON.stringify(entries);
}

function formatClock(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatAttemptDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function formatScheduledCountdown(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
  return days > 0 ? `${days}d ${clock}` : clock;
}

function formatAttemptDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}h ${minutes}m ${seconds}s`
    : `${minutes}m ${seconds}s`;
}

function BlobImage({
  blob,
  alt,
  className,
  imageScale = 1,
}: {
  blob: Blob;
  alt: string;
  className: string;
  imageScale?: number;
}) {
  const [source, setSource] = useState("");

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    const frame = requestAnimationFrame(() => setSource(objectUrl));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  if (!source) {
    return <div aria-hidden="true" className={`${className} is-loading`} />;
  }

  return (
    <div className={className}>
      <Image
        alt={alt}
        fill
        loading="lazy"
        sizes="(max-width: 900px) 90vw, 65vw"
        src={source}
        style={
          imageScale === 1
            ? undefined
            : {
                transform: `scale(${imageScale})`,
                transformOrigin: "top left",
              }
        }
        unoptimized
      />
    </div>
  );
}

function PageSelection({
  title,
  upload,
  kind,
  onToggle,
  onSelectAll,
}: {
  title: string;
  upload: UploadDraft;
  kind: PaperFileKind;
  onToggle: (kind: PaperFileKind, pageNumber: number) => void;
  onSelectAll: (kind: PaperFileKind, selected: boolean) => void;
}) {
  if (!upload.file) {
    return null;
  }

  return (
    <section className="cbt-page-selection">
      <div className="cbt-page-selection-heading">
        <div>
          <h3>{title}</h3>
          <p>
            {upload.selectedPages.length} of {upload.pages.length} pages included
            {upload.loading ? ` · ${upload.progress}` : ""}
          </p>
        </div>
        <div className="cbt-page-actions">
          <button
            className="text-button"
            disabled={upload.loading}
            onClick={() => onSelectAll(kind, true)}
            type="button"
          >
            Select all
          </button>
          <button
            className="text-button"
            disabled={upload.loading}
            onClick={() => onSelectAll(kind, false)}
            type="button"
          >
            Clear
          </button>
        </div>
      </div>
      <div className="cbt-page-grid">
        {upload.pages.map((page) => {
          const included = upload.selectedPages.includes(page.pageNumber);
          return (
            <label
              className={`cbt-page-thumb${included ? " is-included" : " is-excluded"}`}
              key={page.pageNumber}
            >
              <input
                checked={included}
                disabled={upload.loading}
                onChange={() => onToggle(kind, page.pageNumber)}
                type="checkbox"
              />
              <Image
                alt={`PDF page ${page.pageNumber} preview`}
                height={180}
                src={page.thumbnail}
                unoptimized
                width={135}
              />
              <span>
                Page {page.pageNumber}
                {included ? <Check aria-hidden="true" size={14} /> : <X aria-hidden="true" size={14} />}
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

export function CbtPractice({
  candidateName,
  attempts,
  today,
  isSaving,
  onSaveAttempt,
}: {
  candidateName: string;
  attempts: CbtAttempt[];
  today: string;
  isSaving: boolean;
  onSaveAttempt: (action: CbtAction) => Promise<boolean>;
}) {
  const [view, setView] = useState<View>("library");
  const [papers, setPapers] = useState<PracticePaper[]>([]);
  const [notifications, setNotifications] = useState<
    PracticePaperNotification[]
  >([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsError, setNotificationsError] = useState("");
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);
  const [loadingPaperId, setLoadingPaperId] = useState<string | null>(null);
  const [isSavingPaper, setIsSavingPaper] = useState(false);
  const [paperSaveProgress, setPaperSaveProgress] =
    useState<PracticePaperUploadProgress>({
      percentage: 0,
      phase: "compressing",
    });
  const [currentStudyDate, setCurrentStudyDate] = useState(today);
  const [scheduledDateDraft, setScheduledDateDraft] = useState("");
  const [paperScheduleDrafts, setPaperScheduleDrafts] =
    useState<Record<string, string>>({});
  const [testType, setTestType] = useState<PracticeTestType | null>(null);
  const [chapterWiseSubject, setChapterWiseSubject] =
    useState<ChapterWiseSubject | "">("");
  const [selectedChapterNames, setSelectedChapterNames] = useState<string[]>([]);
  const [subjectRanges, setSubjectRanges] = useState<SubjectQuestionRange[]>([]);
  const [paperTitle, setPaperTitle] = useState("");
  const [chapterNamesDraft, setChapterNamesDraft] =
    useState<Partial<Record<PracticeSubject, string>>>({});
  const [durationDraft, setDurationDraft] = useState("180");
  const [marksDraft, setMarksDraft] = useState("4");
  const [negativeDraft, setNegativeDraft] = useState("1");
  const [questionUpload, setQuestionUpload] = useState<UploadDraft>(emptyUpload);
  const [answerUpload, setAnswerUpload] = useState<UploadDraft>(emptyUpload);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [reviewFilter, setReviewFilter] = useState<"all" | "unmatched">("all");
  const [reviewPage, setReviewPage] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [libraryError, setLibraryError] = useState("");
  const [selectedUpcomingPaper, setSelectedUpcomingPaper] =
    useState<PracticePaper | null>(null);
  const [upcomingTimerNow, setUpcomingTimerNow] = useState(0);
  const [upcomingTimerSoundError, setUpcomingTimerSoundError] = useState("");
  const [activePaper, setActivePaper] = useState<PracticePaper | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [activeSubject, setActiveSubject] = useState<SubjectFilter>("All");
  const [answers, setAnswers] = useState<Record<string, PracticeAnswer>>({});
  const [markedQuestions, setMarkedQuestions] = useState<Record<string, boolean>>({});
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [attemptDate, setAttemptDate] = useState(today);
  const [showSubmitConfirmation, setShowSubmitConfirmation] = useState(false);
  const [showExitConfirmation, setShowExitConfirmation] = useState(false);
  const [hasReadDeclaration, setHasReadDeclaration] = useState(false);
  const [hasPausedAttempt, setHasPausedAttempt] = useState(false);
  const [result, setResult] = useState<CbtAttempt | null>(null);
  const [resultSubjectFilter, setResultSubjectFilter] =
    useState<ResultSubjectFilter>("All");
  const [activeResultSection, setActiveResultSection] =
    useState<ResultSection>("summary");
  const [selectedResultQuestionId, setSelectedResultQuestionId] =
    useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<CbtAction | null>(null);
  const [resultSaved, setResultSaved] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [showPalette, setShowPalette] = useState(false);
  const [questionImageZoom, setQuestionImageZoom] = useState(1);
  const [visitedQuestions, setVisitedQuestions] = useState<Record<string, boolean>>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isVerifyingAnswerKey, setIsVerifyingAnswerKey] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [verificationResult, setVerificationResult] =
    useState<VerifiedAnswerResult | null>(null);
  const timerDeadline = useRef(0);
  const upcomingTimerAudioContext = useRef<AudioContext | null>(null);
  const submitStarted = useRef(false);
  const intentionallyExitingFullscreen = useRef(false);
  const wasHiddenDuringAttempt = useRef(false);
  const refreshingPapers = useRef(false);
  const refreshingNotifications = useRef(false);

  useEffect(() => {
    if (!selectedUpcomingPaper) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedUpcomingPaper(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedUpcomingPaper]);

  useEffect(() => {
    if (!selectedUpcomingPaper) {
      return;
    }

    let intervalId: number | undefined;
    const firstTickDelay = 1000 - (Date.now() % 1000);
    const updateTimer = () => {
      const now = Date.now();
      setUpcomingTimerNow(now);
      if (
        !selectedUpcomingPaper.scheduledAttemptDate ||
        getScheduledAttemptWindow(
          selectedUpcomingPaper.scheduledAttemptDate,
          now,
        ).status === "closed"
      ) {
        return;
      }

      const audioContext = upcomingTimerAudioContext.current;
      if (!audioContext || audioContext.state !== "running") {
        return;
      }
      try {
        const startAt = audioContext.currentTime;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.04, startAt + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.045);
        oscillator.frequency.setValueAtTime(880, startAt);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(startAt);
        oscillator.stop(startAt + 0.05);
      } catch {
        setUpcomingTimerSoundError(
          "The timer sound is unavailable in this browser.",
        );
      }
    };
    const timeoutId = window.setTimeout(() => {
      updateTimer();
      intervalId = window.setInterval(
        updateTimer,
        1000,
      );
    }, firstTickDelay);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, [selectedUpcomingPaper]);

  const unreadNotificationCount = notifications.filter(
    (notification) => !notification.readAt,
  ).length;

  useEffect(() => {
    let active = true;
    const refreshNotifications = async () => {
      if (refreshingNotifications.current) {
        return;
      }
      refreshingNotifications.current = true;
      try {
        const nextNotifications = await listPracticePaperNotifications();
        if (active) {
          setNotifications(nextNotifications);
          setNotificationsError("");
        }
      } catch (loadError) {
        if (active) {
          setNotificationsError(getErrorMessage(loadError));
        }
      } finally {
        refreshingNotifications.current = false;
      }
    };
    const refreshPapers = async () => {
      if (refreshingPapers.current) {
        return;
      }
      refreshingPapers.current = true;
      try {
        const studyDate = getDateKey(new Date());
        if (!active) {
          return;
        }
        setCurrentStudyDate(studyDate);
        const allLegacyPapers = await listLegacyPracticePapers();
        const legacyPapers = allLegacyPapers.filter(
          (paper) => !isPracticePaperExpired(paper, studyDate),
        );
        const remotePapers = await listRemotePracticePapers();
        const remoteById = new Map(
          remotePapers.map((paper) => [paper.id, paper]),
        );
        for (const paper of legacyPapers) {
          if (!remoteById.has(paper.id)) {
            remoteById.set(paper.id, await syncPracticePaper(paper));
          }
        }
        if (allLegacyPapers.length > 0) {
          await clearLegacyPracticePapers();
        }
        if (active) {
          setPapers(
            [...remoteById.values()].sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            ),
          );
          setLibraryError("");
        }
      } catch (loadError) {
        if (active) {
          setLibraryError(getErrorMessage(loadError));
        }
      } finally {
        refreshingPapers.current = false;
      }
    };
    const checkMissedDates = () => {
      if (document.visibilityState === "visible") {
        void refreshPapers();
        void refreshNotifications();
      }
    };
    void refreshPapers();
    void refreshNotifications();
    const intervalId = window.setInterval(checkMissedDates, 60_000);
    window.addEventListener("focus", checkMissedDates);
    document.addEventListener("visibilitychange", checkMissedDates);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", checkMissedDates);
      document.removeEventListener("visibilitychange", checkMissedDates);
    };
  }, []);

  useEffect(() => {
    if (!showNotifications) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowNotifications(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showNotifications]);

  useEffect(() => {
    if (!isFullscreen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isFullscreen]);

  const openExitConfirmation = useCallback(() => {
    if (showExitConfirmation) {
      return;
    }
    const secondsLeft =
      timerDeadline.current > 0
        ? secondsUntil(timerDeadline.current)
        : remainingSeconds;
    timerDeadline.current = 0;
    setShowSubmitConfirmation(false);
    setRemainingSeconds(secondsLeft);
    setShowExitConfirmation(true);
  }, [remainingSeconds, showExitConfirmation]);

  useEffect(() => {
    if (view !== "attempt") {
      return;
    }

    const handleFullscreenChange = () => {
      if (
        !document.fullscreenElement &&
        !intentionallyExitingFullscreen.current
      ) {
        openExitConfirmation();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        wasHiddenDuringAttempt.current = true;
      } else if (wasHiddenDuringAttempt.current) {
        wasHiddenDuringAttempt.current = false;
        openExitConfirmation();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [openExitConfirmation, view]);

  useEffect(() => {
    if (view !== "attempt") {
      return;
    }

    const warnBeforeClose = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeClose);
    return () => window.removeEventListener("beforeunload", warnBeforeClose);
  }, [view]);

  function requestExamFullscreen() {
    setError("");
    if (!document.documentElement.requestFullscreen) {
      setError("Your browser does not support full-screen tests. The test will continue in immersive mode.");
      return;
    }

    void document.documentElement.requestFullscreen().catch(() => {
      setError("Full screen was blocked by your browser. The test will continue in immersive mode.");
    });
  }

  function exitExamFullscreen() {
    intentionallyExitingFullscreen.current = true;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {
        setError("The browser could not exit full screen. Use your browser's full-screen control to leave it.");
      });
    }
  }

  const updateUpload = useCallback(
    (kind: PaperFileKind, updater: (current: UploadDraft) => UploadDraft) => {
      if (kind === "questions") {
        setQuestionUpload(updater);
      } else {
        setAnswerUpload(updater);
      }
    },
    [],
  );

  async function handlePdfChange(
    kind: PaperFileKind,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setError("");
    updateUpload(kind, () => ({
      ...emptyUpload(),
      file,
      loading: true,
      progress: "Preparing page previews…",
    }));
    if (kind === "questions") {
      setPaperTitle(file.name.replace(/\.pdf$/i, ""));
    } else {
      setVerificationResult(null);
      setVerificationError("");
    }

    try {
      const previews = await renderPdfPagePreviews(file, (page, total) => {
        updateUpload(kind, (current) => ({
          ...current,
          progress: `Rendering page ${page} of ${total}`,
        }));
      });
      updateUpload(kind, (current) => ({
        ...current,
        pages: previews,
        selectedPages: previews.map((page) => page.pageNumber),
        loading: false,
        progress: "",
      }));
    } catch (loadError) {
      updateUpload(kind, () => emptyUpload());
      setError(getErrorMessage(loadError));
    }
  }

  function togglePage(kind: PaperFileKind, pageNumber: number) {
    updateUpload(kind, (current) => ({
      ...current,
      selectedPages: current.selectedPages.includes(pageNumber)
        ? current.selectedPages.filter((number) => number !== pageNumber)
        : [...current.selectedPages, pageNumber],
    }));
  }

  function selectAllPages(kind: PaperFileKind, selected: boolean) {
    updateUpload(kind, (current) => ({
      ...current,
      selectedPages: selected
        ? current.pages.map((page) => page.pageNumber)
        : [],
    }));
  }

  async function processSelectedPages() {
    if (
      testType === "chapter-wise" &&
      (!chapterWiseSubject || selectedChapterNames.length === 0)
    ) {
      setError("Choose one subject and at least one chapter before extracting questions.");
      return;
    }
    if (!questionUpload.file || !answerUpload.file) {
      setError("Choose both the question PDF and answer-key PDF.");
      return;
    }
    if (questionUpload.selectedPages.length === 0 || answerUpload.selectedPages.length === 0) {
      setError("Keep at least one page selected in each PDF.");
      return;
    }

    setError("");
    setIsProcessing(true);
    try {
      const extracted = await buildQuestionImages(
        questionUpload.file,
        questionUpload.selectedPages,
        answerUpload.file,
        answerUpload.selectedPages,
        (label, page, total) => setProgress(`${label}: ${page} of ${total}`),
      );
      const draftQuestions = extracted.map((question) => ({
        ...question,
        id: crypto.randomUUID(),
      }));
      setQuestions(draftQuestions);
      setChapterNamesDraft({});
      if (
        testType === "part-test" ||
        testType === "custom" ||
        testType === "chapter-wise"
      ) {
        const questionNumbers = draftQuestions.map((question) => question.number);
        const fixedSubject =
          testType === "chapter-wise" && chapterWiseSubject
            ? getChapterWisePracticeSubject(chapterWiseSubject)
            : "";
        setSubjectRanges([
          {
            id: crypto.randomUUID(),
            from: String(Math.min(...questionNumbers)),
            to: String(Math.max(...questionNumbers)),
            subject: fixedSubject,
          },
        ]);
      } else {
        setSubjectRanges([]);
      }
      setVerificationResult(null);
      setVerificationError("");
      setReviewPage(0);
      setReviewFilter("all");
      setView("review");
    } catch (processError) {
      setError(getErrorMessage(processError));
    } finally {
      setIsProcessing(false);
      setProgress("");
    }
  }

  const isExplicitSubjectMapping =
    testType === "part-test" ||
    testType === "custom" ||
    testType === "chapter-wise";
  const subjectMapping = useMemo(
    () => applyQuestionSubjectRanges(questions, subjectRanges),
    [questions, subjectRanges],
  );
  const chapterSubjects = subjectNames.filter((subject) =>
    (isExplicitSubjectMapping ? subjectMapping.questions : questions).some(
      (question) => question.subject === subject,
    ),
  );
  const mappedQuestionSubjects = useMemo(
    () =>
      new Map(
        subjectMapping.questions.map((question) => [
          question.id,
          question.subject,
        ] as const),
      ),
    [subjectMapping.questions],
  );
  const unmatchedCount = questions.filter(
    (question) => question.correctAnswer === null,
  ).length;
  const visibleReviewQuestions = useMemo(() => {
    const filtered =
      reviewFilter === "unmatched"
        ? questions.filter((question) => question.correctAnswer === null)
        : questions;
    return {
      filtered,
      pageQuestions: filtered.slice(reviewPage * 20, reviewPage * 20 + 20),
    };
  }, [questions, reviewFilter, reviewPage]);

  function updateQuestion(
    questionId: string,
    change: Partial<Pick<DraftQuestion, "subject" | "correctAnswer">>,
  ) {
    if ("correctAnswer" in change) {
      setVerificationResult(null);
      setVerificationError("");
    }
    setQuestions((current) =>
      current.map((question) =>
        question.id === questionId ? { ...question, ...change } : question,
      ),
    );
  }

  function updateSubjectRange(
    index: number,
    field: "from" | "to" | "subject",
    value: string,
  ) {
    if (field === "subject") {
      const subject = subjectNames.find((item) => item === value) ?? "";
      setSubjectRanges((current) =>
        current.map((range, rangeIndex) =>
          rangeIndex === index ? { ...range, subject } : range,
        ),
      );
      return;
    }

    setSubjectRanges((current) =>
      current.map((range, rangeIndex) =>
        rangeIndex === index ? { ...range, [field]: value } : range,
      ),
    );
  }

  async function verifyAnswerKey() {
    if (questions.length === 0) {
      setVerificationError("Extract questions before checking the answer key.");
      return;
    }

    setIsVerifyingAnswerKey(true);
    setVerificationError("");
    setVerificationResult(null);
    try {
      const response = await fetch("/api/cbt/verify-answer-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedQuestionNumbers: questions.map((question) => question.number),
          systemEntries: questions.map((question) => ({
            questionNumber: question.number,
            answer: question.correctAnswer,
          })),
        }),
      });
      if (!response.ok) {
        let errorBody: unknown = null;
        try {
          errorBody = await response.json();
        } catch {
          errorBody = null;
        }
        throw new Error(
          getApiErrorMessage(errorBody) ??
            `Answer-key verification failed (${response.status}).`,
        );
      }
      let responseResult: unknown;
      try {
        responseResult = await response.json();
      } catch {
        throw new Error("The answer-key check returned an invalid response.");
      }
      const parsedResult =
        systemAnswerVerificationResultSchema.safeParse(responseResult);
      if (!parsedResult.success) {
        throw new Error("The answer-key check returned an unexpected result.");
      }
      setVerificationResult({
        ...parsedResult.data,
        answerSignature: getAnswerSignature(questions),
      });
    } catch (verificationFailure) {
      setVerificationError(getErrorMessage(verificationFailure));
    } finally {
      setIsVerifyingAnswerKey(false);
    }
  }

  async function savePaper() {
    if (!paperTitle.trim()) {
      setError("Enter a name for this practice paper.");
      return;
    }
    if (questions.length === 0 || unmatchedCount > 0) {
      setError(
        unmatchedCount > 0
          ? "Match every question with an answer before saving."
          : "No questions are ready to save.",
      );
      return;
    }
    if (!testType) {
      setError("Choose a test type before saving this practice paper.");
      return;
    }
    if (
      testType === "chapter-wise" &&
      (!chapterWiseSubject || selectedChapterNames.length === 0)
    ) {
      setError("Choose one subject and at least one chapter for this test.");
      return;
    }
    if (
      isExplicitSubjectMapping &&
      (subjectMapping.invalidRangeIds.length > 0 ||
        subjectMapping.unassignedNumbers.length > 0 ||
        subjectMapping.overlappingNumbers.length > 0)
    ) {
      setError(
        "Assign every question to exactly one subject using valid question ranges.",
      );
      return;
    }
    if (
      !verificationResult?.verified ||
      verificationResult.answerSignature !== getAnswerSignature(questions)
    ) {
      setError("Run and pass answer-key verification before saving.");
      return;
    }

    const durationMinutes = Number(durationDraft);
    const marksPerCorrect = Number(marksDraft);
    const negativeMarksPerWrong = Number(negativeDraft);
    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > 180 ||
      !Number.isInteger(marksPerCorrect) ||
      marksPerCorrect < 0 ||
      marksPerCorrect > 10 ||
      !Number.isInteger(negativeMarksPerWrong) ||
      negativeMarksPerWrong < 0 ||
      negativeMarksPerWrong > 10
    ) {
      setError("Check the duration and scoring values before saving.");
      return;
    }
    const studyDate = getDateKey(new Date());
    if (
      scheduledDateDraft &&
      (!isValidPracticeDateKey(scheduledDateDraft) ||
        scheduledDateDraft < studyDate)
    ) {
      setError("Choose today or a future date for this practice paper.");
      return;
    }

    setError("");
    const questionsToSave: DraftQuestion[] = isExplicitSubjectMapping
      ? subjectMapping.questions.flatMap((question) =>
          question.subject ? [{ ...question, subject: question.subject }] : [],
        )
      : questions;
    const subjectsInPaper = new Set(
      questionsToSave.map((question) => question.subject),
    );
    const chapterNamesBySubject = subjectNames.reduce<
      Partial<Record<PracticeSubject, string>>
    >((chapters, subject) => {
      const chapterNames = chapterNamesDraft[subject]?.trim();
      if (subjectsInPaper.has(subject) && chapterNames) {
        chapters[subject] = chapterNames;
      }
      return chapters;
    }, {});
    const chapterWiseDetails =
      testType === "chapter-wise" && chapterWiseSubject
        ? {
            subject: chapterWiseSubject,
            chapters: selectedChapterNames,
          }
        : undefined;
    const paper: PracticePaper = {
      id: crypto.randomUUID(),
      title: paperTitle.trim(),
      testType,
      durationMinutes,
      marksPerCorrect,
      negativeMarksPerWrong,
      ...(Object.keys(chapterNamesBySubject).length > 0
        ? { chapterNamesBySubject }
        : {}),
      ...(chapterWiseDetails ? { chapterWiseDetails } : {}),
      answerKeyVerification: {
        verified: true,
        method: "system",
        expectedCount: verificationResult.expectedCount,
        matchedCount: verificationResult.matchedCount,
        verifiedAt: new Date().toISOString(),
      },
      questions: questionsToSave,
      createdAt: new Date().toISOString(),
      ...(scheduledDateDraft
        ? { scheduledAttemptDate: scheduledDateDraft }
        : {}),
    };

    setIsSavingPaper(true);
    setPaperSaveProgress({ percentage: 0, phase: "compressing" });
    try {
      await syncPracticePaper(paper, setPaperSaveProgress);
      setPapers((current) =>
        [paper, ...current].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
      setQuestionUpload(emptyUpload());
      setAnswerUpload(emptyUpload());
      setQuestions([]);
      setSubjectRanges([]);
      setChapterNamesDraft({});
      setTestType(null);
      setChapterWiseSubject("");
      setSelectedChapterNames([]);
      setScheduledDateDraft("");
      setView("library");
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setIsSavingPaper(false);
    }
  }

  async function removePaper(paperId: string) {
    const paper = papers.find((item) => item.id === paperId);
    if (
      !paper ||
      !window.confirm(`Remove "${paper.title}" and its saved question images?`)
    ) {
      return;
    }
    try {
      await deleteRemotePracticePaper(paperId);
      setPapers((current) => current.filter((item) => item.id !== paperId));
    } catch (deleteError) {
      setLibraryError(getErrorMessage(deleteError));
    }
  }

  async function markNotificationRead(notificationId: string) {
    try {
      const { readAt } =
        await markPracticePaperNotificationRead(notificationId);
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId
            ? { ...notification, readAt }
            : notification,
        ),
      );
      setNotificationsError("");
    } catch (readError) {
      setNotificationsError(getErrorMessage(readError));
    }
  }

  async function markAllNotificationsRead() {
    setIsMarkingAllRead(true);
    try {
      const readAt = await markAllPracticePaperNotificationsRead();
      setNotifications((current) =>
        current.map((notification) => notification.readAt
          ? notification
          : { ...notification, readAt }),
      );
      setNotificationsError("");
    } catch (readError) {
      setNotificationsError(getErrorMessage(readError));
    } finally {
      setIsMarkingAllRead(false);
    }
  }

  async function scheduleExistingPaper(paper: PracticePaper) {
    const scheduledDate = paperScheduleDrafts[paper.id] ?? "";
    if (!scheduledDate) {
      setLibraryError("Choose an attempt date before scheduling this paper.");
      return;
    }
    try {
      const scheduledPaper = await scheduleRemotePracticePaper(
        paper.id,
        scheduledDate,
      );
      setPapers((current) =>
        current.map((item) =>
          item.id === paper.id
            ? {
                ...item,
                scheduledAttemptDate: scheduledPaper.scheduledAttemptDate,
              }
            : item,
        ),
      );
      setPaperScheduleDrafts((current) => {
        const next = { ...current };
        delete next[paper.id];
        return next;
      });
      setLibraryError("");
    } catch (scheduleError) {
      setLibraryError(getErrorMessage(scheduleError));
    }
  }

  function resumeUpcomingTimerAudio() {
    try {
      if (!window.AudioContext) {
        setUpcomingTimerSoundError("This browser does not support timer sounds.");
        return;
      }

      const audioContext =
        upcomingTimerAudioContext.current ?? new window.AudioContext();
      upcomingTimerAudioContext.current = audioContext;
      void audioContext
        .resume()
        .then(() => {
          setUpcomingTimerSoundError("");
        })
        .catch(() => {
          setUpcomingTimerSoundError(
            "The browser blocked the timer sound. Close and reopen this window to try again.",
          );
        });
    } catch {
      setUpcomingTimerSoundError("The timer sound is unavailable in this browser.");
    }
  }

  function openUpcomingPaper(paper: PracticePaper) {
    setSelectedUpcomingPaper(paper);
    setUpcomingTimerSoundError("");
    resumeUpcomingTimerAudio();
  }

  async function startPaper(paper: PracticePaper) {
    if (paper.scheduledAttemptDate && !paper.attemptStartedOn) {
      const windowState = getScheduledAttemptWindow(
        paper.scheduledAttemptDate,
        new Date(),
      );
      if (windowState.status !== "open") {
        setLibraryError(
          windowState.status === "upcoming"
            ? `This scheduled test opens at 12:00 AM India time on ${formatAttemptDate(paper.scheduledAttemptDate)}.`
            : "This scheduled test's two-day attempt window has closed.",
        );
        return;
      }
    }
    if (
      hasPausedAttempt &&
      activePaper &&
      !window.confirm(
        `Starting a new test will discard your paused attempt on "${activePaper.title}". Continue?`,
      )
    ) {
      return;
    }
    if (paper.answerKeyVerification?.verified !== true) {
      setLibraryError(
        "This paper has not passed the system answer-key check. Re-import it to check the key.",
      );
      return;
    }
    if (paper.questions.length === 0) {
      setLibraryError("This practice paper has no questions and cannot be started.");
      return;
    }
    if (paper.questions.some((question) => !question.correctAnswer)) {
      setLibraryError("This paper has unmatched answers. Re-import it and check the answer key.");
      return;
    }
    setLibraryError("");
    setError("");
    setLoadingPaperId(paper.id);
    try {
      let paperWithImages = paper;
      if (paper.remoteImagesAvailable) {
        paperWithImages = await loadRemotePaperImages(
          paper as RemotePracticePaper,
        );
        setPapers((current) =>
          current.map((item) =>
            item.id === paper.id ? paperWithImages : item,
          ),
        );
      }
      intentionallyExitingFullscreen.current = false;
      wasHiddenDuringAttempt.current = false;
      setActivePaper(paperWithImages);
      setQuestionIndex(0);
      setActiveSubject(getResultSubject(paperWithImages.questions[0].subject));
      setAnswers({});
      setMarkedQuestions({});
      setVisitedQuestions({ [paperWithImages.questions[0].id]: true });
      setQuestionImageZoom(1);
      setTimeSpent({});
      setAttemptDate(today);
      setRemainingSeconds(paperWithImages.durationMinutes * 60);
      timerDeadline.current = 0;
      submitStarted.current = false;
      setResult(null);
      setPendingSave(null);
      setResultSaved(false);
      setShowExitConfirmation(false);
      setHasReadDeclaration(false);
      setHasPausedAttempt(false);
      setIsFullscreen(false);
      setView("instructions");
    } catch (startError) {
      setLibraryError(getErrorMessage(startError));
    } finally {
      setLoadingPaperId(null);
    }
  }

  async function beginPaperAttempt() {
    if (!activePaper || !hasReadDeclaration) {
      return;
    }
    const studyDate = getDateKey(new Date());
    try {
      const startedPaper = await recordRemotePracticePaperAttemptStart(
        activePaper.id,
        studyDate,
      );
      const updatedPaper = {
        ...activePaper,
        attemptStartedOn: startedPaper.attemptStartedOn,
      };
      setActivePaper(updatedPaper);
      setPapers((current) =>
        current.map((paper) =>
          paper.id === startedPaper.id ? updatedPaper : paper,
        ),
      );
    } catch (attemptError) {
      setLibraryError(getErrorMessage(attemptError));
      setView("library");
      return;
    }
    setAttemptDate(studyDate);
    setRemainingSeconds(activePaper.durationMinutes * 60);
    timerDeadline.current = timerDeadlineAfter(activePaper.durationMinutes * 60);
    submitStarted.current = false;
    intentionallyExitingFullscreen.current = false;
    wasHiddenDuringAttempt.current = false;
    setIsFullscreen(true);
    requestExamFullscreen();
    setView("attempt");
  }

  function resumeAttempt() {
    if (!activePaper) {
      return;
    }
    intentionallyExitingFullscreen.current = false;
    wasHiddenDuringAttempt.current = false;
    timerDeadline.current = timerDeadlineAfter(remainingSeconds);
    setShowExitConfirmation(false);
    setHasPausedAttempt(false);
    setIsFullscreen(true);
    requestExamFullscreen();
    setView("attempt");
  }

  function leaveAttempt() {
    exitExamFullscreen();
    setShowExitConfirmation(false);
    setHasPausedAttempt(true);
    setIsFullscreen(false);
    setView("library");
  }

  const questionResults = useMemo<CbtQuestionResult[]>(
    () =>
      activePaper?.questions.map((question) => ({
        questionId: question.id,
        questionNumber: question.number,
        subject: question.subject,
        selectedAnswer: answers[question.id] ?? null,
        correctAnswer: question.correctAnswer ?? "A",
        timeSpentSeconds: timeSpent[question.id] ?? 0,
        markedForReview: markedQuestions[question.id] ?? false,
      })) ?? [],
    [activePaper, answers, markedQuestions, timeSpent],
  );

  const submitAttempt = useCallback(async () => {
    if (!activePaper || submitStarted.current) {
      return;
    }
    submitStarted.current = true;
    const timeLimitSeconds = activePaper.durationMinutes * 60;
    const timeTakenSeconds = Math.max(
      0,
      Math.min(
        timeLimitSeconds,
        timeLimitSeconds - secondsUntil(timerDeadline.current),
      ),
    );
    const correctCount = questionResults.filter(
      (question) => question.selectedAnswer === question.correctAnswer,
    ).length;
    const incorrectCount = questionResults.filter(
      (question) =>
        question.selectedAnswer !== null &&
        question.selectedAnswer !== question.correctAnswer,
    ).length;
    const skippedCount =
      questionResults.length - correctCount - incorrectCount;
    const negativeMarks =
      incorrectCount * activePaper.negativeMarksPerWrong;
    const attempt: CbtAttempt = {
      id: crypto.randomUUID(),
      paperId: activePaper.id,
      paperName: activePaper.title,
      testType: activePaper.testType,
      ...(activePaper.chapterNamesBySubject
        ? { chapterNamesBySubject: activePaper.chapterNamesBySubject }
        : {}),
      ...(activePaper.chapterWiseDetails
        ? { chapterWiseDetails: activePaper.chapterWiseDetails }
        : {}),
      attemptedOn: attemptDate,
      timeLimitSeconds,
      timeTakenSeconds,
      marksPerCorrect: activePaper.marksPerCorrect,
      negativeMarksPerWrong: activePaper.negativeMarksPerWrong,
      correctCount,
      incorrectCount,
      skippedCount,
      negativeMarks,
      score: correctCount * activePaper.marksPerCorrect - negativeMarks,
      questionResults,
      createdAt: new Date().toISOString(),
    };
    const action: CbtAction = {
      type: "save-cbt-attempt",
      id: attempt.id,
      paperId: activePaper.id,
      paperName: activePaper.title,
      testType: activePaper.testType,
      ...(activePaper.chapterNamesBySubject
        ? { chapterNamesBySubject: activePaper.chapterNamesBySubject }
        : {}),
      ...(activePaper.chapterWiseDetails
        ? { chapterWiseDetails: activePaper.chapterWiseDetails }
        : {}),
      attemptedOn: attempt.attemptedOn,
      timeLimitSeconds: attempt.timeLimitSeconds,
      timeTakenSeconds: attempt.timeTakenSeconds,
      marksPerCorrect: attempt.marksPerCorrect,
      negativeMarksPerWrong: attempt.negativeMarksPerWrong,
      questionResults: attempt.questionResults,
    };

    setResult(attempt);
    setResultSubjectFilter("All");
    setActiveResultSection("summary");
    setSelectedResultQuestionId(null);
    setShowExitConfirmation(false);
    exitExamFullscreen();
    setIsFullscreen(false);
    setView("result");
    const saved = await onSaveAttempt(action);
    setResultSaved(saved);
    setPendingSave(saved ? null : action);
  }, [
    activePaper,
    attemptDate,
    onSaveAttempt,
    questionResults,
  ]);

  useEffect(() => {
    if (view !== "attempt" || !activePaper || showExitConfirmation) {
      return;
    }
    const timerId = window.setInterval(() => {
      const secondsLeft = Math.max(
        0,
        Math.ceil((timerDeadline.current - Date.now()) / 1000),
      );
      setRemainingSeconds(secondsLeft);
      if (document.visibilityState === "visible") {
        const question = activePaper.questions[questionIndex];
        if (question) {
          setTimeSpent((current) => ({
            ...current,
            [question.id]: (current[question.id] ?? 0) + 1,
          }));
        }
      }
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [activePaper, questionIndex, showExitConfirmation, view]);

  useEffect(() => {
    if (view === "attempt" && remainingSeconds === 0 && !showExitConfirmation) {
      void submitAttempt();
    }
  }, [remainingSeconds, showExitConfirmation, submitAttempt, view]);

  const currentQuestion = activePaper?.questions[questionIndex] ?? null;
  const visibleQuestionIndexes = useMemo(() => {
    if (!activePaper) {
      return [];
    }
    return activePaper.questions.flatMap((question, index) =>
      activeSubject === "All" || getResultSubject(question.subject) === activeSubject
        ? [index]
        : [],
    );
  }, [activePaper, activeSubject]);

  function selectSubject(subject: SubjectFilter) {
    setActiveSubject(subject);
    if (!activePaper) {
      return;
    }
    const index = activePaper.questions.findIndex(
      (question) => subject === "All" || getResultSubject(question.subject) === subject,
    );
    if (index >= 0) {
      goToQuestion(index);
    }
  }

  const goToQuestion = useCallback((index: number) => {
    if (activePaper && index >= 0 && index < activePaper.questions.length) {
      const question = activePaper.questions[index];
      setQuestionIndex(index);
      setActiveSubject(getResultSubject(question.subject));
      setVisitedQuestions((current) => ({ ...current, [question.id]: true }));
      setQuestionImageZoom(1);
    }
  }, [activePaper]);

  const chooseAnswer = useCallback((answer: PracticeAnswer) => {
    if (currentQuestion) {
      setAnswers((current) => ({
        ...current,
        [currentQuestion.id]: answer,
      }));
    }
  }, [currentQuestion]);

  function clearAnswer() {
    if (!currentQuestion) {
      return;
    }
    setAnswers((current) => {
      const updated = { ...current };
      delete updated[currentQuestion.id];
      return updated;
    });
  }

  const toggleMarked = useCallback(() => {
    if (!currentQuestion) {
      return;
    }
    setMarkedQuestions((current) => ({
      ...current,
      [currentQuestion.id]: !current[currentQuestion.id],
    }));
  }, [currentQuestion]);

  useEffect(() => {
    if (view !== "attempt") {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)
      ) {
        return;
      }
      const answerIndex = ["a", "b", "c", "d"].indexOf(event.key.toLowerCase());
      if (answerIndex >= 0) {
        event.preventDefault();
        chooseAnswer(answerOptions[answerIndex]);
      } else if (event.key === "Escape" && isFullscreen) {
        event.preventDefault();
        openExitConfirmation();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goToQuestion(questionIndex + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToQuestion(questionIndex - 1);
      } else if (event.key.toLowerCase() === "m") {
        event.preventDefault();
        toggleMarked();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activePaper,
    chooseAnswer,
    currentQuestion,
    goToQuestion,
    isFullscreen,
    openExitConfirmation,
    questionIndex,
    toggleMarked,
    view,
  ]);

  async function retrySavingAttempt() {
    if (!pendingSave) {
      return;
    }
    const saved = await onSaveAttempt(pendingSave);
    setResultSaved(saved);
    if (saved) {
      setPendingSave(null);
    }
  }

  async function downloadResultReport() {
    if (!result) {
      return;
    }
    setDownloadError("");
    try {
      await downloadCbtResultPdf({
        candidateName,
        attempt: result,
        testType: result.testType ?? activePaper?.testType ?? null,
      });
    } catch (downloadFailure) {
      setDownloadError(getErrorMessage(downloadFailure));
    }
  }

  function openPastAttempt(attempt: CbtAttempt) {
    setActivePaper(papers.find((paper) => paper.id === attempt.paperId) ?? null);
    setResult(attempt);
    setResultSubjectFilter("All");
    setActiveResultSection("summary");
    setSelectedResultQuestionId(null);
    setShowPalette(false);
    setIsFullscreen(false);
    setPendingSave(null);
    setResultSaved(true);
    setView("result");
  }

  const subjectStats = useMemo(() => {
    if (!result) {
      return [];
    }
    return subjectNames
      .map((subject) => {
        const subjectQuestions = result.questionResults.filter(
          (question) => question.subject === subject,
        );
        const correct = subjectQuestions.filter(
          (question) => getQuestionResultStatus(question) === "correct",
        ).length;
        const incorrect = subjectQuestions.filter(
          (question) => getQuestionResultStatus(question) === "incorrect",
        ).length;
        const attempted = correct + incorrect;
        return {
          subject,
          total: subjectQuestions.length,
          correct,
          incorrect,
          skipped: subjectQuestions.length - attempted,
          score:
            correct * result.marksPerCorrect -
            incorrect * result.negativeMarksPerWrong,
          maxScore: subjectQuestions.length * result.marksPerCorrect,
          accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : 0,
          timeTaken: subjectQuestions.reduce(
            (total, question) => total + question.timeSpentSeconds,
            0,
          ),
        };
      })
      .filter((subject) => subject.total > 0);
  }, [result]);
  const resultQuestions = useMemo(() => {
    if (!result) {
      return [];
    }
    return result.questionResults.filter(
      (question) =>
        resultSubjectFilter === "All" ||
        getResultSubject(question.subject) === resultSubjectFilter,
    );
  }, [result, resultSubjectFilter]);
  const selectedResultQuestion =
    resultQuestions.find((question) => question.questionId === selectedResultQuestionId) ??
    resultQuestions[0] ??
    null;
  const selectedResultQuestionSource =
    activePaper?.questions.find(
      (question) => question.id === selectedResultQuestion?.questionId,
    ) ?? null;
  const recentAttempts = useMemo(
    () => [...attempts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [attempts],
  );
  const availablePapers = useMemo(
    () =>
      papers.filter(
        (paper) => !attempts.some((attempt) => attempt.paperId === paper.id),
      ),
    [attempts, papers],
  );
  const upcomingPapers = useMemo(
    () =>
      availablePapers
        .filter((paper) => paper.scheduledAttemptDate)
        .sort((a, b) =>
          (a.scheduledAttemptDate ?? "").localeCompare(
            b.scheduledAttemptDate ?? "",
          ),
        ),
    [availablePapers],
  );
  const practicePapers = useMemo(
    () => availablePapers.filter((paper) => !paper.scheduledAttemptDate),
    [availablePapers],
  );
  const unsyncedResult =
    result && !attempts.some((attempt) => attempt.id === result.id)
      ? result
      : null;
  const notificationActivityCount =
    unreadNotificationCount + availablePapers.length + (unsyncedResult ? 1 : 0);
  const scoreTrends = useMemo(
    () =>
      practiceTestTypeOptions
        .slice()
        .sort(
          (a, b) =>
            practiceTestTypeTrendOrder[a.value] -
            practiceTestTypeTrendOrder[b.value],
        )
        .map((option) => {
          const points = recentAttempts
            .filter(
              (attempt) => getAttemptTestType(attempt, papers) === option.value,
            )
            .slice(0, 8)
            .reverse()
            .map((attempt, index, history) => {
              const maxScore =
                attempt.questionResults.length * attempt.marksPerCorrect;
              const percentage =
                maxScore > 0
                  ? Math.max(
                      0,
                      Math.min(100, (attempt.score / maxScore) * 100),
                    )
                  : 0;
              return {
                attempt,
                maxScore,
                percentage,
                x:
                  history.length === 1
                    ? 408
                    : 54 + (index * 714) / (history.length - 1),
                y: 174 - (percentage / 100) * 140,
              };
            });
          const latestChange =
            points.length > 1
              ? points[points.length - 1].percentage -
                points[points.length - 2].percentage
              : null;
          return { ...option, points, latestChange };
        }),
    [papers, recentAttempts],
  );
  const practiceStats = useMemo(() => {
    const outcomeCounts = { correct: 0, incorrect: 0, skipped: 0, marked: 0 };
    for (const attempt of attempts) {
      for (const question of attempt.questionResults) {
        if (question.selectedAnswer === null) {
          outcomeCounts.skipped += 1;
        } else if (question.selectedAnswer === question.correctAnswer) {
          outcomeCounts.correct += 1;
        } else {
          outcomeCounts.incorrect += 1;
        }
        if (question.markedForReview) {
          outcomeCounts.marked += 1;
        }
      }
    }

    return {
      averagePercentage:
        attempts.length > 0
          ? Math.round(
              attempts.reduce((total, attempt) => {
                const maxScore =
                  attempt.questionResults.length * attempt.marksPerCorrect;
                return (
                  total +
                  (maxScore > 0
                    ? Math.max(0, Math.min(100, (attempt.score / maxScore) * 100))
                    : 0)
                );
              }, 0) / attempts.length,
            )
          : 0,
      bestPercentage:
        Math.round(
          attempts.reduce((best, attempt) => {
            const maxScore =
              attempt.questionResults.length * attempt.marksPerCorrect;
            return Math.max(
              best,
              maxScore > 0
                ? Math.max(0, Math.min(100, (attempt.score / maxScore) * 100))
                : 0,
            );
          }, 0),
        ),
      outcomeCounts,
    };
  }, [attempts]);
  const outcomeTotal =
    practiceStats.outcomeCounts.correct +
    practiceStats.outcomeCounts.incorrect +
    practiceStats.outcomeCounts.skipped;
  if (
    (view === "instructions" || view === "test-details") &&
    activePaper
  ) {
    const subjectCounts = activePaper.questions.reduce<
      Partial<Record<Exclude<ResultSubjectFilter, "All">, number>>
    >((counts, question) => {
      const subject = getResultSubject(question.subject);
      counts[subject] = (counts[subject] ?? 0) + 1;
      return counts;
    }, {});
    const syllabusBreakdown = (
      ["Physics", "Chemistry", "Biology", "Other"] as const
    ).flatMap((subject) =>
      subjectCounts[subject]
        ? [{ subject, count: subjectCounts[subject] }]
        : [],
    );
    const maxMarks = activePaper.questions.length * activePaper.marksPerCorrect;
    const negativeMarking =
      activePaper.negativeMarksPerWrong > 0
        ? `${activePaper.negativeMarksPerWrong} mark${activePaper.negativeMarksPerWrong === 1 ? "" : "s"} deducted for each incorrect answer`
        : "There is no penalty for an incorrect answer";

    return (
      <section
        aria-labelledby="cbt-instructions-title"
        className="cbt-instructions-page"
      >
        <div className="cbt-instructions-card">
          <header className="cbt-instructions-header">
            <p className="eyebrow">
              {view === "instructions" ? "Step 1 of 2" : "Step 2 of 2"}
              {" · "}{activePaper.title}
            </p>
            <h1 id="cbt-instructions-title">
              {view === "instructions" ? "GENERAL INSTRUCTIONS" : "TEST DETAILS"}
            </h1>
            <p>
              Read the instructions for this practice test before you begin.
              Your timer starts only after you accept the declaration.
            </p>
          </header>

          {view === "instructions" ? (
            <div className="cbt-general-instructions">
              <h2>Please read the instructions carefully</h2>
              <ol>
                <li>
                  <strong>Question paper pattern:</strong> This paper contains{" "}
                  {activePaper.questions.length} compulsory questions.
                </li>
                <li>
                  <strong>Examination duration:</strong> You have{" "}
                  {activePaper.durationMinutes} minutes to complete the test.
                </li>
                <li>
                  <strong>Question format:</strong> Each question has one
                  correct response. Select the option you consider correct.
                </li>
                <li>
                  <strong>Marking scheme:</strong> A correct answer earns{" "}
                  {activePaper.marksPerCorrect} marks; {negativeMarking}.
                  The maximum score is {maxMarks} marks.
                </li>
              </ol>

              <section
                aria-label="Syllabus and question distribution"
                className="cbt-instruction-syllabus"
              >
                <h2>Question distribution</h2>
                <div>
                  {syllabusBreakdown.map(({ subject, count }) => (
                    <article key={subject}>
                      <strong>{subject}</strong>
                      <span>
                        {count} {count === 1 ? "question" : "questions"}
                      </span>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div
              aria-label="Detailed test instructions"
              className="cbt-instruction-scroll"
              tabIndex={0}
            >
              <section className="cbt-instruction-section">
                <h2>Test details</h2>
                <ul>
                  <li>
                    This test has {activePaper.questions.length} questions and
                    a time limit of {activePaper.durationMinutes} minutes.
                  </li>
                  <li>
                    Each correct response is worth {activePaper.marksPerCorrect}{" "}
                    marks; {negativeMarking}. Maximum score: {maxMarks}.
                  </li>
                  <li>
                    The question distribution is{" "}
                    {syllabusBreakdown
                      .map(({ subject, count }) => `${subject} (${count})`)
                      .join(", ")}.
                  </li>
                </ul>
              </section>

              <section className="cbt-instruction-section">
                <h2>Timer and test window</h2>
                <ul>
                  <li>
                    The countdown begins when you start and the test submits
                    automatically when the time reaches zero.
                  </li>
                  <li>
                    The test opens in full screen where your browser supports
                    it. If you leave full screen or switch away, you will be
                    asked whether to continue or leave the test.
                  </li>
                  <li>
                    Leaving pauses this attempt without saving a result. You
                    can resume it from the practice library.
                  </li>
                </ul>
              </section>

              <section className="cbt-instruction-section">
                <h2>Question palette</h2>
                <p>
                  Use the palette to jump to a question. Its color indicates the
                  current response status:
                </p>
                <ul className="cbt-instruction-status-list">
                  <li>
                    <span className="cbt-instruction-status is-unvisited">1</span>
                    <span>Not visited</span>
                  </li>
                  <li>
                    <span className="cbt-instruction-status is-unanswered">2</span>
                    <span>Visited, not answered</span>
                  </li>
                  <li>
                    <span className="cbt-instruction-status is-answered">3</span>
                    <span>Answered</span>
                  </li>
                  <li>
                    <span className="cbt-instruction-status is-marked">4</span>
                    <span>Marked for review</span>
                  </li>
                </ul>
              </section>

              <section className="cbt-instruction-section">
                <h2>Answering questions</h2>
                <ul>
                  <li>
                    Select an option to record your response. Use{" "}
                    <strong>Save &amp; Next</strong> to move to the next
                    question, or choose a question from the palette.
                  </li>
                  <li>
                    Use <strong>Mark for Review &amp; Next</strong> to flag a
                    question and continue. You can return to it later.
                  </li>
                  <li>
                    Use <strong>Clear Response</strong> to remove your selected
                    option.
                  </li>
                </ul>
              </section>

              <section className="cbt-instruction-section">
                <h2>Submitting the test</h2>
                <p>
                  Choose <strong>Submit Test</strong> from the question
                  palette when you are ready. You will see a confirmation
                  before the result is saved to your tracker.
                </p>
              </section>

              <section
                aria-labelledby="cbt-declaration-title"
                className="cbt-instruction-declaration"
              >
                <h2 id="cbt-declaration-title">Declaration</h2>
                <label>
                  <input
                    checked={hasReadDeclaration}
                    onChange={(event) =>
                      setHasReadDeclaration(event.target.checked)
                    }
                    type="checkbox"
                  />
                  <span>
                    I have read and understood these instructions, checked the
                    test duration and marking scheme, and am ready to begin
                    this practice test.
                  </span>
                </label>
              </section>
            </div>
          )}

          <footer className="cbt-instructions-actions">
            {view === "instructions" ? (
              <>
                <button
                  className="cbt-secondary-button"
                  onClick={() => setView("library")}
                  type="button"
                >
                  <ArrowLeft size={16} />
                  Practice library
                </button>
                <button
                  className="cbt-next-button"
                  onClick={() => setView("test-details")}
                  type="button"
                >
                  Read test details
                  <ArrowRight size={16} />
                </button>
              </>
            ) : (
              <>
                <button
                  className="cbt-secondary-button"
                  onClick={() => setView("instructions")}
                  type="button"
                >
                  <ArrowLeft size={16} />
                  Back
                </button>
                <button
                  className="cbt-submit-button"
                  disabled={!hasReadDeclaration}
                  onClick={beginPaperAttempt}
                  type="button"
                >
                  I Agree &amp; Start Test
                  <ArrowRight size={16} />
                </button>
              </>
            )}
          </footer>
        </div>
      </section>
    );
  }

  if (view === "attempt" && activePaper && currentQuestion) {
    const answeredCount = activePaper.questions.filter(
      (question) => answers[question.id] && !markedQuestions[question.id],
    ).length;
    const markedCount = activePaper.questions.filter(
      (question) => markedQuestions[question.id],
    ).length;
    const unansweredCount = activePaper.questions.filter(
      (question) =>
        !answers[question.id] &&
        !markedQuestions[question.id] &&
        visitedQuestions[question.id],
    ).length;
    const notVisitedCount = activePaper.questions.filter(
      (question) =>
        !visitedQuestions[question.id] &&
        !markedQuestions[question.id] &&
        !answers[question.id],
    ).length;
    const examSubjects = (["Biology", "Physics", "Chemistry", "Other"] as const)
      .filter((subject) =>
        activePaper.questions.some(
          (question) => getResultSubject(question.subject) === subject,
        ),
      );
    const statusClass = answers[currentQuestion.id]
      ? markedQuestions[currentQuestion.id]
        ? "answered-marked"
        : "answered"
      : markedQuestions[currentQuestion.id]
        ? "marked"
        : "unanswered";

    return (
      <section
        aria-label="CBT practice session"
        className={`cbt-exam${isFullscreen ? " is-fullscreen" : ""}`}
      >
        {error && <div className="alert cbt-exam-alert" role="alert">{error}</div>}
        <header className="cbt-exam-header">
          <div className="cbt-exam-title">
            <div>
              <strong>{activePaper.title}</strong>
              <span>
                {activePaper.questions.length} Questions · {activePaper.durationMinutes} min
              </span>
            </div>
          </div>
          <div className={`cbt-countdown${remainingSeconds <= 300 ? " is-low" : ""}`}>
            <Clock3 aria-hidden="true" size={18} />
            <strong aria-live="off">{formatClock(remainingSeconds)}</strong>
          </div>
          <button
            aria-expanded={showPalette}
            className="cbt-header-palette-button"
            onClick={() => setShowPalette((open) => !open)}
            type="button"
          >
            <PanelRight size={16} />
            Palette
          </button>
          <button
            aria-label="Show test exit options"
            className="cbt-fullscreen-toggle"
            onClick={openExitConfirmation}
            title="Show test exit options"
            type="button"
          >
            <Minimize2 size={17} />
          </button>
        </header>

        <div className="cbt-exam-body">
          <main className="cbt-question-panel">
            <nav aria-label="Subject sections" className="cbt-subject-tabs">
              {examSubjects.map((subject) => (
                <button
                  aria-pressed={activeSubject === subject}
                  className={activeSubject === subject ? "is-active" : ""}
                  key={subject}
                  onClick={() => selectSubject(subject)}
                  type="button"
                >
                  {subject}
                </button>
              ))}
            </nav>
            <div className="cbt-question-toolbar">
              <div>
                <h1>Question {currentQuestion.number}</h1>
                <p>{currentQuestion.subject}</p>
              </div>
              <div className="cbt-question-toolbar-tools">
                <div aria-label="Question image zoom controls" className="cbt-image-zoom-controls">
                  <button
                    aria-label="Zoom out"
                    disabled={questionImageZoom <= 1}
                    onClick={() =>
                      setQuestionImageZoom((scale) => Math.max(1, Number((scale - 0.1).toFixed(1))))
                    }
                    title="Zoom out"
                    type="button"
                  >
                    <Minus size={16} />
                  </button>
                  <span>{Math.round(questionImageZoom * 100)}%</span>
                  <button
                    aria-label="Zoom in"
                    disabled={questionImageZoom >= 3}
                    onClick={() =>
                      setQuestionImageZoom((scale) => Math.min(3, Number((scale + 0.2).toFixed(1))))
                    }
                    title="Zoom in"
                    type="button"
                  >
                    <Plus size={16} />
                  </button>
                  <button
                    className="cbt-image-zoom-fit"
                    disabled={questionImageZoom === 1}
                    onClick={() => setQuestionImageZoom(1)}
                    type="button"
                  >
                    Fit
                  </button>
                </div>
                <span className={`cbt-question-status is-${statusClass}`}>
                  {answers[currentQuestion.id]
                    ? `Answered ${answers[currentQuestion.id]}`
                    : markedQuestions[currentQuestion.id]
                      ? "Marked for review"
                      : visitedQuestions[currentQuestion.id]
                        ? "Not answered"
                        : "Not visited"}
                </span>
              </div>
            </div>

            <div className="cbt-question-image-scroller">
              <BlobImage
                alt={`Question ${currentQuestion.number}, including its original options and diagrams`}
                blob={currentQuestion.image}
                className="cbt-question-image"
                imageScale={questionImageZoom}
              />
            </div>

            <div aria-label="Choose an answer" className="cbt-answer-options">
              {answerOptions.map((option) => (
                <button
                  aria-pressed={answers[currentQuestion.id] === option}
                  className={`cbt-answer-option${answers[currentQuestion.id] === option ? " is-selected" : ""}`}
                  key={option}
                  onClick={() => chooseAnswer(option)}
                  type="button"
                >
                  <span>{option}</span>
                  <strong>Option {option}</strong>
                  {answers[currentQuestion.id] === option && <Check aria-hidden="true" size={17} />}
                </button>
              ))}
            </div>

            <footer className="cbt-question-actions">
              <button
                className="cbt-next-button"
                disabled={questionIndex === activePaper.questions.length - 1}
                onClick={() => goToQuestion(questionIndex + 1)}
                type="button"
              >
                Save &amp; Next
                <ArrowRight size={17} />
              </button>
              <button
                className={`cbt-secondary-button${markedQuestions[currentQuestion.id] ? " is-marked" : ""}`}
                onClick={() => {
                  toggleMarked();
                  if (questionIndex < activePaper.questions.length - 1) {
                    goToQuestion(questionIndex + 1);
                  }
                }}
                type="button"
              >
                <Flag size={16} />
                {markedQuestions[currentQuestion.id]
                  ? questionIndex < activePaper.questions.length - 1
                    ? "Unmark & Next"
                    : "Unmark"
                  : questionIndex < activePaper.questions.length - 1
                    ? "Mark for Review & Next"
                    : "Mark for Review"}
              </button>
              <button
                className="cbt-secondary-button"
                disabled={!answers[currentQuestion.id]}
                onClick={clearAnswer}
                type="button"
              >
                <RotateCcw size={15} />
                Clear Response
              </button>
            </footer>
          </main>

          <aside
            aria-label="Question palette"
            className={`cbt-palette-sidebar${showPalette ? " is-open" : ""}`}
          >
            <div className="cbt-sidebar-heading">
              <div>
                <h2>Question palette</h2>
                <p>{activeSubject}</p>
              </div>
              <button
                aria-label="Close question palette"
                className="cbt-palette-close"
                onClick={() => setShowPalette(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div aria-label="Question status counts" className="cbt-palette-summary">
              <div><i className="is-answered" /><span>Answered</span><strong>{answeredCount}</strong></div>
              <div><i className="is-unanswered" /><span>Not Answered</span><strong>{unansweredCount}</strong></div>
              <div><i className="is-marked" /><span>Marked</span><strong>{markedCount}</strong></div>
              <div><i className="is-unvisited" /><span>Not Visited</span><strong>{notVisitedCount}</strong></div>
            </div>
            <div className="cbt-palette-grid">
              {visibleQuestionIndexes.map((index) => {
                const question = activePaper.questions[index];
                const hasAnswer = Boolean(answers[question.id]);
                const isMarked = Boolean(markedQuestions[question.id]);
                const itemStatus = isMarked
                  ? "marked"
                  : hasAnswer
                    ? "answered"
                    : visitedQuestions[question.id]
                      ? "unanswered"
                      : "unvisited";
                return (
                  <button
                    aria-current={questionIndex === index ? "step" : undefined}
                    aria-label={`Question ${question.number}${hasAnswer ? `, answered ${answers[question.id]}` : ", unanswered"}${isMarked ? ", marked for review" : ""}`}
                    className={`cbt-palette-number is-${itemStatus}${questionIndex === index ? " is-current" : ""}`}
                    key={question.id}
                    onClick={() => {
                      goToQuestion(index);
                      setShowPalette(false);
                    }}
                    type="button"
                  >
                    {question.number}
                  </button>
                );
              })}
            </div>
            <div className="cbt-palette-footer">
              <button
                className="cbt-submit-button"
                onClick={() => setShowSubmitConfirmation(true)}
                type="button"
              >
                Submit Test
              </button>
            </div>
          </aside>
        </div>

        {showSubmitConfirmation && (
          <div className="cbt-dialog-backdrop">
            <section
              aria-labelledby="cbt-submit-title"
              aria-modal="true"
              className="cbt-submit-dialog"
              role="dialog"
            >
              <h2 id="cbt-submit-title">Submit this Test?</h2>
              <p>
                You have answered {answeredCount} of {activePaper.questions.length}
                questions and marked {markedCount} for review. Unanswered questions
                will be counted as skipped.
              </p>
              <div>
                <button
                  className="cbt-secondary-button"
                  onClick={() => setShowSubmitConfirmation(false)}
                  type="button"
                >
                  Continue Test
                </button>
                <button
                  className="cbt-submit-button"
                  onClick={() => {
                    setShowSubmitConfirmation(false);
                    void submitAttempt();
                  }}
                  type="button"
                >
                  Submit now
                </button>
              </div>
            </section>
          </div>
        )}
        {showExitConfirmation && (
          <div className="cbt-dialog-backdrop">
            <section
              aria-labelledby="cbt-exit-title"
              aria-modal="true"
              className="cbt-submit-dialog cbt-exit-dialog"
              role="dialog"
            >
              <h2 id="cbt-exit-title">You can’t close the test window</h2>
              <p>
                Your answers are kept and the test timer is paused. Continue the
                test, or leave now and resume this attempt from the practice
                library. Leaving will not save a result.
              </p>
              <div>
                <button
                  className="cbt-secondary-button"
                  onClick={leaveAttempt}
                  type="button"
                >
                  Leave test
                </button>
                <button
                  className="cbt-submit-button"
                  onClick={resumeAttempt}
                  type="button"
                >
                  Continue test
                </button>
              </div>
            </section>
          </div>
        )}
      </section>
    );
  }

  if (view === "result" && result) {
    const totalQuestions = result.questionResults.length;
    const maxScore = totalQuestions * result.marksPerCorrect;
    const chapterEntries = subjectNames.flatMap((subject) => {
      const chapters = result.chapterNamesBySubject?.[subject]?.trim();
      return chapters ? [{ subject, chapters }] : [];
    });
    if (result.chapterWiseDetails) {
      chapterEntries.push({
        subject: getChapterWisePracticeSubject(
          result.chapterWiseDetails.subject,
        ),
        chapters: `${result.chapterWiseDetails.subject}: ${result.chapterWiseDetails.chapters.join(", ")}`,
      });
    }
    const attemptedCount = result.correctCount + result.incorrectCount;
    const accuracy =
      attemptedCount > 0
        ? Math.round((result.correctCount / attemptedCount) * 100)
        : 0;
    const completionPercent =
      totalQuestions > 0
        ? Math.round((attemptedCount / totalQuestions) * 100)
        : 0;
    const scorePercent =
      maxScore > 0
        ? Math.max(0, Math.min(100, Math.round((result.score / maxScore) * 100)))
        : 0;
    const attemptsForPaper = attempts
      .filter((attempt) => attempt.paperId === result.paperId)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const comparisonAttempts = attemptsForPaper.some(
      (attempt) => attempt.id === result.id,
    )
      ? attemptsForPaper
      : [...attemptsForPaper, result].sort((left, right) =>
          left.createdAt.localeCompare(right.createdAt),
        );
    const currentAttemptPosition = comparisonAttempts.findIndex(
      (attempt) => attempt.id === result.id,
    );
    const attemptNumber =
      currentAttemptPosition >= 0
        ? currentAttemptPosition + 1
        : comparisonAttempts.length;
    const bestScore = Math.max(...comparisonAttempts.map((attempt) => attempt.score));
    const averageScore =
      comparisonAttempts.length > 0
        ? Math.round(
            (comparisonAttempts.reduce((sum, attempt) => sum + attempt.score, 0) /
              comparisonAttempts.length) *
              10,
          ) / 10
        : result.score;
    const trendAttempts = recentAttempts.some(
      (attempt) => attempt.id === result.id,
    )
      ? recentAttempts
      : [...recentAttempts, result].sort((left, right) =>
          right.createdAt.localeCompare(left.createdAt),
        );
    const scoreHistory = trendAttempts.slice(0, 8).reverse();
    const scorePercentForAttempt = (attempt: CbtAttempt) => {
      const attemptMaxScore =
        attempt.questionResults.length * attempt.marksPerCorrect;
      return attemptMaxScore > 0
        ? Math.max(0, Math.min(100, (attempt.score / attemptMaxScore) * 100))
        : 0;
    };
    const scoreTrendDetails = scoreHistory.map((attempt, index) => {
      const maxAttemptScore =
        attempt.questionResults.length * attempt.marksPerCorrect;
      const percentage = scorePercentForAttempt(attempt);
      const previousAttempt = scoreHistory[index - 1];
      const changePoints =
        previousAttempt === undefined
          ? null
          : Math.round(
              (percentage - scorePercentForAttempt(previousAttempt)) * 10,
            ) / 10;
      return {
        attempt,
        maxScore: maxAttemptScore,
        percentage: Math.round(percentage),
        changePoints,
      };
    });
    const progressMetrics = [
      {
        label: "Correct",
        value: `${result.correctCount}/${totalQuestions}`,
        detail: `+${result.correctCount * result.marksPerCorrect} marks`,
        percent:
          totalQuestions > 0
            ? Math.round((result.correctCount / totalQuestions) * 100)
            : 0,
        tone: "correct",
      },
      {
        label: "Incorrect",
        value: `${result.incorrectCount}/${totalQuestions}`,
        detail: `−${result.negativeMarks} marks lost`,
        percent:
          totalQuestions > 0
            ? Math.round((result.incorrectCount / totalQuestions) * 100)
            : 0,
        tone: "incorrect",
      },
      {
        label: "Skipped",
        value: `${result.skippedCount}/${totalQuestions}`,
        detail: "Not attempted",
        percent:
          totalQuestions > 0
            ? Math.round((result.skippedCount / totalQuestions) * 100)
            : 0,
        tone: "skipped",
      },
      {
        label: "Accuracy",
        value: `${accuracy}%`,
        detail: `${result.correctCount} correct of ${attemptedCount} attempted`,
        percent: accuracy,
        tone: "accuracy",
      },
      {
        label: "Completed",
        value: `${completionPercent}%`,
        detail: `${attemptedCount} of ${totalQuestions} questions`,
        percent: completionPercent,
        tone: "completed",
      },
      {
        label: "Time taken",
        value: formatAttemptDuration(result.timeTakenSeconds),
        detail: `of ${formatAttemptDuration(result.timeLimitSeconds)}`,
        percent:
          result.timeLimitSeconds > 0
            ? Math.min(
                100,
                Math.round((result.timeTakenSeconds / result.timeLimitSeconds) * 100),
              )
            : 0,
        tone: "time",
      },
    ];

    return (
      <section
        aria-labelledby="cbt-result-title"
        className="cbt-result-page dashboard-grid-surface"
      >
        <div className="cbt-result-back">
          <button
            className="text-button"
            onClick={() => setView("library")}
            type="button"
          >
            <ArrowLeft size={16} />
            Practice library
          </button>
        </div>

        {!resultSaved && (
          <div className="cbt-save-warning" role="alert">
            <span>Your attempt is shown here but hasn’t synced to your tracker yet.</span>
            <button
              className="outline-button"
              disabled={isSaving}
              onClick={() => void retrySavingAttempt()}
              type="button"
            >
              <Save size={15} />
              Retry save
            </button>
          </div>
        )}

        <section className="cbt-result-hero">
          <div className="cbt-result-hero-copy">
            <p className="eyebrow">Practice Test result</p>
            <h1 id="cbt-result-title">{result.paperName}</h1>
            <p>
              {totalQuestions} Questions · {maxScore} Marks ·{" "}
              {Math.round(result.timeLimitSeconds / 60)} min
              <span>{formatAttemptDate(result.attemptedOn)}</span>
            </p>
          </div>
          <div className="cbt-result-hero-actions">
            <button
              className="outline-button"
              onClick={() => void downloadResultReport()}
              type="button"
            >
              <FileDown size={15} />
              Download Result PDF
            </button>
            <span className="cbt-result-attempt-pill">Attempt {attemptNumber}</span>
            {activePaper && (
              <button
                className="outline-button"
                onClick={() => startPaper(activePaper)}
                type="button"
              >
                Reattempt
              </button>
            )}
            <a
              className="cbt-result-detail-button"
              href="#cbt-question-review"
              onClick={() => setActiveResultSection("questions")}
            >
              Detailed Analysis <ArrowRight size={15} />
            </a>
          </div>
        </section>

        {downloadError && <div className="alert" role="alert">{downloadError}</div>}

        <nav aria-label="Result sections" className="cbt-result-tabs">
          <a
            className={activeResultSection === "summary" ? "is-active" : ""}
            href="#cbt-result-summary"
            onClick={() => setActiveResultSection("summary")}
          >
            Summary
          </a>
          <a
            className={activeResultSection === "subjects" ? "is-active" : ""}
            href="#cbt-subject-results"
            onClick={() => setActiveResultSection("subjects")}
          >
            Sections
          </a>
          <a
            className={activeResultSection === "comparison" ? "is-active" : ""}
            href="#cbt-performance-comparison"
            onClick={() => setActiveResultSection("comparison")}
          >
            Comparison
          </a>
          <a
            className={activeResultSection === "questions" ? "is-active" : ""}
            href="#cbt-question-review"
            onClick={() => setActiveResultSection("questions")}
          >
            Questions
          </a>
        </nav>

        <section aria-label="Score summary" className="cbt-result-score-grid" id="cbt-result-summary">
          <article className="cbt-result-score-card is-score">
            <div>
              <span>Score</span>
              <strong>{result.score}<small>/{maxScore}</small></strong>
            </div>
            <div className="cbt-result-score-progress">
              <span style={{ width: `${scorePercent}%` }} />
            </div>
            <small>{result.marksPerCorrect} for correct · −{result.negativeMarksPerWrong} for incorrect</small>
          </article>
          <article className="cbt-result-score-card is-deduction">
            <div>
              <span>Negative marks</span>
              <strong>−{result.negativeMarks}</strong>
            </div>
            <p>{result.incorrectCount} incorrect answers · {result.skippedCount} skipped</p>
          </article>
        </section>

        <section aria-label="Your progress" className="cbt-result-progress">
          <div className="cbt-result-progress-heading">
            <h2>Your Progress</h2>
            <span>Finished in {formatAttemptDuration(result.timeTakenSeconds)}</span>
          </div>
          <div className="cbt-result-progress-grid">
            {progressMetrics.map((metric) => (
              <article className={`is-${metric.tone}`} key={metric.label}>
                <div className="cbt-result-progress-card-heading">
                  <span>{metric.label}</span>
                  <strong>{metric.value}</strong>
                </div>
                <div className="cbt-result-progress-track">
                  <span style={{ width: `${metric.percent}%` }} />
                </div>
                <small>{metric.detail}</small>
              </article>
            ))}
          </div>
        </section>

        {chapterEntries.length > 0 && (
          <section aria-labelledby="cbt-result-chapters-title" className="cbt-result-chapters">
            <h2 id="cbt-result-chapters-title">Chapters covered</h2>
            <div>
              {chapterEntries.map(({ subject, chapters }) => (
                <article key={subject}>
                  <strong>{subject}</strong>
                  <p>{chapters}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="cbt-subject-results" id="cbt-subject-results">
          <div className="cbt-result-section-heading">
            <div>
              <h2>Section Wise Performance</h2>
              <p>Scores and time are calculated from your responses.</p>
            </div>
          </div>
          <div className="cbt-result-table-wrap">
            <table className="cbt-result-table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Score</th>
                  <th>Correct</th>
                  <th>Incorrect</th>
                  <th>Skipped</th>
                  <th>Accuracy</th>
                  <th>Time Taken</th>
                </tr>
              </thead>
              <tbody>
                {subjectStats.map((stats) => (
                  <tr key={stats.subject}>
                    <th scope="row">{stats.subject}</th>
                    <td data-label="Score">{stats.score}/{stats.maxScore}</td>
                    <td data-label="Correct">{stats.correct}</td>
                    <td data-label="Incorrect">{stats.incorrect}</td>
                    <td data-label="Skipped">{stats.skipped}</td>
                    <td data-label="Accuracy">{stats.accuracy}%</td>
                    <td data-label="Time taken">{formatAttemptDuration(stats.timeTaken)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="cbt-performance-title" className="cbt-result-comparison" id="cbt-performance-comparison">
          <div className="cbt-result-section-heading">
            <div>
              <h2 id="cbt-performance-title">Performance Comparison</h2>
              <p>
                Personal best and average are for this paper. The trend compares
                percentages across your recent tests.
              </p>
            </div>
          </div>
          <div className="cbt-result-comparison-grid">
            {[
              { label: "This Attempt", score: result.score, tone: "current" },
              { label: "Personal Best", score: bestScore, tone: "best" },
              { label: "Your Average", score: averageScore, tone: "average" },
            ].map((item) => {
              const percent =
                maxScore > 0
                  ? Math.max(0, Math.min(100, (item.score / maxScore) * 100))
                  : 0;
              return (
                <article className={`cbt-result-comparison-card is-${item.tone}`} key={item.label}>
                  <div className="cbt-result-comparison-card-title">
                    <strong>{item.label}</strong>
                    <span>Personal attempts</span>
                  </div>
                  <div className="cbt-result-comparison-score">
                    <span>Score</span>
                    <strong>{item.score}<small>/{maxScore}</small></strong>
                  </div>
                  <div className="cbt-result-progress-track">
                    <span style={{ width: `${percent}%` }} />
                  </div>
                </article>
              );
            })}
          </div>
          <div className="cbt-result-score-history">
            <h3>Score Trend</h3>
            {scoreHistory.length > 1 ? (
              <>
                <div aria-label="Normalized scores from your recent tests" className="cbt-result-chart">
                  {scoreHistory.map((attempt, index) => {
                    const percent = scorePercentForAttempt(attempt);
                    return (
                      <div className="cbt-result-chart-column" key={attempt.id}>
                        <strong>{Math.round(percent)}%</strong>
                        <div className="cbt-result-chart-track">
                          <span style={{ height: `${Math.max(4, percent)}%` }} />
                        </div>
                        <small title={`${attempt.paperName} · ${formatAttemptDate(attempt.attemptedOn)}`}>
                          Test {index + 1}
                        </small>
                      </div>
                    );
                  })}
                </div>
                <div className="cbt-result-trend-details">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Practice test</th>
                        <th scope="col">Date</th>
                        <th scope="col">Score</th>
                        <th scope="col">Percentage</th>
                        <th scope="col">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scoreTrendDetails.map(
                        ({ attempt, maxScore: attemptMaxScore, percentage, changePoints }) => (
                          <tr key={attempt.id}>
                            <th scope="row">{attempt.paperName}</th>
                            <td data-label="Date">{formatAttemptDate(attempt.attemptedOn)}</td>
                            <td data-label="Score">{attempt.score}/{attemptMaxScore}</td>
                            <td data-label="Percentage">{percentage}%</td>
                            <td data-label="Change">
                              <span
                                className={
                                  changePoints === null
                                    ? "is-baseline"
                                    : changePoints > 0
                                      ? "is-improving"
                                      : changePoints < 0
                                        ? "is-declining"
                                        : "is-steady"
                                }
                              >
                                {changePoints === null
                                  ? "Baseline"
                                  : `${changePoints > 0 ? "+" : ""}${changePoints.toFixed(1)} pp`}
                              </span>
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p>Your score trend will appear after another practice test.</p>
            )}
          </div>
        </section>

        <section aria-label="Question review" className="cbt-question-review" id="cbt-question-review">
          <div className="cbt-result-section-heading">
            <div>
              <h2>Detailed Analysis</h2>
              <p>Select a number to see your answer, the key, and time taken.</p>
            </div>
            <span className="cbt-review-count">{result.questionResults.length} questions</span>
          </div>
          <div aria-label="Filter questions by subject" className="cbt-result-subject-filters">
            {resultSubjectFilters.map((subject) => {
              const count =
                subject === "All"
                  ? result.questionResults.length
                  : result.questionResults.filter(
                      (item) => getResultSubject(item.subject) === subject,
                    ).length;
              return (
                <button
                  aria-pressed={resultSubjectFilter === subject}
                  className={resultSubjectFilter === subject ? "is-active" : ""}
                  disabled={count === 0}
                  key={subject}
                  onClick={() => {
                    setResultSubjectFilter(subject);
                    setSelectedResultQuestionId(null);
                  }}
                  type="button"
                >
                  {subject} <span>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="cbt-question-review-layout">
            <div aria-label="Choose a question" className="cbt-result-question-picker">
              {resultQuestions.map((item) => {
                const status = getQuestionResultStatus(item);
                return (
                  <button
                    aria-label={`Question ${item.questionNumber}, ${status}`}
                    aria-pressed={selectedResultQuestion?.questionId === item.questionId}
                    className={`is-${status}${selectedResultQuestion?.questionId === item.questionId ? " is-selected" : ""}`}
                    key={item.questionId}
                    onClick={() => setSelectedResultQuestionId(item.questionId)}
                    type="button"
                  >
                    {item.questionNumber}
                  </button>
                );
              })}
            </div>
            {selectedResultQuestion && (
              <article className="cbt-selected-question-review">
                <div className="cbt-selected-question-heading">
                  <div>
                    <span className={`cbt-review-result is-${getQuestionResultStatus(selectedResultQuestion)}`}>
                      {getQuestionResultStatus(selectedResultQuestion)}
                    </span>
                    <h3>
                      Question {selectedResultQuestion.questionNumber}
                      <span>{getResultSubject(selectedResultQuestion.subject)}</span>
                    </h3>
                  </div>
                  <span className="cbt-question-time">
                    <Clock3 size={14} />
                    {formatAttemptDuration(selectedResultQuestion.timeSpentSeconds)}
                  </span>
                </div>
                <div className="cbt-selected-question-answers">
                  <div>
                    <span>Your answer</span>
                    <strong>{selectedResultQuestion.selectedAnswer ?? "Skipped"}</strong>
                  </div>
                  <div>
                    <span>Answer key</span>
                    <strong>{selectedResultQuestion.correctAnswer}</strong>
                  </div>
                </div>
                {selectedResultQuestionSource ? (
                  <details className="cbt-result-question-image">
                    <summary>View original question image</summary>
                    <BlobImage
                      alt={`Question ${selectedResultQuestion.questionNumber} original image`}
                      blob={selectedResultQuestionSource.image}
                      className="cbt-review-image"
                    />
                  </details>
                ) : (
                  <p className="cbt-question-image-unavailable">
                    Original question image is unavailable for this paper.
                  </p>
                )}
              </article>
            )}
          </div>
        </section>
      </section>
    );
  }

  if (view === "review") {
    const pageCount = Math.ceil(visibleReviewQuestions.filtered.length / 20);
    const answerSignature = getAnswerSignature(questions);
    const isAnswerKeyVerified =
      verificationResult?.verified === true &&
      verificationResult.answerSignature === answerSignature;
    const systemAnswerCount = questions.filter(
      (question) => question.correctAnswer !== null,
    ).length;
    const systemProgressPercent =
      questions.length > 0
        ? Math.round((systemAnswerCount / questions.length) * 100)
        : 0;
    return (
      <section aria-labelledby="cbt-review-title" className="cbt-import-page">
        <div className="cbt-import-heading">
          <button
            className="text-button"
            onClick={() => setView("import")}
            type="button"
          >
            <ArrowLeft size={16} />
            Back to PDFs
          </button>
          <div>
            <p className="eyebrow">Review extraction</p>
            <h2 id="cbt-review-title">{questions.length} questions detected</h2>
            <p>
              Check the image crops, subjects, and answer-key matches before
              saving. The question itself stays as an image.
            </p>
          </div>
          <button
            className="primary-button"
            disabled={
              isSavingPaper ||
              isSaving ||
              unmatchedCount > 0 ||
              !isAnswerKeyVerified ||
              !testType ||
              (isExplicitSubjectMapping &&
                (subjectMapping.invalidRangeIds.length > 0 ||
                  subjectMapping.unassignedNumbers.length > 0 ||
                  subjectMapping.overlappingNumbers.length > 0))
            }
            onClick={() => void savePaper()}
            type="button"
          >
            {isSavingPaper ? (
              <span className="cbt-processing-spinner" />
            ) : (
              <Save size={16} />
            )}
            {isSavingPaper ? "Saving paper…" : "Save practice paper"}
          </button>
        </div>

        {isSavingPaper && (
          <div className="cbt-save-progress" role="status">
            <div className="cbt-save-progress-heading">
              <span aria-live="polite">
                {paperSaveProgress.phase === "compressing"
                  ? "Compressing question images"
                  : paperSaveProgress.phase === "uploading"
                    ? "Uploading paper"
                    : paperSaveProgress.phase === "finalizing"
                      ? "Finalizing database save"
                      : "Paper saved"}
              </span>
              <strong>
                {paperSaveProgress.percentage}% complete ·{" "}
                {100 - paperSaveProgress.percentage}% remaining
              </strong>
            </div>
            <div
              aria-label="Practice paper save progress"
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={paperSaveProgress.percentage}
              className="cbt-save-progress-track"
              role="progressbar"
            >
              <span
                className="cbt-save-progress-fill"
                style={{ width: `${paperSaveProgress.percentage}%` }}
              />
            </div>
          </div>
        )}
        {error && <div className="alert" role="alert">{error}</div>}
        {unmatchedCount > 0 && (
          <div className="cbt-review-warning" role="status">
            {unmatchedCount} answer{unmatchedCount === 1 ? "" : "s"} need matching.
            Select an answer for each unmatched question, or filter to fix them.
          </div>
        )}
        <section
          aria-labelledby="cbt-answer-verification-title"
          className="cbt-answer-verification"
        >
          <div className="cbt-answer-verification-heading">
            <div>
              <p className="eyebrow">Answer-key check</p>
              <h3 id="cbt-answer-verification-title">System parser</h3>
              <p>
                Check that every detected question has one readable answer.
                Review the extracted answers before saving.
              </p>
            </div>
            <span
              className={`cbt-verification-badge${isAnswerKeyVerified ? " is-verified" : ""}`}
              role="status"
            >
              {isVerifyingAnswerKey
                ? "Checking answers"
                : isAnswerKeyVerified
                  ? "Check passed"
                  : verificationResult
                    ? "Review required"
                    : "Not checked"}
            </span>
          </div>
          <div aria-label="Answer-key parser progress" className="cbt-verification-progress-grid">
            <article
              className={`cbt-verification-progress-card${isAnswerKeyVerified ? " is-complete" : isVerifyingAnswerKey ? " is-active" : ""}`}
            >
              <div className="cbt-verification-progress-heading">
                <div>
                  <h4>Detected answers</h4>
                  <p>Extracted from the answer-key PDF</p>
                </div>
                <strong>{systemProgressPercent}%</strong>
              </div>
              <div
                aria-label={`System parser found ${systemProgressPercent}% of answers`}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={systemProgressPercent}
                className="cbt-verification-progress-track"
                role="progressbar"
              >
                <span style={{ width: `${systemProgressPercent}%` }} />
              </div>
              <small>{systemAnswerCount} of {questions.length} answers detected</small>
            </article>
          </div>
          <div className="cbt-verification-actions">
            <button
              className="secondary-button"
              disabled={isVerifyingAnswerKey}
              onClick={() => void verifyAnswerKey()}
              type="button"
            >
              {isVerifyingAnswerKey ? "Checking…" : "Check extracted answers"}
            </button>
            {isVerifyingAnswerKey && <span aria-live="polite">Checking answer coverage…</span>}
          </div>
          {verificationError && (
            <div className="alert" role="alert">{verificationError}</div>
          )}
          {verificationResult && (
            <div className="cbt-verification-result">
              <p
                className={
                  isAnswerKeyVerified
                    ? "cbt-verification-summary is-verified"
                    : "cbt-verification-summary is-blocked"
                }
                role={isAnswerKeyVerified ? "status" : "alert"}
              >
                {isAnswerKeyVerified
                  ? `The system detected one readable answer for all ${verificationResult.matchedCount} questions. Review the answers above before saving.`
                  : `${verificationResult.matchedCount} of ${verificationResult.expectedCount} answers were detected. Fix missing or duplicate answers before saving.`}
              </p>
              {verificationResult.unexpectedQuestionNumbers.length > 0 && (
                <p className="cbt-verification-extra">
                  Unexpected question numbers:{" "}
                  {verificationResult.unexpectedQuestionNumbers.join(", ")}.
                </p>
              )}
              <details open={!isAnswerKeyVerified}>
                <summary>View detected answers</summary>
                <div className="cbt-verification-table-wrap">
                  <table className="cbt-verification-table">
                    <thead>
                      <tr>
                        <th>Question</th>
                        <th>Answer</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verificationResult.rows.map((row) => (
                        <tr className={`is-${row.status}`} key={row.questionNumber}>
                          <th scope="row">{row.questionNumber}</th>
                          <td>{row.answer ?? "—"}</td>
                          <td>{getVerificationStatusLabel(row.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          )}
        </section>
        <p className="cbt-review-help">
          Numeric answer keys map 1–4 to A–D.{" "}
          {testType === "chapter-wise"
            ? `All questions will be assigned to ${chapterWiseSubject}; confirm the selected chapters below.`
            : isExplicitSubjectMapping
            ? "Assign every extracted question to one subject range below; these assignments override automatic PDF labels."
            : "If the PDF has no subject headings, standard NEET question ranges are used; check and adjust subject labels below."}
        </p>

        {isExplicitSubjectMapping && (
          <section aria-labelledby="cbt-subject-ranges-title" className="cbt-subject-ranges">
            <div className="cbt-subject-ranges-heading">
              <div>
                <h3 id="cbt-subject-ranges-title">
                  {testType === "chapter-wise"
                    ? "Single-subject assignment"
                    : "Question subject ranges"}
                </h3>
                <p>
                  {testType === "chapter-wise"
                    ? "Every question is assigned to the subject you chose."
                    : "For example, questions 1–48 can all be assigned to Biology."}
                </p>
              </div>
              {testType !== "chapter-wise" && (
                <button
                  className="outline-button"
                  onClick={() =>
                    setSubjectRanges((current) => [
                      ...current,
                      {
                        id: crypto.randomUUID(),
                        from: "",
                        to: "",
                        subject: "",
                      },
                    ])
                  }
                  type="button"
                >
                  <Plus size={14} />
                  Add range
                </button>
              )}
            </div>
            {testType === "chapter-wise" ? (
              <div className="cbt-chapter-wise-review">
                <strong>{chapterWiseSubject}</strong>
                <ul>
                  {selectedChapterNames.map((chapter) => (
                    <li key={chapter}>{chapter}</li>
                  ))}
                </ul>
                <span>
                  Questions {Math.min(...questions.map((question) => question.number))}–
                  {Math.max(...questions.map((question) => question.number))} are
                  assigned to {chapterWiseSubject}.
                </span>
              </div>
            ) : (
            <div className="cbt-subject-range-list">
              {subjectRanges.map((range, index) => (
                <div className="cbt-subject-range-row" key={range.id}>
                  <label>
                    From question
                    <input
                      max={300}
                      min={1}
                      onChange={(event) =>
                        updateSubjectRange(index, "from", event.target.value)
                      }
                      type="number"
                      value={range.from}
                    />
                  </label>
                  <label>
                    To question
                    <input
                      max={300}
                      min={1}
                      onChange={(event) =>
                        updateSubjectRange(index, "to", event.target.value)
                      }
                      type="number"
                      value={range.to}
                    />
                  </label>
                  <label>
                    Subject
                    <select
                      onChange={(event) =>
                        updateSubjectRange(index, "subject", event.target.value)
                      }
                      value={range.subject}
                    >
                      <option value="">Choose subject</option>
                      {subjectNames
                        .filter((subject) => subject !== "Other")
                        .map((subject) => (
                          <option key={subject} value={subject}>{subject}</option>
                        ))}
                    </select>
                  </label>
                  <button
                    aria-label={`Remove subject range ${index + 1}`}
                    className="cbt-subject-range-remove"
                    disabled={subjectRanges.length === 1}
                    onClick={() =>
                      setSubjectRanges((current) =>
                        current.filter((item) => item.id !== range.id),
                      )
                    }
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            )}
            {(subjectMapping.invalidRangeIds.length > 0 ||
              subjectMapping.unassignedNumbers.length > 0 ||
              subjectMapping.overlappingNumbers.length > 0) && (
              <p className="cbt-subject-range-status" role="status">
                {subjectMapping.invalidRangeIds.length > 0
                  ? "Complete each range with valid question numbers and a subject. "
                  : ""}
                {subjectMapping.unassignedNumbers.length > 0
                  ? `Questions not assigned exactly once: ${subjectMapping.unassignedNumbers.slice(0, 10).join(", ")}${subjectMapping.unassignedNumbers.length > 10 ? "…" : ""}. `
                  : ""}
                {subjectMapping.overlappingNumbers.length > 0
                  ? `Overlapping ranges: ${subjectMapping.overlappingNumbers.slice(0, 10).join(", ")}${subjectMapping.overlappingNumbers.length > 10 ? "…" : ""}.`
                  : ""}
              </p>
            )}
          </section>
        )}

        <div className="cbt-review-controls">
          <label className="field">
            Paper name
            <input
              maxLength={120}
              onChange={(event) => setPaperTitle(event.target.value)}
              required
              value={paperTitle}
            />
          </label>
          <label className="field">
            Attempt date (optional)
            <input
              min={currentStudyDate}
              onChange={(event) => setScheduledDateDraft(event.target.value)}
              type="date"
              value={scheduledDateDraft}
            />
            <small>
              India time. Once saved, this date is fixed. If the test is not
              started that day, the paper will be deleted.
            </small>
          </label>
          <label className="field">
            Test Duration (minutes)
            <input
              max={180}
              min={1}
              onChange={(event) => setDurationDraft(event.target.value)}
              required
              type="number"
              value={durationDraft}
            />
          </label>
          <label className="field">
            Marks per correct answer
            <input
              max={10}
              min={0}
              onChange={(event) => setMarksDraft(event.target.value)}
              required
              type="number"
              value={marksDraft}
            />
          </label>
          <label className="field">
            Negative marks per wrong answer
            <input
              max={10}
              min={0}
              onChange={(event) => setNegativeDraft(event.target.value)}
              required
              type="number"
              value={negativeDraft}
            />
          </label>
        </div>

        {isExplicitSubjectMapping &&
          testType !== "chapter-wise" &&
          chapterSubjects.length > 0 && (
          <section aria-labelledby="cbt-chapter-names-title" className="cbt-chapter-inputs">
            <div>
              <h3 id="cbt-chapter-names-title">Chapters covered (optional)</h3>
              <p>Enter chapter names for each subject. Leave any field blank if it does not apply.</p>
            </div>
            <div className="cbt-chapter-input-grid">
              {chapterSubjects.map((subject) => (
                <label className="field" key={subject}>
                  {subject} chapters
                  <textarea
                    maxLength={180}
                    onChange={(event) =>
                      setChapterNamesDraft((current) => ({
                        ...current,
                        [subject]: event.target.value,
                      }))
                    }
                    placeholder="Optional; separate multiple chapters with commas or new lines"
                    rows={2}
                    value={chapterNamesDraft[subject] ?? ""}
                  />
                </label>
              ))}
            </div>
          </section>
        )}

        <div className="cbt-question-review-toolbar">
          <div>
            <strong>{visibleReviewQuestions.filtered.length}</strong> questions
            {reviewFilter === "unmatched" ? " · answer missing" : ""}
          </div>
          <div className="cbt-review-filters">
            <button
              className={reviewFilter === "all" ? "is-active" : ""}
              onClick={() => {
                setReviewFilter("all");
                setReviewPage(0);
              }}
              type="button"
            >
              All
            </button>
            <button
              className={reviewFilter === "unmatched" ? "is-active" : ""}
              onClick={() => {
                setReviewFilter("unmatched");
                setReviewPage(0);
              }}
              type="button"
            >
              Needs answer ({unmatchedCount})
            </button>
          </div>
        </div>

        <div className="cbt-import-review-list">
          {visibleReviewQuestions.pageQuestions.map((question) => (
            <article className="cbt-import-question" key={question.id}>
              <BlobImage
                alt={`Question ${question.number} preview image`}
                blob={question.image}
                className="cbt-import-question-image"
              />
              <div className="cbt-import-question-number">
                Question {question.number}
                {question.correctAnswer ? (
                  <span className="cbt-answer-found">Key: {question.correctAnswer}</span>
                ) : (
                  <span className="cbt-answer-missing">Key not detected</span>
                )}
              </div>
              {!isExplicitSubjectMapping && (
                <label>
                  Subject
                  <select
                    onChange={(event) => {
                      const subject = subjectNames.find(
                        (item) => item === event.target.value,
                      );
                      if (subject) {
                        updateQuestion(question.id, { subject });
                      }
                    }}
                    value={question.subject}
                  >
                    {subjectNames.map((subject) => (
                      <option key={subject} value={subject}>{subject}</option>
                    ))}
                  </select>
                </label>
              )}
              {isExplicitSubjectMapping && (
                <span className="cbt-mapped-question-subject">
                  Subject: {mappedQuestionSubjects.get(question.id) ?? "Not assigned"}
                </span>
              )}
              <label>
                Answer
                <select
                  onChange={(event) =>
                    updateQuestion(question.id, {
                      correctAnswer:
                        answerOptions.find((option) => option === event.target.value) ??
                        null,
                    })
                  }
                  value={question.correctAnswer ?? ""}
                >
                  <option value="">Select</option>
                  {answerOptions.map((answer) => (
                    <option key={answer} value={answer}>{answer}</option>
                  ))}
                </select>
              </label>
            </article>
          ))}
        </div>

        {pageCount > 1 && (
          <div className="cbt-review-pagination">
            <button
              className="outline-button"
              disabled={reviewPage === 0}
              onClick={() => setReviewPage((page) => Math.max(0, page - 1))}
              type="button"
            >
              <ArrowLeft size={15} />
              Previous 20
            </button>
            <span>Page {reviewPage + 1} of {pageCount}</span>
            <button
              className="outline-button"
              disabled={reviewPage + 1 >= pageCount}
              onClick={() =>
                setReviewPage((page) => Math.min(pageCount - 1, page + 1))
              }
              type="button"
            >
              Next 20
              <ArrowRight size={15} />
            </button>
          </div>
        )}
      </section>
    );
  }

  const renderPaperCard = (paper: PracticePaper, isScheduled: boolean) => {
    const hasVerifiedKey = paper.answerKeyVerification?.verified === true;
    const canStartOnDate =
      !paper.scheduledAttemptDate ||
      Boolean(paper.attemptStartedOn) ||
      canStartScheduledAttempt(paper.scheduledAttemptDate);
    const cardCopy = (
      <div className="cbt-paper-card-copy">
        <h3>{paper.title}</h3>
        <p>
          {paper.questions.length} questions · {paper.durationMinutes} min
          {" · "}{practiceTestTypeOptions.find((option) => option.value === paper.testType)?.label ?? "Test"}
        </p>
        {paper.scheduledAttemptDate && (
          <p>
            Attempt date: {formatAttemptDate(paper.scheduledAttemptDate)}
            {paper.attemptStartedOn
              ? ` · Attempt started ${formatAttemptDate(paper.attemptStartedOn)}; paper kept`
              : " · Fixed"}
          </p>
        )}
        {!paper.scheduledAttemptDate && paper.attemptStartedOn && (
          <p>Attempt started {formatAttemptDate(paper.attemptStartedOn)} · Paper kept</p>
        )}
        <p
          className={
            hasVerifiedKey ? "cbt-paper-verified" : "cbt-paper-unverified"
          }
        >
          {hasVerifiedKey
            ? "System answer-key check passed"
            : "Re-import required · answer key not checked"}
        </p>
      </div>
    );
    const scheduledCardCopy = (
      <span className="cbt-paper-card-copy">
        <span className="cbt-paper-card-title">{paper.title}</span>
        <span className="cbt-paper-card-summary">
          {paper.questions.length} questions · {paper.durationMinutes} min
          {" · "}{practiceTestTypeOptions.find((option) => option.value === paper.testType)?.label ?? "Test"}
        </span>
        {paper.scheduledAttemptDate && (
          <span className="cbt-paper-card-summary">
            Attempt date: {formatAttemptDate(paper.scheduledAttemptDate)}
            {paper.attemptStartedOn
              ? ` · Attempt started ${formatAttemptDate(paper.attemptStartedOn)}; paper kept`
              : " · Fixed"}
          </span>
        )}
        <span
          className={
            hasVerifiedKey ? "cbt-paper-verified" : "cbt-paper-unverified"
          }
        >
          {hasVerifiedKey
            ? "System answer-key check passed"
            : "Re-import required · answer key not checked"}
        </span>
      </span>
    );

    return (
      <article className="cbt-paper-card" key={paper.id}>
        {isScheduled ? (
          <button
            aria-label={`View details for ${paper.title}`}
            className="cbt-paper-card-details"
            onClick={() => {
              openUpcomingPaper(paper);
              setUpcomingTimerNow(Date.now());
            }}
            type="button"
          >
            <span className="cbt-paper-card-icon"><FileText size={20} /></span>
            {scheduledCardCopy}
          </button>
        ) : (
          <>
            <div className="cbt-paper-card-icon"><FileText size={20} /></div>
            {cardCopy}
          </>
        )}
        <button
          aria-label={`Start ${paper.title}`}
          className="primary-button"
          disabled={
            !hasVerifiedKey ||
            !canStartOnDate ||
            loadingPaperId === paper.id
          }
          onClick={() => startPaper(paper)}
          type="button"
        >
          {loadingPaperId === paper.id
            ? "Loading paper…"
            : !canStartOnDate
            ? paper.scheduledAttemptDate &&
              paper.scheduledAttemptDate > currentStudyDate
              ? `Starts ${formatAttemptDate(paper.scheduledAttemptDate)}`
              : "Window closed"
            : hasVerifiedKey
              ? "Start test"
              : "Not verified"}
        </button>
        <button
          aria-label={`Delete ${paper.title} from the database`}
          className="cbt-remove-paper"
          onClick={() => void removePaper(paper.id)}
          type="button"
        >
          <Trash2 size={16} />
        </button>
        {!isScheduled && !paper.attemptStartedOn && (
          <div className="cbt-paper-schedule">
            <label className="field">
              Schedule attempt date
              <input
                min={currentStudyDate}
                onChange={(event) =>
                  setPaperScheduleDrafts((current) => ({
                    ...current,
                    [paper.id]: event.target.value,
                  }))
                }
                type="date"
                value={paperScheduleDrafts[paper.id] ?? ""}
              />
            </label>
            <button
              className="outline-button"
              disabled={!paperScheduleDrafts[paper.id]}
              onClick={() => void scheduleExistingPaper(paper)}
              type="button"
            >
              Set date
            </button>
            <small>
              India time. If the test is not started that day, this paper will
              be deleted.
            </small>
          </div>
        )}
      </article>
    );
  };
  const selectedUpcomingSubjectCounts =
    selectedUpcomingPaper?.questions.reduce<
      Partial<Record<PracticeSubject, number>>
    >((counts, question) => {
      counts[question.subject] = (counts[question.subject] ?? 0) + 1;
      return counts;
    }, {}) ?? {};
  const selectedUpcomingSyllabus = Object.entries(
    selectedUpcomingPaper?.chapterNamesBySubject ?? {},
  )
    .map(([subject, chapters]) => ({
      subject,
      chapters: chapters
        .split(/[,\n;]/)
        .map((chapter) => chapter.trim())
        .filter(Boolean),
    }))
    .filter(({ chapters }) => chapters.length > 0);
  if (selectedUpcomingPaper?.chapterWiseDetails) {
    selectedUpcomingSyllabus.push({
      subject: selectedUpcomingPaper.chapterWiseDetails.subject,
      chapters: selectedUpcomingPaper.chapterWiseDetails.chapters,
    });
  }
  const selectedUpcomingWindow =
    selectedUpcomingPaper?.scheduledAttemptDate && upcomingTimerNow > 0
      ? getScheduledAttemptWindow(
          selectedUpcomingPaper.scheduledAttemptDate,
          upcomingTimerNow,
        )
      : null;

  return (
    <section
      aria-labelledby="cbt-library-title"
      className="cbt-library dashboard-grid-surface"
    >
      <header className="cbt-library-hero">
        <div className="cbt-library-hero-copy">
          <p className="eyebrow">Computer-based practice</p>
          <h2 id="cbt-library-title">Practice CBT</h2>
          <p>
            Turn your question and answer-key PDFs into a timed, desktop-first
            NEET Practice Test.
          </p>
          <div className="cbt-library-hero-meta">
            <span><FileText size={14} /> {availablePapers.length} practice papers</span>
            <span><Check size={14} /> {recentAttempts.length} attempts</span>
          </div>
        </div>
        <div className="cbt-library-hero-actions">
          <button
            aria-label={
              notificationActivityCount > 0
                ? `Notifications, ${notificationActivityCount} activity items`
                : "Notifications"
            }
            className="cbt-notification-trigger"
            onClick={() => setShowNotifications(true)}
            type="button"
          >
            <Bell aria-hidden="true" size={18} />
            <span>Notifications</span>
            {notificationActivityCount > 0 && (
              <span aria-live="polite" className="cbt-notification-count">
                {notificationActivityCount > 99 ? "99+" : notificationActivityCount}
              </span>
            )}
          </button>
          <button
            className="primary-button"
            onClick={() => {
              setError("");
              setScheduledDateDraft("");
              setTestType(null);
              setSubjectRanges([]);
              setChapterNamesDraft({});
              setChapterWiseSubject("");
              setSelectedChapterNames([]);
              setView("setup");
            }}
            type="button"
          >
            <Plus size={16} />
            Create paper
          </button>
        </div>
      </header>

      {libraryError && <div className="alert" role="alert">{libraryError}</div>}
      {error && <div className="alert" role="alert">{error}</div>}

      {selectedUpcomingPaper && (
        <div
          className="cbt-upcoming-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedUpcomingPaper(null);
            }
          }}
        >
          <section
            aria-labelledby="cbt-upcoming-paper-title"
            aria-modal="true"
            className="cbt-upcoming-dialog"
            role="dialog"
          >
            <header className="cbt-notification-heading">
              <div>
                <p className="eyebrow">Scheduled CBT</p>
                <h2 id="cbt-upcoming-paper-title">
                  {selectedUpcomingPaper.title}
                </h2>
                <p>
                  {practiceTestTypeOptions.find(
                    (option) => option.value === selectedUpcomingPaper.testType,
                  )?.label ?? "Practice test"}
                </p>
              </div>
              <button
                aria-label="Close test details"
                autoFocus
                className="cbt-notification-close"
                onClick={() => setSelectedUpcomingPaper(null)}
                type="button"
              >
                <X aria-hidden="true" size={20} />
              </button>
            </header>

            <div className="cbt-upcoming-dialog-content">
              <div className="cbt-upcoming-timer">
                <div>
                  <p className="cbt-upcoming-timer-label">
                    {!selectedUpcomingWindow
                      ? "Synchronizing clock"
                      : selectedUpcomingWindow.status === "upcoming"
                      ? "Attempt window opens in"
                      : selectedUpcomingWindow.status === "open"
                        ? "Time left to start"
                        : "Attempt window"}
                  </p>
                  <strong
                    aria-label={
                      !selectedUpcomingWindow
                        ? "Synchronizing clock"
                        : selectedUpcomingWindow.status === "closed"
                          ? "Attempt window closed"
                          : `${formatScheduledCountdown(selectedUpcomingWindow.secondsRemaining)} remaining`
                    }
                    className="cbt-upcoming-countdown"
                    role="timer"
                  >
                    {!selectedUpcomingWindow
                      ? "Syncing…"
                      : selectedUpcomingWindow.status === "closed"
                        ? "Window closed"
                        : formatScheduledCountdown(
                            selectedUpcomingWindow.secondsRemaining,
                          )}
                  </strong>
                  <p className="cbt-upcoming-timer-note">
                    Start on the scheduled date or the following day. Closes
                    at midnight after the following day (India time).
                  </p>
                </div>
              </div>
              {upcomingTimerSoundError && (
                <p className="cbt-upcoming-sound-error" role="status">
                  {upcomingTimerSoundError}
                </p>
              )}

              <dl className="cbt-upcoming-facts">
                <div>
                  <dt><CalendarDays size={15} /> Scheduled date</dt>
                  <dd>
                    {selectedUpcomingPaper.scheduledAttemptDate
                      ? formatAttemptDate(selectedUpcomingPaper.scheduledAttemptDate)
                      : "Not scheduled"}
                    {" · India time"}
                  </dd>
                </div>
                <div>
                  <dt><Clock3 size={15} /> Timing</dt>
                  <dd>
                    Start any time on the scheduled date or following day,
                    before midnight. Once started, you get{" "}
                    {selectedUpcomingPaper.durationMinutes} minutes.
                  </dd>
                </div>
                <div>
                  <dt><FileText size={15} /> Paper details</dt>
                  <dd>
                    {selectedUpcomingPaper.questions.length} questions ·{" "}
                    {selectedUpcomingPaper.questions.length *
                      selectedUpcomingPaper.marksPerCorrect}{" "}
                    maximum marks · +{selectedUpcomingPaper.marksPerCorrect}{" "}
                    correct / −{selectedUpcomingPaper.negativeMarksPerWrong}{" "}
                    incorrect
                  </dd>
                </div>
                <div>
                  <dt><Check size={15} /> Answer key</dt>
                  <dd>
                    {selectedUpcomingPaper.answerKeyVerification?.verified
                      ? "System verification passed"
                      : "Not verified yet"}
                  </dd>
                </div>
              </dl>

              <section
                aria-labelledby="cbt-upcoming-syllabus-title"
                className="cbt-upcoming-syllabus"
              >
                <h3 id="cbt-upcoming-syllabus-title">Syllabus</h3>
                {selectedUpcomingSyllabus.length > 0 ? (
                  <ul className="cbt-upcoming-syllabus-list">
                    {selectedUpcomingSyllabus.map(({ subject, chapters }) => (
                      <li className="cbt-upcoming-subject" key={subject}>
                        <strong>{subject}</strong>
                        <ul>
                          {chapters.map((chapter) => (
                            <li key={chapter}>{chapter}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <>
                    <p>
                      No chapter-specific syllabus was entered for this paper.
                      The subject-wise question split is:
                    </p>
                    <ul className="cbt-upcoming-syllabus-list cbt-upcoming-subject-counts">
                      {Object.entries(selectedUpcomingSubjectCounts).map(
                        ([subject, count]) => (
                          <li className="cbt-upcoming-subject" key={subject}>
                            <strong>{subject}</strong>
                            <ul>
                              <li>{count} questions</li>
                            </ul>
                          </li>
                        ),
                      )}
                    </ul>
                  </>
                )}
              </section>

              <aside className="cbt-upcoming-encouragement">
                <p>
                  “Stay calm, trust your preparation, and give every question
                  your best.”
                </p>
                <strong>All the best, {candidateName}!</strong>
              </aside>
            </div>

            <footer className="cbt-upcoming-dialog-actions">
              <button
                className="primary-button"
                onClick={() => setSelectedUpcomingPaper(null)}
                type="button"
              >
                Got it
              </button>
            </footer>
          </section>
        </div>
      )}

      {showNotifications && (
        <div className="cbt-notification-overlay">
          <section
            aria-labelledby="cbt-notifications-title"
            aria-modal="true"
            className="cbt-notification-dialog"
            role="dialog"
          >
            <header className="cbt-notification-heading">
              <div>
                <p className="eyebrow">Practice CBT</p>
                <h2 id="cbt-notifications-title">Activity & notifications</h2>
                <p>Tests, results, sync status, and paper updates</p>
              </div>
              <button
                aria-label="Close notifications"
                className="cbt-notification-close"
                onClick={() => setShowNotifications(false)}
                type="button"
              >
                <X aria-hidden="true" size={20} />
              </button>
            </header>
            {notificationsError && (
              <p className="cbt-notification-error" role="alert">
                {notificationsError}
              </p>
            )}
            {unreadNotificationCount > 0 && (
              <button
                className="cbt-notification-mark-all"
                disabled={isMarkingAllRead}
                onClick={() => void markAllNotificationsRead()}
                type="button"
              >
                {isMarkingAllRead ? "Saving…" : "Mark paper alerts as read"}
              </button>
            )}
            <div className="cbt-activity-feed">
              <section aria-labelledby="cbt-activity-pending-title">
                <div className="cbt-activity-section-heading">
                  <h3 id="cbt-activity-pending-title">Tests to attempt</h3>
                  <span>{availablePapers.length}</span>
                </div>
                {availablePapers.length > 0 ? (
                  <ul className="cbt-activity-list">
                    {upcomingPapers
                      .concat(practicePapers)
                      .map((paper) => {
                        const testTypeLabel =
                          practiceTestTypeOptions.find(
                            (option) => option.value === paper.testType,
                          )?.label ?? "Practice test";
                        const canStart =
                          paper.answerKeyVerification?.verified === true &&
                          (!paper.scheduledAttemptDate ||
                            canStartScheduledAttempt(
                              paper.scheduledAttemptDate,
                            ));
                        const canResume =
                          hasPausedAttempt && activePaper?.id === paper.id;
                        return (
                          <li className="cbt-activity-item" key={paper.id}>
                            <span
                              aria-hidden="true"
                              className="cbt-activity-icon is-pending"
                            >
                              <FileText size={17} />
                            </span>
                            <div className="cbt-activity-copy">
                              <div className="cbt-notification-item-heading">
                                <strong>{paper.title}</strong>
                                <span className="cbt-activity-status is-pending">
                                  Test to attempt
                                </span>
                              </div>
                              <p>
                                {testTypeLabel}
                                {paper.scheduledAttemptDate
                                  ? ` · Scheduled ${formatAttemptDate(paper.scheduledAttemptDate)}`
                                  : " · Ready when you are"}
                              </p>
                              {paper.scheduledAttemptDate &&
                                !canStart &&
                                !canResume && (
                                  <p className="cbt-activity-hint">
                                    Attempt window opens at midnight on the
                                    scheduled date and closes at midnight after
                                    the following day.
                                  </p>
                                )}
                              {paper.answerKeyVerification?.verified !==
                                true && (
                                <p className="cbt-activity-hint">
                                  Answer key verification is required before
                                  this test can start.
                                </p>
                              )}
                              <div className="cbt-activity-actions">
                                {paper.scheduledAttemptDate && (
                                  <button
                                    className="cbt-notification-action"
                                    onClick={() => {
                                      setShowNotifications(false);
                                      openUpcomingPaper(paper);
                                    }}
                                    type="button"
                                  >
                                    View test details
                                  </button>
                                )}
                                {canResume ? (
                                  <button
                                    className="cbt-notification-action is-primary"
                                    onClick={() => {
                                      setShowNotifications(false);
                                      resumeAttempt();
                                    }}
                                    type="button"
                                  >
                                    Resume test
                                  </button>
                                ) : canStart ? (
                                  <button
                                    className="cbt-notification-action is-primary"
                                    onClick={() => {
                                      setShowNotifications(false);
                                      void startPaper(paper);
                                    }}
                                    type="button"
                                  >
                                    Start test
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                  </ul>
                ) : (
                  <p className="cbt-activity-empty">
                    No tests waiting to be attempted.
                  </p>
                )}
              </section>

              <section aria-labelledby="cbt-activity-results-title">
                <div className="cbt-activity-section-heading">
                  <h3 id="cbt-activity-results-title">Completed tests & results</h3>
                  <span>{recentAttempts.length + (unsyncedResult ? 1 : 0)}</span>
                </div>
                {recentAttempts.length > 0 ||
                unsyncedResult ? (
                  <ul className="cbt-activity-list">
                    {unsyncedResult && (
                        <li className="cbt-activity-item is-unread">
                          <span
                            aria-hidden="true"
                            className="cbt-activity-icon is-generated"
                          >
                            <ClipboardCheck size={17} />
                          </span>
                          <div className="cbt-activity-copy">
                            <div className="cbt-notification-item-heading">
                              <strong>{unsyncedResult.paperName}</strong>
                              <span className="cbt-activity-status is-generated">
                                Test completed
                              </span>
                            </div>
                            <p>
                              Result generated ·{" "}
                              {isSaving
                                ? "Syncing result…"
                                : pendingSave
                                  ? "Sync pending"
                                  : "Result available"}
                            </p>
                            <div className="cbt-activity-actions">
                              {pendingSave && (
                                <button
                                  className="cbt-notification-action is-primary"
                                  disabled={isSaving}
                                  onClick={() => void retrySavingAttempt()}
                                  type="button"
                                >
                                  {isSaving ? "Syncing…" : "Retry result sync"}
                                </button>
                              )}
                              <button
                                className="cbt-notification-action"
                                onClick={() => {
                                  setShowNotifications(false);
                                  setView("result");
                                }}
                                type="button"
                              >
                                See your result
                              </button>
                            </div>
                          </div>
                        </li>
                      )}
                    {recentAttempts.map((attempt) => (
                      <li className="cbt-activity-item" key={attempt.id}>
                        <span
                          aria-hidden="true"
                          className="cbt-activity-icon is-synced"
                        >
                          <Check size={17} />
                        </span>
                        <div className="cbt-activity-copy">
                          <div className="cbt-notification-item-heading">
                            <strong>{attempt.paperName}</strong>
                            <span className="cbt-activity-status is-synced">
                              Test completed
                            </span>
                          </div>
                          <p>
                            Result generated · Result synced ·{" "}
                            {formatAttemptDate(attempt.attemptedOn)}
                          </p>
                          <div className="cbt-activity-actions">
                            <button
                              className="cbt-notification-action is-primary"
                              onClick={() => {
                                setShowNotifications(false);
                                openPastAttempt(attempt);
                              }}
                              type="button"
                            >
                              See your result
                              <ArrowRight aria-hidden="true" size={14} />
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cbt-activity-empty">
                    Completed tests and generated results will appear here.
                  </p>
                )}
              </section>

              <section aria-labelledby="cbt-activity-paper-alerts-title">
                <div className="cbt-activity-section-heading">
                  <h3 id="cbt-activity-paper-alerts-title">Paper alerts</h3>
                  <span>{notifications.length}</span>
                </div>
                {notifications.length > 0 ? (
                  <ul className="cbt-notification-list">
                    {notifications.map((notification) => (
                      <li
                        className={`cbt-notification-item${notification.readAt ? "" : " is-unread"}`}
                        key={notification.id}
                      >
                        <div className="cbt-notification-item-heading">
                          <strong>{notification.paperTitle}</strong>
                          {!notification.readAt && (
                            <span className="cbt-notification-unread-label">
                              New
                            </span>
                          )}
                        </div>
                        <p>{notification.reason}</p>
                        <p className="cbt-notification-meta">
                          Scheduled {formatAttemptDate(notification.scheduledAttemptDate)}
                          {" · Deleted "}
                          <time dateTime={notification.deletedAt}>
                            {new Intl.DateTimeFormat("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                              timeZone: "Asia/Kolkata",
                            }).format(new Date(notification.deletedAt))}
                          </time>
                          {" IST"}
                        </p>
                        {!notification.readAt && (
                          <button
                            className="cbt-notification-mark-read"
                            onClick={() =>
                              void markNotificationRead(notification.id)
                            }
                            type="button"
                          >
                            Mark as read
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cbt-activity-empty">
                    {notificationsError
                      ? "Paper alerts could not be loaded."
                      : "No paper alerts."}
                  </p>
                )}
              </section>
            </div>
          </section>
        </div>
      )}

      {hasPausedAttempt && activePaper && (
        <section aria-label="Paused test" className="cbt-paused-attempt">
          <div>
            <strong>Test paused: {activePaper.title}</strong>
            <span>
              Question {activePaper.questions[questionIndex]?.number ?? questionIndex + 1}
              {" · "}{formatClock(remainingSeconds)} remaining · Not submitted
            </span>
          </div>
          <button
            className="primary-button"
            onClick={resumeAttempt}
            type="button"
          >
            <Maximize2 size={16} />
            Resume test
          </button>
        </section>
      )}

      <section aria-label="Practice performance summary" className="cbt-practice-metrics">
        <article className="cbt-practice-metric">
          <span>Tests attempted</span>
          <strong>{attempts.length}</strong>
          <small>Submitted practice papers</small>
        </article>
        <article className="cbt-practice-metric">
          <span>Average score</span>
          <strong>{attempts.length > 0 ? `${practiceStats.averagePercentage}%` : "—"}</strong>
          <small>Normalized across paper sizes</small>
        </article>
        <article className="cbt-practice-metric">
          <span>Best score</span>
          <strong>{attempts.length > 0 ? `${practiceStats.bestPercentage}%` : "—"}</strong>
          <small>Highest normalized result</small>
        </article>
        <article className="cbt-practice-metric">
          <span>Marked for review</span>
          <strong>{practiceStats.outcomeCounts.marked}</strong>
          <small>Questions flagged across attempts</small>
        </article>
      </section>

      <section aria-label="Practice performance graphs" className="cbt-practice-analytics">
        {scoreTrends.map(({ value, label, points, latestChange }) => {
          const scoreTrendPath = points
            .map((point) => `${point.x},${point.y}`)
            .join(" ");
          return (
            <article
              className={`cbt-practice-graph-card cbt-score-trend-card is-${value}`}
              key={value}
            >
              <div className="cbt-practice-graph-heading">
                <div>
                  <p className="eyebrow">Separate performance</p>
                  <h3>{label} trend</h3>
                  <p>Normalized score · latest {points.length} tests</p>
                </div>
                {latestChange !== null && (
                  <span
                    className={`cbt-trend-change${latestChange > 0 ? " is-up" : latestChange < 0 ? " is-down" : ""}`}
                  >
                    {latestChange > 0 ? "+" : ""}
                    {latestChange.toFixed(1)} pp
                    <small>vs previous</small>
                  </span>
                )}
              </div>
              {points.length > 0 ? (
                <div className="cbt-score-trend-chart">
                  <svg
                    aria-label={`${label} normalized score trend`}
                    preserveAspectRatio="none"
                    role="img"
                    viewBox="0 0 800 220"
                  >
                    {[34, 69, 104, 139, 174].map((y, index) => (
                      <g key={y}>
                        <line x1="48" x2="780" y1={y} y2={y} />
                        <text x="4" y={y + 4}>{100 - index * 25}%</text>
                      </g>
                    ))}
                    {points.length > 1 && (
                      <polyline points={scoreTrendPath} />
                    )}
                    {points.map(({ attempt, maxScore, percentage, x, y }) => (
                      <g key={attempt.id}>
                        <circle cx={x} cy={y} r="5">
                          <title>
                            {attempt.paperName}: {attempt.score}/{maxScore} ({percentage.toFixed(1)}%)
                          </title>
                        </circle>
                        <text
                          className="cbt-score-trend-value"
                          textAnchor="middle"
                          x={x}
                          y={Math.max(18, y - 11)}
                        >
                          {Math.round(percentage)}%
                        </text>
                        <text
                          className="cbt-score-trend-date"
                          textAnchor="middle"
                          x={x}
                          y="207"
                        >
                          {new Intl.DateTimeFormat("en-IN", {
                            day: "numeric",
                            month: "short",
                          }).format(new Date(`${attempt.attemptedOn}T00:00:00`))}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              ) : (
                <div className="cbt-practice-graph-empty">
                  <span><Trophy size={20} /></span>
                  <p>No {label.toLowerCase()} attempts yet.</p>
                </div>
              )}
            </article>
          );
        })}

        <article className="cbt-practice-graph-card cbt-outcome-card">
          <div className="cbt-practice-graph-heading">
            <div>
              <p className="eyebrow">All attempts</p>
              <h3>Question outcomes</h3>
              <p>{outcomeTotal} questions answered or skipped</p>
            </div>
          </div>
          {outcomeTotal > 0 ? (
            <>
              <div
                aria-label={`${practiceStats.outcomeCounts.correct} correct, ${practiceStats.outcomeCounts.incorrect} incorrect, ${practiceStats.outcomeCounts.skipped} skipped`}
                className="cbt-outcome-bar"
                role="img"
              >
                <span
                  className="is-correct"
                  style={{ width: `${(practiceStats.outcomeCounts.correct / outcomeTotal) * 100}%` }}
                />
                <span
                  className="is-incorrect"
                  style={{ width: `${(practiceStats.outcomeCounts.incorrect / outcomeTotal) * 100}%` }}
                />
                <span
                  className="is-skipped"
                  style={{ width: `${(practiceStats.outcomeCounts.skipped / outcomeTotal) * 100}%` }}
                />
              </div>
              <div className="cbt-outcome-legend">
                <span><i className="is-correct" /> Correct <strong>{practiceStats.outcomeCounts.correct}</strong></span>
                <span><i className="is-incorrect" /> Incorrect <strong>{practiceStats.outcomeCounts.incorrect}</strong></span>
                <span><i className="is-skipped" /> Skipped <strong>{practiceStats.outcomeCounts.skipped}</strong></span>
              </div>
              <p className="cbt-outcome-marked">
                {practiceStats.outcomeCounts.marked} questions marked for review
              </p>
            </>
          ) : (
            <div className="cbt-practice-graph-empty">
              <span><ClipboardCheck size={20} /></span>
              <p>Your answer breakdown will appear after your first test.</p>
            </div>
          )}
        </article>
      </section>

      {upcomingPapers.length > 0 && (
        <section
          aria-label="Upcoming tests"
          className="cbt-paper-library-section"
        >
          <div className="cbt-library-section-heading">
            <div>
              <h3>Upcoming tests</h3>
              <p>Open a scheduled test to review its syllabus and instructions.</p>
            </div>
            <span>{upcomingPapers.length} {upcomingPapers.length === 1 ? "test" : "tests"}</span>
          </div>
          <div className="cbt-paper-library">
            {upcomingPapers.map((paper) => renderPaperCard(paper, true))}
          </div>
        </section>
      )}

      {(practicePapers.length > 0 || upcomingPapers.length === 0) && (
        <section
          aria-label="Practice papers"
          className="cbt-paper-library-section"
        >
          <div className="cbt-library-section-heading">
            <div>
              <h3>Your practice papers</h3>
              <p>Only papers with a complete system answer-key check can be started.</p>
            </div>
            {practicePapers.length > 0 && (
              <span>{practicePapers.length} {practicePapers.length === 1 ? "paper" : "papers"}</span>
            )}
          </div>
          {practicePapers.length > 0 ? (
            <div className="cbt-paper-library">
              {practicePapers.map((paper) => renderPaperCard(paper, false))}
            </div>
          ) : (
            <div className="cbt-library-empty">
              <span><BookOpen size={22} /></span>
              <div>
                <h3>
                  {recentAttempts.length > 0
                    ? "No unattempted practice papers"
                    : "Build your first practice paper"}
                </h3>
                <p>
                  Unattempted papers are listed here. Import question and
                  answer-key PDFs, remove solution pages, then verify the key.
                  Use the Create paper button above to get started.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {recentAttempts.length > 0 && (
        <section aria-label="CBT attempt archive" className="cbt-attempt-archive">
          <div className="cbt-attempt-archive-heading">
            <div>
              <h3>Attempted papers</h3>
              <p>Your submitted practice tests, newest first</p>
            </div>
            <span>Saved to your tracker</span>
          </div>
          <div className="cbt-attempt-card-grid">
            {recentAttempts.map((attempt) => {
              const testTypeLabel = getAttemptTestTypeLabel(attempt, papers);
              const testType = getAttemptTestType(attempt, papers) ?? "legacy";
              return (
                <button
                  aria-label={`View ${attempt.paperName} result, ${testTypeLabel}, ${attempt.score} marks`}
                  className={`cbt-attempt-card is-${testType}`}
                  key={attempt.id}
                  onClick={() => openPastAttempt(attempt)}
                  type="button"
                >
                  <span className="cbt-attempt-card-heading">
                    <span className="cbt-attempt-card-date-type">
                      <span className="cbt-attempt-card-date">
                        <CalendarDays aria-hidden="true" size={17} />
                        {formatAttemptDate(attempt.attemptedOn)}
                      </span>
                      <span aria-hidden="true" className="cbt-attempt-card-divider" />
                      <span className={`cbt-attempt-card-type is-${testType}`}>
                        <span className="cbt-attempt-card-type-check">
                          <Check aria-hidden="true" size={12} />
                        </span>
                        {testTypeLabel}
                      </span>
                    </span>
                    <span className="cbt-attempt-card-score">
                      {attempt.score}
                      <small> / {attempt.questionResults.length * attempt.marksPerCorrect}</small>
                    </span>
                  </span>
                  <strong className="cbt-attempt-card-title">{attempt.paperName}</strong>
                  <span className="cbt-attempt-card-stats">
                    <span><strong>{attempt.correctCount}</strong> correct</span>
                    <span><strong>{attempt.incorrectCount}</strong> incorrect</span>
                    <span><strong>{attempt.skippedCount}</strong> skipped</span>
                  </span>
                  <span className="cbt-attempt-card-footer">
                    <span>
                      <Clock3 aria-hidden="true" size={16} />
                      Finished in {formatAttemptDuration(attempt.timeTakenSeconds)}
                    </span>
                    <span>View result <ArrowRight size={14} /></span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {view === "setup" && (
        <div className="cbt-import-overlay">
          <section
            aria-labelledby="cbt-test-type-title"
            className="cbt-import-dialog cbt-test-type-dialog"
          >
            <header className="cbt-import-dialog-header">
              <div>
                <p className="eyebrow">Practice test setup</p>
                <h2 id="cbt-test-type-title">Choose your test type</h2>
                <p>
                  Choose a format. Chapter-wise tests focus on selected chapters
                  from one subject.
                </p>
              </div>
              <button
                aria-label="Close test setup"
                className="cbt-import-close"
                onClick={() => setView("library")}
                type="button"
              >
                <X size={19} />
              </button>
            </header>
            <fieldset className="cbt-test-type-options">
              <legend className="sr-only">Practice test type</legend>
              {practiceTestTypeOptions.map((option) => {
                const TypeIcon =
                  option.value === "full-syllabus"
                    ? BookOpen
                    : option.value === "part-test" ||
                        option.value === "chapter-wise"
                      ? PanelRight
                      : FileText;
                return (
                  <label
                    className={`cbt-test-type-option${testType === option.value ? " is-selected" : ""}`}
                    key={option.value}
                  >
                    <input
                      checked={testType === option.value}
                      name="practice-test-type"
                      onChange={() => {
                        setTestType(option.value);
                        setSubjectRanges([]);
                        if (option.value !== "chapter-wise") {
                          setChapterWiseSubject("");
                          setSelectedChapterNames([]);
                        }
                      }}
                      type="radio"
                      value={option.value}
                    />
                    <span aria-hidden="true" className="cbt-test-type-icon">
                      <TypeIcon size={20} strokeWidth={1.8} />
                    </span>
                    <span className="cbt-test-type-copy">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <footer className="cbt-import-actions cbt-test-type-actions">
              <button
                className="outline-button"
                onClick={() => setView("library")}
                type="button"
              >
                Cancel
              </button>
              <button
                className="primary-button"
                disabled={!testType}
                onClick={() => setView("import")}
                type="button"
              >
                Continue to PDFs
                <ArrowRight size={15} />
              </button>
            </footer>
          </section>
        </div>
      )}

      {view === "import" && (
        <div className="cbt-import-overlay">
          <section aria-labelledby="cbt-import-title" className="cbt-import-dialog">
            <header className="cbt-import-dialog-header">
              <div>
                <p className="eyebrow">Prepare a practice paper</p>
                <h2 id="cbt-import-title">Import PDFs</h2>
                <p>
                  Choose question pages and answer-key pages. Excluded pages
                  are ignored; your original PDFs remain unchanged.
                </p>
              </div>
              <button
                aria-label="Close PDF import"
                className="cbt-import-close"
                onClick={() => {
                  setError("");
                  setView("library");
                }}
                type="button"
              >
                <X size={19} />
              </button>
            </header>

            {testType === "chapter-wise" && (
              <section
                aria-label="Choose chapter-wise subject and chapters"
                className="cbt-chapter-wise-setup"
              >
                <div className="cbt-chapter-wise-heading">
                  <div>
                    <h3>Chapter-wise test setup</h3>
                    <p>Choose one subject and select one or more chapters.</p>
                  </div>
                  <span>{selectedChapterNames.length} selected</span>
                </div>
                <label className="field" htmlFor="chapter-wise-subject">
                  Subject
                  <select
                    id="chapter-wise-subject"
                    onChange={(event) => {
                      const subject = chapterWiseSubjects.find(
                        (item) => item === event.target.value,
                      ) ?? "";
                      setChapterWiseSubject(subject);
                      setSelectedChapterNames([]);
                    }}
                    value={chapterWiseSubject}
                  >
                    <option value="">Choose one subject</option>
                    {chapterWiseSubjects.map((subject) => (
                      <option key={subject} value={subject}>
                        {subject}
                      </option>
                    ))}
                  </select>
                </label>
                {chapterWiseSubject && (
                  <details className="cbt-chapter-wise-dropdown">
                    <summary>
                      <span>
                        Chapters <small>Select one or more</small>
                      </span>
                      <strong>
                        {selectedChapterNames.length > 0
                          ? `${selectedChapterNames.length} selected`
                          : "Choose chapters"}
                      </strong>
                    </summary>
                    <div className="cbt-chapter-wise-list">
                      {(["Class 11", "Class 12"] as const satisfies readonly ChapterWiseClass[]).map(
                        (schoolClass) => (
                          <section
                            aria-label={`${schoolClass} chapters`}
                            className="cbt-chapter-wise-class"
                            key={schoolClass}
                          >
                            <h3>{schoolClass}</h3>
                            <div>
                              {chapterWiseChapterList[chapterWiseSubject][schoolClass].map(
                                (chapter) => (
                                  <label
                                    className="cbt-chapter-wise-option"
                                    key={chapter}
                                  >
                                    <input
                                      checked={selectedChapterNames.includes(chapter)}
                                      onChange={(event) => {
                                        const available = Object.values(
                                          chapterWiseChapterList[chapterWiseSubject],
                                        ).flat();
                                        setSelectedChapterNames((current) => {
                                          const next = event.target.checked
                                            ? [...current, chapter]
                                            : current.filter(
                                                (selected) => selected !== chapter,
                                              );
                                          return next.sort(
                                            (left, right) =>
                                              available.indexOf(left) -
                                              available.indexOf(right),
                                          );
                                        });
                                      }}
                                      type="checkbox"
                                    />
                                    <span>{chapter}</span>
                                  </label>
                                ),
                              )}
                            </div>
                          </section>
                        ),
                      )}
                    </div>
                  </details>
                )}
              </section>
            )}

            {error && <div className="alert" role="alert">{error}</div>}

            <div className="cbt-upload-grid">
              <label className="cbt-upload-box">
                <input
                  accept="application/pdf,.pdf"
                  onChange={(event) => void handlePdfChange("questions", event)}
                  type="file"
                />
                <FileText size={20} />
                <strong>Question paper PDF</strong>
                <span>{questionUpload.file?.name ?? "Choose a PDF file"}</span>
                {questionUpload.loading && <small>{questionUpload.progress}</small>}
              </label>
              <label className="cbt-upload-box">
                <input
                  accept="application/pdf,.pdf"
                  onChange={(event) => void handlePdfChange("answerKey", event)}
                  type="file"
                />
                <FileText size={20} />
                <strong>Answer key PDF</strong>
                <span>{answerUpload.file?.name ?? "Choose a PDF file"}</span>
                {answerUpload.loading && <small>{answerUpload.progress}</small>}
              </label>
            </div>

            {(questionUpload.pages.length > 0 || answerUpload.pages.length > 0) && (
              <div className="cbt-page-manager">
                <PageSelection
                  kind="questions"
                  onSelectAll={selectAllPages}
                  onToggle={togglePage}
                  title="Question paper pages"
                  upload={questionUpload}
                />
                <PageSelection
                  kind="answerKey"
                  onSelectAll={selectAllPages}
                  onToggle={togglePage}
                  title="Answer-key pages"
                  upload={answerUpload}
                />
              </div>
            )}
            {(questionUpload.pages.length > 0 || answerUpload.pages.length > 0) && (
              <p className="cbt-page-selection-help">
                Exclude cover/instruction and OMR pages from the question PDF.
                Keep answer-key pages and remove worked-solution pages.
              </p>
            )}

            {isProcessing && (
              <div aria-live="polite" className="cbt-processing-status" role="status">
                <span className="cbt-processing-spinner" />
                {progress || "Reading PDFs and rendering question images…"}
              </div>
            )}

            <footer className="cbt-import-actions">
              <span>Text extraction only locates question regions; question content remains an image.</span>
              <button
                className="primary-button"
                disabled={
                  isProcessing ||
                  questionUpload.loading ||
                  answerUpload.loading ||
                  !questionUpload.file ||
                  !answerUpload.file ||
                  (testType === "chapter-wise" &&
                    (!chapterWiseSubject || selectedChapterNames.length === 0))
                }
                onClick={() => void processSelectedPages()}
                type="button"
              >
                <RotateCcw size={15} />
                Extract questions
              </button>
            </footer>
          </section>
        </div>
      )}

    </section>
  );
}
