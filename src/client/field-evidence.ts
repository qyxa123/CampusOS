import { prettyTime } from "../lib/dates.ts";
import { evidenceMatches } from "../lib/evidence.ts";
import { EVIDENCE_FIELDS } from "../lib/types.ts";
import type { CampusItem, EvidenceField, FieldEvidence, RawMessage } from "../lib/types.ts";
import { action, esc } from "./html.ts";

const labels: Record<EvidenceField, string> = {
  date: "Date", time: "Start time", endDate: "End date", endTime: "End time",
  deadline: "Due date", deadlineTime: "Due time", location: "Location", scope: "Scope", eventStatus: "Status"
};

export function fieldEvidencePanel(item: CampusItem, messages: RawMessage[], draft = false, returnId?: string): string {
  const expected: EvidenceField[] = item.deadline || item.kind === "deadline" ? ["deadline", "deadlineTime"] : ["date", "time"];
  expected.push("location", "eventStatus");
  if (["quiz", "exam"].includes(item.academicType || "")) expected.push("scope");
  const rows = EVIDENCE_FIELDS.map(field => {
    const entries = (item.fieldEvidence || []).flatMap((entry, index) => {
      if (entry.field !== field) return [];
      const raw = messages.find(message => message.id === entry.rawId);
      return raw && evidenceMatches(entry, raw.originalText) ? [{ entry, raw, index }] : [];
    });
    const corrected = item.correctedFields?.includes(field);
    const value = field === "eventStatus" && item.eventStatus === "scheduled" && !entries.length && !corrected ? null : item[field];
    if (!value && !entries.length && !expected.includes(field)) return "";
    const display = value && /time$/i.test(field) ? `${prettyTime(value)} ET` : value;
    const needsReview = !value || !corrected && !entries.length;
    return `<div><dt>${labels[field]}</dt><dd>${esc(display || "Unknown")}${needsReview ? '<small class="warning-text">Needs review</small>' : corrected && !entries.length ? '<small>Entered by you</small>' : ""}${entries.map(({ entry, raw, index }) => draft
      ? `<blockquote>${esc(entry.quote)}</blockquote>`
      : action("field-evidence", `Source for ${labels[field].toLowerCase()} · ${esc(raw.sourceName)}${raw.sourceVersion ? ` · ${esc(raw.sourceVersion)}` : ""}`, "text-button", `data-id="${esc(item.id)}" data-evidence="${index}" data-return="${esc(returnId)}"`)).join("")}</dd></div>`;
  }).join("");
  return `<section class="field-evidence"><h3>Details &amp; sources</h3><dl>${rows}</dl></section>`;
}

export function citedOriginal(raw: RawMessage, entry?: FieldEvidence): string {
  const text = raw.originalText;
  if (!entry || !evidenceMatches(entry, text)) return esc(text);
  return `${esc(text.slice(0, entry.start))}<mark id="source-evidence-quote" tabindex="-1" aria-label="${labels[entry.field]} evidence">${esc(entry.quote)}</mark>${esc(text.slice(entry.start + entry.quote.length))}`;
}
