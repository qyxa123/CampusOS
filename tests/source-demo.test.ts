import test from "node:test";
import assert from "node:assert/strict";
import { createSourceDemoData, completeSourceSamples, prepareSourceSamples, stageSourceSamples } from "../src/lib/source-demo.ts";
import { filterCampusMail } from "../src/lib/source-mail-filter.ts";
import { findSampleSource, SAMPLE_SOURCES } from "../src/lib/sources.ts";
import { readAppData } from "../src/lib/validation.ts";
import { plannerEntries } from "../src/lib/planner.ts";

const now = new Date("2026-11-23T17:00:00.000Z");

test("the eight source samples use the normal original and item flow with fictional provenance", () => {
  const data = createSourceDemoData(now);
  const { samples } = prepareSourceSamples(SAMPLE_SOURCES, now);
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
  const staged = stageSourceSamples(createSourceDemoData(now), prepareSourceSamples(SAMPLE_SOURCES, now).samples, now);
  const later = new Date("2026-11-25T17:00:00.000Z");
  const retry = stageSourceSamples(staged.data, prepareSourceSamples(SAMPLE_SOURCES, later).samples, later);
  assert.deepEqual(retry.pending.map(raw => raw.id), staged.pending.map(raw => raw.id));
  const completed = completeSourceSamples(retry.data, retry.pending, later);
  const replay = stageSourceSamples(completed, prepareSourceSamples(SAMPLE_SOURCES, later).samples, later);
  assert.equal(replay.pending.length, 0);
  assert.deepEqual(replay.data.rawMessages, completed.rawMessages);
});

test("the mailbox scope reads bodies only when the campus label and exact sender domain pass", () => {
  const blocked = () => { throw new Error("An excluded body must never be read"); };
  const result = filterCampusMail([
    { metadata: { sender: " teacher@FACULTY.CAMPUS.EXAMPLE ", labels: [" CAMPUS "] }, readNotice: () => "Campus notice" },
    { metadata: { sender: "teacher@faculty.campus.example", labels: ["Campus", "PERSONAL"] }, readNotice: blocked },
    { metadata: { sender: "teacher@faculty.campus.example", labels: ["Campus", "Purchases"] }, readNotice: blocked },
    { metadata: { sender: "teacher@faculty.campus.example.other.example", labels: ["Campus"] }, readNotice: blocked },
    { metadata: { sender: "teacher@faculty.campus.example", labels: ["Inbox"] }, readNotice: blocked },
    { metadata: { labels: ["Campus"] }, readNotice: blocked }
  ]);
  assert.deepEqual(result, { notices: ["Campus notice"], counts: { inspected: 6, accepted: 1, privateExcluded: 2, outsideScope: 3 } });
});

test("the mixed Gmail sample carries only the eligible original into app data", () => {
  const gmail = findSampleSource("gmail")!;
  const preview = prepareSourceSamples([gmail], now);
  assert.deepEqual(preview.mailReports[0].counts, { inspected: 5, accepted: 1, privateExcluded: 2, outsideScope: 2 });
  const staged = stageSourceSamples(createSourceDemoData(now), preview.samples, now);
  assert.equal(staged.pending.length, 1);
  const complete = completeSourceSamples(staged.data, staged.pending, now);
  assert.equal(complete.rawMessages[0].sourceName, "Gmail");
  assert.equal(complete.items[0].title, "Quiz 4 reminder");
  assert.doesNotMatch(JSON.stringify(complete), /outside-domain|family picnic|purchase receipt|unlabelled instructor|@faculty\.campus\.example/);
});
