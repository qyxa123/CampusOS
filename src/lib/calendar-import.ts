import { wallTimeToUTC } from "./calendar.ts";
import { addDays, CAMPUS_TIMEZONE, campusTime, dayKey, validDay, validTime } from "./dates.ts";
import { academicType } from "./importance.ts";
import type { CampusItem, ExtractResult, ImportInput } from "./types.ts";
import { MAX_CALENDAR_ITEMS, safeUrl } from "./validation.ts";

interface CalendarField { params: string; value: string; }
interface CalendarDate { date: string; time: string | null; }
const unescapeText = (text: string) => text.replace(/\\([nN,;\\])/g, (_, value) => /n/i.test(value) ? "\n" : value);

function eventFields(raw: string): Map<string, CalendarField> {
  const fields = new Map<string, CalendarField>();
  const lines = raw.replace(/\r\n|\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  let nested = 0;
  for (const line of lines.slice(1)) {
    if (/^BEGIN:/i.test(line)) { nested++; continue; }
    if (/^END:/i.test(line)) { if (!nested) break; nested--; continue; }
    if (nested) continue;
    const parts = line.match(/^([A-Z0-9-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/i);
    if (parts && !fields.has(parts[1].toUpperCase())) fields.set(parts[1].toUpperCase(), { params: parts[2], value: parts[3] });
  }
  return fields;
}

function readDate(field: CalendarField | undefined): CalendarDate | null {
  if (!field) return null;
  const parts = field.value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})([0-5]\d)(Z)?)?$/i);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second, utc] = parts;
  const date = `${year}-${month}-${day}`;
  if (!validDay(date)) return null;
  if (!hour) return { date, time: null };
  const time = `${hour}:${minute}`;
  if (!validTime(time)) return null;
  const tz = field.params.match(/;TZID=(?:"([^"]+)"|([^;]+))/i);
  const zone = tz?.[1] || tz?.[2] || CAMPUS_TIMEZONE;
  try {
    const instant = utc
      ? new Date(`${date}T${time}:${second}Z`)
      : new Date(wallTimeToUTC(date, time, zone === "Eastern Standard Time" ? CAMPUS_TIMEZONE : zone));
    return { date: dayKey(instant), time: campusTime(instant) };
  } catch {
    return null;
  }
}

export function extractCalendarFile(input: ImportInput, now = new Date()): ExtractResult {
  const items: CampusItem[] = [];
  const blocks = input.text.split(/(?=^BEGIN:VEVENT[ \t]*(?=[\r\n]|$))/im).slice(1);
  const cancelled = /^METHOD:CANCEL[ \t]*(?=[\r\n]|$)/im.test(input.text);
  let unresolved = 0;
  let recurrence = 0;
  let limited = 0;
  let unknownEnd = 0;
  for (const block of blocks) {
    const finalLine = /^END:VEVENT[ \t]*(?=[\r\n]|$)/im.exec(block);
    if (!finalLine) { unresolved++; continue; }
    const raw = block.slice(0, finalLine.index + finalLine[0].length);
    const fields = eventFields(raw);
    if (["RRULE", "RDATE", "EXDATE", "RECURRENCE-ID"].some(key => fields.has(key))) { recurrence++; continue; }
    const value = (name: string) => unescapeText(fields.get(name)?.value || "").trim();
    const title = value("SUMMARY");
    const start = readDate(fields.get("DTSTART"));
    if (!title || !start) { unresolved++; continue; }
    if (items.length >= MAX_CALENDAR_ITEMS) { limited++; continue; }
    const end = readDate(fields.get("DTEND"));
    const endDate = end && !start.time && !end.time && end.date > start.date ? addDays(end.date, -1) : end?.date || null;
    if ((!end && fields.has("DTEND")) || (!fields.has("DTEND") && fields.has("DURATION"))) unknownEnd++;
    const sourceEventId = value("UID").slice(0, 200) || null;
    const uid = /^event-([a-z-]+)-\d+$/i.exec(sourceEventId || "")?.[1] || "";
    const course = uid ? title.match(/\[([^\[\]]{1,100})\]\s*$/)?.[1] || null : null;
    const assignment = /assignment|quiz|discussion-topic/i.test(uid);
    const type = academicType(title) || (assignment ? "homework" : course ? "course_notice" : null);
    const sourceUrl = safeUrl(value("URL")) || input.sourceUrl;
    const hasEnd = end && endDate && (endDate > start.date || endDate === start.date && start.time && end.time && end.time > start.time);
    items.push({
      id: `import-${crypto.randomUUID()}`, title: title.slice(0, 200), summary: (value("DESCRIPTION") || title).slice(0, 1000),
      category: type ? "learning" : "life", kind: assignment ? "deadline" : "event", interests: [],
      date: assignment ? null : start.date, time: assignment ? null : start.time,
      deadline: assignment ? start.date : null, deadlineTime: assignment ? start.time : null,
      endDate: !assignment && hasEnd ? endDate : null, endTime: !assignment && hasEnd ? end?.time || null : null,
      location: value("LOCATION").slice(0, 200) || null, course, academicType: type,
      sourceKind: input.sourceKind, sourceName: input.sourceName, sourceUrl, sourceEventId, originalText: raw,
      mode: "local", importedAt: now.toISOString(), reviewState: "unreviewed", completed: false,
      eventStatus: cancelled || /^cancelled$/i.test(value("STATUS")) ? "cancelled" : "scheduled"
    });
  }
  const warnings = [`Read ${items.length} of ${blocks.length} calendar entries. The original file is saved for review. Times are shown in Eastern time.`];
  if (unresolved) warnings.push(`${unresolved} entries need a title or a readable start date and time zone.`);
  if (recurrence) warnings.push(`${recurrence} recurring entries remain in the original. Add those series directly from Calendar.`);
  if (limited) warnings.push(`${limited} entries exceed the ${MAX_CALENDAR_ITEMS}-item review limit. Export a smaller date range to import them.`);
  if (unknownEnd) warnings.push(`End times are unknown for ${unknownEnd} extracted entries. Review those against the original.`);
  return { items, mode: "local", warnings };
}
