import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdir, readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const results = new URL("../test-results/", import.meta.url);
const fixture = JSON.parse(await readFile(new URL("./fixtures/notice-evaluation.json", import.meta.url), "utf8"));
const notice = id => fixture.find(row => row.id === id);
const clock = new Date("2026-12-09T15:00:00Z");
let browser;
let server;
let origin;

before(async () => {
  await mkdir(results, { recursive: true });
  const placeholder = createServer();
  placeholder.listen(0, "127.0.0.1");
  await once(placeholder, "listening");
  const { port } = placeholder.address();
  await new Promise((resolve, reject) => placeholder.close(error => error ? reject(error) : resolve()));
  origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)),
    "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: fileURLToPath(new URL("../", import.meta.url)), env: { ...process.env, AI_PROVIDER: "openai", OPENAI_API_KEY: "" }, stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  server.stdout.on("data", chunk => { output += chunk; });
  server.stderr.on("data", chunk => { output += chunk; });
  let ready = false;
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt++) {
    const status = await fetch(origin + "/api/status").catch(() => null);
    if (status?.ok) {
      assert.equal((await status.json()).aiConfigured, false);
      ready = true;
      break;
    }
    await setTimeout(100);
  }
  assert(ready, "Build the Next.js application first using npm run build. " + output);
  const executablePath = process.env.CAMPUSOS_CHROMIUM_EXECUTABLE;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : { channel: "chrome" }) });
}, { timeout: 30_000 });

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const closed = once(server, "exit");
    server.kill("SIGTERM");
    await closed;
  }
});

async function openPage(options = {}, path = "/") {
  const page = await browser.newPage({ timezoneId: "America/New_York", ...options });
  page.setDefaultTimeout(7_000);
  await page.clock.setFixedTime(clock);
  await page.goto(path.startsWith("file:") ? path : origin + path);
  await page.locator("main h1").waitFor();
  return page;
}

async function importNotice(page, row, sourceName, fileName) {
  await page.getByRole("button", { name: "Import notice", exact: true }).click();
  await page.locator('[name="sourceName"]').fill(sourceName);
  if (Object.keys(row.metadata).length) {
    await page.locator("#source-metadata summary").click();
    for (const [key, value] of Object.entries(row.metadata)) await page.locator(`[name="${key}"]`).fill(value);
  }
  if (fileName) {
    await page.locator("#notice-file").setInputFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(row.text) });
    await page.waitForFunction(text => document.querySelector("#notice-text")?.value === text.replaceAll("\r\n", "\n"), row.text);
  } else await page.locator("#notice-text").fill(row.text);
  await page.getByRole("checkbox", { name: "Mark as a fictional example" }).check();
  await page.getByRole("button", { name: /Save original & review/ }).click();
  await page.locator('[data-action="confirm-import"]').click();
  await page.locator("#app-dialog").waitFor({ state: "detached" });
}

const nav = (page, name) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name, exact: true });
const preview = page => page.getByRole("button", { name: /Preview \.ics/ });
const selectedNotice = (page, title) => page.locator("#calendar-export").getByRole("checkbox", { name: new RegExp(title) });
async function openExport(page) { await page.locator("#calendar-export > summary").click(); }

async function readPreview(page) {
  await page.locator(".calendar-file-preview summary").click();
  return page.locator("#ics-preview").textContent();
}

