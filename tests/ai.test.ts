import test from "node:test";
import assert from "node:assert/strict";
import { extractAI } from "../src/server/ai/extract.ts";
import { adviceHandler, preferenceHandler, processNotice } from "../src/server/api.ts";
import { buildAdviceInput } from "../src/lib/advice.ts";
import { createStudentExample } from "../src/lib/student-example.ts";

const input = { text: "Title: Sensor workshop\nDate: 2026-11-18\nLocation: Studio 101", sourceKind: "email" as const, sourceName: "My notice", sourceUrl: null, useAI: true };
const item = { title: "Sensor workshop", summary: "Build a sensor.", category: "learning", kind: "event", interests: ["Engineering"], date: "2026-11-18", time: null, deadline: null, deadlineTime: null, location: "Studio 101", noticeIndex: 0, citations: { date: "2026-11-18", location: "Location: Studio 101" } };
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
    const [{ item: extracted }] = await extractAI(input); assert.equal(extracted.mode, "ai"); assert.equal(extracted.originalText, input.text);
    assert.equal(extracted.sourceName, input.sourceName); assert.equal(extracted.date, item.date);
    const body = JSON.parse(calls[0].body!); assert.equal(body.store, false); assert.equal(body.text.format.strict, true);
    assert.match(body.instructions, /untrusted source text/); assert.ok(!JSON.stringify(extracted).includes("test-only-key"));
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
    const [{ item: result }] = await extractAI(input); assert.equal(result.location, null); assert.equal(result.sourceUrl, null); assert.equal(result.originalText, input.text);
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

test("a forged room and an incomplete AI summary cannot suppress the rule-backed schedule change", async () => {
  const notice = { ...input, course: "DEMO 101", section: "001", publishedLocal: "2026-12-07T09:00", sourceTimezone: "America/New_York",
    text: "Quiz 3 for Section 001 moved to Friday, December 11, at 7:00 p.m. The room is TBD." };
  const provider = { ...item, title: "Quiz 3", summary: "Routine course information", date: null, location: "Room 911", aiImportant: false,
    citations: { location: "The room is TBD." } };
  await withMock(response([provider]), async () => {
    const [candidate] = await extractAI(notice);
    assert.deepEqual(candidate.rejectedFields, ["location"]);
    assert.equal(candidate.item.location, null);
    const result = await processNotice(notice);
    assert.equal(result.aiStatus, "used");
    assert.equal(result.items[0].eventStatus, "rescheduled");
    assert.equal(result.items[0].date, "2026-12-11");
    assert.equal(result.items[0].fieldEvidence?.find(e => e.field === "location")?.quote, "The room is TBD.");
  });
});

test("AI-only importance survives and empty or failed AI uses local cancellation evidence", async () => {
  const text = "Bring your required clearance to enter the lab.";
  const model = { ...item, title: "Lab clearance", date: null, location: null, aiImportant: true, importanceQuote: text };
  await withMock(response([model]), async () => {
    const result = await processNotice({ ...input, text });
    assert.equal(result.items[0].aiImportant, true);
    assert.equal(result.items[0].aiImportanceQuote, text);
  });
  const cancelled = { ...input, text: "Office hours for Section 001 are canceled this Friday." };
  for (const [status, output] of [["empty", response([])], ["failed", { status: "incomplete" }]] as const) {
    await withMock(output, async () => {
      const result = await processNotice(cancelled);
      assert.equal(result.aiStatus, status);
      assert.equal(result.mode, "local");
      assert.equal(result.items[0].eventStatus, "cancelled");
      assert.equal(result.items[0].originalText, cancelled.text);
    });
  }
});

test("the optional preference endpoint sends only the description, with a strict response", async () => {
  const output = (value: unknown) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
  const request = (origin = "http://localhost:3000") => new Request("http://localhost:3000/api/preferences", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ description: "I'd spend most of my time studying and join a photography club.", gradeBook: { actual: 91 } })
  });
  const proposal = { learning: 70, interests: ["Arts", "Community"] };
  await withMock(output(proposal), async calls => {
    assert.equal((await preferenceHandler(request("https://example.com"))).status, 403);
    const response = await preferenceHandler(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), proposal);
    assert.equal(calls.length, 1);
    const body = JSON.parse(calls[0].body!);
    assert.deepEqual(Object.keys(JSON.parse(body.input)), ["description"]);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
  });
  await withMock(output({ learning: 101, interests: [] }), async () => {
    assert.equal((await preferenceHandler(request())).status, 502);
  });
});
