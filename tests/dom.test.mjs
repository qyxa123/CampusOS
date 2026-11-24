import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require(process.env.NITTANY_JSDOM_PATH || "jsdom");
const html = await readFile(new URL("../preview/index.html", import.meta.url), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

// DOM simulation only. No browser, network navigation, socket, or external assets.
// Dialog rendering is not implemented by jsdom, so its open/close API is shimmed.
async function open(seed, pageUrl = "http://localhost:3099/#calendar", fixedNow) {
  const errors = [];
  const console = new VirtualConsole(); console.on("jsdomError", error => errors.push(error.message));
  const dom = new JSDOM(html, { url: pageUrl, runScripts: "dangerously", virtualConsole: console,
    beforeParse(window) {
      if (fixedNow) {
        const DateClass = window.Date;
        window.Date = class extends DateClass {
          constructor(...args) { super(...(args.length ? args : [fixedNow])); }
          static now() { return DateClass.parse(fixedNow); }
        };
      }
      window.scrollTo = () => {};
      Object.defineProperty(window.crypto, "randomUUID", { value: randomUUID });
      window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
      if (seed) window.localStorage.setItem("campus-compass:v1", seed);
    }
  });
  await flush();
  const doc = dom.window.document;
  return { dom, doc, errors,
    click(selector) { const el = doc.querySelector(selector); assert.ok(el, `Expected ${selector}`); el.click(); },
    input(selector, value) { const el = doc.querySelector(selector); assert.ok(el, `Expected ${selector}`); el.value = value; el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); },
    change(selector, checked) { const el = doc.querySelector(selector); assert.ok(el, `Expected ${selector}`); if (checked !== undefined) el.checked = checked; el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); },
    data() { return JSON.parse(dom.window.localStorage.getItem("campus-compass:v2")); },
    close() { dom.window.close(); }
  };
}
async function importNotice(ui, text, sourceName = "QA notice", metadata = {}) {
  ui.click('.page-heading [data-action="import"]');
  ui.input('[name="sourceName"]', sourceName); ui.input("#notice-text", text);
  for (const [name, value] of Object.entries(metadata)) ui.input(`[name="${name}"]`, value);
  ui.doc.querySelector("#import-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
  await flush(); assert.ok(ui.doc.querySelector('[data-action="confirm-import"]'), "Extraction reaches review");
  ui.click('[data-action="confirm-import"]'); await flush();
}
function describePreferences(ui, description, gradeGuidance = false) {
  ui.input("#preference-description", description);
  if (gradeGuidance) ui.change("#setup-grade-guidance", true);
  ui.doc.querySelector("#preference-description-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
}
function finishPreferenceChoices(ui) {
  for (let index = 0; index < 5; index++) ui.click('[data-action="scenario-answer"][data-choice="depends"]');
}
function confirmActivity(ui, selector = '[data-action="add-activity"]') {
  ui.click(selector);
  ui.click('[data-action="confirm-add-activity"]');
}
const notice = "Title: QA Sensor Meetup\nDate: 2099-12-01\nTime: 6 PM\nLocation: Lab Alpha\nBring a sensor and a microcontroller.";

test("the packaged offline app boots, with honest provenance and no runtime errors", async () => {
  const ui = await open(undefined, "http://localhost:3099/");
  try {
    assert.equal(ui.doc.querySelector("h1").textContent, "Dashboard");
    assert.equal(ui.doc.querySelectorAll(".primary-nav [data-view]").length, 4);
    ui.click('[data-view="calendar"]');
    assert.equal(ui.doc.querySelectorAll(".calendar-cell").length, 21);
    assert.equal(ui.doc.querySelectorAll(".activity-card, .task-row").length, 0);
    ui.click('[data-view="activities"]');
    assert.equal(ui.doc.querySelectorAll(".activity-card").length, 1);
    assert.match(ui.doc.querySelector(".activity-card").title, /Example/);
    assert.equal(ui.doc.querySelector(".prototype-banner, .campus-label, .sidebar-note, .page-footer, .topbar-label"), null);
    assert.equal(ui.doc.querySelector(".workspace-menu").open, false);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("save, collection navigation, and reload persistence work", async () => {
  const ui = await open(); let second;
  try {
    ui.click('[data-view="discover"]'); ui.click(".save-button"); assert.equal(ui.data().saved.length, 1);
    ui.click('[data-view="saved"]'); assert.equal(ui.doc.querySelectorAll(".item-card").length, 1);
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    assert.equal(second.data().saved.length, 1);
    second.click('[data-view="saved"]'); assert.equal(second.doc.querySelectorAll(".item-card").length, 1);
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});
test("preference descriptions set the recommendation emphasis without a slider", async () => {
  const ui = await open();
  try {
    ui.click('[data-view="preferences"]');
    assert.equal(ui.doc.querySelector("#balance-slider"), null);
    describePreferences(ui, "100% campus life");
    finishPreferenceChoices(ui);
    assert.equal(ui.data().preferences.learning, 0);
    ui.click('[data-view="discover"]');
    assert.ok(ui.doc.querySelector(".item-card:not(.urgent-card)").classList.contains("life"));
    ui.click('[data-view="preferences"]');
    ui.click('[data-action="edit-preference-description"]');
    describePreferences(ui, "100% academics");
    finishPreferenceChoices(ui);
    ui.click('[data-view="discover"]');
    assert.ok(ui.doc.querySelector(".item-card:not(.urgent-card)").classList.contains("learning"));
    assert.equal(ui.data().preferences.learning, 100);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("search, filters, and example hiding update the displayed notices", async () => {
  const ui = await open();
  try {
    ui.click('[data-view="discover"]'); ui.input("#campus-search", "badminton"); assert.equal(ui.doc.querySelectorAll(".item-card").length, 1);
    ui.input("#campus-search", ""); ui.click('[data-action="filter"][data-value="life"]');
    assert.equal(ui.doc.querySelectorAll(".item-card.learning").length, 0);
    ui.change("#hide-examples", true); assert.equal(ui.doc.querySelectorAll(".item-card").length, 0);
    assert.ok(ui.doc.querySelector(".empty-state")); assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("a real manual notice goes through review, appears in the feed, and retains its original", async () => {
  const ui = await open();
  try {
    await importNotice(ui, notice);
    const stored = ui.data().items.find(i => i.title === "QA Sensor Meetup");
    assert.ok(stored); assert.equal(stored.mode, "local"); assert.equal(stored.originalText, notice);
    assert.equal(stored.time, "18:00"); assert.equal(stored.location, "Lab Alpha");
    ui.change("#hide-examples", true); assert.equal(ui.doc.querySelectorAll(".item-card").length, 1);
    ui.click(".card-title"); assert.equal(ui.doc.querySelector(".original-text").textContent, notice);
    assert.match(ui.doc.querySelector(".extraction-notice").textContent, /Locally extracted/);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("re-importing an identical session adds no duplicate", async () => {
  const ui = await open();
  try {
    await importNotice(ui, notice); await importNotice(ui, notice);
    assert.equal(ui.data().items.filter(i => i.title === "QA Sensor Meetup").length, 1);
    assert.match(ui.doc.querySelector(".toast").textContent, /duplicate skipped/);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("the Try an example flow preserves the example label after adding", async () => {
  const ui = await open();
  try {
    ui.click('.page-heading [data-action="import"]'); ui.click('[data-action="sample-notice"]');
    ui.doc.querySelector("#import-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    await flush(); ui.click('[data-action="confirm-import"]');
    assert.equal(ui.data().items.find(i => i.title === "Hands-on sensor workshop").mode, "example");
    ui.change("#hide-examples", true); assert.equal(ui.doc.querySelectorAll(".item-card").length, 0);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("hide and undo restore the actual notice without changing preferences", async () => {
  const ui = await open();
  try {
    ui.click('[data-view="discover"]'); const count = ui.doc.querySelectorAll(".item-card").length;
    const before = ui.data().preferences;
    ui.click(".card-title"); ui.click('[data-action="dismiss"]');
    assert.equal(ui.doc.querySelectorAll(".item-card").length, count - 1);
    ui.click('[data-action="undo-dismiss"]'); assert.equal(ui.doc.querySelectorAll(".item-card").length, count);
    assert.deepEqual(ui.data().preferences, before); assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("sources show disconnected integrations and reset requires its own confirmation", async () => {
  const ui = await open();
  try {
    const count = ui.data().items.length; await importNotice(ui, notice); ui.click('[data-view="sources"]');
    assert.equal([...ui.doc.querySelectorAll(".status-pill")].filter(i => i.textContent.includes("Not connected")).length, 8);
    ui.click('[data-action="reset"]'); assert.ok(ui.doc.querySelector('[data-action="confirm-reset"]'));
    ui.click('[data-action="close-modal"]'); assert.equal(ui.data().items.length, count + 1);
    ui.click('[data-action="reset"]'); ui.click('[data-action="confirm-reset"]');
    assert.equal(ui.data().items.length, count); assert.ok(ui.data().items.every(i => i.mode === "example"));
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("invalid input stays in the form with a clear message and no saved notice", async () => {
  const ui = await open();
  try {
    const count = ui.data().items.length; ui.click('.page-heading [data-action="import"]'); ui.input("#notice-text", "short");
    ui.doc.querySelector("#import-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    await flush(); assert.match(ui.doc.querySelector(".form-error").textContent, /10 characters/);
    assert.equal(ui.data().items.length, count); assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("sidebar collapse persists, and the calendar and coursework navigation work", async () => {
  const ui = await open(); let second;
  try {
    ui.click(".workspace-menu > summary"); assert.equal(ui.doc.querySelector(".workspace-menu").open, true);
    ui.click("h1"); assert.equal(ui.doc.querySelector(".workspace-menu").open, false);
    ui.click(".workspace-menu > summary");
    ui.click('[data-view="preferences"]'); assert.equal(ui.doc.querySelector("h1").textContent, "Preferences");
    assert.equal(ui.doc.querySelector(".workspace-menu").open, false);
    assert.equal(ui.data().planner.collapsed, true);
    ui.click('[data-action="sidebar-toggle"]'); assert.equal(ui.data().planner.collapsed, false);
    assert.equal(ui.doc.querySelector(".app-layout.sidebar-collapsed"), null);
    ui.click('[data-action="sidebar-toggle"]'); assert.equal(ui.data().planner.collapsed, true);
    assert.ok(ui.doc.querySelector(".app-layout.sidebar-collapsed"));
    ui.click('[data-view="calendar"]'); assert.equal(ui.doc.querySelectorAll(".calendar-cell").length, 21);
    ui.click('[data-action="calendar-shift"][data-shift="7"]');
    assert.equal(ui.doc.querySelectorAll(".calendar-cell").length, 21);
    ui.click('[data-view="academics"]'); assert.ok(ui.doc.querySelectorAll(".task-row").length > 0);
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    assert.ok(second.doc.querySelector(".app-layout.sidebar-collapsed"));
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});
test("accepting an activity updates the calendar and exposes only the supplied RSVP link", async () => {
  const { createDemoData } = await import("../src/lib/demo.ts");
  const seed = createDemoData(); const item = seed.items.find(i => i.id === "demo-court");
  item.registrationUrl = "https://rsvp.example.test/registration"; // Synthetic test fixture; never requested.
  seed.items = [item]; seed.planner.events = [];
  const ui = await open(JSON.stringify(seed));
  try {
    assert.equal(ui.doc.querySelectorAll(".calendar-event").length, 0);
    ui.click('[data-view="activities"]');
    confirmActivity(ui);
    assert.deepEqual(ui.data().planner.activityIds, [item.id]);
    assert.equal(ui.doc.querySelector(".rsvp-link").href, item.registrationUrl);
    assert.equal(ui.doc.querySelector(".rsvp-link").target, "_blank");
    assert.match(ui.doc.querySelector(".rsvp-callout").textContent, /doesn’t reserve/);
    ui.click('[data-action="close-modal"]');
    ui.click('[data-view="calendar"]');
    assert.equal(ui.doc.querySelectorAll(".calendar-event.activity").length, 1);
    ui.click('[data-action="undo-dismiss"]');
    assert.equal(ui.data().planner.activityIds.length, 0);
    assert.equal(ui.doc.querySelectorAll(".calendar-event.activity").length, 0);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("skipping an activity advances the single card and undo restores it", async () => {
  const ui = await open();
  try {
    ui.click('[data-view="activities"]');
    const first = ui.doc.querySelector(".activity-card").dataset.activityId;
    ui.click('[data-action="skip-activity"]');
    assert.notEqual(ui.doc.querySelector(".activity-card").dataset.activityId, first);
    assert.ok(ui.data().planner.skippedIds.includes(first));
    ui.click('[data-action="undo-dismiss"]');
    assert.equal(ui.doc.querySelector(".activity-card").dataset.activityId, first);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});
test("assistant previews two recurring plans, adds only after confirmation, and survives reload", async () => {
  const ui = await open(); let second;
  try {
    const count = ui.data().planner.events.length;
    ui.click('[data-action="assistant-toggle"]');
    ui.input("#assistant-input", "每周五晚上7点打羽毛球，每周三下午3点读书会");
    ui.doc.querySelector("#assistant-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(ui.data().planner.events.length, count);
    assert.equal(ui.doc.querySelectorAll(".plan-draft").length, 2);
    ui.click('[data-action="assistant-confirm"]');
    assert.equal(ui.data().planner.events.length, count + 2);
    assert.equal([...ui.doc.querySelectorAll(".calendar-event.personal")].filter(e => /羽毛球/.test(e.textContent)).length, 3);
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    assert.equal(second.data().planner.events.length, count + 2);
    assert.equal(second.doc.querySelectorAll(".calendar-event.personal").length, 6);
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});
test("manual plans can be added, edited, removed and restored without changing originals", async () => {
  const ui = await open();
  try {
    const originalCount = ui.data().rawMessages.length;
    ui.click('[data-action="new-event"]');
    ui.input('[name="title"]', "QA personal reading"); ui.input('[name="time"]', "18:30");
    ui.doc.querySelector("#personal-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    const event = ui.data().planner.events.find(e => e.title === "QA personal reading"); assert.ok(event);
    ui.click(`[data-action="edit-personal"][data-id="${event.id}"]`);
    ui.input('[name="title"]', "QA reading, updated");
    ui.doc.querySelector("#personal-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(ui.data().planner.events.find(e => e.id === event.id).title, "QA reading, updated");
    ui.click(`[data-action="edit-personal"][data-id="${event.id}"]`); ui.click('[data-action="remove-personal"]');
    assert.ok(!ui.data().planner.events.some(e => e.id === event.id));
    ui.click('[data-action="undo-dismiss"]'); assert.ok(ui.data().planner.events.some(e => e.id === event.id));
    assert.equal(ui.data().rawMessages.length, originalCount); assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("task completion and undo update the list and preserve the source notice", async () => {
  const ui = await open();
  try {
    ui.click('[data-view="academics"]');
    const first = ui.doc.querySelector('.task-row [data-action="complete"]').dataset.id;
    const original = ui.data().items.find(i => i.id === first).originalText;
    ui.click(`.task-row [data-action="complete"][data-id="${first}"]`);
    assert.equal(ui.data().items.find(i => i.id === first).completed, true);
    ui.click('[data-action="undo-dismiss"]');
    assert.equal(ui.data().items.find(i => i.id === first).completed, false);
    assert.equal(ui.data().items.find(i => i.id === first).originalText, original);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});


test("activity focus pages, compact overview, and view preference work without losing decisions", async () => {
  const ui = await open(); let second;
  try {
    ui.click('[data-view="activities"]');
    const first = ui.doc.querySelector(".activity-card").dataset.activityId;
    ui.click('[data-action="activity-step"][data-step="1"]');
    assert.notEqual(ui.doc.querySelector(".activity-card").dataset.activityId, first);
    ui.click('[data-action="activity-step"][data-step="-1"]');
    assert.equal(ui.doc.querySelector(".activity-card").dataset.activityId, first);
    confirmActivity(ui);
    assert.ok(ui.data().planner.activityIds.includes(first));
    assert.notEqual(ui.doc.querySelector(".activity-card").dataset.activityId, first);
    ui.click('[data-action="activity-mode"][data-mode="grid"]');
    const count = ui.doc.querySelectorAll(".activity-grid-list .activity-card").length;
    assert.ok(count >= 6);
    assert.ok(ui.doc.querySelector(`.activity-card[data-activity-id="${first}"] .activity-added`));
    ui.click('.activity-grid-list [data-action="skip-activity"]');
    assert.equal(ui.doc.querySelectorAll(".activity-grid-list .activity-card").length, count - 1);
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    second.click('[data-view="activities"]');
    assert.equal(second.data().planner.activityMode, "grid");
    assert.equal(second.doc.querySelectorAll(".activity-grid-list .activity-card").length, count - 1);
    second.click(`.activity-card[data-activity-id="${first}"] [data-action="activity-focus"]`);
    assert.equal(second.doc.querySelectorAll(".activity-focus-stage .activity-card").length, 1);
    assert.equal(second.doc.querySelector(".activity-card").dataset.activityId, first);
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});

test("preferences are directly accessible and persist; resetting them preserves courses and calendar", async () => {
  const ui = await open(); let second;
  try {
    const events = ui.data().planner.events;
    const items = ui.data().items;
    ui.click('.sidebar-tools [data-view="preferences"]');
    assert.equal(ui.doc.querySelector("h1").textContent, "Preferences");
    assert.equal(ui.doc.querySelector(".workspace-menu").open, false);
    assert.equal(ui.doc.querySelector(".how-panel"), null);
    describePreferences(ui, "70% academics and 30% campus life. My GPA goal is 3.6.");
    finishPreferenceChoices(ui);
    assert.equal(ui.doc.querySelector("#preference-course-settings").open, false);
    ui.click('[data-action="interest"][data-value="Arts"]');
    assert.equal(ui.doc.querySelector('[data-action="interest"][data-value="Arts"]').getAttribute("aria-pressed"), "true");
    ui.click('[data-action="interest"][data-value="Engineering"]');
    ui.click('[data-action="activity-mode"][data-mode="grid"]');
    ui.click("#preference-course-settings > summary");
    ui.input("#profile-courses", "QA 101 / 001"); ui.change("#profile-courses");
    assert.equal(ui.doc.querySelector("#preference-course-settings").open, true);
    const preferences = ui.data().preferences;
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    second.click('.sidebar-tools [data-view="preferences"]');
    assert.deepEqual(second.data().preferences, preferences);
    assert.match(second.doc.querySelector(".setup-summary").textContent, /coursework · GPA goal 3.6/);
    assert.equal(second.doc.querySelector('[data-mode="grid"]').getAttribute("aria-pressed"), "true");
    assert.equal(second.doc.querySelector("#profile-courses").value, "QA 101 / 001");
    second.click('[data-action="reset-preferences"]');
    assert.deepEqual(second.data().preferences, { learning: 50, interests: ["Engineering", "AI & tech", "Sports"] });
    assert.equal(second.data().planner.activityMode, "focus");
    assert.deepEqual(second.data().planner.events, events);
    assert.deepEqual(second.data().items, items);
    assert.deepEqual(second.data().profile.courses, [{code:"QA 101", section:"001"}]);
    second.click('[data-action="undo-dismiss"]');
    assert.deepEqual(second.data().preferences, preferences);
    assert.equal(second.data().planner.activityMode, "grid");
    second.click('[aria-label="Done, return to Activity"]');
    assert.equal(second.doc.querySelector("h1").textContent, "Activity");
    assert.ok(second.doc.querySelector(".activity-grid-list"));
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});

test("one-at-a-time preference scenarios persist, support depends and undo, and can be cleared", async () => {
  const ui = await open(); let second;
  try {
    ui.click('.sidebar-tools [data-view="preferences"]');
    const manual = ui.data().preferences; const items = ui.data().items;
    describePreferences(ui, "");
    assert.equal(ui.doc.querySelectorAll(".quiz-option").length, 2);
    ui.click('.quiz-option[data-choice="right"]');
    assert.equal(ui.data().preferences.scenarioAnswers["talk-climbing"], "right");
    assert.match(ui.doc.querySelector("#choice-title").textContent, /Make something/);
    ui.click('[data-action="undo-dismiss"]');
    assert.equal(ui.data().preferences.scenarioAnswers?.["talk-climbing"], undefined);
    ui.click('.quiz-option[data-choice="left"]');
    ui.click('[data-action="scenario-answer"][data-choice="depends"]');
    ui.click('.quiz-option[data-choice="right"]');
    ui.click('.quiz-option[data-choice="right"]');
    ui.click('.quiz-option[data-choice="left"]');
    assert.match(ui.doc.querySelector("#preference-setup-title").textContent, /Your campus preferences/);
    assert.equal(ui.data().preferences.learning, manual.learning);
    assert.deepEqual(ui.data().preferences.interests, manual.interests);
    second = await open(ui.dom.window.localStorage.getItem("campus-compass:v2"));
    second.click('.sidebar-tools [data-view="preferences"]');
    assert.match(second.doc.querySelector("#preference-setup-title").textContent, /Your campus preferences/);
    assert.equal(Object.keys(second.data().preferences.scenarioAnswers).length, 5);
    second.click('[data-action="clear-choice-learning"]');
    assert.match(second.doc.querySelector("#choice-title").textContent, /talk or a climb/);
    assert.equal(second.data().preferences.scenarioAnswers, undefined);
    assert.deepEqual(second.data().items, items);
    assert.deepEqual([...ui.errors, ...second.errors], []);
  } finally { ui.close(); second?.close(); }
});

test("an overlapping activity prompts a real choice; switching, keeping, both, opt-out and undo preserve sources", async () => {
  const { createDemoData } = await import("../src/lib/demo.ts");
  const seed = createDemoData(); const base = seed.items[0];
  const talk = { ...base, id:"qa-talk", title:"QA AI talk", date:"2099-12-01", time:"18:00", endTime:"19:30", category:"learning", interests:["AI & tech"] };
  const climb = { ...base, id:"qa-climb", title:"QA Climbing", date:"2099-12-01", time:"18:30", endTime:"20:00", category:"life", interests:["Sports"] };
  seed.items = [talk, climb]; seed.planner.events = []; seed.planner.activityIds = [talk.id]; seed.planner.activityMode = "grid";
  seed.preferences.scenarioAnswers = { "talk-climbing":"right" };
  const ui = await open(JSON.stringify(seed));
  const add = `.activity-card[data-activity-id="${climb.id}"] [data-action="add-activity"]`;
  try {
    ui.click('[data-view="activities"]'); confirmActivity(ui, add);
    assert.match(ui.doc.querySelector("#dialog-title").textContent, /These overlap/);
    assert.deepEqual(ui.data().planner.activityIds, [talk.id]);
    assert.ok(ui.doc.querySelector(".new-plan .conflict-fit"));
    ui.click('[data-action="conflict-choose"]');
    assert.deepEqual(ui.data().planner.activityIds, [climb.id]);
    assert.equal(ui.data().preferences.decisions.length, 1);
    assert.deepEqual(ui.data().preferences.decisions[0].chosen.interests, ["Sports"]);
    assert.deepEqual(ui.data().items, seed.items);
    ui.click('[data-action="undo-dismiss"]');
    assert.deepEqual(ui.data().planner.activityIds, [talk.id]);
    assert.equal(ui.data().preferences.decisions, undefined);
    confirmActivity(ui, add); ui.change("#remember-conflict", false); ui.click('[data-action="conflict-keep"]');
    assert.deepEqual(ui.data().planner.activityIds, [talk.id]);
    assert.ok(ui.data().planner.skippedIds.includes(climb.id));
    assert.equal(ui.data().preferences.decisions, undefined);
    ui.click('[data-action="undo-dismiss"]');
    confirmActivity(ui, add); ui.click('[data-action="conflict-both"]');
    assert.deepEqual([...ui.data().planner.activityIds].sort(), [climb.id, talk.id].sort());
    assert.equal(ui.data().preferences.decisions, undefined);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("adding through a personal-plan conflict retains the full weekly series", async () => {
  const { createDemoData } = await import("../src/lib/demo.ts"); const seed = createDemoData();
  const candidate = { ...seed.items[0], id:"qa-new", date:"2099-12-01", time:"18:30", endTime:"20:00" };
  seed.items = [candidate]; seed.planner.activityIds = []; seed.planner.events = [{ id:"qa-weekly", title:"QA weekly plan", date:candidate.date, time:"18:00", endTime:"19:00", location:null, repeat:"weekly", weekdays:[new Date(`${candidate.date}T12:00:00Z`).getUTCDay()], until:null, category:"personal", originalText:"Synthetic fixture", createdAt:new Date().toISOString(), example:true }];
  const ui = await open(JSON.stringify(seed));
  try {
    const series = ui.data().planner.events;
    ui.click('[data-view="activities"]'); confirmActivity(ui);
    assert.match(ui.doc.querySelector('[data-action="conflict-choose"]').textContent, /Add anyway/);
    ui.click('[data-action="conflict-choose"]');
    assert.deepEqual(ui.data().planner.events, series);
    assert.deepEqual(ui.data().planner.activityIds, [candidate.id]);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});


test("the single student example stays separate from the user's workspace", async () => {
  const { createDemoData } = await import("../src/lib/demo.ts");
  const user = createDemoData(); user.preferences.learning = 85;
  const original = JSON.stringify(user);
  const ui = await open(original, "http://localhost:3099/?simulation=sample#activity");
  try {
    const storage = ui.dom.window.localStorage;
    const sample = () => JSON.parse(storage.getItem("sample:campus-compass:v2"));
    assert.equal(ui.doc.querySelectorAll(".activity-card").length, 6);
    assert.match(ui.doc.querySelector(".sample-workspace-label").textContent, /Student example/);
    assert.ok(sample().items.every(i => i.mode === "example"));
    assert.ok(sample().rawMessages.every(r => r.example && /FICTIONAL STUDENT EXAMPLE/.test(r.originalText)));
    confirmActivity(ui, '[data-action="add-activity"][data-id="sample-climb"]');
    assert.match(ui.doc.querySelector("#dialog-title").textContent, /These overlap/);
    ui.click('[data-action="conflict-choose"]');
    assert.deepEqual(sample().planner.activityIds, ["sample-climb"]);
    assert.equal(storage.getItem("campus-compass:v1"), original);
    assert.equal(storage.getItem("campus-compass:v2"), null);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("a reviewed calendar file feeds existing pages and the assistant can open its source", async () => {
  const { addDays, dayKey } = await import("../src/lib/dates.ts");
  const date = addDays(dayKey(), 4);
  const file = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:event-assignment-491", "SUMMARY:QA Canvas Quiz [CMPSC 131]",
    `DTSTART;VALUE=DATE:${date.replaceAll("-", "")}`, "END:VEVENT", "END:VCALENDAR", ""
  ].join("\r\n");
  const ui = await open();
  try {
    ui.click('.page-heading [data-action="import"]');
    Object.defineProperty(ui.doc.querySelector("#notice-file"), "files", { value: [{ name: "Canvas.ics", size: file.length, text: async () => file }] });
    ui.change("#notice-file");
    await flush();
    ui.doc.querySelector("#import-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    assert.match(ui.doc.querySelector(".extraction-notice").textContent, /Read 1 of 1/);
    ui.click('[data-action="confirm-import"]');
    assert.equal(ui.doc.querySelector("h1").textContent, "Coursework");
    const original = ui.data().rawMessages.find(raw => raw.sourceName === "Canvas.ics");
    assert.equal(original.originalText, file);
    const before = ui.data();
    ui.click('[data-action="assistant-toggle"]');
    ui.input("#assistant-input", "When is my next quiz?");
    ui.doc.querySelector("#assistant-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    const source = ui.doc.querySelector('.assistant-sources [data-action="assistant-source"]');
    assert.ok(source);
    assert.match(source.textContent, /QA Canvas Quiz/);
    assert.ok(source.textContent.includes(date));
    assert.deepEqual(ui.data(), before);
    source.click();
    assert.match(ui.doc.querySelector("#dialog-title").textContent, /QA Canvas Quiz/);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("the weekend scenario answers in Chinese using fictional schedule evidence", async () => {
  const ui = await open(undefined, "http://localhost:3099/?simulation=weekend");
  try {
    const storage = ui.dom.window.localStorage;
    const seed = storage.getItem("weekend:campus-compass:v2");
    assert.match(ui.doc.querySelector("#assistant-input").value, /周六.*聚会/);
    ui.doc.querySelector("#assistant-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    assert.match(ui.doc.querySelector(".chat-message.assistant").textContent, /早点走/);
    assert.match(ui.doc.querySelector(".assistant-sources").textContent, /Student club meeting.*Example/);
    assert.match(ui.doc.querySelector(".assistant-sources").textContent, /Quiz.*Example/);
    assert.equal(storage.getItem("weekend:campus-compass:v2"), seed);
    assert.equal(storage.getItem("campus-compass:v2"), null);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("saved field evidence opens the highlighted excerpt and returns to the notice", async () => {
  const ui = await open();
  try {
    await importNotice(ui, "Title: Evidence quiz\nCourse: TEST 101\nDate: 2099-12-01\nTime: 6 PM\nLocation: TBD\nScope: Chapters 1–3\nStatus: cancelled", "Instructor bulletin");
    const item = ui.data().items.find(row => row.title === "Evidence quiz");
    ui.click(`[data-action="detail"][data-id="${item.id}"]`);
    const fields = [...ui.doc.querySelectorAll(".field-evidence dl>div")];
    assert.match(fields.find(row => row.querySelector("dt").textContent === "Location").textContent, /Unknown.*Needs review/);
    const scopeLink = [...ui.doc.querySelectorAll('[data-action="field-evidence"]')].find(button => button.textContent.includes("scope"));
    scopeLink.click();
    assert.equal(ui.doc.querySelector("#source-evidence-quote").textContent, "Scope: Chapters 1–3");
    assert.equal(ui.doc.activeElement.id, "source-evidence-quote");
    assert.match(ui.doc.querySelector(".raw-full").textContent, /Location: TBD/);
    ui.click('#app-dialog [data-action="detail"]');
    assert.match(ui.doc.querySelector("#dialog-title").textContent, /Evidence quiz/);
  } finally { ui.close(); }
});

test("import and retry display the source publication separately from capture", async () => {
  const ui = await open();
  try {
    ui.click('.page-heading [data-action="import"]');
    ui.input('[name="sourceName"]', "Course chronology fixture");
    ui.input('[name="course"]', "DEMO 101");
    ui.input('[name="section"]', "001");
    ui.input('[name="publishedLocal"]', "2026-11-16T08:00");
    ui.input('[name="sourceTimezone"]', "America/New_York");
    ui.input("#notice-text", "Quiz 2 will be tomorrow at noon.");
    ui.doc.querySelector("#import-form").dispatchEvent(new ui.dom.window.Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    assert.match(ui.doc.querySelector(".preview-items").textContent, /Nov 17.*12 PM/);
    ui.click('[data-action="confirm-import"]');
    const raw = ui.data().rawMessages.find(row => row.sourceName === "Course chronology fixture");
    assert.equal(raw.publishedAt, "2026-11-16T13:00:00.000Z");
    assert.notEqual(raw.capturedAt, raw.publishedAt);
    ui.click('[data-view="notices"]');
    ui.click(`[data-action="raw"][data-id="${raw.id}"]`);
    assert.match(ui.doc.querySelector("#app-dialog").textContent, /Source publication 2026-11-16 08:00 · America\/New_York/);
    ui.click('[data-action="retry-raw"]');
    assert.equal(ui.doc.querySelector('[name="publishedLocal"]').value, "2026-11-16T08:00");
  } finally { ui.close(); }
});

test("a Quiz schedule change is confirmed once across Dashboard, Coursework and Calendar", async () => {
  const ui = await open(undefined, "http://localhost:3099/", "2026-12-09T15:00:00Z");
  try {
    const metadata = { course: "DEMO 101", section: "001", sourceTimezone: "America/New_York" };
    const original = "Quiz 3 for Section 001 is Monday, December 14, at 6:00 p.m. in Room 210.";
    const update = "Quiz 3 for Section 001 moved to Friday, December 11, at 7:00 p.m. The room is TBD.";
    await importNotice(ui, original, "Course announcement", { ...metadata, publishedLocal: "2026-12-04T10:00" });
    const currentId = ui.data().items.find(i => i.title === "Quiz 3").id;
    await importNotice(ui, update, "Instructor follow-up", { ...metadata, publishedLocal: "2026-12-07T09:00" });
    assert.equal(ui.doc.querySelector("h1").textContent, "Dashboard");
    assert.match(ui.doc.querySelector(".attention-panel").textContent, /Current Dec 14 · 6 PM ET → Proposed Dec 11 · 7 PM ET/);
    const pending = ui.data().items.find(i => i.pendingChange);
    ui.click(`[data-action="detail"][data-id="${pending.id}"]`);
    assert.match(ui.doc.querySelector(".change-review").textContent, /Room 210/);
    assert.match(ui.doc.querySelector(".change-review").textContent, /UnknownNeeds review/);
    const evidence = [...ui.doc.querySelectorAll(".change-review .change-candidate [data-action=field-evidence]")]
      .find(el => el.textContent.includes("location"));
    evidence.click();
    assert.equal(ui.doc.querySelector("#source-evidence-quote").textContent, "in Room 210");
    ui.click('#app-dialog [data-action="detail"]');
    assert.ok(ui.doc.querySelector(".change-review"));
    const setItem = ui.dom.window.Storage.prototype.setItem;
    ui.dom.window.Storage.prototype.setItem = () => { throw new Error("simulated quota"); };
    ui.click('[data-action="apply-change"]');
    assert.ok(ui.doc.querySelector(".change-review"));
    assert.match(ui.doc.querySelector('#app-dialog [role="alert"]').textContent, /Saving failed/);
    assert.equal(ui.data().items.find(item => item.id === currentId).date, "2026-12-14");
    ui.dom.window.Storage.prototype.setItem = setItem;
    ui.click('[data-action="apply-change"]');
    assert.equal(ui.data().items.find(item => item.id === currentId).date, "2026-12-11");
    assert.equal(ui.data().items.find(item => item.id === pending.id).historicalOf, currentId);
    assert.match(ui.doc.querySelector("#app-dialog").textContent, /Schedule history/);
    ui.click('[data-action="close-modal"]');
    ui.click('.primary-nav [data-view="academics"]');
    assert.match(ui.doc.querySelector(".task-list").textContent, /DEMO 101 · Section 001Quiz 3Dec 117 PM/);
    ui.click('.primary-nav [data-view="calendar"]');
    assert.match(ui.doc.querySelector('[data-date="2026-12-11"]').textContent, /7pQuiz 3/);
    assert.doesNotMatch(ui.doc.querySelector('[data-date="2026-12-14"]').textContent, /Quiz 3/);
    const reopened = await open(JSON.stringify({ ...ui.data() }), "http://localhost:3100/#calendar", "2026-12-09T15:00:00Z");
    try { assert.match(reopened.doc.querySelector('[data-date="2026-12-11"]').textContent, /Quiz 3/); }
    finally { reopened.close(); }
  } finally { ui.close(); }
});

test("the source workspace previews and saves all platforms without changing normal storage", async () => {
  const seed = JSON.stringify({ version: 1, items: [], saved: [], dismissed: [] });
  const ui = await open(seed, "http://localhost:3099/?simulation=sources#sources");
  try {
    const data = () => JSON.parse(ui.dom.window.localStorage.getItem("sources:campus-compass:v2"));
    assert.match(ui.doc.querySelector(".sample-workspace-label").textContent, /Source demo/);
    assert.equal(data().rawMessages.length, 0);
    ui.click('[data-action="preview-source-sample"][data-source="all"]');
    assert.equal(ui.doc.querySelectorAll(".source-sample-list li").length, 8);
    assert.equal(data().rawMessages.length, 0);
    ui.click('[data-action="add-source-samples"]');
    assert.equal(data().rawMessages.length, 8);
    assert.equal(data().items.length, 7);
    assert.equal(ui.doc.querySelectorAll(".source-panel .status-pill.ready").length, 8);
    ui.click('[data-action="preview-source-sample"][data-source="all"]');
    ui.click('[data-action="add-source-samples"]');
    assert.equal(data().rawMessages.length, 8);
    ui.click('[data-view="notices"]');
    assert.equal(ui.doc.querySelectorAll(".raw-card").length, 8);
    assert.equal(ui.dom.window.localStorage.getItem("campus-compass:v1"), seed);
    assert.equal(ui.dom.window.localStorage.getItem("campus-compass:v2"), null);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("the Gmail preview reports filtering before any original enters the demo workspace", async () => {
  const ui = await open(undefined, "http://localhost:3099/?simulation=sources#sources");
  try {
    const data = () => JSON.parse(ui.dom.window.localStorage.getItem("sources:campus-compass:v2"));
    ui.click('[data-action="preview-source-sample"][data-source="gmail"]');
    assert.match(ui.doc.querySelector('[data-mail-report="gmail"]').textContent, /5 checked · 1 eligible · 2 private or transactional · 2 outside scope/);
    assert.match(ui.doc.querySelector(".source-sample-list").textContent, /Quiz 4 reminder/);
    assert.doesNotMatch(ui.doc.querySelector("#app-dialog").textContent, /family picnic|purchase receipt|outside-domain|unlabelled instructor/);
    assert.equal(data().rawMessages.length, 0);
    ui.click('[data-action="add-source-samples"]');
    assert.equal(data().rawMessages.length, 1);
    assert.equal(data().items.length, 1);
    ui.click('[data-view="notices"]');
    assert.match(ui.doc.querySelector(".raw-list").textContent, /Quiz 4 reminder/);
    assert.doesNotMatch(JSON.stringify(data()), /family picnic|purchase receipt|outside-domain|unlabelled instructor/);
    assert.deepEqual(ui.errors, []);
  } finally { ui.close(); }
});

test("calendar review saves only on Add and a failed save keeps the preview open", async () => {
  const { createDemoData } = await import("../src/lib/demo.ts");
  const clock = "2026-12-09T15:00:00Z";
  const seed = createDemoData(new Date(clock));
  const selected = seed.items.find(item => item.id === "demo-court");
  seed.items = [selected];
  seed.planner.events = [];
  const ui = await open(JSON.stringify(seed), "http://localhost:3099/#calendar", clock);
  try {
    ui.click('[data-view="activities"]');
    ui.click('[data-action="add-activity"]');
    assert.match(ui.doc.querySelector(".activity-preview-details").textContent, /7 PM ET/);
    assert.deepEqual(ui.data().planner.activityIds, []);
    ui.click('[data-action="close-modal"]');
    assert.deepEqual(ui.data().planner.activityIds, []);
    ui.click('[data-action="add-activity"]');
    const storage = ui.dom.window.Storage.prototype;
    const setItem = storage.setItem;
    try {
      storage.setItem = () => { throw new Error("quota fixture"); };
      ui.click('[data-action="confirm-add-activity"]');
      assert.ok(ui.doc.querySelector('[data-action="confirm-add-activity"]'));
      assert.match(ui.doc.querySelector("#app-dialog [role=alert]").textContent, /Saving failed/);
      assert.deepEqual(ui.data().planner.activityIds, []);
    } finally { storage.setItem = setItem; }
    ui.click('[data-action="confirm-add-activity"]');
    assert.deepEqual(ui.data().planner.activityIds, [selected.id]);
    ui.click('.primary-nav [data-view="today"]');
    assert.ok(ui.doc.querySelector(".dashboard-today").textContent.includes(selected.title));
  } finally { ui.close(); }
});
