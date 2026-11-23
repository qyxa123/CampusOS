import test from "node:test";
import assert from "node:assert/strict";
import { createDemoData } from "../src/lib/demo.ts";
import { normalizePreferences, readAppData } from "../src/lib/validation.ts";
import { preferenceAffinity, rememberPreference } from "../src/lib/preferences.ts";
import { activityConflicts } from "../src/lib/conflicts.ts";
import { rankItems } from "../src/lib/ranking.ts";
import type { CampusItem, PreferenceFact } from "../src/lib/types.ts";

const now = new Date("2026-11-15T12:00:00-05:00");
const base = createDemoData(now).items[0];
const make = (id: string, patch: Partial<CampusItem> = {}): CampusItem => ({ ...base, id, title: id, interests: [], date: "2026-11-18", time: "18:00", endTime: "19:00", endDate: null, ...patch });
const fresh = () => { const data = createDemoData(now); data.items = []; data.planner.events = []; data.planner.activityIds = []; return data; };
const talk: PreferenceFact = { category: "learning", interests: ["AI & tech"] };
const climb: PreferenceFact = { category: "life", interests: ["Sports"] };

test("scenario answers are validated, bounded, and survive storage without changing manual preferences", () => {
  const p = normalizePreferences({ learning: 35, interests: ["Arts"], scenarioAnswers: { "talk-climbing": "right", "research-art": "invalid", "unknown": "left" }, decisions: [{ key: "bad", chosen: { category: "unsafe", interests: [] }, other: talk }] });
  assert.deepEqual(p.scenarioAnswers, { "talk-climbing": "right" });
  assert.equal(p.decisions, undefined); assert.equal(p.learning, 35); assert.deepEqual(p.interests, ["Arts"]);
  const data = fresh(); data.preferences = p; assert.deepEqual(readAppData(JSON.stringify(data))!.preferences, p);
  const decisions = Array.from({ length: 40 }, (_, n) => ({ key: String(n), chosen: climb, other: talk }));
  assert.equal(normalizePreferences({ decisions }).decisions!.length, 30);
});

test("choosing talk versus climbing changes relevant ranking; depends has no directional signal", () => {
  const a = make("talk", talk); const b = make("climb", climb);
  const p = normalizePreferences({ learning: 50, interests: [], scenarioAnswers: { "talk-climbing": "left" } });
  assert.equal(rankItems([a, b], p, now)[0].item.id, a.id);
  p.scenarioAnswers!["talk-climbing"] = "right";
  assert.equal(rankItems([a, b], p, now)[0].item.id, b.id);
  p.scenarioAnswers!["talk-climbing"] = "depends";
  assert.equal(preferenceAffinity(a, p), 0); assert.equal(preferenceAffinity(b, p), 0);
  const deadline = make("deadline", { category: "learning", deadline: "2026-11-16", deadlineTime: "23:59" });
  p.learning = 0; p.scenarioAnswers!["talk-climbing"] = "right";
  assert.equal(rankItems([b, deadline], p, now)[0].item.id, "deadline");
});

test("remembered activity choices affect similar activities and revising a pair replaces its prior vote", () => {
  const p = normalizePreferences(null);
  rememberPreference(p, "pair", climb, talk);
  assert.ok(preferenceAffinity(climb, p) > preferenceAffinity(talk, p));
  rememberPreference(p, "pair", talk, climb);
  assert.equal(p.decisions!.length, 1);
  assert.ok(preferenceAffinity(talk, p) > preferenceAffinity(climb, p));
});

test("scheduled interval overlaps are detected, but adjacent and unscheduled activities do not conflict", () => {
  const data = fresh(); const old = make("old"); const candidate = make("new", { time: "18:30", endTime: "20:00", ...climb });
  data.items = [old, candidate];
  assert.equal(activityConflicts(data, candidate).length, 0);
  data.planner.activityIds = [old.id];
  assert.equal(activityConflicts(data, candidate)[0].replaceable, true);
  assert.equal(activityConflicts(data, candidate)[0].possible, false);
  candidate.time = "19:00"; assert.equal(activityConflicts(data, candidate).length, 0);
  old.eventStatus = "cancelled"; candidate.time = "18:30"; assert.equal(activityConflicts(data, candidate).length, 0);
});

test("unknown end times are never invented and only supported possible overlaps are prompted", () => {
  const data = fresh(); const old = make("old", { endTime: null }); const candidate = make("new", { time: "18:00", endTime: null });
  data.items = [old, candidate]; data.planner.activityIds = [old.id];
  assert.equal(activityConflicts(data, candidate)[0].possible, true);
  candidate.time = "20:00"; assert.equal(activityConflicts(data, candidate).length, 0);
  old.endTime = "21:00"; assert.equal(activityConflicts(data, candidate)[0].possible, true);
  candidate.time = null; assert.equal(activityConflicts(data, candidate).length, 0);
});

test("overnight intervals and weekly personal plans are checked without making a series replaceable", () => {
  const data = fresh(); const old = make("overnight", { time: "23:00", endDate: "2026-11-19", endTime: "01:00" });
  const candidate = make("new", { date: "2026-11-19", time: "00:30", endTime: "02:00" });
  data.items = [old, candidate]; data.planner.activityIds = [old.id];
  assert.equal(activityConflicts(data, candidate).length, 1);
  data.items = [candidate]; data.planner.activityIds = [];
  data.planner.events = [{ id: "weekly", title: "Weekly reading", date: "2026-11-01", time: "00:00", endTime: "01:30", location: null, repeat: "weekly", weekdays: [4], until: null, category: "personal", originalText: "Synthetic test plan", createdAt: now.toISOString(), example: true }];
  const result = activityConflicts(data, candidate);
  assert.equal(result.length, 1); assert.equal(result[0].replaceable, false); assert.equal(result[0].eventId, "weekly");
  data.planner.events[0].until = "2026-11-18";
  assert.equal(activityConflicts(data, candidate).length, 0);
});

test("coursework conflicts cannot be replaced and fictional plans do not block real notices", () => {
  const data = fresh(); const exam = make("exam", { academicType: "exam", course: "QA 101" }); const candidate = make("new");
  data.items = [exam, candidate];
  assert.equal(activityConflicts(data, candidate)[0].replaceable, false);
  exam.completed = true; assert.equal(activityConflicts(data, candidate).length, 0);
  exam.completed = false; candidate.mode = "local";
  assert.equal(activityConflicts(data, candidate).length, 0);
});
