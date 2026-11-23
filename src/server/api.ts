import { isCalendarText, validateImport } from "../lib/validation.ts";
import { extractCalendarFile } from "../lib/calendar-import.ts";
import { extractLocal } from "./connectors/manual.ts";
import { extractAI } from "./ai/extract.ts";
import { generateAdvice, validateAdviceInput } from "./ai/advice.ts";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
export function isLocalRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return false;
  const origin = request.headers.get("origin");
  return (!origin || origin === url.origin) && !["cross-site"].includes(request.headers.get("sec-fetch-site") || "");
}
export function statusHandler(request: Request): Response {
  if (!isLocalRequest(request)) return json({ error: "This prototype is available only on localhost." }, 403);
  return json({ aiConfigured: Boolean(process.env.OPENAI_API_KEY), storage: "browser", authentication: false,
    sources: { manual: "available", outlook: "not_connected", groupme: "not_connected", campusWeb: "not_connected" } });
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

export async function extractHandler(request: Request): Promise<Response> {
  if (!isLocalRequest(request)) return json({ error: "Import is limited to same-origin localhost requests. Add authentication before deployment." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Send the notice as JSON." }, 415);
  if (rateLimited(request, "extract")) return json({ error: "Please wait a minute before importing more notices." }, 429);
  try {
    const body = await readJsonBody(request, 120_000, "Paste a notice first.", "This notice is too large.");
    if ("error" in body) return body.error;
    let input;
    try { input = validateImport(body.value); } catch (error) { return json({ error: (error as Error).message }, 400); }
    if (isCalendarText(input.text)) return json(extractCalendarFile(input));
    if (input.useAI && !process.env.OPENAI_API_KEY) return json({ error: "AI is not configured. Turn off AI extraction to use local mode." }, 503);
    const items = input.useAI ? await extractAI(input) : extractLocal(input);
    return json({ items, mode: input.useAI ? "ai" : "local", warnings: input.useAI
      ? ["Review extracted facts against the original notice before adding."]
      : ["Rule-based extraction: dates require explicit Date: YYYY-MM-DD or Deadline: YYYY-MM-DD fields. Missing details stay unknown."] });
  } catch {
    return json({ error: "Extraction could not finish. Try again using the local extractor; your notice has not been saved." }, 502);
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
    if (!process.env.OPENAI_API_KEY) return json({ error: "AI is not configured." }, 503);
    return json(await generateAdvice(input, request.signal));
  } catch {
    return json({ error: "AI advice could not finish." }, 502);
  }
}
