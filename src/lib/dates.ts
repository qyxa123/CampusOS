export const CAMPUS_TIMEZONE = "America/New_York";

export function dayKey(now = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: CAMPUS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => p.find(part => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function campusTime(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: CAMPUS_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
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
