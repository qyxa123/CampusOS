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

test("reconciliation identifies equal-count ID mismatches, old versions, failed pages and attachments", async () => {
  const { simulatedCheck } = await import("../src/lib/reconciliation.ts");
  assert.deepEqual(simulatedCheck("missing").missing, ["message-2"]);
  assert.deepEqual(simulatedCheck("outdated").outdated, ["message-1"]);
  assert.deepEqual(simulatedCheck("attachment").attachmentsMissing, ["message-1/attachment-1"]);
  assert.equal(simulatedCheck("partial").status, "partial");
  assert.equal(simulatedCheck("unavailable").status, "unverifiable");
  assert.equal(simulatedCheck("connection-failed").status, "failed");
  assert.equal(simulatedCheck("complete").status, "checked");
});

test("calendar export preserves explicit DST instants, date-only precision and escaped text", async () => {
  const { calendarEntries, exportICS } = await import("../src/lib/calendar.ts");
  const set = [
    extractLocal(input("Title: DST example\nDate: 2026-11-01\nTime: 1:30 AM EDT"))[0],
    extractLocal(input("Title: DST example\nDate: 2026-11-01\nTime: 1:30 AM EST"))[0],
    extractLocal(input("Title: 夏季考试\nDate: 2026-07-01\nTime: 7 PM ET"))[0],
    extractLocal(input("Title: 作业, 第一章; A\\B\nDeadline: 2026-12-12\nLocation: 测试室\nScope: 仅供测试"))[0],
    extractLocal(input("Title: Missing zone\nDate: 2026-03-08\nTime: 02:30"))[0]
  ].map(item => ({ ...item, reviewState: "verified" as const }));
  const entries = calendarEntries(set);
  assert.equal(entries.filter(entry => entry.blocked).length, 1);
  const file = exportICS(entries.filter(entry => !entry.blocked));
  assert.match(file, /DTSTART:20261101T053000Z/);
  assert.match(file, /DTSTART:20261101T063000Z/);
  assert.match(file, /DTSTART:20260701T230000Z/);
  assert.match(file, /DTSTART;VALUE=DATE:20261212/);
  assert.ok(file.includes("SUMMARY:Deadline: 作业\\, 第一章\\; A\\\\B"));
  assert.doesNotMatch(file, /Scope:|仅供测试|Missing zone/);
  const ids = [...file.matchAll(/^UID:([^\r\n]+)/gm)].map(match => match[1]);
  assert.equal(new Set(ids).size, 4);
});

test("simple grade what-if separates actuals and assumptions and stops on incomplete rules", async () => {
  const { calculateGrade, defaultGradeBook } = await import("../src/lib/grades.ts");
  const book = defaultGradeBook();
  assert.equal(calculateGrade(book).required, 90);
  assert.equal(calculateGrade({ ...book, targetTotal: 94 }).state, "impossible");
  assert.equal(calculateGrade({ ...book, targetTotal: 70 }).state, "covered");
  assert.equal(calculateGrade({ ...book, unsupportedRules: ["Curve"] }).state, "unsupported");
  assert.equal(calculateGrade({ ...book, entries: [{ ...book.entries[0], weight: null }, book.entries[1]] }).state, "incomplete");
  const scenario = { ...book, entries: [{ ...book.entries[0], weight: 70 }, book.entries[1], { id: "lab", name: "Lab", weight: 10, actual: null }] };
  assert.equal(calculateGrade(scenario).state, "incomplete");
  const result = calculateGrade({ ...scenario, assumptions: { lab: 90 } });
  assert.equal(result.actualContribution, 63);
  assert.equal(result.assumedContribution, 9);
  assert.equal(result.required, 90);
  assert.equal(book.entries[0].actual, 90);
});

test("a new change can restore a previously archived schedule without merging into history", async () => {
  const { reviewScheduleChange } = await import("../src/lib/notice-changes.ts");
  const add = (data: ReturnType<typeof createDemoData>, day: string, changed: boolean, published: string) => {
    const notice = { ...input(`Title: Quiz 9\nDate: ${day}\nTime: 6 PM${changed ? "\nStatus: rescheduled" : ""}`),
      course: "QA 912", section: "001", sourceTimezone: "America/New_York", publishedLocal: published };
    const raw = newRawMessage(notice, data.rawMessages);
    return { raw, notice, data: finishImport({ ...data, rawMessages: [...data.rawMessages, raw] }, raw.id, extractLocal(notice)).data };
  };
  const initial = add(createDemoData(), "2026-12-14", false, "2026-12-01T09:00");
  const stable = initial.data.items.find(item => item.title === "Quiz 9")!.id;
  const early = add(initial.data, "2026-12-11", true, "2026-12-02T09:00");
  const one = reviewScheduleChange(early.data, early.data.items.find(item => item.pendingChange)!.id, stable, true)!;
  const later = add(one, "2026-12-13", true, "2026-12-03T09:00");
  const two = reviewScheduleChange(later.data, later.data.items.find(item => item.pendingChange)!.id, stable, true)!;
  const retry = finishImport(two, early.raw.id, extractLocal(early.notice));
  assert.equal(retry.duplicates, 1);
  assert.equal(retry.data.items.some(item => item.pendingChange), false);
  const restored = add(two, "2026-12-11", true, "2026-12-04T09:00");
  assert.equal(restored.data.items.find(item => item.pendingChange)?.date, "2026-12-11");
  assert.equal(restored.data.items.find(item => item.id === stable)?.date, "2026-12-13");
});
