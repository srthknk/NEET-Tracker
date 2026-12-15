"use client";

import {
  Archive,
  CalendarDays,
  Check,
  Clock3,
  ListTodo,
  Plus,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  SCHEDULE_SUBJECTS,
  type ScheduleSubject,
  type ScheduleTask,
  type TrackerAction,
} from "@/lib/types";

type ScheduleAction = Extract<
  TrackerAction,
  { type: "add-schedule-task" | "set-schedule-task-completed" }
>;

type ScheduleView = "today" | "remaining" | "archive";

function isScheduleSubject(value: string): value is ScheduleSubject {
  return SCHEDULE_SUBJECTS.some((subject) => subject === value);
}

function formatTaskDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day));
}

function formatTaskTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hours, minutes));
}

function formatCompletedAt(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function DailySchedule({
  tasks,
  today,
  isSaving,
  onAction,
}: {
  tasks: ScheduleTask[];
  today: string;
  isSaving: boolean;
  onAction: (action: ScheduleAction) => Promise<boolean>;
}) {
  const [view, setView] = useState<ScheduleView>("today");
  const [subject, setSubject] = useState("");
  const [lecture, setLecture] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("09:00");

  const activeTasks = useMemo(
    () => tasks.filter((task) => !task.completed),
    [tasks],
  );
  const todayTasks = activeTasks
    .filter((task) => task.date === today)
    .sort((a, b) => a.time.localeCompare(b.time));
  const remainingTasks = activeTasks
    .filter((task) => task.date !== today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const archivedTasks = tasks
    .filter((task) => task.completed)
    .sort((a, b) =>
      (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt),
    );

  const visibleTasks = {
    today: todayTasks,
    remaining: remainingTasks,
    archive: archivedTasks,
  }[view];

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isScheduleSubject(subject)) {
      return;
    }

    const saved = await onAction({
      type: "add-schedule-task",
      subject,
      lecture: lecture.trim(),
      date,
      time,
    });
    if (saved) {
      setSubject("");
      setLecture("");
      setDate(today);
      setTime("09:00");
    }
  }

  const tabs: {
    id: ScheduleView;
    label: string;
    count: number;
    icon: typeof CalendarDays;
  }[] = [
    { id: "today", label: "Today", count: todayTasks.length, icon: CalendarDays },
    { id: "remaining", label: "Remaining", count: remainingTasks.length, icon: ListTodo },
    { id: "archive", label: "Archive", count: archivedTasks.length, icon: Archive },
  ];

  return (
    <section aria-labelledby="daily-schedule-title" className="schedule-panel panel">
      <div className="panel-heading schedule-heading">
        <div>
          <p className="panel-kicker">Your routine</p>
          <h2 className="panel-title" id="daily-schedule-title">
            Daily schedule
          </h2>
          <p className="panel-description">
            Plan lectures by date and time. Completed tasks are kept in your archive.
          </p>
        </div>
        <span className="chapter-count-badge">
          {activeTasks.length} remaining
        </span>
      </div>

      <form className="schedule-form" onSubmit={(event) => void addTask(event)}>
        <label className="field">
          Subject
          <select
            onChange={(event) => setSubject(event.target.value)}
            required
            value={subject}
          >
            <option disabled value="">
              Choose a subject
            </option>
            {SCHEDULE_SUBJECTS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Lecture or topic
          <input
            autoComplete="off"
            maxLength={160}
            onChange={(event) => setLecture(event.target.value)}
            placeholder="e.g. Current electricity — Lecture 3"
            required
            value={lecture}
          />
        </label>
        <label className="field">
          Date
          <input
            onChange={(event) => setDate(event.target.value)}
            required
            type="date"
            value={date}
          />
        </label>
        <label className="field">
          Time
          <input
            onChange={(event) => setTime(event.target.value)}
            required
            type="time"
            value={time}
          />
        </label>
        <button className="primary-button schedule-add-button" disabled={isSaving} type="submit">
          <Plus size={16} />
          Add task
        </button>
      </form>

      <div aria-label="Schedule views" className="schedule-tabs" role="tablist">
        {tabs.map(({ id, label, count, icon: Icon }) => (
          <button
            aria-selected={view === id}
            className={`schedule-tab${view === id ? " is-active" : ""}`}
            key={id}
            onClick={() => setView(id)}
            role="tab"
            type="button"
          >
            <Icon aria-hidden="true" size={16} />
            {label}
            <span className="schedule-tab-count">{count}</span>
          </button>
        ))}
      </div>

      <div aria-live="polite" className="schedule-list" role="tabpanel">
        {visibleTasks.length > 0 ? (
          visibleTasks.map((task) => (
            <label
              className={`schedule-task${task.completed ? " is-complete" : ""}`}
              key={task.id}
            >
              <input
                aria-label={`${task.completed ? "Reopen" : "Complete"} ${task.subject}: ${task.lecture}`}
                checked={task.completed}
                disabled={isSaving}
                onChange={(event) =>
                  void onAction({
                    type: "set-schedule-task-completed",
                    taskId: task.id,
                    completed: event.target.checked,
                  })
                }
                type="checkbox"
              />
              <span className="schedule-task-copy">
                <span className="schedule-task-title">{task.lecture}</span>
                <span className="schedule-task-subject">{task.subject}</span>
              </span>
              <span className="schedule-task-meta">
                {view !== "today" && (
                  <span className="schedule-task-date">
                    <CalendarDays aria-hidden="true" size={14} />
                    {formatTaskDate(task.date)}
                  </span>
                )}
                <span>
                  {task.completed ? (
                    <Check aria-hidden="true" size={14} />
                  ) : (
                    <Clock3 aria-hidden="true" size={14} />
                  )}
                  {task.completed && task.completedAt
                    ? `Done ${formatCompletedAt(task.completedAt)}`
                    : formatTaskTime(task.time)}
                </span>
              </span>
            </label>
          ))
        ) : (
          <div className="schedule-empty">
            <span className="schedule-empty-icon">
              {view === "archive" ? <Archive size={19} /> : <Check size={19} />}
            </span>
            <p>
              {view === "today"
                ? "Nothing planned for today. Add a task above to get started."
                : view === "remaining"
                  ? "You’re all caught up. New unfinished tasks will appear here."
                  : "Completed tasks will be saved here for you to revisit."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