test("desktop confirms the sourced Quiz change, reloads, filters Calendar and downloads matching ICS", { timeout: 50_000 }, async () => {
  const page = await openPage({ viewport: { width: 1440, height: 1000 } });
  try {
    assert.equal(await page.locator("main h1").textContent(), "Dashboard");
    await importNotice(page, notice("quiz-original"), "Fictional original announcement");
    await nav(page, "Calendar").click();
    await openExport(page);
    await selectedNotice(page, "Quiz 3").check();
    await preview(page).focus();
    await page.keyboard.press("Enter");
    const originalICS = await readPreview(page);
    assert.match(originalICS, /DTSTART:20261214T230000Z/);
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.action), "calendar-preview");
    await importNotice(page, notice("quiz-moved"), "Fictional instructor follow-up", "quiz-change.txt");
    await page.getByRole("button", { name: "Review change for Quiz 3" }).click();
    const dialog = page.getByRole("dialog");
    assert.match(await dialog.locator(".change-review").innerText(), /Dec 14 · 6 PM ET[\s\S]*Room 210/);
    await dialog.getByRole("button", { name: "Source for location · Fictional instructor follow-up" }).click();
    assert.equal(await page.locator("#source-evidence-quote").textContent(), "The room is TBD.");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "source-evidence-quote");
    await dialog.getByRole("button", { name: "Back to notice" }).click();
    await dialog.getByRole("button", { name: "Confirm change" }).click();
    assert.match(await dialog.innerText(), /Schedule history/);
    await dialog.getByRole("button", { name: /Earlier · Dec 14/ }).click();
    assert.match(await dialog.innerText(), /Room 210/);
    await page.keyboard.press("Escape");

    await page.reload();
    await page.getByText("Important updates", { exact: true }).waitFor();
    assert.match(await page.locator(".attention-panel").innerText(), /rescheduled/i);
    await nav(page, "Coursework").click();
    assert.match(await page.locator(".task-list").innerText(), /DEMO 101 · Section 001[\s\S]*Quiz 3[\s\S]*Dec 11[\s\S]*7 PM/);
    assert.equal(await page.getByRole("button", { name: /Grade What-if/i }).count(), 0);

    await nav(page, "Calendar").click();
    await page.locator("#course-filter").selectOption("DEMO 101");
    await page.locator("#calendar-type").selectOption("deadline");
    assert.doesNotMatch(await page.locator('[data-date="2026-12-11"]').innerText(), /Quiz 3/);
    await page.locator("#calendar-type").selectOption("all");
    assert.match(await page.locator('[data-date="2026-12-11"]').innerText(), /7p\s*Quiz 3/);
    assert.doesNotMatch(await page.locator('[data-date="2026-12-14"]').innerText(), /Quiz 3/);
    await openExport(page);
    await selectedNotice(page, "Quiz 3").check();
    await preview(page).click();
    assert.match(await dialog.locator(".calendar-preview-list").innerText(), /Quiz 3[\s\S]*2026-12-11 · 7 PM ET/);
    const revisedICS = await readPreview(page);
    const uid = /UID:[^\r\n]+/.exec(originalICS)?.[0];
    assert.ok(uid && revisedICS.includes(uid));
    assert.match(revisedICS, /DTSTART:20261212T000000Z/);
    assert.match(revisedICS, /SEQUENCE:1/);
    assert.doesNotMatch(revisedICS, /Room 210|room is TBD/);
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download .ics" }).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), "campus-compass-2026-12-09.ics");
    const target = new URL("campusos-qa.ics", results);
    await download.saveAs(fileURLToPath(target));
    const saved = await readFile(target, "utf8");
    assert.equal(saved.replaceAll("\r\n", "\n"), revisedICS);
    await page.screenshot({ animations: "disabled", path: fileURLToPath(new URL("campusos-desktop.png", results)) });
  } finally { await page.close(); }
});

test("mobile-width Chromium reviews a change, opens Evidence and keeps the page within its viewport", { timeout: 45_000 }, async () => {
  const page = await openPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await importNotice(page, notice("quiz-original"), "Fictional original");
    await importNotice(page, notice("quiz-moved"), "Fictional update", "quiz-change.md");
    await page.getByRole("button", { name: "Review change for Quiz 3" }).click();
    await page.getByRole("button", { name: "Source for date · Fictional update" }).click();
    assert.equal(await page.locator("#source-evidence-quote").textContent(), "Friday, December 11");
    await page.getByRole("button", { name: "Back to notice" }).click();
    const fits = await page.evaluate(() => {
      const dialog = document.querySelector("dialog");
      return document.documentElement.scrollWidth <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1;
    });
    assert.equal(fits, true);
    await page.screenshot({ animations: "disabled", path: fileURLToPath(new URL("campusos-mobile.png", results)) });
    await page.getByRole("button", { name: "Confirm change" }).click();
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Toggle navigation" }).click();
    await nav(page, "Calendar").click();
    await page.locator('[data-date="2026-12-11"]').click();
    assert.match(await page.locator(".day-agenda").innerText(), /7 PM[\s\S]*Quiz 3/);
  } finally { await page.close(); }
});

