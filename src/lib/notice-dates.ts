import { addDays, CAMPUS_TIMEZONE, campusTime, dayKey, validDay, validTime, wallTimeToUTC } from "./dates.ts";
import { labeledField } from "./evidence.ts";
import type { SourceExcerpt } from "./evidence.ts";
import { publication, sourceTimezone } from "./source-time.ts";
import type { ImportInput } from "./types.ts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const names = (list: string[]) => list.map(name => name.length > 3 ? `${name}|${name.slice(0, 3)}\\.?` : name).join("|");
const MONTH = `(?:${names(MONTHS)})`;
const WEEKDAY = `(?:${names(WEEKDAYS)})`;
const NAMED = `(?:(${WEEKDAY})[, \\t]+)?(${MONTH})[ \\t]+(\\d{1,2})(?:st|nd|rd|th)?(?:[, \\t]+(\\d{4}))?`;
const DATE_TOKEN = `\\b(?:\\d{4}-\\d{2}-\\d{2}|${NAMED}|(?:this|next)\\s+(?:${WEEKDAY}|week)|today|tomorrow)\\b|今天|明天|后天|(?:本|这|下)周[一二三四五六日天]`;
const CLOCK = "(?:\\d{1,2}(?::\\d{2})?[ \\t]*(?:a\\.?m\\.?|p\\.?m\\.?)|\\d{1,2}:\\d{2}|noon|midnight|中午|午夜)(?:[ \\t]+(?:Eastern|EDT|EST|ET|UTC|GMT))?(?![a-z0-9:])";
const CHANGE_TO = /\b(?:moved|rescheduled|postponed|extended|changed)\s+(?:from[^\r\n]{1,140}?\s+)?(?:to|until)\s+/i;
const SCHEDULE_CUE = /\b(?:is|are|will be|takes? place|starts?|begins?|due|cancelled|canceled|scheduled|on)\b|改期|取消|延期|将于|截止/i;
const PROSE_LABEL = /^\s*(?:title|subject|date|time|course|section|deadline(?: time)?|end (?:date|time)|location|venue|scope|coverage|previous|before|timezone|标题|主题|日期|时间|课程|班级|截止日期|截止时间|结束日期|结束时间|地点|考试范围|范围|原安排|时区)\s*[:：]/i;

interface ScheduleFact extends SourceExcerpt { value: string | null; instant?: string; }
export type ScheduleField = "date" | "time" | "deadline" | "deadlineTime" | "endDate" | "endTime";
type Schedule = Partial<Record<ScheduleField, ScheduleFact>>;

function weekday(day: string): number { return new Date(`${day}T12:00:00Z`).getUTCDay(); }
const byName = (values: string[], name: string) => values.findIndex(value => value.toLowerCase().startsWith(name.toLowerCase().slice(0, 3)));

export function parseNoticeDay(expression: string, publishedDay: string | null): string | null {
  const text = expression.trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return validDay(text) ? text : null;
  const named = new RegExp(`^${NAMED}$`, "i").exec(text);
  if (named) {
    const [, namedWeekday, namedMonth, day, statedYear] = named;
    const year = Number(publishedDay?.slice(0, 4));
    const month = String(byName(MONTHS, namedMonth) + 1).padStart(2, "0");
    const candidates = (statedYear ? [statedYear] : publishedDay ? [year - 1, year, year + 1] : [])
      .map(value => `${value}-${month}-${day.padStart(2, "0")}`)
      .filter(date => validDay(date) && (!namedWeekday || weekday(date) === byName(WEEKDAYS, namedWeekday))
        && (Boolean(statedYear) || Math.abs(Date.parse(date) - Date.parse(publishedDay!)) <= 182 * 86_400_000));
    return candidates.length === 1 ? candidates[0] : null;
  }
  if (!publishedDay) return null;
  if (/^(?:today|今天)$/.test(text)) return publishedDay;
  if (/^(?:tomorrow|明天)$/.test(text)) return addDays(publishedDay, 1);
  if (text === "后天") return addDays(publishedDay, 2);
  const english = new RegExp(`^(this|next)\\s+(${WEEKDAY})$`, "i").exec(text);
  const chinese = /^([本这下])周([一二三四五六日天])$/.exec(text);
  if (!english && !chinese) return null;
  const target = english ? byName(WEEKDAYS, english[2]) : ("一二三四五六日天".indexOf(chinese![2]) + 1) % 7;
  const daysFromMonday = (weekday(publishedDay) + 6) % 7;
  return addDays(publishedDay, (target + 6) % 7 - daysFromMonday + (english?.[1] === "next" || chinese?.[1] === "下" ? 7 : 0));
}

export function parseNoticeClock(expression: string | undefined): { time: string; zone: string | null } | null {
  const text = expression?.trim().toLowerCase().replaceAll(".", "");
  if (!text) return null;
  const explicitZone = text.match(/\s*(eastern|edt|est|et|utc|gmt)$/)?.[1] || null;
  const clock = explicitZone ? text.slice(0, -explicitZone.length).trim() : text;
  const zone = explicitZone === "gmt" || explicitZone === "utc" ? "UTC"
    : explicitZone === "est" ? "Etc/GMT+5" : explicitZone === "edt" ? "Etc/GMT+4" : explicitZone ? CAMPUS_TIMEZONE : null;
  if (/^(?:noon|中午)$/.test(clock)) return { time: "12:00", zone };
  if (/^(?:midnight|午夜)$/.test(clock)) return { time: "00:00", zone };
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(clock);
  if (!match || !match[2] && !match[3]) return null;
  const [, hours, minutes = "00", meridiem] = match;
  let hour = Number(hours);
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (meridiem === "pm" ? 12 : 0);
  }
  const time = `${String(hour).padStart(2, "0")}:${minutes}`;
  return validTime(time) ? { time, zone } : null;
}

