import { readFile } from "node:fs/promises";
import { combineNoticeExtraction, extractAI } from "../src/server/ai/extract.ts";
import { aiProviderLabel } from "../src/server/ai/responses.ts";
import { extractLocal } from "../src/server/connectors/manual.ts";
import { evaluateImportance } from "../src/lib/importance.ts";
import { newRawMessage } from "../src/lib/messages.ts";
import { EVIDENCE_FIELDS } from "../src/lib/types.ts";
import { evidenceMatches } from "../src/lib/evidence.ts";

const samples = JSON.parse(await readFile(new URL("../tests/fixtures/notice-evaluation.json", import.meta.url), "utf8"));
const live = process.argv.includes("--live");
const liveProvider = aiProviderLabel();
const hasModel = Boolean(liveProvider);
const now = new Date("2026-12-09T15:00:00Z");
const realFetch = globalThis.fetch;
const originalKey = process.env.OPENAI_API_KEY;
const originalProvider = process.env.AI_PROVIDER;

function mockResponse(sample) {
  if (sample.mock === "timeout") throw new DOMException("Simulated provider timeout", "TimeoutError");
  const item = {
    title: sample.expected.title, summary: "", category: "learning", kind: "event", interests: [],
    noticeIndex: 0, date: null, time: null, endDate: null, endTime: null, deadline: null, deadlineTime: null,
    location: null, scope: null, eventStatus: "scheduled", aiImportant: false, importanceQuote: null, ...sample.mock
  };
  const items = sample.mock === "empty" ? [] : [item];
  return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }] });
}

function observe(sample, item, important, rejected = [], status = "completed") {
  const actual = {};
  const fields = { correct: 0, expectedUnknown: 0, unknownInsteadOfFact: 0, incorrect: 0, missingEvidence: 0 };
  for (const [field, expected] of Object.entries(sample.expected.fields)) {
    const value = item?.[field] ?? null;
    const evidence = item?.fieldEvidence?.find(entry => entry.field === field && evidenceMatches(entry, sample.text));
    actual[field] = { value, ...(evidence ? { evidence: evidence.quote } : {}) };
    if (value !== expected) fields[value === null ? "unknownInsteadOfFact" : "incorrect"]++;
    else if (expected === null) fields.expectedUnknown++;
    else if (EVIDENCE_FIELDS.includes(field) && !evidence) fields.missingEvidence++;
    else fields.correct++;
  }
  return { important, title: item?.title || null, status, rejected, fields, actual };
}

const results = [];
try {
  for (const sample of samples) {
    const input = { text: sample.text, sourceName: "Fictional course fixture", sourceKind: "email", sourceUrl: null, useAI: true, ...sample.metadata };
    const raw = newRawMessage(input, [], { example: true }, now);
    const rules = extractLocal(input, now);
    let candidates = [];
    let status = live && !hasModel ? "not run" : "completed";
    if (status !== "not run") {
      if (!live) {
        process.env.AI_PROVIDER = "openai";
        process.env.OPENAI_API_KEY = "fictional-test-key";
        globalThis.fetch = async () => mockResponse(sample);
      }
      try {
        candidates = await extractAI(input, now, rules);
        if (!candidates.length) status = "empty";
      } catch { status = "failed"; }
    }
    const ai = candidates[0];
    const [combined] = combineNoticeExtraction(rules, candidates);
    results.push({ id: sample.id, expected: sample.expected,
      rules: observe(sample, rules[0], evaluateImportance(raw, rules[0], now).important),
      ai: observe(sample, ai?.item, Boolean(ai?.item.aiImportant), ai?.rejectedFields, status),
      combined: observe(sample, combined, evaluateImportance(raw, combined, now).important, ai?.rejectedFields, status) });
  }
} finally {
  globalThis.fetch = realFetch;
  if (originalProvider === undefined) delete process.env.AI_PROVIDER;
  else process.env.AI_PROVIDER = originalProvider;
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
}

const ratio = (n, d) => d ? `${n}/${d} (${Math.round(n / d * 100)}%)` : "—";
const metrics = Object.fromEntries(["rules", "ai", "combined"].map(path => {
  const counted = path === "ai" && live && !hasModel ? [] : results;
  const predicted = counted.filter(row => row[path].important);
  const important = counted.filter(row => row.expected.important);
  const changes = counted.filter(row => row.expected.change);
  const sum = key => counted.reduce((count, row) => count + row[path].fields[key], 0);
  return [path, { samples: counted.length, alertedPrecision: ratio(predicted.filter(row => row.expected.important).length, predicted.length),
    importantRecall: ratio(important.filter(row => row[path].important).length, important.length),
    criticalChangeRecall: ratio(changes.filter(row => row[path].important).length, changes.length),
    identified: ratio(counted.filter(row => row[path].title === row.expected.title).length, counted.length),
    correct: sum("correct"), expectedUnknown: sum("expectedUnknown"), unknownInsteadOfFact: sum("unknownInsteadOfFact"),
    incorrect: sum("incorrect"), missingEvidence: sum("missingEvidence"), rejectedFields: counted.reduce((n, row) => n + row[path].rejected.length, 0),
    failures: counted.filter(row => row[path].status === "failed").length, empty: counted.filter(row => row[path].status === "empty").length }];
}));
const provider = !live ? "simulated Responses API" : hasModel ? `live model: ${liveProvider}` : "live model not run: no AI provider configured";
if (process.argv.includes("--json")) console.log(JSON.stringify({ provider, metrics, results }, null, 2));
else {
  console.log(provider);
  console.table(metrics);
  for (const row of results) console.log(JSON.stringify(row));
}
