/**
 * Times on the viewer's clock, the same on the server and in the browser.
 *
 * The server draws a page before the browser shows it, and React needs the browser's first draw to match it word for
 * word. A server in UTC writing "17:15" for a browser in Lagos that writes "18:15" breaks that. So a time is always
 * formatted through a `Clock` bound to one zone and one locale: the server uses the zone the viewer's browser saved in
 * a cookie (`CLOCK_COOKIE`, written before first paint by the head script), or `SERVER_ZONE` before it has one; the
 * browser draws its first pass in the server's zone and then its own (`useClock`).
 */
export interface ClockZone {
  locale: string;
  timeZone: string;
}

export const CLOCK_COOKIE = "kakehiki-clock";

/** What the server draws with before it knows the viewer's clock: a first visit, or a page prerendered at build. */
export const SERVER_ZONE: ClockZone = { locale: "en-US", timeZone: "UTC" };

export interface Clock {
  zone: ClockZone;
  /** The zone's short name for a column of times: "GMT+1", "EST", "UTC". */
  zoneName: string;
  /** "12:05", or "12:05:31" with seconds: a round's times, 24-hour. */
  clock(ms: number, seconds?: boolean): string;
  /** "12:05–12:10". */
  window(startMs: number, endMs: number): string;
  /** "6:05 PM" or "18:05", in the viewer's own style. */
  time(at: Date | number): string;
  /** "Dec 5, 2026, 6:05 PM". */
  dateTime(at: Date | number): string;
  /** "now", "4 min ago", "3 hr ago", "yesterday", then the date. */
  ago(at: Date | number, now?: number): string;
  /** "Dec 5": a daily bar. */
  monthDay(at: Date | number): string;
  /** A UTC day (`2026-12-05`) as "Sat, Dec 5", in the viewer's language: the books close at midnight UTC. */
  utcDay(day: string): string;
}

export const zoneKey = (zone: ClockZone) => `${zone.locale}|${zone.timeZone}`;

/** A saved zone, or null when it is missing or names a zone or locale this runtime doesn't know. */
export function parseZone(value: string | null | undefined): ClockZone | null {
  if (!value) return null;
  let text = value;
  try {
    text = decodeURIComponent(value);
  } catch {
    return null;
  }
  const [locale, timeZone] = text.split("|");
  if (!locale || !timeZone) return null;
  try {
    // Throws RangeError for a zone or locale it can't use.
    new Intl.DateTimeFormat(locale, { timeZone });
    return { locale, timeZone };
  } catch {
    return null;
  }
}

const CLOCKS = new Map<string, Clock>();

export function clockFor(zone: ClockZone): Clock {
  const key = zoneKey(zone);
  const known = CLOCKS.get(key);
  if (known) return known;
  const { locale, timeZone } = zone;
  const clockFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const clockSecondsFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone });
  const dateTimeFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  const monthDayFmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone });
  const utcDayFmt = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const agoFmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  const zoneName =
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" })
      .formatToParts(Date.now())
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone;

  const clock: Clock = {
    zone,
    zoneName,
    clock: (ms, seconds = false) => (seconds ? clockSecondsFmt : clockFmt).format(ms),
    window: (startMs, endMs) => `${clockFmt.format(startMs)}–${clockFmt.format(endMs)}`,
    time: (at) => timeFmt.format(at),
    dateTime: (at) => dateTimeFmt.format(at),
    ago: (at, now = Date.now()) => {
      const seconds = Math.round((Number(at) - now) / 1000);
      const abs = Math.abs(seconds);
      if (abs < 45) return agoFmt.format(0, "second");
      if (abs < 3_600) return agoFmt.format(Math.round(seconds / 60), "minute");
      if (abs < 86_400) return agoFmt.format(Math.round(seconds / 3_600), "hour");
      if (abs < 7 * 86_400) return agoFmt.format(Math.round(seconds / 86_400), "day");
      return dateTimeFmt.format(at);
    },
    monthDay: (at) => monthDayFmt.format(at),
    utcDay: (day) => utcDayFmt.format(Date.parse(`${day}T12:00:00.000Z`)),
  };
  CLOCKS.set(key, clock);
  return clock;
}

/** The clock of a saved zone key (`locale|timeZone`), falling back to the server's. */
export function clockOfKey(key: string): Clock {
  return clockFor(parseZone(key) ?? SERVER_ZONE);
}
