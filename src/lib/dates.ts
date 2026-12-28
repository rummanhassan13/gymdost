/**
 * Calendar arithmetic on "YYYY-MM-DD" strings. Everything is done in UTC, so the result
 * never depends on the time zone of the server or the browser.
 */
const DAY = 86_400_000;
const toMs = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toIso(toMs(s)) === s;
export const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
/** Days from b to a: positive when a is later. */
export const diffDays = (a: string, b: string) => Math.round((toMs(a) - toMs(b)) / DAY);
export const dayOf = (iso: string) => Number(iso.slice(8, 10));

/**
 * Adds months and lands on the member's own day, or the last day of a shorter month.
 * Someone who pays on the 31st goes 31 Jan, 28 Feb, 31 Mar instead of drifting to the 28th.
 */
export function addMonths(iso: string, months: number, anchorDay = dayOf(iso)) {
  const [y, m] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0));
  return toIso(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(anchorDay, last.getUTCDate())));
}

/** Today's date on the wall calendar of a time zone. */
export function todayIn(timeZone: string, at = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
/** "HH:MM" on the wall clock of a time zone. */
export function timeIn(timeZone: string, at = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}
/** The instant a wall-clock moment happens in a time zone, e.g. ("2026-12-22", "10:00", "Asia/Karachi"). */
export function zonedInstant(date: string, time: string, timeZone: string) {
  const [h, mi, s = 0] = time.split(":").map(Number);
  const wanted = toMs(date) + ((h * 60 + mi) * 60 + s) * 1000;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(guess)).map((x) => [x.type, x.value]),
    );
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    guess += wanted - shown;
  }
  return new Date(guess);
}