function scanDate(text: string, start = 0): SourceExcerpt[] {
  return [...text.matchAll(new RegExp(DATE_TOKEN, "gi"))].map(match => ({ quote: match[0], start: start + match.index }));
}

function proseDate(raw: string): { date: SourceExcerpt; deadline: boolean } | null {
  const dates = [...raw.matchAll(/[^\r\n]+/g)].flatMap(line => {
    if (PROSE_LABEL.test(line[0])) return [];
    const move = CHANGE_TO.exec(line[0]);
    const start = (move?.index || 0) + (move?.[0].length || 0);
    return scanDate(line[0].slice(start), line.index + start).filter(date => {
      const prefix = raw.slice(line.index, date.start);
      return Boolean(move) || SCHEDULE_CUE.test(prefix);
    }).map(date => ({
      date, deadline: /\bdue(?:\s+(?:on|by))?\b|\bdeadline\b|截止/i.test(raw.slice(line.index, date.start))
    }));
  });
  return dates.length === 1 ? dates[0] : null;
}

function pairedClock(raw: string, date: SourceExcerpt): SourceExcerpt | undefined {
  const end = date.start + date.quote.length;
  const tail = raw.slice(end);
  const match = new RegExp(`^([, \\t，]*(?:at\\s+)?)(${CLOCK})`, "i").exec(tail) || /^([, \t，]*at\s+)(\d{1,2})(?![\da-z:-])/i.exec(tail);
  if (match) return { quote: match[2], start: end + match[1].length };
}

export function noticeSchedule(raw: string, input: ImportInput, academic: boolean): Schedule {
  const configuredZone = input.sourceTimezone || sourceTimezone(labeledField(raw, "timezone|time zone|时区")?.value);
  const base = publication({ publishedLocal: input.publishedLocal, sourceTimezone: configuredZone })?.day || null;
  const prose = academic ? proseDate(raw) : null;
  const facts: Schedule = {};
  const read = (dateKey: "date" | "deadline" | "endDate", timeKey: "time" | "deadlineTime" | "endTime", dateLabel: string, timeLabel: string, body?: SourceExcerpt) => {
    const labeledDate = labeledField(raw, dateLabel);
    const labeledDates = labeledDate ? scanDate(labeledDate.quote, labeledDate.start) : [];
    const datePart = labeledDate ? (labeledDates.length === 1 ? labeledDates[0] : undefined) : body;
    const dateSource = labeledDate || datePart;
    if (!dateSource) return;
    let date = datePart ? parseNoticeDay(datePart.quote, base) : null;
    const labeledClock = labeledField(raw, timeLabel);
    const clockSource = labeledClock || (datePart && pairedClock(raw, datePart));
    const clock = parseNoticeClock(labeledClock?.value || clockSource?.quote);
    let time = null;
    let iso: string | undefined;
    if (date && clock) {
      const zone = clock.zone || configuredZone || (labeledDate ? CAMPUS_TIMEZONE : null);
      if (zone) {
        try {
          const instant = new Date(wallTimeToUTC(date, clock.time, zone));
          date = dayKey(instant);
          time = campusTime(instant);
          iso = instant.toISOString();
        } catch { /* the supplied clock time is ambiguous or does not exist */ }
      }
    }
    facts[dateKey] = { start: dateSource.start, quote: dateSource.quote, value: date };
    if (clockSource) facts[timeKey] = { start: clockSource.start, quote: clockSource.quote, value: time, instant: iso };
  };
  read("date", "time", "date|日期", "time|时间", prose && !prose.deadline ? prose.date : undefined);
  read("deadline", "deadlineTime", "deadline|截止日期", "deadline time|截止时间", prose?.deadline ? prose.date : undefined);
  read("endDate", "endTime", "end date|结束日期", "end time|结束时间");
  const endTime = labeledField(raw, "end time|结束时间");
  if (!facts.endDate && endTime && facts.date?.value) {
    // An end clock with no end date uses the start's stated date.
    const startDate = labeledField(raw, "date|日期") || prose?.date;
    const day = startDate && scanDate(startDate.quote)[0];
    const date = day ? parseNoticeDay(day.quote, base) : null;
    const clock = parseNoticeClock(endTime.value);
    let value = null;
    let iso: string | undefined;
    if (date && clock) {
      try {
        const instant = new Date(wallTimeToUTC(date, clock.time, clock.zone || configuredZone || CAMPUS_TIMEZONE));
        value = campusTime(instant);
        iso = instant.toISOString();
        if (dayKey(instant) !== facts.date.value) facts.endDate = { ...endTime, value: dayKey(instant) };
      } catch { /* keep unresolved time for review */ }
    }
    facts.endTime = { ...endTime, value, instant: iso };
  }
  return facts;
}
