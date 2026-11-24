import test from "node:test";
import assert from "node:assert/strict";
import { createSourceDemoData, completeSourceSamples, prepareSourceSamples, stageSourceSamples } from "../src/lib/source-demo.ts";
import { SAMPLE_SOURCES } from "../src/lib/sources.ts";
import { readAppData } from "../src/lib/validation.ts";
import { plannerEntries } from "../src/lib/planner.ts";

const now = new Date("2026-11-23T17:00:00.000Z");

test("the eight source samples use the normal original and item flow with fictional provenance", () => {
  const data = createSourceDemoData(now);
  const samples = prepareSourceSamples(SAMPLE_SOURCES, now);
  const staged = stageSourceSamples(data, samples, now);
  assert.equal(data.rawMessages.length, 0);
  assert.equal(staged.pending.length, 8);
  assert(staged.pending.every(raw => raw.example && raw.status === "saved" && !raw.sourceUrl));
  const completed = completeSourceSamples(staged.data, staged.pending, now);
  const restored = readAppData(JSON.stringify(completed))!;
  assert.equal(restored.rawMessages.length, 8);
  assert.equal(restored.items.length, 7);
  const studio = restored.items.find(item => item.title === "Student design club open studio")!;
  assert.equal(studio.rawMessageIds?.length, 2);
  assert.deepEqual(restored.rawMessages.filter(raw => studio.rawMessageIds?.includes(raw.id)).map(raw => raw.sourceName), ["Instagram", "GroupMe"]);
  assert(restored.items.every(item => item.mode === "example"));
  assert(plannerEntries(restored, "2026-11-23", 21).some(entry => entry.title === "Homework 2"));
});

test("a replay uses the same IDs and resumes originals after a partial save", () => {
  const staged = stageSourceSamples(createSourceDemoData(now), prepareSourceSamples(SAMPLE_SOURCES, now), now);
  const later = new Date("2026-11-25T17:00:00.000Z");
  const retry = stageSourceSamples(staged.data, prepareSourceSamples(SAMPLE_SOURCES, later), later);
  assert.deepEqual(retry.pending.map(raw => raw.id), staged.pending.map(raw => raw.id));
  const completed = completeSourceSamples(retry.data, retry.pending, later);
  const replay = stageSourceSamples(completed, prepareSourceSamples(SAMPLE_SOURCES, later), later);
  assert.equal(replay.pending.length, 0);
  assert.deepEqual(replay.data.rawMessages, completed.rawMessages);
});
