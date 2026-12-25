const indiaOffsetMs = 330 * 60 * 1000;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function utcToIndiaDateAndTime(value: Date): { date: string; time: string } {
  const shifted = new Date(value.getTime() + indiaOffsetMs);

  return {
    date: `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`,
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`,
  };
}

export function indiaDateAndTimeToUtc(date: string, time: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number);

  return new Date(
    Date.UTC(year, month - 1, day, hours, minutes, Number.isFinite(seconds) ? seconds : 0) -
      indiaOffsetMs,
  );
}
