import test from "node:test";
import assert from "node:assert/strict";
import { extractHandler, isLocalRequest, statusHandler } from "../src/server/api.ts";

const input = { text: "Title: Engineering workshop\nDate: 2026-11-18\nTime: 6 PM\nLocation: Room 101\nBring your sensor.", sourceKind: "email", sourceName: "My email", sourceUrl: null, useAI: false };
const request = (body: unknown, origin = "http://localhost:3000") => new Request("http://localhost:3000/api/extract", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body)
});
test("same-origin loopback requests are allowed; public hosts and foreign origins are rejected", () => {
  assert.equal(isLocalRequest(request(input)), true);
  assert.equal(isLocalRequest(request(input, "https://evil.example")), false);
  assert.equal(isLocalRequest(new Request("https://campus.example/api/status")), false);
  assert.equal(isLocalRequest(new Request("http://localhost:3000/api/status", { headers: { "Sec-Fetch-Site": "cross-site" } })), false);
});
test("Next's normalized localhost URL preserves the incoming loopback origin and port", () => {
  const isAllowed = (host: string, origin: string) => isLocalRequest(new Request("http://localhost:3000/api/extract", { headers: { Host: host, Origin: origin } }));
  assert.equal(isAllowed("127.0.0.1:3000", "http://127.0.0.1:3000"), true);
  assert.equal(isAllowed("127.0.0.1:3000", "http://localhost:3000"), false);
  assert.equal(isAllowed("127.0.0.1:3001", "http://127.0.0.1:3001"), false);
  assert.equal(isAllowed("other.example:3000", "http://other.example:3000"), false);
});
test("status never exposes API credentials or claims cloud connections", async () => {
  const result = await statusHandler(new Request("http://localhost:3000/api/status")).json();
  assert.equal(result.storage, "browser"); assert.equal(result.authentication, false);
  assert.equal(result.sources.outlook, "not_connected"); assert.equal(result.sources.groupme, "not_connected");
  assert.equal(typeof result.aiConfigured, "boolean"); assert.ok(!("OPENAI_API_KEY" in result));
});
test("the real API handler extracts a notice and returns its untouched source", async () => {
  const response = await extractHandler(request(input)); assert.equal(response.status, 200);
  const result = await response.json(); assert.equal(result.mode, "local"); assert.equal(result.items[0].time, "18:00");
  assert.equal(result.items[0].originalText, input.text); assert.equal(result.items[0].sourceName, "My email");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
test("cross-origin import is refused before extraction", async () => {
  assert.equal((await extractHandler(request(input, "https://evil.example"))).status, 403);
});
test("invalid bodies and unsupported content types return useful errors", async () => {
  assert.equal((await extractHandler(request({ ...input, text: "short" }))).status, 400);
  assert.equal((await extractHandler(new Request("http://localhost:3000/api/extract", { method: "POST", body: "not-json" }))).status, 415);
  assert.equal((await extractHandler(new Request("http://localhost:3000/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }))).status, 400);
});
test("oversize bodies are bounded even without a content-length header", async () => {
  assert.equal((await extractHandler(request({ ...input, text: "a".repeat(130_000) }))).status, 413);
});
test("unconfigured AI returns an explicitly labeled local fallback", async () => {
  const old = process.env.OPENAI_API_KEY; const oldProvider = process.env.AI_PROVIDER;
  process.env.AI_PROVIDER = "openai";
  delete process.env.OPENAI_API_KEY;
  try { const response = await extractHandler(request({ ...input, useAI: true })); assert.equal(response.status, 200); const result = await response.json(); assert.equal(result.aiStatus, "unconfigured"); assert.equal(result.mode, "local"); assert.match(result.warnings.join(" "), /not configured/); }
  finally {
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (old !== undefined) process.env.OPENAI_API_KEY = old;
  }
});
