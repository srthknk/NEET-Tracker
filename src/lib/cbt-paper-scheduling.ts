const INDIA_UTC_OFFSET_MINUTES = 5 * 60 + 30;

function getIndiaTimestamp(dateKey: string, hour: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return (
    Date.UTC(year, month - 1, day, hour) -
    INDIA_UTC_OFFSET_MINUTES * 60_000
  );
}

export function getScheduledAttemptWindow(
  scheduledDate: string,
  now: Date | number = Date.now(),
) {
  const nowTimestamp = now instanceof Date ? now.getTime() : now;
  const opensAt = getIndiaTimestamp(scheduledDate, 0);
  const closesAt = getIndiaTimestamp(scheduledDate, 12);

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
