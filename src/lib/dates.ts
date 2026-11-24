export const CAMPUS_TIMEZONE = "America/New_York";

export function dayKey(now = new Date(), timezone = CAMPUS_TIMEZONE): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => p.find(part => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function campusTime(now = new Date(), timezone = CAMPUS_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

export function matchingCampusInstant(value: unknown, date: unknown, time: unknown): string | null {
  if (typeof value !== "string" || !validDay(date) || !validTime(time)) return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== value) return null;
  return dayKey(instant) === date && campusTime(instant) === time ? value : null;
}

export function wallTimeToUTC(date: string, time: string, timezone = CAMPUS_TIMEZONE): number {
  if (!validDay(date) || !validTime(time)) throw new Error("A valid date and time are required.");
  const target = Date.parse(`${date}T${time}:00Z`);
  const clock = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const wallStamp = (epoch: number) => {
    const parts = clock.formatToParts(epoch);
    const value = (type: string) => parts.find(part => part.type === type)!.value;
    return Date.parse(`${value("year").padStart(4, "0")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}:${value("second")}Z`);
  };
  const offsets = new Set([-36, -12, 0, 12, 36].map(shift => {
    const guess = target + shift * 3_600_000;
    return wallStamp(guess) - guess;
  }));
  const candidates = [...offsets].map(offset => target - offset).filter(epoch => wallStamp(epoch) === target);
  if (candidates.length !== 1) throw new Error(candidates.length ? "This clock time occurs twice at a daylight-saving transition. Confirm an unambiguous time before export." : "This clock time does not exist in this timezone. Correct it before export.");
  return candidates[0];
}
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function validTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
export function prettyDay(value: string | null, now = new Date()): string {
  if (!value) return "Date not provided";
  if (value === dayKey(now)) return "Today";
  if (value === addDays(dayKey(now), 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}
export function prettyTime(value: string | null): string {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h >= 12 ? "PM" : "AM"}`;
}
export function daysAway(day: string, now = new Date()): number {
  return Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${dayKey(now)}T12:00:00Z`)) / 86_400_000);
}
