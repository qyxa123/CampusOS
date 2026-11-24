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

test("historical source publication anchors relative dates regardless of when the message was imported", () => {
  const original = { ...input("Quiz 2 will be tomorrow at noon."), course: "DEMO 101", section: "001", publishedLocal: "2026-11-16T08:00", sourceTimezone: "America/New_York" };
  const [early] = extractLocal(original, new Date("2026-11-23T18:00:00Z"));
  const [late] = extractLocal(original, new Date("2029-03-11T18:00:00Z"));
  assert.deepEqual([early.date, early.time, late.date, late.time], ["2026-11-17", "12:00", "2026-11-17", "12:00"]);
  const raw = newRawMessage(original, [], {}, new Date("2026-11-23T18:00:00Z"));
  assert.equal(raw.publishedAt, "2026-11-16T13:00:00.000Z");
  assert.equal(raw.capturedAt, "2026-11-23T18:00:00.000Z");
  assert.equal(raw.section, "001");
  const [unknown] = extractLocal({ ...original, publishedLocal: null });
  assert.deepEqual([unknown.date, unknown.time], [null, null]);
  assert.equal(unknown.fieldEvidence?.find(e => e.field === "date")?.quote, "tomorrow");
  assert.equal(extractLocal({ ...original, sourceTimezone: null })[0].date, null);
});

test("explicit dates preserve date-only precision and timed dates convert across zones and DST safely", () => {
  const [tokyo] = extractLocal({ ...input("Quiz 1 will be tomorrow at 1 AM."), publishedLocal: "2026-12-04T23:30", sourceTimezone: "Asia/Tokyo" });
  assert.deepEqual([tokyo.date, tokyo.time], ["2026-12-04", "11:00"]);
  const [dateOnly] = extractLocal(input("Title: Date-only exam\nDate: 2026-07-01"));
  assert.deepEqual([dateOnly.date, dateOnly.time], ["2026-07-01", null]);
  const [ambiguous] = extractLocal(input("Title: Ambiguous exam\nDate: 2026-11-01\nTime: 01:30"));
  assert.equal(ambiguous.date, "2026-11-01");
  assert.equal(ambiguous.time, null);
  assert.equal(ambiguous.fieldEvidence?.find(e => e.field === "time")?.value, null);
  const [springGap] = extractLocal(input("Title: Spring gap exam\nDate: 2026-03-08\nTime: 02:30"));
  assert.equal(springGap.time, null);
  const [named] = extractLocal(input("Quiz 3 is Wednesday, July 1, 2026, at 7 p.m. ET."));
  assert.deepEqual([named.date, named.time], ["2026-07-01", "19:00"]);
});

test("numbered assessments match within course and section while same-name campus activities remain separate", () => {
  const data = createDemoData();
  const add = (workspace: typeof data, text: string, section?: string) => {
    const notice = { ...input(text), course: section ? "DEMO 101" : null, section };
    const raw = newRawMessage(notice, workspace.rawMessages);
    return finishImport({ ...workspace, rawMessages: [...workspace.rawMessages, raw] }, raw.id, extractLocal(notice)).data;
  };
  const first = add(data, "Title: Quiz 3\nDate: 2026-12-14\nTime: 6 PM", "001");
  const second = add(first, "Title: Quiz 3\nDate: 2026-12-14\nTime: 6 PM", "002");
  const mixed = add(second, "Title: Quiz 3\nDate: 2026-12-11\nTime: 7 PM\nStatus: rescheduled", "001");
  const changes = mixed.items.filter(i => i.pendingChange);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].relatedItemIds, [first.items.at(-1)!.id]);
  const one = add(mixed, "Title: Club Intro\nDate: 2026-12-11");
  const two = add(one, "Title: Club Intro\nDate: 2026-12-18");
  assert.equal(two.items.filter(item => item.title === "Club Intro" && !item.pendingChange).length, 2);
});
