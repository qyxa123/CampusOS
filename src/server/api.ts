import { MAX_PREFERENCE_DESCRIPTION } from "../lib/preference-setup.ts";
import { interpretPreferenceWithAI } from "./ai/preferences.ts";
import { SAMPLE_SOURCES } from "../lib/sources.ts";
import { isCalendarText, validateImport } from "../lib/validation.ts";
import { extractCalendarFile } from "../lib/calendar-import.ts";
import { extractLocal } from "./connectors/manual.ts";
import { combineNoticeExtraction, extractAI } from "./ai/extract.ts";
import type { ExtractResult, ImportInput } from "../lib/types.ts";
import { generateAdvice, validateAdviceInput } from "./ai/advice.ts";
import { aiProviderLabel } from "./ai/responses.ts";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
export function isLocalRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return false;
  const host = request.headers.get("host");
  let browserOrigin = url.origin;
  if (host !== null) {
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return false;
    try {
      const incoming = new URL(`${url.protocol}//${host}`);
      if (incoming.port !== url.port) return false;
      browserOrigin = incoming.origin;
    } catch { return false; }
  }
  // Next may construct the request URL with localhost for an incoming 127.0.0.1 Host.
  const origin = request.headers.get("origin");
  return (!origin || origin === browserOrigin) && request.headers.get("sec-fetch-site") !== "cross-site";
}
export function statusHandler(request: Request): Response {
  if (!isLocalRequest(request)) return json({ error: "This prototype is available only on localhost." }, 403);
  const aiProvider = aiProviderLabel();
  return json({ aiConfigured: Boolean(aiProvider), aiProvider, storage: "browser", authentication: false,
    sources: { manual: "available", ...Object.fromEntries(SAMPLE_SOURCES.map(source => [source.id, "not_connected"])) } });
}
const attempts = new Map<string, { count: number; since: number }>();
function rateLimited(request: Request, operation: string): boolean {
  const key = `${operation}:${new URL(request.url).host}`;
  const now = Date.now();
  const recent = attempts.get(key);
  const current = recent && now - recent.since < 60_000 ? recent : { count: 0, since: now };
  if (current.count >= 20) return true;
  attempts.set(key, { ...current, count: current.count + 1 });
  return false;
}

async function readJsonBody(request: Request, limit: number, missing: string, tooLarge: string): Promise<{ value: unknown } | { error: Response }> {
  const reader = request.body?.getReader();
  if (!reader) return { error: json({ error: missing }, 400) };
  const decoder = new TextDecoder();
  let body = "";
  let length = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return { error: json({ error: tooLarge }, 413) };
    }
    body += decoder.decode(chunk.value, { stream: true });
  }
  body += decoder.decode();
  try { return { value: JSON.parse(body) }; }
  catch { return { error: json({ error: "Invalid JSON request." }, 400) }; }
}

export async function processNotice(input: ImportInput, now = new Date(), signal?: AbortSignal): Promise<ExtractResult> {
  if (isCalendarText(input.text)) return extractCalendarFile(input, now);
  const items = extractLocal(input, now);
  if (!input.useAI) return { items, mode: "local", warnings: ["Relative dates use the source publication time and time zone."] };
  if (!aiProviderLabel()) return { items, mode: "local", aiStatus: "unconfigured", warnings: ["AI is not configured. Local extraction completed."] };
  try {
    const candidates = await extractAI(input, now, items, signal);
    if (!candidates.length) return { items, mode: "local", aiStatus: "empty", warnings: ["AI returned no candidates. Local extraction completed."] };
    const rejected = candidates.reduce((count, candidate) => count + candidate.rejectedFields.length, 0);
    return { items: combineNoticeExtraction(items, candidates), mode: "ai", aiStatus: "used",
      warnings: ["Review all facts against the saved source.", ...(rejected ? [`Discarded ${rejected} unsupported AI field${rejected === 1 ? "" : "s"}.`] : [])] };
  } catch {
    return { items, mode: "local", aiStatus: "failed", warnings: ["AI could not finish. Local extraction completed."] };
  }
}

export async function extractHandler(request: Request): Promise<Response> {
  if (!isLocalRequest(request)) return json({ error: "Import is limited to same-origin localhost requests. Add authentication before deployment." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Send the notice as JSON." }, 415);
  if (rateLimited(request, "extract")) return json({ error: "Please wait a minute before importing more notices." }, 429);
  try {
    const body = await readJsonBody(request, 120_000, "Paste a notice first.", "This notice is too large.");
    if ("error" in body) return body.error;
    let input;
    try { input = validateImport(body.value); } catch (error) { return json({ error: (error as Error).message }, 400); }
    return json(await processNotice(input, new Date(), request.signal));
  } catch {
    return json({ error: "Extraction could not finish. Open the original in All notices to retry." }, 502);
  }
}

export async function adviceHandler(request: Request): Promise<Response> {
  if (!isLocalRequest(request)) return json({ error: "Schedule advice is available only on this device." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Send the question as JSON." }, 415);
  if (rateLimited(request, "advice")) return json({ error: "Please wait a minute before asking again." }, 429);
  try {
    const body = await readJsonBody(request, 90_000, "Enter a question first.", "The schedule request is too large.");
    if ("error" in body) return body.error;
    const input = validateAdviceInput(body.value);
    if (!input) return json({ error: "The question or schedule details are invalid." }, 400);
    if (!aiProviderLabel()) return json({ error: "AI is not configured." }, 503);
    return json(await generateAdvice(input, request.signal));
  } catch {
    return json({ error: "AI advice could not finish." }, 502);
  }
}

export async function preferenceHandler(request: Request): Promise<Response> {
  if (!isLocalRequest(request)) return json({ error: "Preference setup is available on this device." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Send the description as JSON." }, 415);
  if (rateLimited(request, "preferences")) return json({ error: "Wait a minute before interpreting another description." }, 429);
  try {
    const body = await readJsonBody(request, 24_000, "Enter a description first.", "The description is too large.");
    if ("error" in body) return body.error;
    const description = (body.value as { description?: unknown } | null)?.description;
    if (typeof description !== "string" || !description.trim() || description.length > MAX_PREFERENCE_DESCRIPTION) return json({ error: "Check the description length." }, 400);
    if (!aiProviderLabel()) return json({ error: "AI is unconfigured." }, 503);
    return json(await interpretPreferenceWithAI(description, request.signal));
  } catch {
    return json({ error: "AI could not interpret these preferences." }, 502);
  }
}
