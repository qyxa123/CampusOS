import { AI_EXTRACTION_STATUSES, EVIDENCE_FIELDS, INTERESTS } from "./types.ts";
import type { AppData, CampusItem, ImportInput, Preferences, RawMessage } from "./types.ts";
import { matchingCampusInstant, validDay, validTime } from "./dates.ts";
import { defaultGradeBook, validateGradeBook } from "./grades.ts";
import { normalizePlanner } from "./planner.ts";
import { readPreferenceSetup } from "./preference-setup.ts";
import { normalizeChoices } from "./preferences.ts";
import { mergeFieldEvidence, readFieldEvidence } from "./evidence.ts";
import { sourceLocalTime, sourceTimezone } from "./source-time.ts";
import { normalizeIdentity } from "./notice-changes.ts";

export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function normalizePreferences(input: unknown): Preferences {
  const p = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const setup = readPreferenceSetup(p.setup);
  return {
    learning: typeof p.learning === "number" && Number.isFinite(p.learning) ? Math.min(100, Math.max(0, Math.round(p.learning))) : 50,
    interests: Array.isArray(p.interests) ? INTERESTS.filter(i => (p.interests as unknown[]).includes(i)) : ["Engineering", "AI & tech", "Sports"],
    ...(setup ? { setup } : {}),
    ...normalizeChoices(p)
  };
}
export const MAX_NOTICE_CHARS = 25_000;
export const MAX_CALENDAR_CHARS = 100_000;
export const MAX_CALENDAR_ITEMS = 120;
export const isCalendarText = (text: string): boolean => /^BEGIN:VCALENDAR[ \t]*(?=[\r\n]|$)/i.test(text.trimStart());

