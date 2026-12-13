export const REVIEW_SLA_HOURS = 24;

export function reviewAgeLabel(
  submittedAt: string | null,
  now: number = Date.now(),
): string | null {
  if (submittedAt === null) {
    return null;
  }

  const elapsedMs = now - new Date(submittedAt).getTime();

  if (!Number.isFinite(elapsedMs)) {
    return null;
  }

  if (elapsedMs < 60_000) {
    return 'Just now';
  }

  const totalMinutes = Math.floor(elapsedMs / 60_000);

  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours < 24) {
    return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
  }

  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;

  return remainingHours === 0 ? `${days}d` : `${days}d ${remainingHours}h`;
}

export function isReviewOverdue(submittedAt: string | null, now: number = Date.now()): boolean {
  if (submittedAt === null) {
    return false;
  }

  const elapsedMs = now - new Date(submittedAt).getTime();

  return Number.isFinite(elapsedMs) && elapsedMs >= REVIEW_SLA_HOURS * 3_600_000;
}
