import test from "node:test";
import assert from "node:assert/strict";
import { createDemoData } from "../src/lib/demo.ts";
import { addDays, campusTime, dayKey, prettyTime, validDay } from "../src/lib/dates.ts";
import { isExpired, rankItems } from "../src/lib/ranking.ts";
import { fingerprint, mergeItems, normalizePreferences, readAppData, safeUrl, validateImport, validateItem } from "../src/lib/validation.ts";
import { extractLocal, parseTime } from "../src/server/connectors/manual.ts";
import { esc, renderApp, visibleItems } from "../src/client/render.ts";
import type { CampusItem, ImportInput } from "../src/lib/types.ts";
import type { UIState } from "../src/client/state.ts";

const now = new Date("2026-11-14T20:00:00-05:00");
const base = createDemoData(now).items[0];
const make = (patch: Partial<CampusItem> = {}): CampusItem => ({ ...base, id: "test", title: "A notice", date: null, time: null, interests: [], ...patch });
const input = (text: string): ImportInput => ({ text, sourceKind: "email", sourceName: "Test notice", sourceUrl: null, useAI: false });
const state = (): UIState => ({ data: createDemoData(now), view: "discover", filter: "all", query: "", hideExamples: false, modal: null, aiConfigured: false, storageWritable: true, toast: "", undoId: null, mobileNav: false, now });

