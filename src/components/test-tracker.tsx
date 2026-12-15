"use client";

import {
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Plus,
  Trophy,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type { TestRecord, TestSyllabus, TrackerAction } from "@/lib/types";

type AddTestAction = Extract<TrackerAction, { type: "add-test-record" }>;
type SyllabusSubject = keyof TestSyllabus;

const syllabusSubjects: { key: SyllabusSubject; label: string }[] = [
  { key: "physics", label: "Physics" },
  { key: "chemistry", label: "Chemistry" },
  { key: "biology", label: "Biology" },
];

function splitChapterNames(value: string) {
  return value
    .split(",")
    .map((chapter) => chapter.trim())
    .filter(Boolean);
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours === 0) {
    return `${remainingMinutes} min`;
  }
  return remainingMinutes === 0
    ? `${hours} hr`
    : `${hours} hr ${remainingMinutes} min`;
}

export function TestTracker({
  records,
  today,
  isSaving,
  onSave,
}: {
  records: TestRecord[];
  today: string;
  isSaving: boolean;
  onSave: (action: AddTestAction) => Promise<boolean>;
}) {
  const [coachingTest, setCoachingTest] = useState("");
  const [testType, setTestType] = useState<AddTestAction["testType"]>(
    "full-syllabus",
  );
  const [attemptedOn, setAttemptedOn] = useState(today);
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("0");
  const [marks, setMarks] = useState("");
  const [syllabusDrafts, setSyllabusDrafts] = useState<
    Record<SyllabusSubject, string>
  >({ physics: "", chemistry: "", biology: "" });
  const [formError, setFormError] = useState("");

  const orderedRecords = useMemo(
    () =>
      [...records].sort(
        (a, b) =>
          b.attemptedOn.localeCompare(a.attemptedOn) ||
          b.createdAt.localeCompare(a.createdAt),
      ),
    [records],
  );
  const bestScore = records.reduce(
    (best, record) => Math.max(best, record.marks),
    0,
  );
  const averageScore =
    records.length > 0
      ? Math.round(
          records.reduce((total, record) => total + record.marks, 0) /
            records.length,
        )
      : 0;

  async function submitTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    const timeTakenMinutes = Number(hours) * 60 + Number(minutes);
    if (timeTakenMinutes < 1 || timeTakenMinutes > 180) {
      setFormError("Time taken must be between 1 minute and 3 hours.");
      return;
    }

    const syllabus: TestSyllabus = {
      physics: splitChapterNames(syllabusDrafts.physics),
      chemistry: splitChapterNames(syllabusDrafts.chemistry),
      biology: splitChapterNames(syllabusDrafts.biology),
    };

    if (
      testType === "part-test" &&
      !Object.values(syllabus).some((chapters) => chapters.length > 0)
    ) {
      setFormError("Add at least one chapter for a part test.");
      return;
    }

    const saved = await onSave({
      type: "add-test-record",
      coachingTest: coachingTest.trim(),
      testType,
      syllabus,
      attemptedOn,
      timeTakenMinutes,
      marks: Number(marks),
    });

    if (saved) {
      setCoachingTest("");
      setTestType("full-syllabus");
      setAttemptedOn(today);
      setHours("0");
      setMinutes("0");
      setMarks("");
      setSyllabusDrafts({ physics: "", chemistry: "", biology: "" });
    }
  }

  return (
    <section aria-labelledby="test-tracker-title" className="test-tracker">
      <div className="test-page-heading">
        <div>
          <p className="eyebrow">Offline practice</p>
          <h2 className="section-title" id="test-tracker-title">
            Test records
          </h2>
          <p className="section-description">
            Log paper-based NEET tests and track your scores over time.
          </p>
        </div>
        <span className="chapter-count-badge">
          {records.length} {records.length === 1 ? "test" : "tests"}
        </span>
      </div>

      <div aria-label="Test score summary" className="test-summary-grid">
        <article className="test-summary-card">
          <span className="test-summary-icon"><ClipboardCheck size={17} /></span>
          <span className="test-summary-label">Tests attempted</span>
          <strong>{records.length}</strong>
        </article>
        <article className="test-summary-card">
          <span className="test-summary-icon"><Trophy size={17} /></span>
          <span className="test-summary-label">Best score</span>
          <strong>{records.length ? `${bestScore} / 720` : "—"}</strong>
        </article>
        <article className="test-summary-card">
          <span className="test-summary-icon"><ClipboardCheck size={17} /></span>
          <span className="test-summary-label">Average score</span>
          <strong>{records.length ? `${averageScore} / 720` : "—"}</strong>
        </article>
      </div>

      <form className="test-form panel" onSubmit={(event) => void submitTest(event)}>
        <div className="panel-heading">
          <div>
            <p className="panel-kicker">Add a result</p>
            <h3 className="panel-title">Record a test</h3>
          </div>
        </div>

        <div className="test-form-grid">
          <label className="field test-name-field">
            Coaching test
            <input
              autoComplete="off"
              maxLength={120}
              onChange={(event) => setCoachingTest(event.target.value)}
              placeholder="e.g. Aakash AIATS-04, Allen Major Test 2"
              required
              value={coachingTest}
            />
          </label>
          <label className="field">
            Test type
            <select
              onChange={(event) => {
                if (
                  event.target.value === "full-syllabus" ||
                  event.target.value === "part-test"
                ) {
                  setTestType(event.target.value);
                }
              }}
              value={testType}
            >
              <option value="full-syllabus">Full syllabus test</option>
              <option value="part-test">Part test</option>
            </select>
          </label>
          <label className="field">
            Test date
            <input
              onChange={(event) => setAttemptedOn(event.target.value)}
              required
              type="date"
              value={attemptedOn}
            />
          </label>
          <fieldset className="test-time-field">
            <legend>Time taken <span>(maximum 3 hours)</span></legend>
            <div className="test-time-inputs">
              <label>
                <input
                  aria-label="Hours taken"
                  max={3}
                  min={0}
                  onChange={(event) => setHours(event.target.value)}
                  required
                  type="number"
                  value={hours}
                />
                <span>hr</span>
              </label>
              <label>
                <input
                  aria-label="Minutes taken"
                  max={59}
                  min={0}
                  onChange={(event) => setMinutes(event.target.value)}
                  required
                  type="number"
                  value={minutes}
                />
                <span>min</span>
              </label>
            </div>
          </fieldset>
          <label className="field">
            Marks obtained <span className="test-field-note">out of 720</span>
            <input
              max={720}
              min={0}
              onChange={(event) => setMarks(event.target.value)}
              placeholder="e.g. 586"
              required
              step={1}
              type="number"
              value={marks}
            />
          </label>
        </div>

        {testType === "part-test" && (
          <div className="test-syllabus">
            <div>
              <h4 className="test-syllabus-title">Part-test syllabus</h4>
              <p className="panel-description">
                Enter chapter names separated by commas. Leave subjects not in
                this test blank.
              </p>
            </div>
            <div className="test-syllabus-grid">
              {syllabusSubjects.map(({ key, label }) => (
                <label className="field" key={key}>
                  {label} chapters
                  <textarea
                    maxLength={2500}
                    onChange={(event) =>
                      setSyllabusDrafts((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    placeholder={
                      key === "physics"
                        ? "e.g. Electrostatics, Current Electricity"
                        : key === "chemistry"
                          ? "e.g. Chemical Bonding, Thermodynamics"
                          : "e.g. Cell: The Unit of Life, Plant Kingdom"
                    }
                    rows={3}
                    value={syllabusDrafts[key]}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {formError && <p className="test-form-error" role="alert">{formError}</p>}
        <div className="test-form-actions">
          <p className="test-form-hint">
            Scores are saved to your test history. Maximum score: 720.
          </p>
          <button className="primary-button" disabled={isSaving} type="submit">
            <Plus size={16} />
            Save test
          </button>
        </div>
      </form>

      <div className="test-history-heading">
        <div>
          <h3 className="section-title">Test history</h3>
          <p className="section-description">
            Your previous paper attempts, newest first.
          </p>
        </div>
      </div>

      {orderedRecords.length > 0 ? (
        <div className="test-history-list">
          {orderedRecords.map((record) => (
            <article className="test-record-card" key={record.id}>
              <div className="test-record-main">
                <div className="test-record-icon">
                  <ClipboardCheck aria-hidden="true" size={18} />
                </div>
                <div className="test-record-copy">
                  <h4>{record.coachingTest}</h4>
                  <div className="test-record-meta">
                    <span><CalendarDays size={14} />{formatDate(record.attemptedOn)}</span>
                    <span><Clock3 size={14} />{formatDuration(record.timeTakenMinutes)}</span>
                    <span className="test-type-badge">
                      {record.testType === "full-syllabus" ? "Full syllabus" : "Part test"}
                    </span>
                  </div>
                </div>
                <div className="test-record-score">
                  <strong>{record.marks}</strong>
                  <span>/ 720</span>
                </div>
              </div>
              {record.testType === "part-test" && (
                <div className="test-record-syllabus">
                  {syllabusSubjects.map(({ key, label }) =>
                    record.syllabus[key].length > 0 ? (
                      <p key={key}>
                        <strong>{label}:</strong> {record.syllabus[key].join(", ")}
                      </p>
                    ) : null,
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="test-history-empty">
          <span><Trophy size={20} /></span>
          <div>
            <h4>No test records yet</h4>
            <p>After your next paper-based test, add the score here to start tracking your progress.</p>
          </div>
        </div>
      )}
    </section>
  );
}
