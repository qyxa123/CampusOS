import test from "node:test";
import assert from "node:assert/strict";
import { createDemoData } from "../src/lib/demo.ts";
import { parsePlannerRequest, plannerEntries, validatePersonalEvent, normalizePlanner } from "../src/lib/planner.ts";
import { readAppData } from "../src/lib/validation.ts";
const now = new Date("2026-11-14T20:00:00-05:00");

test("Chinese and English weekly plans preserve the requested weekday and time", () => {
  const cn = parsePlannerRequest("我以后每周五晚上7点参加羽毛球，每周三下午3点读书会", now);
  assert.equal(cn.events.length, 2); assert.deepEqual(cn.events[0].weekdays, [5]); assert.equal(cn.events[0].time, "19:00"); assert.equal(cn.events[0].title, "羽毛球");
  assert.deepEqual(cn.events[1].weekdays, [3]); assert.equal(cn.events[1].time, "15:00");
  const en = parsePlannerRequest("Badminton every Friday at 7 PM", now).events[0];
  assert.equal(en.title, "Badminton"); assert.equal(en.time, "19:00"); assert.equal(en.date, "2026-11-20");
});
test("multiple weekdays repeat through future views, and an until date stops recurrence", () => {
  const data = createDemoData(now); const plan = parsePlannerRequest("Reading every Monday and Wednesday at 6 PM", now).events[0];
  assert.deepEqual(plan.weekdays, [1, 3]); data.items = []; data.planner.events = [plan];
  assert.equal(plannerEntries(data, "2026-11-14").length, 6);
  assert.equal(plannerEntries(data, "2027-01-02").length, 6);
  plan.until = "2026-11-23";
  assert.equal(plannerEntries(data, "2026-11-14").length, 3);
  assert.equal(plannerEntries(data, "2027-01-02").length, 0);
});
test("date-only plans remain date-only, and ambiguous requests do not invent a schedule", () => {
  const plan = parsePlannerRequest("每周五打羽毛球", now).events[0]; assert.equal(plan.time, null);
  for (const text of ["Maybe go running sometime", "每周五晚上打球", "Call me tomorrow morning", "Reading 2026-02-30 at 6 PM", "Reading every Friday at 27 PM", "羽毛球每周五19点到21点"]) assert.equal(parsePlannerRequest(text, now).events.length, 0, text);
  const dated = parsePlannerRequest("读书会 2026-12-01 18:30", now).events[0];
  assert.equal(dated.date, "2026-12-01"); assert.equal(dated.time, "18:30"); assert.equal(dated.repeat, "none");
});
test("discovery activities enter the calendar only after acceptance; academics remain independent", () => {
  const data = createDemoData(now); const activity = data.items.find(i => i.id === "demo-court")!;
  assert.ok(!plannerEntries(data, "2026-11-14").some(e => e.itemId === activity.id));
  data.planner.activityIds.push(activity.id);
  assert.ok(plannerEntries(data, "2026-11-14").some(e => e.itemId === activity.id));
  assert.ok(plannerEntries(data, "2026-11-14").some(e => e.itemId === "demo-quiz"));
  data.dismissed.push("demo-quiz"); assert.ok(plannerEntries(data, "2026-11-14").some(e => e.itemId === "demo-quiz"));
  activity.completed = true; assert.ok(!plannerEntries(data, "2026-11-14").some(e => e.itemId === activity.id));
  assert.equal(plannerEntries(data, "2026-11-14", 21, true).length, 0);
});
test("stored plans are validated and recurrence, acceptance and collapse survive round trip", () => {
  const data = createDemoData(now); const plan = parsePlannerRequest("Run every Friday at 6 PM", now).events[0];
  data.planner.events.push(plan); data.planner.collapsed = true; data.planner.activityIds = ["demo-court"];
  const restored = readAppData(JSON.stringify(data))!; assert.deepEqual(restored.planner, data.planner);
  for (const patch of [{ time: "29:00" }, { weekdays: [99] }, { title: "" }, { endTime: "17:00" }, { until: "2026-11-01" }]) assert.equal(validatePersonalEvent({ ...plan, ...patch }), null);
  const normalized = normalizePlanner({ activityIds: ["exists", "missing"], skippedIds: ["exists"], events: [{ ...plan, time: "invalid" }] }, new Set(["exists"]));
  assert.deepEqual(normalized.activityIds, ["exists"]); assert.deepEqual(normalized.skippedIds, []); assert.deepEqual(normalized.events, []);
});