test("campus day and time follow Eastern across the UTC midnight boundary", () => {
  assert.equal(dayKey(new Date("2026-11-15T02:00:00Z")), "2026-11-14");
  assert.equal(campusTime(new Date("2026-11-15T02:00:00Z")), "21:00");
});
test("invalid calendar dates do not silently roll over", () => {
  assert.equal(validDay("2026-02-30"), false); assert.equal(validDay("2028-02-29"), true);
  assert.equal(validDay("2026-13-01"), false); assert.equal(validDay("2026-2-01"), false);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
test("time parsing handles noon and midnight without inventing a time", () => {
  assert.equal(parseTime("12 AM"), "00:00"); assert.equal(parseTime("12 PM"), "12:00");
  assert.equal(parseTime("6:30 pm ET"), "18:30"); assert.equal(parseTime("18:30"), "18:30");
  assert.equal(parseTime("25:00"), null); assert.equal(parseTime("13 PM"), null);
  assert.equal(parseTime("6:99 PM"), null); assert.equal(parseTime(undefined), null);
  assert.equal(prettyTime("00:00"), "12 AM");
});
test("preference emphasis changes ranking when urgency and interests are equal", () => {
  const learning = make({ id: "learn", category: "learning" }); const life = make({ id: "life", category: "life" });
  assert.equal(rankItems([learning, life], { learning: 100, interests: [] }, now)[0].item.id, "learn");
  assert.equal(rankItems([learning, life], { learning: 0, interests: [] }, now)[0].item.id, "life");
});
test("near deadlines survive a 100 percent preference for the other category", () => {
  const urgent = make({ id: "urgent", category: "learning", deadline: "2026-11-15", deadlineTime: "23:59" });
  const life = make({ id: "life", category: "life", interests: ["Sports", "Arts", "Community"], date: "2026-11-15" });
  const ranking = rankItems([life, urgent], { learning: 0, interests: ["Sports", "Arts", "Community"] }, now);
  assert.equal(ranking[0].item.id, "urgent"); assert.equal(ranking[0].urgent, true);
  assert.match(ranking[0].reason, /deadline tomorrow/i);
});
test("past events and passed deadline times leave the active feed", () => {
  assert.equal(isExpired(make({ date: "2026-11-13" }), now), true);
  assert.equal(isExpired(make({ date: "2026-11-14", time: "09:00" }), now), false);
  assert.equal(isExpired(make({ deadline: "2026-11-14", deadlineTime: "19:59" }), now), true);
  assert.equal(isExpired(make({ deadline: "2026-11-14" }), now), false);
  assert.equal(isExpired(make(), now), false);
});
test("an earlier registration deadline governs a later event", () => {
  assert.equal(isExpired(make({ date: "2026-11-20", deadline: "2026-11-13" }), now), true);
});
test("selected interests affect ordering and have an explanation", () => {
  const a = make({ id: "a", interests: ["Sports"], category: "life" });
  const b = make({ id: "b", interests: ["Arts"], category: "life" });
  const ranked = rankItems([a, b], { learning: 50, interests: ["Arts"] }, now);
  assert.equal(ranked[0].item.id, "b"); assert.match(ranked[0].reason, /Arts/);
});
test("invalid saved preferences are normalized and bounded", () => {
  assert.equal(normalizePreferences({ learning: -12 }).learning, 0);
  assert.equal(normalizePreferences({ learning: 121 }).learning, 100);
  assert.equal(normalizePreferences({ learning: Number.NaN }).learning, 50);
  assert.deepEqual(normalizePreferences({ interests: ["Sports", "Sports", "Unknown"] }).interests, ["Sports"]);
});
test("local extraction preserves provenance, explicit fields, and source text", () => {
  const raw = "Subject: Embedded sensor workshop\nDate: 2026-11-18\nTime: 6 PM\nLocation: Studio 101\nBring your microcontroller.";
  const [item] = extractLocal(input(raw), now);
  assert.equal(item.title, "Embedded sensor workshop"); assert.equal(item.date, "2026-11-18");
  assert.equal(item.time, "18:00"); assert.equal(item.location, "Studio 101");
  assert.equal(item.originalText, raw); assert.equal(item.sourceName, "Test notice");
  assert.equal(item.mode, "local"); assert.ok(item.interests.includes("Engineering"));
  assert.ok(validateItem(item));
});
test("unknown and ambiguous dates stay unknown; header lookalikes are not matched", () => {
  const [item] = extractLocal(input("Subject: Research conversation\nA date has not been confirmed.\nNext Friday, perhaps."), now);
  assert.equal(item.date, null); assert.equal(item.time, null); assert.equal(item.location, null);
  assert.equal(item.kind, "announcement");
  const [invalid] = extractLocal(input("Title: Invalid date notice\nDate: 2026-02-30\nTime: 6 PM"), now);
  assert.equal(invalid.date, null); assert.equal(invalid.time, null);
});
test("deadline time cannot be mistaken for the deadline date field", () => {
  const [item] = extractLocal(input("Title: Proposal\nDeadline time: 11:59 PM\nDeadline: 2026-11-18\nApply to present your research."), now);
  assert.equal(item.deadline, "2026-11-18"); assert.equal(item.deadlineTime, "23:59");
  assert.equal(item.date, null); assert.equal(item.kind, "deadline");
});
test("batch import separates notices and categorizes sports as life", () => {
  const items = extractLocal(input("Title: Badminton meetup\nDate: 2026-11-18\nCome play badminton!\n---\nTitle: Sensor lab\nDate: 2026-11-19\nBuild a sensor."), now);
  assert.equal(items.length, 2); assert.equal(items[0].category, "life"); assert.equal(items[1].category, "learning");
  assert.notEqual(items[0].id, items[1].id);
});
test("duplicate imports are skipped but different sessions are preserved", () => {
  const a = make({ id: "a", title: "Sensor Workshop!", date: "2026-11-18", time: "18:00" });
  const duplicate = make({ id: "b", title: "sensor workshop", date: "2026-11-18", time: "18:00" });
  const later = { ...duplicate, id: "c", time: "19:00" };
  assert.equal(fingerprint(a), fingerprint(duplicate));
  const result = mergeItems([a], [duplicate, later, later]);
  assert.equal(result.added, 1); assert.equal(result.duplicates, 2); assert.equal(result.items.length, 2);
});
test("unsafe link schemes and embedded credentials never become source links", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,test", "file:///etc/passwd", "https://user:secret@example.com"]) assert.equal(safeUrl(url), null);
  assert.equal(safeUrl("https://www.psu.edu/"), "https://www.psu.edu/");
  assert.throws(() => validateImport({ ...input("A sufficiently long notice."), sourceUrl: "javascript:alert(1)" }), /http or https/);
});
test("oversize and malformed input is rejected before processing", () => {
  assert.throws(() => validateImport(input("short")), /10 characters/);
  assert.throws(() => validateImport(input("a".repeat(25001))), /25,000/);
  assert.throws(() => validateImport({ ...input("A valid length notice."), sourceKind: "unknown" }), /source type/);
});
test("corrupted storage recovers and orphan bookmarks are removed", () => {
  assert.equal(readAppData("not json"), null); assert.equal(readAppData('{"version":2,"items":[]}'), null);
  const data = createDemoData(now); data.saved = [data.items[0].id, "missing"];
  const read = readAppData(JSON.stringify(data))!;
  assert.equal(read.items.length, data.items.length); assert.deepEqual(read.saved, [data.items[0].id]);
});
test("malformed or malicious stored items do not bypass validation", () => {
  assert.equal(validateItem({ ...base, time: "33:00" }), null);
  assert.equal(validateItem({ ...base, category: "other" }), null);
  assert.equal(validateItem({ ...base, importedAt: "oops" }), null);
  assert.equal(validateItem({ ...base, interests: ["unknown"] }), null);
  assert.equal(validateItem({ ...base, sourceUrl: "javascript:alert(1)" })!.sourceUrl, null);
});
test("untrusted titles, text, locations, and source names are HTML escaped", () => {
  const s = state(); s.data.items = [make({ title: '<img src=x onerror="alert(1)">', summary: "<script>alert(2)</script>", location: '<iframe src="x">', sourceName: "<svg onload=evil()>" })];
  const html = renderApp(s);
  assert.ok(html.includes("&lt;img")); assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes('<img src=x')); assert.ok(!html.includes('<iframe src="x">'));
  assert.equal(esc('"<&'), "&quot;&lt;&amp;");
});
test("saved past notices remain available while active discovery filters them", () => {
  const s = state(); const item = make({ id: "old", date: "2026-11-01" });
  s.data.items = [item]; s.data.saved = [item.id];
  assert.equal(visibleItems(s).length, 0); s.view = "saved";
  assert.equal(visibleItems(s).length, 1); assert.match(visibleItems(s)[0].reason, /Past item/);
});
test("search, category filtering, hiding examples, and dismissal compose", () => {
  const s = state(); s.query = "sensor"; assert.ok(visibleItems(s).length > 0);
  assert.ok(visibleItems(s).every(({ item }) => /sensor/i.test(item.title + item.summary)));
  s.filter = "life"; assert.equal(visibleItems(s).length, 0);
  s.filter = "all"; s.query = ""; s.hideExamples = true; assert.equal(visibleItems(s).length, 0);
  s.hideExamples = false; s.data.dismissed = s.data.items.map(i => i.id); assert.equal(visibleItems(s).length, 0);
});
test("all sample notices are labeled examples, including their original text", () => {
  const data = createDemoData(now);
  for (const item of data.items) { assert.equal(item.mode, "example"); assert.match(item.originalText, /DEMO EXAMPLE/); assert.ok(validateItem(item)); }
  const s = state(); s.modal = { type: "detail", id: data.items[0].id };
  assert.match(renderApp(s), /fictional example content/);
});
