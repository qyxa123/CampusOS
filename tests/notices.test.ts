import test from "node:test";
import assert from "node:assert/strict";
import { extractLocal } from "../src/server/connectors/manual.ts";
import { extractCalendarFile } from "../src/lib/calendar-import.ts";
import { createDemoData } from "../src/lib/demo.ts";
import { evidenceMatches } from "../src/lib/evidence.ts";
import { finishImport, newRawMessage } from "../src/lib/messages.ts";
import type { ImportInput } from "../src/lib/types.ts";
import { readAppData, validateItem } from "../src/lib/validation.ts";

const input = (text: string, sourceName = "Course bulletin"): ImportInput =>
  ({ text, sourceKind: "email", sourceName, sourceUrl: null, useAI: false });

test("citations preserve exact bilingual source offsets and are bound to the saved version", () => {
  const original = input("Title: First notice\r\nDate: 2026-12-03\r\n\r\n---\r\n  标题：考试安排\r\n日期：2026-12-14\r\n时间：6 PM\r\n地点：待定\r\n考试范围：第三章\r\n状态：取消\r\n");
  const baseline = createDemoData();
  const raw = newRawMessage(original, baseline.rawMessages, { sourceVersion: "v2" });
  const [, exam] = extractLocal(original);
  assert.equal(exam.location, null);
  assert.equal(exam.eventStatus, "cancelled");
  assert.equal(exam.fieldEvidence?.find(e => e.field === "scope")?.quote, "考试范围：第三章");
  assert(exam.fieldEvidence?.every(e => evidenceMatches(e, original.text)));
  const result = finishImport({ ...baseline, rawMessages: [...baseline.rawMessages, raw] }, raw.id, [exam]);
  const restored = readAppData(JSON.stringify(result.data));
  const saved = restored?.items.find(item => item.id === exam.id);
  assert(saved?.fieldEvidence?.every(e => e.rawId === raw.id));
  assert.equal(restored?.rawMessages.find(message => message.id === raw.id)?.originalText, original.text);
  assert.equal(validateItem({ ...saved, scope: "Different scope" })?.fieldEvidence?.some(e => e.field === "scope"), false);
});

test("calendar citations point to source properties and preserve folded lines", () => {
  const original = input("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Office hours\r\nDTSTART:20261212T000000Z\r\nLOCATION:North Hall\r\n  207\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR");
  const [item] = extractCalendarFile(original).items;
  assert.equal(item.time, "19:00");
  assert.equal(item.fieldEvidence?.find(e => e.field === "location")?.quote, "LOCATION:North Hall\r\n  207");
  assert.equal(item.fieldEvidence?.find(e => e.field === "eventStatus")?.quote, "STATUS:CANCELLED");
  assert(item.fieldEvidence?.every(e => evidenceMatches(e, original.text)));
});