test("the packaged file preserves an old relative date and review states with AI off", { timeout: 30_000 }, async () => {
  const page = await openPage({ viewport: { width: 1024, height: 768 } }, new URL("../preview/index.html", import.meta.url).href);
  try {
    await importNotice(page, notice("old-relative"), "Fictional archived email");
    await importNotice(page, notice("relative-without-publication"), "Fictional email without publication");
    await nav(page, "Dashboard").click();
    assert.match(await page.locator(".attention-panel").innerText(), /Quiz 2/);
    await nav(page, "Coursework").click();
    assert.match(await page.locator(".task-list").innerText(), /Overdue/);
    assert.match(await page.locator(".task-list").innerText(), /Date needs review/);
    await page.reload();
    await page.locator(".task-list").waitFor();
    assert.match(await page.locator(".task-list").innerText(), /12 PM/);
  } finally { await page.close(); }
});

test("calendar selection excludes ambiguous times and separates mock source status and RSVP", { timeout: 50_000 }, async () => {
  const page = await openPage({ viewport: { width: 1280, height: 900 } });
  try {
    const dateOnly = { metadata: { course: "QA 950" }, text: "Title: 作业, 第三章; A\\B\nDeadline: 2026-12-12\nLocation: 测试室" };
    const summer = { metadata: { course: "QA 950" }, text: "Title: Summer Quiz\nDate: 2026-07-01\nTime: 7 PM ET" };
    const ambiguous = { metadata: { course: "QA 950" }, text: "Title: Ambiguous Quiz\nDate: 2026-11-01\nTime: 1:30 AM" };
    await importNotice(page, dateOnly, "Fictional all-day coursework");
    await importNotice(page, summer, "Fictional summer assessment");
    await importNotice(page, ambiguous, "Fictional time to check");
    await nav(page, "Calendar").click();
    await page.locator("#course-filter").selectOption("QA 950");
    await openExport(page);
    assert.equal(await selectedNotice(page, "Ambiguous Quiz").isDisabled(), true);
    await page.getByRole("button", { name: "Select all exportable" }).click();
    assert.match(await preview(page).innerText(), /\(2\)/);
    await preview(page).click();
    const ics = await readPreview(page);
    assert.match(ics, /DTSTART;VALUE=DATE:20261212/);
    assert.match(ics, /DTSTART:20260701T230000Z/);
    assert.doesNotMatch(ics, /Ambiguous Quiz/);
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download .ics" }).click();
    await (await downloaded).saveAs(fileURLToPath(new URL("campusos-date-cases.ics", results)));
    await page.keyboard.press("Escape");

    await page.goto(origin + "/#sources");
    await page.locator("#simulation-scenario").selectOption("connection-failed");
    await page.getByRole("button", { name: "Run simulated check" }).click();
    assert.match(await page.locator(".simulation-result").innerText(), /SIMULATION: Connection failed/);
    await page.getByRole("button", { name: "Simulate recovery & recheck" }).click();
    assert.match(await page.locator(".simulation-result").innerText(), /Checked within fixture coverage/);

    const registration = origin + "/fixture-rsvp";
    await page.context().route(registration, route => route.fulfill({ status: 200, body: "Fictional RSVP site" }));
    await importNotice(page, { metadata: {}, text: `Title: Activity registration fixture\nDate: 2026-12-10\nCategory: life\nRegistration: ${registration}` }, "Fictional club");
    await page.getByRole("button", { name: "Activity registration fixture", exact: true }).click();
    await page.getByRole("button", { name: "Save notice" }).click();
    assert.equal(await page.getByRole("button", { name: "Saved", exact: true }).getAttribute("aria-pressed"), "true");
    assert.match(await page.getByRole("dialog").innerText(), /Go to registration/);
    const popupPromise = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Go to registration" }).click();
    const popup = await popupPromise;
    await popup.getByText("Fictional RSVP site").waitFor();
  } finally { await page.close(); }
});

