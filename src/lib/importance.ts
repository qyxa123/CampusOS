import type { AcademicType, CampusItem, RawMessage } from "./types.ts";
import { campusTime, dayKey, daysAway } from "./dates.ts";

export interface Importance { important: boolean; overdue: boolean; reasons: string[]; evidence: string[]; partial: boolean; }
const KEYWORDS = /\b(?:quiz|exam|midterm|final\s+exam|homework|assignment|deadline|due\s+date)\b|考试|小测|作业|截止/gi;
const OFFICE = /office\s*hours|答疑|办公时间/i;
const CHANGED = /\b(?:changed?|moved?|rescheduled?|cancel(?:led|ed)?|postponed?|extended?)\b|改期|调整|取消|延期|变更/i;
export function academicType(text: string): AcademicType | null {
  if (/\bquiz\b|小测/i.test(text)) return "quiz";
  if (/\bexam\b|midterm|考试/i.test(text)) return "exam";
  if (/homework|assignment|作业/i.test(text)) return "homework";
  if (OFFICE.test(text)) return "office_hours";
  return null;
}
export function isOverdue(item: CampusItem, now = new Date()): boolean {
  if (item.completed || item.eventStatus === "cancelled" || item.historicalOf || item.pendingChange) return false;
  const date = item.deadline || (["quiz", "exam", "homework"].includes(item.academicType || "") ? item.date : null);
  const time = item.deadline ? item.deadlineTime : item.time;
  const instant = item.deadline ? item.dueAt : item.startsAt;
  if (date && instant) return Date.parse(instant) < now.getTime();
  const today = dayKey(now);
  return Boolean(date && (date < today || date === today && time && time < campusTime(now)));
}
export function evaluateImportance(raw: RawMessage | null, item?: CampusItem, now = new Date()): Importance {
  const text = [raw?.originalText || item?.originalText || "", ...(raw?.attachments.filter(a => a.status === "parsed").map(a => a.text || "") || [])].join("\n");
  const reasons: string[] = []; const evidence: string[] = [];
  const matches = [...text.matchAll(new RegExp(KEYWORDS.source, "gi"))];
  if (matches.length) {
    reasons.push(`Original-text rule: ${[...new Set(matches.map(m => m[0].toLowerCase()))].slice(0, 5).join(", ")}`);
    for (const m of matches.slice(0, 3)) evidence.push(text.slice(Math.max(0, m.index! - 45), m.index! + m[0].length + 85));
  }
  if (OFFICE.test(text) && CHANGED.test(text)) { reasons.push("Office hours change / cancellation rule"); evidence.push(text.slice(Math.max(0, text.search(OFFICE) - 30), text.search(OFFICE) + 170)); }
  if (item?.academicType && ["quiz", "exam", "homework"].includes(item.academicType)) reasons.push(`Structured academic field: ${item.academicType}`);
  if (item?.aiImportant) {
    reasons.push("AI marked this important; factual details still require review");
    if (item.aiImportanceQuote && text.includes(item.aiImportanceQuote)) evidence.push(item.aiImportanceQuote);
  }
  const overdue = item ? isOverdue(item, now) : false;
  if (overdue) reasons.push("Overdue and not marked handled");
  else if (item?.deadline && daysAway(item.deadline, now) <= 2 && !item.completed) reasons.push("Deadline within two days");
  if (item?.reviewState === "conflict") reasons.push("Conflicting versions / sources need review");
  if (item?.eventStatus && item.eventStatus !== "scheduled") reasons.push(`Reported ${item.eventStatus}; review the source`);
  const partial = Boolean(raw?.attachments.some(a => a.status !== "parsed"));
  if (partial) reasons.push("Some attachment content is unread or failed; coverage is partial");
  return { important: reasons.length > 0, overdue, reasons, evidence, partial };
}
export function rawForItem(item: CampusItem, messages: RawMessage[]): RawMessage | null {
  return messages.find(r => item.rawMessageIds?.includes(r.id)) || null;
}
export function importantItems(items: CampusItem[], messages: RawMessage[], now = new Date()) {
  const priority = (item: CampusItem, flags: Importance) => item.pendingChange ? 0 : flags.overdue ? 1 : item.eventStatus === "rescheduled" || item.eventStatus === "cancelled" ? 2 : 3;
  return items.filter(i => !i.historicalOf && (!i.completed || i.pendingChange) && (!i.changeDeferredUntil || Date.parse(i.changeDeferredUntil) <= now.getTime()))
    .map(item => ({ item, importance: evaluateImportance(rawForItem(item, messages), item, now) })).filter(row => row.importance.important)
    .sort((a, b) => priority(a.item, a.importance) - priority(b.item, b.importance) || (a.item.deadline || a.item.date || "9999").localeCompare(b.item.deadline || b.item.date || "9999"));
}
