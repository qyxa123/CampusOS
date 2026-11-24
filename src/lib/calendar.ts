import type { CampusItem } from "./types.ts";
import { addDays, CAMPUS_TIMEZONE, validDay, wallTimeToUTC as resolveWallTime } from "./dates.ts";
import { safeUrl } from "./validation.ts";
import { isCurrentNotice } from "./notice-changes.ts";

export interface CalendarEntry {
  id: string; itemId: string; type: "event" | "deadline"; title: string; date: string; time: string | null;
  endDate: string | null; endTime: string | null; timezone: string; location: string | null;
  url: string | null; sourceName: string; example: boolean; cancelled: boolean; revision: number;
  blocked: string | null;
}
export function calendarEntries(items: CampusItem[], timezone = CAMPUS_TIMEZONE): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  for (const item of items) {
    if (!isCurrentNotice(item) || item.completed || item.eventStatus === "cancelled") continue;
    for (const type of ["event", "deadline"] as const) {
      const date = type === "event" ? item.date : item.deadline;
      if (!date) continue;
      const time = (type === "event" ? item.time : item.deadlineTime) || null;
      const clockField = type === "event" ? "time" : "deadlineTime";
      const unresolvedClock = item.fieldEvidence?.some(evidence => evidence.value === null && (evidence.field === clockField || type === "event" && evidence.field === "endTime"));
      const entry: CalendarEntry = { id: `${item.id}:${type}`, itemId: item.id, type,
        title: `${item.mode === "example" ? "[EXAMPLE] " : ""}${type === "deadline" ? "Deadline: " : ""}${item.title}`,
        date, time, endDate: type === "event" ? item.endDate || null : null, endTime: type === "event" ? item.endTime || null : null,
        timezone, location: item.location, url: safeUrl(item.registrationUrl || item.sourceUrl), sourceName: item.sourceName,
        example: item.mode === "example", cancelled: false, revision: item.revision || 0,
        blocked: item.reviewState === "conflict" ? "Conflicting details: review and confirm this item first." : item.reviewState !== "verified" ? "Review and confirm these details before export." : unresolvedClock ? "The original states a clock time that still needs review." : null };
      if (time && !entry.blocked) { try { wallTimeToUTC(date, time, timezone); } catch (error) { entry.blocked = (error as Error).message; } }
      if (entry.endTime && !entry.blocked) {
        try { if (!time || wallTimeToUTC(entry.endDate || date, entry.endTime, timezone) <= wallTimeToUTC(date, time, timezone)) entry.blocked = "The end must be after the start; correct the details."; }
        catch (error) { entry.blocked = (error as Error).message; }
      }
      out.push(entry);
    }
  }
  return out.sort((a, b) => `${a.date}T${a.time || "00:00"}`.localeCompare(`${b.date}T${b.time || "00:00"}`) || a.id.localeCompare(b.id));
}
export const wallTimeToUTC = resolveWallTime;
export function escapeICSText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
}
export function foldICSLine(line: string): string {
  const encoder = new TextEncoder(); let result = ""; let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) { result += "\r\n "; bytes = 1; }
    result += character; bytes += size;
  }
  return result;
}
const timestamp = (time: number) => new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
export function exportICS(entries: CalendarEntry[], now = new Date()): string {
  if (!entries.length) throw new Error("Select at least one dated item.");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Campus Compass//Private Local Prototype//EN", "CALSCALE:GREGORIAN"];
  for (const entry of entries) {
    if (entry.blocked || !validDay(entry.date)) throw new Error(entry.blocked || "An item has an invalid date.");
    lines.push("BEGIN:VEVENT", `UID:${encodeURIComponent(entry.id)}@campus-compass.local`, `DTSTAMP:${timestamp(now.getTime())}`, `SEQUENCE:${entry.revision}`);
    if (entry.time) {
      lines.push(`DTSTART:${timestamp(wallTimeToUTC(entry.date, entry.time, entry.timezone))}`);
      if (entry.endTime) lines.push(`DTEND:${timestamp(wallTimeToUTC(entry.endDate || entry.date, entry.endTime, entry.timezone))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${entry.date.replaceAll("-", "")}`);
      lines.push(`DTEND;VALUE=DATE:${addDays(entry.endDate || entry.date, 1).replaceAll("-", "")}`);
    }
    lines.push(`SUMMARY:${escapeICSText(entry.title)}`);
    if (entry.location) lines.push(`LOCATION:${escapeICSText(entry.location)}`);
    if (entry.url) lines.push(`URL:${entry.url.replace(/[\r\n]/g, "")}`);
    lines.push(`DESCRIPTION:${escapeICSText(`${entry.type === "deadline" ? "Deadline" : "Event"}; source: ${entry.sourceName}. ${entry.time ? `Timezone: ${entry.timezone}.` : "Date only; no specific hour provided."} One-time export, not a calendar subscription.${entry.example ? " Fictional example, not a verified real event." : ""}`)}`);
    lines.push(`STATUS:${entry.cancelled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldICSLine).join("\r\n") + "\r\n";
}
