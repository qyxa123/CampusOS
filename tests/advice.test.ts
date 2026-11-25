import test from "node:test";
import assert from "node:assert/strict";
import { buildAdviceInput, isAdviceQuestion, localAdvice, readAdviceAnswer } from "../src/lib/advice.ts";
import { createStudentExample } from "../src/lib/student-example.ts";
import { extractCalendarFile } from "../src/lib/calendar-import.ts";
import { finishImport, newRawMessage } from "../src/lib/messages.ts";
import { validateImport } from "../src/lib/validation.ts";

const now = new Date("2026-11-22T19:00:00Z");
const question = "这周六晚上朋友约我去聚会，我要不要去？";

test("weekend advice uses next-day commitments and the later quiz without changing the calendar", () => {
  const data = createStudentExample(now, true);
  const before = JSON.stringify(data);
  assert.equal(isAdviceQuestion(question), true);
  assert.equal(isAdviceQuestion("Can you add badminton every Friday at 7 PM?"), false);
  assert.equal(isAdviceQuestion("每周五晚上7点打羽毛球"), false);
  const { input, sources } = buildAdviceInput(data, question, now, true);
  assert.equal(input.date, "2026-11-28");
  const response = localAdvice(input);
  const references = response.references.map(index => sources[index - 1]);
  assert.ok(references.some(({ fact, itemId }) => itemId === "sample-club-meeting" && fact.date === "2026-11-29" && fact.time === "14:00"));
  assert.ok(references.some(({ fact, itemId }) => itemId === "sample-quiz" && fact.date === "2026-12-08"));
  assert.ok(references.some(({ fact, itemId }) => itemId === "sample-programming" && fact.deadline));
  assert.match(response.text, /早点走/);
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(buildAdviceInput(data, question, now, false).input.facts, []);
  assert.equal(readAdviceAnswer({ text: "Here’s my advice", references: [sources.length + 1] }, sources.length), null);
});

test("a follow-up keeps the proposed date and uses the current, incomplete tasks only", () => {
  const data = createStudentExample(now, true);
  const first = buildAdviceInput(data, question, now, true).input;
  data.items.find(item => item.id === "sample-programming")!.completed = true;
  const { input, sources } = buildAdviceInput(data, "那我提前回去呢？", now, true, first);
  assert.equal(input.date, first.date);
  assert.equal(input.previousQuestion, question);
  assert.match(localAdvice(input).text, /早点走/);
  assert.ok(!sources.some(source => source.itemId === "sample-programming"));
  assert.equal(buildAdviceInput(data, "下周六有什么安排？", now, true).input.date, "2026-11-28");
  assert.equal(buildAdviceInput(data, "下下周六有什么安排？", now, true).input.date, "2026-12-05");
});

test("a Canvas calendar keeps exact source text, shifts UTC to Eastern, and distinguishes quiz due dates", () => {
  const text = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:event-assignment-22", "SUMMARY:Quiz 2 [CMPSC 131]",
    "DTSTART:20261207T045900Z", "DTEND:20261207T045900Z", "DESCRIPTION:Read the handout\\, then",
    "  take the quiz.", "END:VEVENT", "BEGIN:VEVENT", "UID:meet-1", "SUMMARY:Club meeting",
    "DTSTART;TZID=America/New_York:20261129T140000", "DTEND;TZID=America/New_York:20261129T150000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:meet-2", "SUMMARY:Club meeting", "DTSTART;TZID=America/New_York:20261206T140000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:recurring", "SUMMARY:Recurring practice", "DTSTART:20261129T190000Z", "RRULE:FREQ=WEEKLY", "END:VEVENT",
    "END:VCALENDAR", ""
  ].join("\r\n");
  const data = createStudentExample(now);
  const input = validateImport({ text, sourceKind: "announcement", sourceName: "Course calendar", sourceUrl: null, useAI: true });
  assert.equal(input.useAI, false);
  assert.equal(input.text, text);
  const { items, warnings } = extractCalendarFile(input, now);
  assert.equal(items.length, 3);
  assert.match(warnings.join(" "), /1 recurring/);
  assert.equal(items[0].course, "CMPSC 131");
  assert.equal(items[0].deadline, "2026-12-06");
  assert.equal(items[0].deadlineTime, "23:59");
  assert.equal(items[0].summary, "Read the handout, then take the quiz.");
  assert.equal(items[0].academicType, "quiz");
  assert.equal(items[1].endTime, "15:00");
  const raw = newRawMessage(input, data.rawMessages, {}, now);
  data.rawMessages.push(raw);
  const confirmed = finishImport(data, raw.id, items).data;
  assert.equal(confirmed.rawMessages.find(record => record.id === raw.id)?.originalText, text);
  assert.ok(confirmed.items.filter(item => item.title === "Club meeting").every(item => item.reviewState === "verified"));
  const context = buildAdviceInput(confirmed, "我的 Quiz 什么时候？", now, false);
  assert.equal(context.input.facts.length, 1);
  assert.deepEqual(localAdvice(context.input).references, [1]);
});

test("Compass uses remembered choices as a tie-breaker and respects explicit preferences", () => {
  const data = createStudentExample(now, true);
  const ask = () => localAdvice(buildAdviceInput(data, question, now, true).input);
  assert.match(ask().text, /可以考虑短去/);
  data.preferences.scenarioAnswers = { "career-community": "left", "review-rehearsal": "left" };
  assert.match(ask().text, /先安排好课业/);
  data.preferences.learning = 30;
  assert.match(ask().text, /可以考虑短去/);
  data.preferences.learning = 50;
  delete data.preferences.scenarioAnswers;
  assert.match(ask().text, /可以考虑短去/);
});
