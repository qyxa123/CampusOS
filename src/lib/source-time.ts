import { dayKey, validDay, validTime, wallTimeToUTC } from "./dates.ts";
import type { ImportInput } from "./types.ts";

export function sourceTimezone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const timezone = value.trim();
  if (!timezone || timezone.length > 60 || !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(timezone)) return null;
  try { return new Intl.DateTimeFormat("en-US", { timeZone: timezone }).resolvedOptions().timeZone; }
  catch { return null; }
}

export function sourceLocalTime(value: unknown): string | null {
  if (typeof value !== "string" || value.length !== 16 || value[10] !== "T") return null;
  return validDay(value.slice(0, 10)) && validTime(value.slice(11)) ? value : null;
}

export function publication(input: Pick<ImportInput, "publishedLocal" | "sourceTimezone">): { day: string; instant: string } | null {
  const local = sourceLocalTime(input.publishedLocal);
  const zone = sourceTimezone(input.sourceTimezone);
  if (!local || !zone) return null;
  try {
    const instant = new Date(wallTimeToUTC(local.slice(0, 10), local.slice(11), zone));
    return { instant: instant.toISOString(), day: dayKey(instant, zone) };
  } catch { return null; }
}
