import type { GradeBook } from "./types.ts";

export interface GradeResult {
  state: "ready" | "impossible" | "covered" | "incomplete" | "unsupported";
  required: number | null; actualContribution: number; assumedContribution: number;
  messages: string[]; assumptions: string[];
}
export function defaultGradeBook(): GradeBook {
  return { course: "Illustrative course", example: true,
    entries: [{ id: "completed", name: "Completed assessments", weight: 80, actual: 90 }, { id: "next", name: "Next quiz / exam", weight: 20, actual: null }],
    targetId: "next", targetTotal: 90, assumptions: {}, unsupportedRules: [] };
}
export function calculateGrade(book: GradeBook): GradeResult {
  const out: GradeResult = { state: "incomplete", required: null, actualContribution: 0, assumedContribution: 0, messages: [], assumptions: [] };
  if (book.unsupportedRules.length) { out.state = "unsupported"; out.messages.push("This calculator supports a simple weighted model only. Remove unsupported rules only after checking the actual grading policy."); return out; }
  const percent = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
  if (!percent(book.targetTotal)) out.messages.push("Enter a target overall percentage from 0 to 100.");
  if (!book.entries.length || new Set(book.entries.map(e => e.id)).size !== book.entries.length) out.messages.push("Each assessment needs a unique entry.");
  if (book.entries.some(e => !percent(e.weight))) out.messages.push("Enter every assessment weight between 0 and 100.");
  const weightSum = book.entries.reduce((n, e) => n + (e.weight || 0), 0);
  if (Math.abs(weightSum - 100) > 0.000001) out.messages.push(`Weights must total 100%; currently ${Number(weightSum.toFixed(4))}%.`);
  const target = book.entries.find(e => e.id === book.targetId);
  if (!target || !percent(target.weight) || target.weight === 0) out.messages.push("Select a next assessment with a positive weight.");
  if (target?.actual !== null && target?.actual !== undefined) out.messages.push("The selected target already has an actual grade. Select an ungraded assessment; actual grades are not overwritten.");
  for (const entry of book.entries) {
    if (entry.id === book.targetId) continue;
    if (entry.actual !== null) {
      if (!percent(entry.actual)) out.messages.push(`${entry.name}: actual grade must be between 0 and 100.`);
      else out.actualContribution += entry.actual * (entry.weight || 0) / 100;
    } else {
      const assumption = book.assumptions[entry.id];
      if (!percent(assumption)) out.messages.push(`${entry.name}: enter an explicit assumption for this ungraded assessment. There is no unique required score without it.`);
      else { out.assumedContribution += assumption * (entry.weight || 0) / 100; out.assumptions.push(`${entry.name}: assumed ${assumption}% at ${entry.weight}% weight`); }
    }
  }
  if (out.messages.length || !target) return out;
  out.required = (book.targetTotal! - out.actualContribution - out.assumedContribution) / (target.weight! / 100);
  out.state = out.required > 100 + 1e-9 ? "impossible" : out.required <= 0 ? "covered" : "ready";
  if (out.state === "impossible") out.messages.push("The target is not reachable under these weights and assumptions with a score of 100 or less.");
  if (out.state === "covered") out.messages.push("A zero on this assessment is sufficient under the stated assumptions. This is not a confirmed final grade.");
  return out;
}
export function validateGradeBook(value: unknown): GradeBook | null {
  if (!value || typeof value !== "object") return null;
  const v = value as GradeBook;
  if (typeof v.course !== "string" || !Array.isArray(v.entries) || v.entries.length > 50 || typeof v.targetId !== "string" || !v.assumptions || typeof v.assumptions !== "object" || !Array.isArray(v.unsupportedRules)) return null;
  const numberOrNull = (n: unknown) => n === null || typeof n === "number" && Number.isFinite(n);
  if (!numberOrNull(v.targetTotal) || v.entries.some(e => !e || typeof e.id !== "string" || typeof e.name !== "string" || !numberOrNull(e.weight) || !numberOrNull(e.actual))) return null;
  if (Object.values(v.assumptions).some(n => !numberOrNull(n)) || v.unsupportedRules.some(s => typeof s !== "string")) return null;
  return { course: v.course.slice(0, 100), example: v.example === true, entries: v.entries.map(e => ({ ...e, name: e.name.slice(0, 100) })), targetId: v.targetId, targetTotal: v.targetTotal, assumptions: { ...v.assumptions }, unsupportedRules: [...v.unsupportedRules] };
}
