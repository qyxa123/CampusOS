import type { AppData, CampusItem, ImportInput, RawMessage } from "./types.ts";
import { mergeItems } from "./validation.ts";
import { bindFieldEvidence } from "./evidence.ts";
import { scheduleCandidates } from "./notice-changes.ts";
import { publication } from "./source-time.ts";

interface MessageIdentity { example?: boolean; sourceMessageId?: string; sourceVersion?: string; previousVersionId?: string; }

export function newRawMessage(input: ImportInput, messages: RawMessage[], options: MessageIdentity = {}, now = new Date()): RawMessage {
  const sourceMessageId = options.sourceMessageId?.trim().slice(0, 200) || null;
  const previous = options.previousVersionId ? messages.find(r => r.id === options.previousVersionId)
    : sourceMessageId ? [...messages].reverse().find(r => r.sourceMessageId === sourceMessageId && r.sourceName === input.sourceName && r.sourceKind === input.sourceKind && r.example === (options.example === true)) : null;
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

export function sameOriginal(raw: RawMessage, input: ImportInput, options: MessageIdentity): boolean {
  const saved = originalImport(raw);
  return raw.sourceMessageId === (options.sourceMessageId?.trim().slice(0, 200) || null)
    && raw.sourceVersion === (options.sourceVersion?.trim().slice(0, 100) || null)
    && raw.example === (options.example === true)
    && (Object.keys(saved) as (keyof ImportInput)[]).every(key => key === "useAI" || (saved[key] ?? null) === (input[key] ?? null));
}

export function finishImport(data: AppData, rawId: string, candidates: CampusItem[]) {
  const raw = data.rawMessages.find(r => r.id === rawId);
  if (!raw) throw new Error("The original must be saved before its details can be added.");
  const selected = candidates.map(item => ({ ...item, rawMessageIds: [rawId], fieldEvidence: bindFieldEvidence(item, raw), reviewState: "verified" as const }));
  const result = mergeItems(data.items, selected);
  const addedIds = new Set(result.items.slice(data.items.length).map(item => item.id));
  for (let index = data.items.length; index < result.items.length; index++) {
    const item = result.items[index];
    const relatives = scheduleCandidates(item, raw, result.items.slice(0, index), data.rawMessages);
    if (!relatives.length) continue;
    item.reviewState = "conflict";
    item.pendingChange = true;
    item.relatedItemIds = relatives;
  }
  const ids = selected.map(i => result.mapping[i.id]);
  const rawMessages = data.rawMessages.map(r => r.id === rawId ? { ...r, status: "ready" as const, error: null, itemIds: [...new Set([...r.itemIds, ...ids])] } : r);
  return { data: { ...data, items: result.items, rawMessages }, added: result.added, duplicates: result.duplicates,
    pending: result.items.filter(item => addedIds.has(item.id) && item.pendingChange).length };
}
