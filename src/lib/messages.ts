import type { AppData, CampusItem, ImportInput, RawMessage } from "./types.ts";
import { mergeItems } from "./validation.ts";
import { bindFieldEvidence } from "./evidence.ts";
import { publication } from "./source-time.ts";

export function newRawMessage(input: ImportInput, messages: RawMessage[], options: { example?: boolean; sourceMessageId?: string; sourceVersion?: string; previousVersionId?: string } = {}, now = new Date()): RawMessage {
  const sourceMessageId = options.sourceMessageId?.trim().slice(0, 200) || null;
  const previous = options.previousVersionId ? messages.find(r => r.id === options.previousVersionId)
    : sourceMessageId ? [...messages].reverse().find(r => r.sourceMessageId === sourceMessageId && r.sourceName === input.sourceName && r.sourceKind === input.sourceKind) : null;
  return { id: `raw-${crypto.randomUUID()}`, sourceKind: input.sourceKind, sourceName: input.sourceName, sourceUrl: input.sourceUrl,
    sourceMessageId, sourceVersion: options.sourceVersion?.trim().slice(0, 100) || null, previousVersionId: previous?.id || null,
    originalText: input.text, capturedAt: now.toISOString(), publishedAt: publication(input)?.instant || null,
    publishedLocal: input.publishedLocal ?? null, sourceTimezone: input.sourceTimezone ?? null,
    course: input.course ?? null, section: input.section ?? null, status: "saved", error: null,
    itemIds: [], attachments: [], example: options.example === true, attention: "open", snoozedUntil: null };
}
export function originalImport(raw: RawMessage): ImportInput {
  return { text: raw.originalText, sourceKind: raw.sourceKind, sourceName: raw.sourceName, sourceUrl: raw.sourceUrl,
    useAI: false, course: raw.course ?? null, section: raw.section ?? null, publishedLocal: raw.publishedLocal ?? null,
    sourceTimezone: raw.sourceTimezone ?? null };
}

export function sameOriginal(raw: RawMessage, input: ImportInput): boolean {
  const saved = originalImport(raw);
  return (Object.keys(saved) as (keyof ImportInput)[]).every(key => key === "useAI" || (saved[key] ?? null) === (input[key] ?? null));
}
export function finishImport(data: AppData, rawId: string, candidates: CampusItem[]) {
  const raw = data.rawMessages.find(r => r.id === rawId);
  if (!raw) throw new Error("The original must be saved before its details can be added.");
  const selected = candidates.map(i => ({ ...i, rawMessageIds: [...new Set([...(i.rawMessageIds || []), rawId])],
    fieldEvidence: bindFieldEvidence(i, raw), reviewState: "verified" as const }));
  const result = mergeItems(data.items, selected);
  const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, "");
  for (const candidate of selected) {
    const id = result.mapping[candidate.id]; const item = result.items.find(i => i.id === id)!;
    const relatives = result.items.filter(other => {
      if (other.id === id) return false;
      const fromSameCalendar = item.sourceEventId && other.sourceEventId && item.sourceName === other.sourceName;
      const sameNotice = fromSameCalendar ? item.sourceEventId === other.sourceEventId : normalized(other.title) === normalized(item.title) && (other.course || "") === (item.course || "");
      return sameNotice && ((other.date && item.date && other.date !== item.date) ||
        (other.deadline && item.deadline && (other.deadline !== item.deadline || other.deadlineTime && item.deadlineTime && other.deadlineTime !== item.deadlineTime)) ||
        (other.time && item.time && other.time !== item.time) || (other.endTime && item.endTime && other.endTime !== item.endTime) || other.eventStatus !== item.eventStatus);
    });
    for (const other of relatives) {
      item.reviewState = "conflict"; other.reviewState = "conflict";
      item.relatedItemIds = [...new Set([...(item.relatedItemIds || []), other.id])];
      other.relatedItemIds = [...new Set([...(other.relatedItemIds || []), item.id])];
    }
  }
  const ids = selected.map(i => result.mapping[i.id]);
  const rawMessages = data.rawMessages.map(r => r.id === rawId ? { ...r, status: "ready" as const, error: null, itemIds: [...new Set([...r.itemIds, ...ids])] } : r);
  return { data: { ...data, items: result.items, rawMessages }, added: result.added, duplicates: result.duplicates };
}
