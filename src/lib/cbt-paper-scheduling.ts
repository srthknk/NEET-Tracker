const INDIA_UTC_OFFSET_MINUTES = 5 * 60 + 30;

function getIndiaTimestamp(dateKey: string, dayOffset: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return (
    Date.UTC(year, month - 1, day + dayOffset) -
    INDIA_UTC_OFFSET_MINUTES * 60_000
  );
}

export function getPreviousDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1))
    .toISOString()
    .slice(0, 10);
}

export function isAttemptDateWithinScheduledWindow(
  scheduledDate: string,
  attemptDate: string,
) {
  const nextDate = new Date(
    `${scheduledDate}T00:00:00.000Z`,
  );
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  return attemptDate >= scheduledDate && attemptDate <= nextDate.toISOString().slice(0, 10);
}

export function getScheduledAttemptWindow(
  scheduledDate: string,
  now: Date | number = Date.now(),
) {
  const nowTimestamp = now instanceof Date ? now.getTime() : now;
  const opensAt = getIndiaTimestamp(scheduledDate, 0);
  const closesAt = getIndiaTimestamp(scheduledDate, 2);

  if (nowTimestamp < opensAt) {
    return {
      status: "upcoming" as const,
      secondsRemaining: Math.ceil((opensAt - nowTimestamp) / 1000),
    };
  }
  if (nowTimestamp < closesAt) {
    return {
      status: "open" as const,
      secondsRemaining: Math.ceil((closesAt - nowTimestamp) / 1000),
    };
  }
  return { status: "closed" as const, secondsRemaining: 0 };
}

export function canStartScheduledAttempt(
  scheduledDate: string,
  now: Date | number = Date.now(),
) {
  return getScheduledAttemptWindow(scheduledDate, now).status === "open";
}