test("the eight-source demo keeps Gmail private mail out of the inbox and exported data", { timeout: 35_000 }, async () => {
  const page = await openPage({ viewport: { width: 1360, height: 900 } }, "/#sources");
  const remoteRequests = [];
  const dataRequests = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) remoteRequests.push(url.origin);
    if (["/api/extract", "/api/advice"].includes(url.pathname)) dataRequests.push(url.pathname);
  });
  const discarded = /family picnic|purchase receipt|outside-domain|unlabelled instructor/;
  try {
    await page.reload();
    await page.getByText("Not connected", { exact: true }).first().waitFor();
    assert.equal(await page.getByText("Not connected", { exact: true }).count(), 8);
    const normalData = await page.evaluate(() => localStorage.getItem("campus-compass:v2"));
    await page.getByRole("link", { name: "Open source demo" }).click();
    await page.waitForURL("**/?simulation=sources#sources");
    await page.getByRole("button", { name: "Preview Gmail", exact: true }).click();
    const dialog = page.getByRole("dialog");
    assert.match(await dialog.locator('[data-mail-report="gmail"]').innerText(), /5 checked · 1 eligible · 2 private or transactional · 2 outside scope/);
    assert.match(await dialog.locator(".source-sample-list").innerText(), /Quiz 4 reminder/);
    assert.doesNotMatch(await dialog.innerText(), discarded);
    const demoData = () => page.evaluate(() => JSON.parse(localStorage.getItem("sources:campus-compass:v2")));
    assert.equal((await demoData()).rawMessages.length, 0);
    await dialog.getByRole("button", { name: "Add eligible examples" }).click();
    assert.equal((await demoData()).rawMessages.length, 1);
    await page.getByRole("button", { name: "Preview all sources" }).click();
    assert.equal(await dialog.locator(".source-sample-list li").count(), 8);
    await dialog.getByRole("button", { name: "Add eligible examples" }).click();
    assert.equal(await page.getByText("Sample saved", { exact: true }).count(), 8);
    await nav(page, "Dashboard").click();
    assert.match(await page.locator(".attention-panel").innerText(), /Quiz 4 reminder/);
    await page.goto(origin + "/?simulation=sources#sources");
    await page.getByRole("button", { name: "View all notices" }).click();
    await page.locator("#source-filter").selectOption("Gmail");
    assert.equal(await page.locator(".raw-card").count(), 1);
    assert.doesNotMatch(await page.locator(".raw-list").innerText(), discarded);
    await page.goto(origin + "/?simulation=sources#sources");
    const received = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export data", exact: true }).click();
    const payload = await readFile(await (await received).path(), "utf8");
    assert.equal(JSON.parse(payload).rawMessages.length, 8);
    assert.match(payload, /Quiz 4 reminder/);
    assert.doesNotMatch(payload, discarded);
    assert.deepEqual(remoteRequests, []);
    assert.deepEqual(dataRequests, []);
    assert.equal(await page.evaluate(() => localStorage.getItem("campus-compass:v2")), normalData);
    await page.getByRole("link", { name: "Back to your workspace" }).click();
    await page.waitForURL(url => !url.searchParams.has("simulation") && url.hash === "#sources");
    assert.equal(await page.evaluate(() => localStorage.getItem("campus-compass:v2")), normalData);
  } finally { await page.close(); }
});

