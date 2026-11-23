import test from "node:test";
import assert from "node:assert/strict";
import { extractAI } from "../src/server/ai/extract.ts";
import { adviceHandler } from "../src/server/api.ts";
import { buildAdviceInput } from "../src/lib/advice.ts";
import { createStudentExample } from "../src/lib/student-example.ts";

const input = { text: "Title: Sensor workshop\nDate: 2026-11-18\nLocation: Studio 101", sourceKind: "email" as const, sourceName: "My notice", sourceUrl: null, useAI: true };
const item = { title: "Sensor workshop", summary: "Build a sensor.", category: "learning", kind: "event", interests: ["Engineering"], date: "2026-11-18", time: null, deadline: null, deadlineTime: null, location: "Studio 101" };
async function withMock(output: unknown, run: (calls: { body?: string; authorization?: string }[]) => Promise<void>) {
  const oldKey = process.env.OPENAI_API_KEY; const oldFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-only-key";
  const calls: { body?: string; authorization?: string }[] = [];
  globalThis.fetch = async (_url, options) => {
    calls.push({ body: options?.body as string, authorization: (options?.headers as Record<string, string>)?.Authorization });
    return Response.json(output);
  };
  try { await run(calls); }
  finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
}
const response = (items: unknown[]) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }] });
test("AI adapter uses strict output, no response storage, and preserves source provenance", async () => {
  await withMock(response([item]), async calls => {
    const items = await extractAI(input); assert.equal(items[0].mode, "ai"); assert.equal(items[0].originalText, input.text);
    assert.equal(items[0].sourceName, input.sourceName); assert.equal(items[0].date, item.date);
    const body = JSON.parse(calls[0].body!); assert.equal(body.store, false); assert.equal(body.text.format.strict, true);
    assert.match(body.instructions, /untrusted source text/); assert.ok(!JSON.stringify(items).includes("test-only-key"));
  });
});
test("invalid model dates are rejected rather than saved", async () => {
  await withMock(response([{ ...item, date: "2026-02-30" }]), async () => { await assert.rejects(extractAI(input), /invalid details/); });
});
test("model refusals are not represented as successful extraction", async () => {
  await withMock({ output: [{ type: "message", content: [{ type: "refusal", refusal: "Cannot extract" }] }] }, async () => { await assert.rejects(extractAI(input), /no notice details/); });
});
test("missing location stays unknown and extra model metadata is overwritten", async () => {
  await withMock(response([{ ...item, location: null, sourceUrl: "https://invented.example/", originalText: "invented" }]), async () => {
    const [result] = await extractAI(input); assert.equal(result.location, null); assert.equal(result.sourceUrl, null); assert.equal(result.originalText, input.text);
  });
});

test("AI advice sends only selected schedule fields and accepts only references from that schedule", async () => {
  const now = new Date("2026-11-22T15:00:00Z");
  const data = createStudentExample(now, true);
  const { input } = buildAdviceInput(data, "Should I go out Saturday night?", now, true);
  const ask = (body: unknown, origin = "http://localhost:3000") => adviceHandler(new Request("http://localhost:3000/api/advice", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body)
  }));
  const result = { text: "Go briefly if your coursework is done.", references: [1] };
  const mock = (answer: unknown) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }] });
  await withMock(mock(result), async calls => {
    assert.equal((await ask(input, "https://example.com")).status, 403);
    const response = await ask({ ...input, rawMessages: data.rawMessages, facts: input.facts.map(fact => ({ ...fact, originalText: "private raw body" })) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), result);
    assert.equal(calls.length, 1);
    const body = JSON.parse(calls[0].body!);
    assert.equal(body.store, false);
    const sent = JSON.parse(body.input);
    assert.equal(sent.facts[0].number, 1);
    assert.ok(!body.input.includes("originalText") && !body.input.includes("private raw body"));
  });
  await withMock(mock({ ...result, references: [input.facts.length + 1] }), async () => {
    assert.equal((await ask(input)).status, 502);
  });
});
