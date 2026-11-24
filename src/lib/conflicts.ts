import type { AppData, CampusItem, PreferenceFact } from "./types.ts";
import { addDays, validDay, validTime } from "./dates.ts";
import { isAcademic } from "./planner.ts";
import { isCurrentNotice } from "./notice-changes.ts";

export interface ScheduleConflict extends PreferenceFact {
  id: string; title: string; date: string; time: string; endDate: string | null; endTime: string | null;
  itemId?: string; eventId?: string; replaceable: boolean; possible: boolean; example: boolean;
}
interface Window { start: string; end: string | null; }
function windowFor(date: string | null, time: string | null, endTime?: string | null, endDate?: string | null): Window | null {
  if (!validDay(date) || !validTime(time)) return null;
  const start = `${date}T${time}`;
  const end = validTime(endTime) && validDay(endDate || date) ? `${endDate || date}T${endTime}` : null;
  return { start, end: end && end > start ? end : null };
}
// Unknown durations stay unknown. A shared start or a known interval containing
// the other start warrants a possible-overlap prompt; no default duration is used.
function overlaps(a: Window, b: Window): boolean {
  if (a.end && b.end) return a.start < b.end && b.start < a.end;
  if (a.start === b.start) return true;
  return Boolean(a.end && a.start <= b.start && b.start < a.end || b.end && b.start <= a.start && a.start < b.end);
}
export function activityConflicts(data: AppData, candidate: CampusItem): ScheduleConflict[] {
  const target = windowFor(candidate.date, candidate.time, candidate.endTime, candidate.endDate);
  if (!target) return [];
  const example = candidate.mode === "example"; const conflicts: ScheduleConflict[] = [];
  for (const item of data.items) {
    if (item.id === candidate.id || !isCurrentNotice(item) || item.completed || item.eventStatus === "cancelled" || item.academicType === "homework" || (item.mode === "example") !== example) continue;
    if (!isAcademic(item) && !data.planner.activityIds.includes(item.id)) continue;
    const scheduled = windowFor(item.date, item.time, item.endTime, item.endDate);
    if (!scheduled || !overlaps(target, scheduled)) continue;
    conflicts.push({ id: item.id, itemId: item.id, title: item.title, date: item.date!, time: item.time!, endDate: item.endDate || null, endTime: item.endTime || null,
      category: item.category, interests: item.interests, replaceable: !isAcademic(item), possible: !target.end || !scheduled.end, example });
  }
  for (const event of data.planner.events) {
    if (event.example !== example || !event.time) continue;
    const first = event.date > candidate.date! ? event.date : candidate.date!;
    const last = target.end?.slice(0, 10) || candidate.date!;
    const dates = event.repeat === "none" ? [event.date] : Array.from({ length: 14 }, (_, n) => addDays(first, n)).filter(date => date <= last && (!event.until || date <= event.until) && event.weekdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay()));
    for (const date of dates) {
      const scheduled = windowFor(date, event.time, event.endTime);
      if (!scheduled || !overlaps(target, scheduled)) continue;
      conflicts.push({ id: event.id, eventId: event.id, title: event.title, date, time: event.time, endDate: null, endTime: event.endTime,
        category: event.category === "course" ? "learning" : "life", interests: [], replaceable: false, possible: !target.end || !scheduled.end, example });
      break;
    }
  }
  return conflicts.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}