test("the offline source demo keeps its filter preview usable at mobile width", { timeout: 25_000 }, async () => {
  const offline = new URL("../preview/index.html", import.meta.url);
  offline.hash = "#sources";
  const page = await openPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, offline.href);
  try {
    await page.getByRole("link", { name: "Open source demo" }).click();
    await page.getByRole("button", { name: "Preview Gmail", exact: true }).click();
    assert.match(await page.getByRole("dialog").locator(".source-mail-filter").innerText(), /1 eligible/);
    const fits = await page.evaluate(() => {
      const dialog = document.querySelector("dialog");
      return document.documentElement.scrollWidth <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1;
    });
    assert.equal(fits, true);
    await page.getByRole("button", { name: "Add eligible examples" }).click();
    assert.match(await page.locator('[data-source-card="gmail"]').innerText(), /Sample saved/);
    await page.reload();
    await page.getByText("Sample saved", { exact: true }).waitFor();
  } finally { await page.close(); }
});

test("typing and browser voice initialize preferences, then opt-in grade import powers What-if", { timeout: 40_000 }, async () => {
  const page = await openPage({ viewport: { width: 1280, height: 900 } }, "/#grades");
  try {
    await page.addInitScript(() => {
      class FixtureVoice {
        start() {
          queueMicrotask(() => {
            this.onresult?.({ results: [[{ transcript: "我想参加摄影社团" }]] });
            this.onend?.();
          });
        }
        abort() {}
      }
      Object.defineProperty(window, "SpeechRecognition", { value: FixtureVoice, configurable: true });
    });
    await page.reload();
    await page.getByRole("heading", { name: "Preferences", exact: true }).waitFor();
    assert.equal(await page.locator('input[type="range"]').count(), 0);
    await page.getByRole("textbox", { name: /Describe a week/ }).fill("学业占 70%，生活 30%。希望 GPA 3.6。");
    await page.getByRole("button", { name: "Speak your answer" }).click();
    await page.waitForFunction(() => document.querySelector("#preference-description").value.includes("摄影社团"));
    await page.getByRole("button", { name: /Continue to quick choices/ }).click();
    for (let index = 0; index < 5; index++) await page.getByRole("button", { name: "Depends", exact: true }).click();
    assert.match(await page.locator(".setup-summary").innerText(), /coursework · GPA goal 3.6/);
    assert.match(await page.getByRole("list", { name: "Interests" }).innerText(), /Arts/);
    assert.equal(await page.getByRole("button", { name: /Open Grade What-if/ }).count(), 0);
    await page.getByRole("checkbox", { name: /Use my grades for guidance/ }).check();
    await page.getByRole("button", { name: /Open Grade What-if/ }).click();
    await page.getByRole("button", { name: "Import grade CSV" }).click();
    await page.locator("#grade-csv-file").setInputFiles({
      name: "fictional-grades.csv", mimeType: "text/csv", buffer: Buffer.from("assessment,weight,actual\nCompleted work,80,90\nFinal exam,20,")
    });
    await page.waitForFunction(() => document.querySelector("#grade-csv-text").value.includes("Completed work"));
    await page.getByRole("button", { name: "Review grades" }).click();
    assert.match(await page.locator(".grade-import-preview").innerText(), /90% actual/);
    await page.getByRole("button", { name: "Use these grades" }).click();
    await page.locator("#grade-target").fill("90");
    assert.match(await page.locator("#grade-result").innerText(), /90\.00%/);
    await page.locator("#grade-target").fill("94");
    assert.match(await page.locator("#grade-result").innerText(), /110\.00%/);
    assert.equal(await page.locator("#grade-actual-imported-grade-1").inputValue(), "90");
    await page.reload();
    await page.locator("#grade-result").waitFor();
    assert.match(await page.locator("#grade-result").innerText(), /110\.00%/);
  } finally { await page.close(); }
});