export function validateImport(value: unknown): ImportInput {
  if (!value || typeof value !== "object") throw new Error("Please provide a notice to import.");
  const v = value as Record<string, unknown>;
  if (typeof v.text !== "string" || v.text.trim().length < 10) throw new Error("Paste at least 10 characters of notice text.");
  const calendarFile = isCalendarText(v.text);
  if (v.text.length > (calendarFile ? MAX_CALENDAR_CHARS : MAX_NOTICE_CHARS)) {
    throw new Error(calendarFile ? "Keep calendar files under 100,000 characters." : "Keep each import under 25,000 characters.");
  }
  if (!calendarFile && v.text.split(/\n\s*-{3,}\s*\n/).filter(s => s.trim()).length > 12) throw new Error("Import up to 12 notices at a time.");
  if (!["announcement", "email", "groupme"].includes(String(v.sourceKind))) throw new Error("Choose a supported source type.");
  const sourceUrl = safeUrl(v.sourceUrl);
  if (v.sourceUrl && !sourceUrl) throw new Error("The source link must be a valid http or https URL.");
  const timezone = sourceTimezone(v.sourceTimezone);
  if (v.sourceTimezone && !timezone) throw new Error("Enter a source time zone such as America/New_York or UTC.");
  const publishedLocal = sourceLocalTime(v.publishedLocal);
  if (v.publishedLocal && !publishedLocal) throw new Error("Check the source publication date and time.");
  return {
    text: v.text, sourceKind: v.sourceKind as ImportInput["sourceKind"],
    sourceName: typeof v.sourceName === "string" && v.sourceName.trim() ? v.sourceName.trim().slice(0, 100) : "Imported notice",
    sourceUrl, useAI: !calendarFile && v.useAI === true,
    course: typeof v.course === "string" ? v.course.trim().slice(0, 100) || null : null,
    section: typeof v.section === "string" ? v.section.trim().slice(0, 30) || null : null,
    publishedLocal, sourceTimezone: timezone
  };
}
export function validateItem(value: unknown): CampusItem | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const required = ["id", "title", "summary", "sourceName", "originalText", "importedAt"];
  if (required.some(k => typeof v[k] !== "string") || !(v.title as string).trim() || !(v.id as string).trim()) return null;
  if (!["learning", "life"].includes(String(v.category)) || !["event", "opportunity", "deadline", "announcement"].includes(String(v.kind))) return null;
  if (!["announcement", "email", "groupme"].includes(String(v.sourceKind)) || !["example", "local", "ai"].includes(String(v.mode))) return null;
  if (!Number.isFinite(Date.parse(v.importedAt as string))) return null;
  for (const k of ["date", "deadline"]) if (v[k] !== null && !validDay(v[k])) return null;
  for (const k of ["time", "deadlineTime"]) if (v[k] !== null && !validTime(v[k])) return null;
  if (v.time && !v.date || v.deadlineTime && !v.deadline) return null;
  if (v.location !== null && typeof v.location !== "string") return null;
  if (!Array.isArray(v.interests) || v.interests.some(i => !INTERESTS.includes(i))) return null;
  for (const k of ["endDate"]) if (v[k] != null && !validDay(v[k])) return null;
  if (v.endTime != null && !validTime(v.endTime)) return null;
  const shortText = (key: string, max = 300) => typeof v[key] === "string" ? (v[key] as string).slice(0, max) : null;
  const item = { ...v, sourceUrl: safeUrl(v.sourceUrl), interests: [...new Set(v.interests)],
    rawMessageIds: Array.isArray(v.rawMessageIds) ? v.rawMessageIds.filter(i => typeof i === "string") : [],
    ...(v.sourceEventId !== undefined ? { sourceEventId: shortText("sourceEventId", 200) } : {}),
    course: shortText("course", 100), section: shortText("section", 30), academicType: ["quiz", "exam", "homework", "office_hours", "course_notice"].includes(String(v.academicType)) ? v.academicType : null,
    scope: shortText("scope", 1000), price: shortText("price"), conditions: shortText("conditions", 1000), registrationUrl: safeUrl(v.registrationUrl), previousSchedule: shortText("previousSchedule", 1000),
    startsAt: matchingCampusInstant(v.startsAt, v.date, v.time), endsAt: matchingCampusInstant(v.endsAt, v.endDate || v.date, v.endTime),
    dueAt: matchingCampusInstant(v.dueAt, v.deadline, v.deadlineTime),
    endDate: v.endDate || null, endTime: v.endTime || null, aiImportant: v.aiImportant === true,
    aiImportanceQuote: shortText("aiImportanceQuote", 500),
    reviewState: ["unreviewed", "verified", "conflict"].includes(String(v.reviewState)) ? v.reviewState : "unreviewed",
    eventStatus: ["scheduled", "rescheduled", "cancelled"].includes(String(v.eventStatus)) ? v.eventStatus : "scheduled",
    completed: v.completed === true, relatedItemIds: Array.isArray(v.relatedItemIds) ? v.relatedItemIds.filter(i => typeof i === "string" && i !== v.id).slice(0, 200) : [],
    pendingChange: v.pendingChange === true, historicalOf: shortText("historicalOf", 240),
    ...(v.historyReason === "declined" || v.historyReason === "superseded" ? { historyReason: v.historyReason } : {}),
    changeDeferredUntil: typeof v.changeDeferredUntil === "string" && Number.isFinite(Date.parse(v.changeDeferredUntil)) ? v.changeDeferredUntil : null,
    revision: typeof v.revision === "number" && Number.isInteger(v.revision) && v.revision >= 0 ? v.revision : 0
  } as unknown as CampusItem;
  item.fieldEvidence = readFieldEvidence(v.fieldEvidence, item);
  const correctedFields = Array.isArray(v.correctedFields) ? v.correctedFields : [];
  item.correctedFields = EVIDENCE_FIELDS.filter(field => correctedFields.includes(field) && item[field] != null);
  return item;
}
export function legacyRaw(item: CampusItem, id = `legacy-${item.id}`): RawMessage {
  return { id, sourceKind: item.sourceKind, sourceName: item.sourceName, sourceUrl: item.sourceUrl,
    sourceMessageId: null, sourceVersion: null, previousVersionId: null, originalText: item.originalText,
    capturedAt: item.importedAt, publishedAt: null, status: "ready", error: null, itemIds: [item.id],
    attachments: [], example: item.mode === "example", attention: "open", snoozedUntil: null };
}
export function validateRaw(value: unknown): RawMessage | null {
  if (!value || typeof value !== "object") return null;
  const r = value as RawMessage;
  if ([r.id, r.sourceName, r.originalText, r.capturedAt].some(s => typeof s !== "string") || !r.id || !Number.isFinite(Date.parse(r.capturedAt))) return null;
  if (!["email", "groupme", "announcement"].includes(r.sourceKind) || !["saved", "processing", "needs_review", "ready", "empty", "failed"].includes(r.status)) return null;
  if (!Array.isArray(r.itemIds) || !Array.isArray(r.attachments) || r.attachments.some(a => !a || typeof a.id !== "string" || typeof a.name !== "string" || !["unread", "parsed", "failed"].includes(a.status) || a.text !== null && typeof a.text !== "string")) return null;
  const { aiStatus, ...raw } = r;
  return { ...raw, ...(aiStatus && AI_EXTRACTION_STATUSES.includes(aiStatus) ? { aiStatus } : {}), sourceUrl: safeUrl(r.sourceUrl), sourceMessageId: typeof r.sourceMessageId === "string" ? r.sourceMessageId : null,
    sourceVersion: typeof r.sourceVersion === "string" ? r.sourceVersion : null, previousVersionId: typeof r.previousVersionId === "string" ? r.previousVersionId : null,
    publishedAt: typeof r.publishedAt === "string" && Number.isFinite(Date.parse(r.publishedAt)) ? r.publishedAt : null,
    publishedLocal: sourceLocalTime(r.publishedLocal), sourceTimezone: sourceTimezone(r.sourceTimezone),
    course: typeof r.course === "string" ? r.course.slice(0, 100) : null, section: typeof r.section === "string" ? r.section.slice(0, 30) : null,
    error: typeof r.error === "string" ? r.error : null, example: r.example === true,
    itemIds: r.itemIds.filter(i => typeof i === "string"), attention: r.attention === "acknowledged" ? "acknowledged" : "open",
    snoozedUntil: typeof r.snoozedUntil === "string" && Number.isFinite(Date.parse(r.snoozedUntil)) ? r.snoozedUntil : null };
}
export function readAppData(text: string | null): AppData | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    if (![1, 2].includes(v.version) || !Array.isArray(v.items) || v.items.length > 2_000) return null;
    const items: CampusItem[] = v.items.map(validateItem).filter((i: CampusItem | null): i is CampusItem => i !== null);
    const ids = new Set<string>(items.map(i => i.id));
    const strings = (s: unknown) => Array.isArray(s) ? [...new Set(s.filter(i => typeof i === "string" && ids.has(i)))] as string[] : [];
    let rawMessages: RawMessage[];
    if (v.version === 1) {
      rawMessages = items.map(item => legacyRaw(item));
      for (const item of items) item.rawMessageIds = [`legacy-${item.id}`];
      // Preserve malformed legacy records as recoverable originals rather than silently discarding them.
      v.items.forEach((old: unknown, index: number) => {
        if (validateItem(old)) return;
        const o = old as Partial<CampusItem> | null;
        rawMessages.push({ ...legacyRaw({ ...items[0], id: `invalid-${index}`, sourceKind: "announcement", sourceName: "Legacy recovery", sourceUrl: null, originalText: typeof o?.originalText === "string" ? o.originalText : JSON.stringify(old), importedAt: new Date().toISOString(), mode: "local" } as CampusItem), status: "failed", itemIds: [], error: "Legacy card was invalid; original record preserved for review." });
      });
    } else {
      if (!Array.isArray(v.rawMessages) || v.rawMessages.length > 4_000 || items.length !== v.items.length) return null;
      const checked = v.rawMessages.map(validateRaw);
      if (checked.some((r: RawMessage | null) => !r)) return null;
      rawMessages = checked as RawMessage[];
    }
    const profile = v.profile && Array.isArray(v.profile.courses) ? {
      courses: v.profile.courses.filter((c: { code?: unknown; section?: unknown }) => c && typeof c.code === "string").slice(0, 30).map((c: { code: string; section?: unknown }) => ({ code: c.code.slice(0, 100), section: typeof c.section === "string" ? c.section.slice(0, 30) : null })),
      timezone: "America/New_York"
    } : { courses: [], timezone: "America/New_York" };
    const feedback = Array.isArray(v.feedback) ? v.feedback.filter((f: Record<string, unknown>) => f && typeof f.id === "string" && ids.has(f.itemId as string) && ["more", "less"].includes(String(f.type)) && typeof f.at === "string").slice(-500) : [];
    return { version: 2, items, rawMessages, saved: strings(v.saved), dismissed: strings(v.dismissed), preferences: normalizePreferences(v.preferences), profile, feedback, gradeBook: validateGradeBook(v.gradeBook) || defaultGradeBook(), planner: normalizePlanner(v.planner, ids) };
  } catch { return null; }
}
export function fingerprint(item: Pick<CampusItem, "title" | "date" | "deadline" | "location" | "time" | "deadlineTime" | "endDate" | "endTime" | "eventStatus" | "course" | "section" | "academicType" | "sourceEventId" | "sourceName" | "mode" | "scope">): string {
  return JSON.stringify([normalizeIdentity(item.title), normalizeIdentity(item.course), normalizeIdentity(item.section), item.academicType || "",
    item.date, item.time, item.deadline, item.deadlineTime, (item.location || "").toLowerCase().trim(), (item.scope || "").toLowerCase().trim(),
    item.eventStatus || "scheduled", item.endDate || null, item.endTime || null, item.mode === "example", item.sourceEventId ? [item.sourceName, item.sourceEventId] : null]);
}
export function mergeItems(existing: CampusItem[], incoming: CampusItem[]): { items: CampusItem[]; added: number; duplicates: number; mapping: Record<string, string> } {
  const keys = new Map<string, number[]>();
  for (const [index, item] of existing.entries()) {
    const key = fingerprint(item);
    const indices = keys.get(key) || [];
    if (item.historicalOf) indices.push(index);
    else indices.unshift(index);
    keys.set(key, indices);
  }
  const instantFields = ["startsAt", "endsAt", "dueAt"] as const;
  const items = existing.map(i => ({ ...i })); const mapping: Record<string, string> = {};
  let added = 0;
  for (const item of incoming) {
    const key = fingerprint(item);
    const indices = keys.get(key) || [];
    const index = indices.find(i => {
      const existing = items[i];
      if (existing.historicalOf && !item.rawMessageIds?.some(id => existing.rawMessageIds?.includes(id))) return false;
      return instantFields.every(field => !item[field] || !existing[field] || item[field] === existing[field]);
    });
    if (index !== undefined) {
      items[index] = { ...items[index], rawMessageIds: [...new Set([...(items[index].rawMessageIds || []), ...(item.rawMessageIds || [])])],
        fieldEvidence: mergeFieldEvidence(items[index], item), aiImportant: Boolean(items[index].aiImportant || item.aiImportant),
        startsAt: items[index].startsAt || item.startsAt || null, endsAt: items[index].endsAt || item.endsAt || null, dueAt: items[index].dueAt || item.dueAt || null,
        aiImportanceQuote: items[index].aiImportanceQuote || item.aiImportanceQuote || null };
      mapping[item.id] = items[index].id; continue;
    }
    keys.set(key, [items.length, ...indices]); items.push(item); mapping[item.id] = item.id; added++;
  }
  return { items, added, duplicates: incoming.length - added, mapping };
}
