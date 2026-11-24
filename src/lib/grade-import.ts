import type { GradeBook, GradeEntry } from "./types.ts";

export const MAX_GRADE_CSV_CHARS = 24_000;

const cell = '("(?:[^"]|"")*"|[^",]*)';
const rowPattern = new RegExp(`^\\s*${cell}\\s*,\\s*${cell}\\s*,\\s*${cell}\\s*$`);

function cells(line: string): string[] {
  const match = rowPattern.exec(line);
  if (!match) throw new Error("Use three columns. Put assessment names containing commas in double quotes.");
  return match.slice(1).map(value => {
    const trimmed = value.trim();
    return trimmed.startsWith('"') ? trimmed.slice(1, -1).replaceAll('""', '"') : trimmed;
  });
}

function percentage(value: string, row: number): number | null {
  if (!value) return null;
  if (!/^\d+(?:\.\d+)?%?$/.test(value)) throw new Error(`Row ${row} needs percentages between 0 and 100.`);
  const number = Number(value.replace(/%$/, ""));
  if (number > 100) throw new Error(`Row ${row} needs percentages between 0 and 100.`);
  return number;
}

export function parseGradeCsv(text: string): GradeBook {
  if (text.length > MAX_GRADE_CSV_CHARS) throw new Error("Use a grade CSV under 24 KB of text.");
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).filter(line => line.trim());
  if (lines.length < 2 || lines.length > 51) throw new Error("Include a header and 1 to 50 assessments.");
  const headers = cells(lines[0]).map(value => value.toLowerCase());
  if (headers.join(",") !== "assessment,weight,actual") throw new Error("Use the column headers assessment,weight,actual.");
  const entries: GradeEntry[] = lines.slice(1).map((line, index) => {
    const [name, weight, actual] = cells(line);
    if (!name || name.length > 100) throw new Error(`Row ${index + 2} needs an assessment name of 1 to 100 characters.`);
    return { id: `imported-grade-${index + 1}`, name, weight: percentage(weight, index + 2), actual: percentage(actual, index + 2) };
  });
  return { course: "Imported course", example: false, entries, targetId: entries.find(entry => entry.actual === null)?.id || "",
    targetTotal: null, assumptions: {}, unsupportedRules: [] };
}