test("Dashboard separates today from the week, and activities skip or preview before adding", { timeout: 35_000 }, async () => {
  const page = await openPage({ viewport: { width: 1360, height: 900 } });
  try {
    assert.equal(await page.getByRole("heading", { name: "Today", exact: true }).count(), 1);
    assert.equal(await page.getByRole("heading", { name: "Important updates", exact: true }).count(), 1);
    assert.equal(await page.getByRole("heading", { name: "Coming up this week", exact: true }).count(), 1);
    assert.equal(await page.getByRole("button", { name: /Grade What-if/i }).count(), 0);
    await importNotice(page, { metadata: {}, text: "Title: Photography outing\nDate: 2026-12-09\nTime: 6 PM\nLocation: Studio 4\nCategory: life\nCost: Free" }, "Fictional photo club");
    await importNotice(page, { metadata: {}, text: "Title: Night walk fixture\nDate: 2026-12-09\nTime: 8 PM\nCategory: life" }, "Fictional walking group");
    await nav(page, "Activity").click();
    await page.getByRole("button", { name: "Minimize to six-card overview" }).click();
    const skipped = page.locator(".activity-card", { hasText: "Night walk fixture" });
    await skipped.getByRole("button", { name: "Not now", exact: true }).click();
    await skipped.waitFor({ state: "detached" });
    assert.equal(await page.getByRole("dialog").count(), 0);

    const planned = page.locator(".activity-card", { hasText: "Photography outing" });
    const opener = planned.getByRole("button", { name: "Add Photography outing to calendar" });
    const calendarIds = () => page.evaluate(() => JSON.parse(localStorage.getItem("campus-compass:v2")).planner.activityIds);
    const initial = await calendarIds();
    await opener.click();
    const dialog = page.getByRole("dialog");
    assert.match(await dialog.locator(".activity-preview-details").innerText(), /6 PM ET[\s\S]*Studio 4[\s\S]*Free/);
    assert.deepEqual(await calendarIds(), initial);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1360, height: 900 });
    assert.deepEqual(await calendarIds(), initial);
    await opener.click();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    assert.equal((await calendarIds()).length, initial.length + 1);
    await nav(page, "Dashboard").click();
    assert.match(await page.locator(".dashboard-today").innerText(), /6 PM ET[\s\S]*Photography outing/);
    assert.doesNotMatch(await page.locator(".dashboard-week").innerText(), /Photography outing/);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ animations: "disabled", path: fileURLToPath(new URL("campusos-dashboard.png", results)) });
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileFits = await page.evaluate(() => {
      const today = document.querySelector(".dashboard-today").getBoundingClientRect();
      const updates = document.querySelector(".attention-panel").getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth + 1 && updates.top >= today.bottom;
    });
    assert.equal(mobileFits, true);
    await page.screenshot({ animations: "disabled", path: fileURLToPath(new URL("campusos-dashboard-mobile.png", results)) });
  } finally { await page.close(); }
});

test("Compass previews masked request details and calls the online route only after confirmation", { timeout: 35_000 }, async () => {
  const page = await openPage({ viewport: { width: 390, height: 844 } }, "/?simulation=weekend#calendar");
  try {
    // The picker and review are real UI. A simulated transport response avoids sending fixture text online.
    await page.route("**/api/status", route => route.fulfill({ json: { aiConfigured: true, aiProvider: "DeepSeek" } }));
    let requests = 0;
    await page.route("**/api/advice", route => {
      requests++;
      return route.fulfill({ json: { text: "Sample model advice.", references: [1] } });
    });
    await page.reload();
    await page.locator("#assistant-use-ai").check();
    const question = "Should I go to a party this Saturday? Contact 814-555-0133 or student@example.com.";
    const send = async () => {
      await page.locator("#assistant-input").fill(question);
      await page.getByRole("button", { name: "Send to Compass" }).click();
      return page.getByRole("dialog", { name: "Review before sending" });
    };
    let dialog = await send();
    assert.match(await dialog.textContent(), /DeepSeek/);
    assert.match(await dialog.locator("pre").textContent(), /\[phone or identifier\].*\[email\]/);
    assert.doesNotMatch(await dialog.locator("pre").textContent(), /555-0133|student@example\.com/);
    assert.equal(requests, 0);
    await dialog.getByRole("button", { name: "Use local" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(requests, 0);
    dialog = await send();
    await dialog.getByRole("button", { name: "Send to AI" }).click();
    await page.getByText("Sample model advice.", { exact: true }).waitFor();
    assert.equal(requests, 1);
  } finally { await page.close(); }
});
