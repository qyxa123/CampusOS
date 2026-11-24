import { EVIDENCE_FIELDS } from "./types.ts";
import type { CampusItem, EvidenceField, FieldEvidence, RawMessage } from "./types.ts";

export interface SourceExcerpt { start: number; quote: string; }

export function noticeBlocks(text: string): SourceExcerpt[] {
  let start = 0;
  return text.split(/\n\s*-{3,}\s*\n/).map(quote => {
    const block = { start: text.indexOf(quote, start), quote };
    start = block.start + quote.length;
    return block;
  }).filter(block => block.quote.trim());
}

export function labeledField(text: string, label: string): (SourceExcerpt & { value: string }) | undefined {
  const match = new RegExp(`^[\\t ]*(?:${label})[\\t ]*[:：][\\t ]*([^\\r\\n]*)`, "im").exec(text);
  if (!match || !match[1].trim()) return;
  return { start: match.index, quote: match[0].trimEnd(), value: match[1].trim() };
}

export function isUnknownFact(text: string): boolean {
  return /^(?:(?:room|location|venue)\s+(?:is\s+)?)?(?:tbd|tba|to be (?:announced|determined|confirmed)|unknown|待定|未定|待通知)[.!。]?$/i.test(text.trim());
}

export function evidenceMatches(evidence: SourceExcerpt, original: string): boolean {
  return original.startsWith(evidence.quote, evidence.start);
}

export function readFieldEvidence(value: unknown, item: CampusItem): FieldEvidence[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 120).filter((entry): entry is FieldEvidence => {
    if (!entry || typeof entry !== "object" || !EVIDENCE_FIELDS.includes(entry.field)) return false;
    return entry.value === (item[entry.field as EvidenceField] ?? null)
      && Number.isInteger(entry.start) && entry.start >= 0 && entry.start < 100_000
      && typeof entry.quote === "string" && entry.quote.trim().length > 0 && entry.quote.length <= 1600
      && (entry.rawId === undefined || typeof entry.rawId === "string" && entry.rawId.length <= 240);
  });
}

export function bindFieldEvidence(item: CampusItem, raw: RawMessage): FieldEvidence[] {
  return readFieldEvidence(item.fieldEvidence, item)
    .filter(entry => evidenceMatches(entry, raw.originalText))
    .map(entry => ({ ...entry, rawId: raw.id }));
}

export function mergeFieldEvidence(current: CampusItem, incoming: CampusItem): FieldEvidence[] {
  const unique = new Map<string, FieldEvidence>();
  for (const entry of [...(current.fieldEvidence || []), ...(incoming.fieldEvidence || [])]) {
    if (entry.value !== (current[entry.field] ?? null)) continue;
    unique.set(JSON.stringify([entry.field, entry.rawId, entry.start]), entry);
  }
  return [...unique.values()].slice(0, 120);
}
