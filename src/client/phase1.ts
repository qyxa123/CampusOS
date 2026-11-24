import type { CampusItem, RawMessage } from "../lib/types.ts";
import type { UIState } from "./state.ts";
import { action, esc } from "./html.ts";
import { icon } from "./icons.ts";
import { calendarEntries, wallTimeToUTC } from "../lib/calendar.ts";
import type { CalendarEntry } from "../lib/calendar.ts";
import { MAX_GRADE_CSV_CHARS } from "../lib/grade-import.ts";
import { calculateGrade } from "../lib/grades.ts";
import { CAMPUS_TIMEZONE, dayKey, daysAway, prettyDay, prettyTime } from "../lib/dates.ts";
import { evaluateImportance, importantItems, isOverdue, rawForItem } from "../lib/importance.ts";
import { SIMULATION_SCENARIOS } from "../lib/reconciliation.ts";
import { safeUrl } from "../lib/validation.ts";
import { changeBlocked, isCurrentNotice, noticePublication } from "../lib/notice-changes.ts";
import { isAcademic, plannerEntries } from "../lib/planner.ts";
import type { PlannerEntry } from "../lib/planner.ts";
import { rankItems } from "../lib/ranking.ts";
import { citedOriginal, fieldEvidencePanel } from "./field-evidence.ts";

export function phaseItems(s: UIState): CampusItem[] {
  return s.data.items.filter(i => isCurrentNotice(i) && (!s.hideExamples || i.mode !== "example") && (!s.courseFilter || i.course === s.courseFilter));
}
export function courseFilter(s: UIState): string {
  const courses = [...new Set([...s.data.items.map(i => i.course), ...s.data.rawMessages.map(raw => raw.course), ...s.data.profile.courses.map(c => c.code)].filter(Boolean))].sort();
  return `<label class="compact-label">Course<select id="course-filter"><option value="">All courses</option>${courses.map(c => `<option value="${esc(c)}" ${s.courseFilter === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>`;
}
function badges(item: CampusItem): string {
  return `<div class="notice-badges">${item.mode === "example" ? '<span class="provenance example">EXAMPLE</span>' : '<span class="provenance imported">IMPORTED</span>'}${item.course ? `<span class="soft-badge">${esc(item.course)}</span>` : ""}${item.academicType ? `<span class="soft-badge">${esc(item.academicType.replaceAll("_", " "))}</span>` : ""}${item.reviewState === "conflict" ? '<span class="warning-badge">Possible conflict</span>' : item.reviewState !== "verified" ? '<span class="warning-badge">Needs review</span>' : '<span class="soft-badge">User-reviewed</span>'}${item.completed ? '<span class="soft-badge">Handled</span>' : ""}${item.eventStatus && item.eventStatus !== "scheduled" ? `<span class="warning-badge">${esc(item.eventStatus)}</span>` : ""}</div>`;
}
export function remaining(item: CampusItem, now: Date): string {
  const date = item.deadline || item.date; const time = item.deadline ? item.deadlineTime : item.time;
  if (!date) return "Date not provided";
  if (isOverdue(item, now)) return `Overdue · ${Math.max(0, -daysAway(date, now))} day(s) since due date`;
  if (time) {
    try { const hours = Math.ceil((wallTimeToUTC(date, time) - now.getTime()) / 3_600_000); if (hours >= 0 && hours < 48) return `In ${hours} hour${hours === 1 ? "" : "s"}`; } catch { return "Clock time needs review"; }
  }
  const days = daysAway(date, now);
  return days < 0 ? "Past arrangement · check the latest notice" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}
function tile(item: CampusItem, s: UIState): string {
  return `<article class="panel compact-item">${badges(item)}${action("detail", `<h3>${esc(item.title)}</h3>`, "card-title", `data-id="${esc(item.id)}"`)}<p>${esc(item.summary)}</p><div class="compact-meta">${icon("calendar", 14)} ${item.deadline ? "Due " : ""}${prettyDay(item.deadline || item.date, s.now)}${(item.deadline ? item.deadlineTime : item.time) ? ` · ${prettyTime(item.deadline ? item.deadlineTime : item.time)} ET` : ""}</div>${item.academicType ? `<div class="academic-fact"><strong>${esc(remaining(item, s.now))}</strong><span>Scope: ${esc(item.scope || "Not provided in the source")}</span></div>` : ""}<div class="compact-source">${icon("file", 13)} ${esc(item.sourceName)}</div></article>`;
}
function empty(text: string): string { return `<div class="panel module-empty">${icon("compass", 24)}<p>${text}</p></div>`; }
function scheduleLabel(item: CampusItem, now: Date): string {
  if (item.eventStatus === "cancelled") return "Cancelled";
  const date = item.deadline || item.date;
  const time = item.deadline ? item.deadlineTime : item.time;
  return date ? `${prettyDay(date, now)}${time ? ` · ${prettyTime(time)} ET` : ""}` : "Date needs review";
}

function importantPanel(s: UIState): string {
  const rows = importantItems(s.data.items.filter(item => !s.hideExamples || item.mode !== "example"), s.data.rawMessages, s.now);
  const raws = s.data.rawMessages.filter(r => r.attention === "open" && (!s.hideExamples || !r.example) && (!r.snoozedUntil || Date.parse(r.snoozedUntil) <= s.now.getTime())
    && !r.itemIds.length && evaluateImportance(r).important);
  const changes = rows.slice(0, 4).map(({ item, importance }) => {
    const old = item.pendingChange && s.data.items.find(candidate => isCurrentNotice(candidate) && item.relatedItemIds?.includes(candidate.id));
    const label = item.pendingChange ? "Review change" : "View notice";
    const updated = !item.pendingChange && (item.eventStatus === "rescheduled" || item.eventStatus === "cancelled");
    const status = item.pendingChange ? "Change to review" : importance.overdue ? "Overdue" : updated ? item.eventStatus : null;
    const context = [status, item.course, item.section ? `Section ${item.section}` : "", item.mode === "example" ? "Example" : ""].filter(Boolean).join(" · ");
    const summary = old ? `Current ${scheduleLabel(old, s.now)} → Proposed ${scheduleLabel(item, s.now)}`
      : updated ? `Current ${scheduleLabel(item, s.now)}` : `${item.deadline ? "Due " : ""}${scheduleLabel(item, s.now)}`;
    return `<article class="attention-row ${importance.overdue ? "overdue" : ""}">
      <span class="attention-marker">${icon(importance.overdue ? "clock" : "flag", 18)}</span><div>${context ? `<small class="dashboard-update-context">${esc(context)}</small>` : ""}
      ${action("detail", `<h3>${esc(item.title)}</h3>`, "card-title", `data-id="${esc(item.id)}"`)}
      <p>${esc(summary)}</p>
      ${item.pendingChange || updated ? `<small>${esc(item.sourceName)}${item.location ? ` · ${esc(item.location)}` : " · Location needs review"}</small>` : ""}</div>
      ${item.pendingChange ? `<div class="attention-actions">${action("detail", label, "text-button", `data-id="${esc(item.id)}" aria-label="${label} for ${esc(item.title)}"`)}</div>` : ""}</article>`;
  }).join("");
  const originals = raws.slice(0, 2).map(raw => `<article class="attention-row"><span class="attention-marker">${icon("file", 18)}</span><div>
    <span class="warning-badge">Original saved · ${esc(raw.status.replaceAll("_", " "))}${raw.example ? " · Example" : ""}</span>
    ${action("raw", `<h3>${esc(raw.originalText.split("\n")[0].slice(0, 110))}</h3>`, "card-title", `data-id="${esc(raw.id)}"`)}
    <p>${esc(evaluateImportance(raw).reasons[0])}</p></div></article>`).join("");
  return `<section class="attention-panel" aria-labelledby="attention-title"><div class="section-title"><h2 id="attention-title">Important updates</h2>
    ${action("navigate", "All notices", "text-button", 'data-view="notices"')}</div><div class="attention-list">${changes}${originals}
    ${!changes && !originals ? '<p class="attention-clear">No important updates need attention.</p>' : ""}</div></section>`;
}

function dashboardAgenda(entries: PlannerEntry[], now: Date, showDate = false): string {
  return entries.map(entry => {
    const due = entry.itemId && entry.id.endsWith(":deadline");
    const time = entry.time ? `${prettyTime(entry.time)} ET` : "Date only";
    const context = [(entry.course || entry.location || "").replace(/ · example$/i, ""), entry.example ? "Example" : ""].filter(Boolean).join(" · ");
    return action(entry.itemId ? "detail" : "edit-personal",
      `<span class="dashboard-agenda-when">${showDate ? `<strong>${esc(prettyDay(entry.date, now))}</strong>` : ""}<small>${due ? "Due " : ""}${esc(time)}</small></span>
      <span class="dashboard-agenda-name"><b>${esc(entry.title)}</b>${context ? `<small>${esc(context)}</small>` : ""}</span>${icon("chevron", 15)}`,
      "dashboard-agenda-row", `data-id="${esc(entry.itemId || entry.eventId)}"`);
  }).join("");
}

export function dashboard(s: UIState): string {
  const start = dayKey(s.now);
  const week = plannerEntries(s.data, start, 7, s.hideExamples);
  const today = week.filter(entry => entry.date === start);
  const upcoming = week.filter(entry => entry.date > start);
  const date = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: CAMPUS_TIMEZONE }).format(s.now);
  const candidates = s.data.items.filter(item => isCurrentNotice(item) && !isAcademic(item) && item.eventStatus !== "cancelled"
    && (!s.hideExamples || item.mode !== "example") && !s.data.dismissed.includes(item.id)
    && !s.data.planner.skippedIds.includes(item.id) && !s.data.planner.activityIds.includes(item.id));
  const recommended = rankItems(candidates, s.data.preferences, s.now, s.data.feedback);
  const suggestions = (kind: "activities" | "updates", title: string, rows: typeof recommended) =>
    `<section class="panel dashboard-suggestions"><div class="dashboard-panel-header"><h2>${title}</h2>
      ${action("navigate", "View all", "text-button", `data-view="${kind}" aria-label="View all ${title.toLowerCase()}"`)}</div>
      ${rows.length ? rows.slice(0, 2).map(({ item, reason }) => action("detail",
        `<span><b>${esc(item.title)}</b><small>${item.date ? `${esc(prettyDay(item.date, s.now))} · ` : ""}${esc(reason)}${item.mode === "example" ? " · Example" : ""}</small></span>${icon("chevron", 15)}`,
        "dashboard-suggestion-row", `data-id="${esc(item.id)}"`)).join("") : `<p class="dashboard-empty">No ${title.toLowerCase()} to show.</p>`}</section>`;
  return `<div class="dashboard-overview">
    <section class="panel dashboard-today" aria-labelledby="dashboard-today-title">
      <div class="dashboard-panel-header"><div><h2 id="dashboard-today-title">Today</h2><p>${esc(date)}</p></div>
      ${action("navigate", "Open calendar", "text-button", 'data-view="calendar"')}</div>
      <div class="dashboard-agenda">${today.length ? dashboardAgenda(today.slice(0, 5), s.now) : '<p class="dashboard-empty">Nothing scheduled for today.</p>'}</div>
      ${today.length > 5 ? action("show-added-day", `View all ${today.length} plans today`, "text-button", `data-date="${start}"`) : ""}
    </section>${importantPanel(s)}
  <section class="panel dashboard-week" aria-labelledby="dashboard-week-title">
    <div class="dashboard-panel-header"><h2 id="dashboard-week-title">Coming up this week</h2>${action("navigate", "View calendar", "text-button", 'data-view="calendar"')}</div>
    <div class="dashboard-agenda">${upcoming.length ? dashboardAgenda(upcoming.slice(0, 6), s.now, true) : '<p class="dashboard-empty">Nothing else on the calendar in the next six days.</p>'}</div>
  </section></div>
  ${!s.data.preferences.setup?.complete && !s.sampleMode ? `<div class="panel dashboard-setup-link"><span>Tell Compass what you want from college life.</span>
    ${action("navigate", "Set up preferences", "button secondary", 'data-view="preferences"')}</div>` : ""}
  <div class="dashboard-discover-grid">${suggestions("activities", "Campus activities", recommended.filter(({ item }) => item.date))}
    ${suggestions("updates", "Campus updates", recommended.filter(({ item }) => !item.date))}</div>`;
}
export function visibleCalendarEntries(s: UIState): CalendarEntry[] {
  const type = s.calendarType || "all";
  const accepted = new Set(s.data.planner.activityIds);
  const items = phaseItems(s).filter(item => isAcademic(item) || accepted.has(item.id));
  const pending = new Set(s.data.items.filter(item => item.pendingChange).flatMap(item => item.relatedItemIds || []));
  const academicIds = new Set(items.filter(isAcademic).map(item => item.id));
  return calendarEntries(items, s.data.profile.timezone)
    .filter(entry => type === "all" || entry.type === type || type === "activity" && !academicIds.has(entry.itemId))
    .map(entry => pending.has(entry.itemId) && !entry.blocked ? { ...entry, blocked: "Review the pending change before export." } : entry);
}

function calendarLabel(entry: CalendarEntry): string {
  return `${entry.date} · ${entry.time ? `${prettyTime(entry.time)} ET` : "Date only"}${entry.endTime ? ` – ${entry.endDate && entry.endDate !== entry.date ? `${entry.endDate} ` : ""}${prettyTime(entry.endTime)} ET` : entry.endDate && entry.endDate !== entry.date ? ` – ${entry.endDate}` : ""}`;
}

export function calendarPage(s: UIState, board: string): string {
  const entries = visibleCalendarEntries(s);
  const selected = new Set(s.selectedCalendar);
  const count = entries.filter(entry => selected.has(entry.id) && !entry.blocked).length;
  const types = [["all", "All plans"], ["event", "Events"], ["deadline", "Deadlines"], ["activity", "Campus activities"]];
  return `<div class="module-toolbar calendar-filters">${courseFilter(s)}<label class="compact-label">Type<select id="calendar-type">${types.map(([type, label]) =>
    `<option value="${type}" ${(s.calendarType || "all") === type ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>
    ${board}<details id="calendar-export" class="panel calendar-export"><summary>Export selected notices (.ics)</summary>
    <p class="module-note">Choose dated notices to download for a one-time import into your calendar.</p>
    <div class="calendar-export-actions">${action("calendar-select", "Select all exportable", "button secondary", entries.some(entry => !entry.blocked) ? "" : "disabled")}
    ${action("calendar-preview", `Preview .ics (${count})`, "button primary", count ? "" : "disabled")}</div>
    <div class="calendar-export-list">${entries.map(entry => `<div class="calendar-export-row">
      <label for="export-${esc(entry.id)}"><input type="checkbox" id="export-${esc(entry.id)}" data-calendar-id="${esc(entry.id)}" ${selected.has(entry.id) && !entry.blocked ? "checked" : ""} ${entry.blocked ? 'disabled aria-describedby="block-' + esc(entry.id) + '"' : ""}/>
      <span><b>${esc(entry.title)}</b><small>${esc(calendarLabel(entry))}</small></span></label>
      ${entry.blocked ? `<small id="block-${esc(entry.id)}" class="warning-text">${esc(entry.blocked)}</small>` : ""}</div>`).join("") || '<p class="module-note">No dated notices in this filter. Check All notices for dates that need review.</p>'}</div>
    </details>`;
}
export function activityPage(s: UIState): string {
  const isUpdates = s.view === "updates";
  const q = s.query.trim().toLowerCase();
  const items = phaseItems(s).filter(i => !i.academicType && (isUpdates ? !i.date : Boolean(i.date)) && (!q || `${i.title} ${i.summary} ${i.sourceName}`.toLowerCase().includes(q)));
  return `<p class="page-intro">${isUpdates ? "Campus news and opportunities stay useful without an invented event date." : "Times, locations, prices and conditions come from the source or your corrections. A link opens the official page; it does not register you."}</p><div class="module-cards">${items.map(i => `<div>${tile(i, s)}<div class="activity-facts"><span>Cost: ${esc(i.price || "Not provided")}</span><span>Conditions: ${esc(i.conditions || "Not provided")}</span>${safeUrl(i.registrationUrl) ? `<a class="text-button" href="${esc(safeUrl(i.registrationUrl))}" target="_blank" rel="noopener noreferrer">Go to registration ${icon("external", 14)}</a>` : ""}</div></div>`).join("") || empty("No items in this view yet.")}</div>`;
}
export function noticesPage(s: UIState): string {
  const sources = [...new Set(s.data.rawMessages.map(r => r.sourceName))].sort();
  const q = s.query.trim().toLowerCase();
  const messages = s.data.rawMessages.filter(r => (!s.hideExamples || !r.example) && (!s.sourceFilter || s.sourceFilter === r.sourceName) && (!s.noticeStatus || s.noticeStatus === r.status) && (!q || `${r.originalText} ${r.sourceName}`.toLowerCase().includes(q)) && (!s.courseFilter || r.course === s.courseFilter || r.itemIds.some(id => s.data.items.some(i => i.id === id && i.course === s.courseFilter)) || r.originalText.toLowerCase().includes(s.courseFilter.toLowerCase()))).slice().reverse();
  return `<p class="page-intro">Every saved original, including failed or empty extraction, remains here. Summaries never replace source messages.</p><div class="module-toolbar">${courseFilter(s)}<label class="compact-label">Source<select id="source-filter"><option value="">All sources</option>${sources.map(source => `<option ${s.sourceFilter === source ? "selected" : ""} value="${esc(source)}">${esc(source)}</option>`).join("")}</select></label><label class="compact-label">Processing<select id="notice-status"><option value="">All statuses</option>${["saved", "processing", "needs_review", "ready", "empty", "failed"].map(status => `<option value="${status}" ${s.noticeStatus === status ? "selected" : ""}>${status.replaceAll("_", " ")}</option>`).join("")}</select></label></div><div class="raw-list">${messages.map(r => {
    const importance = evaluateImportance(r); const related = s.data.items.filter(i => r.itemIds.includes(i.id));
    return `<article class="panel raw-card"><div class="notice-badges"><span class="status-pill">${esc(r.status.replaceAll("_", " "))}</span>${r.example ? '<span class="provenance example">EXAMPLE</span>' : ""}${importance.important ? '<span class="warning-badge">Rule-protected</span>' : ""}${r.previousVersionId ? '<span class="soft-badge">Updated version</span>' : ""}${r.attachments.some(a => a.status !== "parsed") ? '<span class="warning-badge">Attachments partial</span>' : ""}</div>${action("raw", `<h2>${esc(r.originalText.split("\n")[0].slice(0, 140))}</h2>`, "card-title", `data-id="${esc(r.id)}"`)}<p class="raw-excerpt">${esc(r.originalText.slice(0, 280))}</p><div class="raw-footer"><span>${esc(r.sourceName)} · ${esc(r.capturedAt.slice(0, 10))} · ${related.length} derived item(s)</span>${action("raw", `Original & history ${icon("arrow", 14)}`, "text-button", `data-id="${esc(r.id)}"`)}</div>${r.error ? `<p class="warning-text">${esc(r.error)}</p>` : ""}</article>`;
  }).join("") || empty("No matching originals. Clear the filters or import a notice.")}</div>`;
}
export function gradeResult(s: UIState): string {
  const r = calculateGrade(s.data.gradeBook);
  const required = r.required === null ? "—" : `${Math.max(0, r.required).toFixed(2)}%`;
  return `<div class="grade-result ${r.state}"><div class="section-eyebrow">DETERMINISTIC WHAT-IF · ${r.state.toUpperCase()}</div><h2>${required}</h2><p>${r.required === null ? "Complete the policy and assumptions to calculate a unique target." : "Required on the selected next assessment under the stated assumptions."}</p><div class="grade-contributions"><span>Actual contribution <b>${r.actualContribution.toFixed(2)}</b></span><span>Assumed contribution <b>${r.assumedContribution.toFixed(2)}</b></span></div>${r.messages.map(m => `<p class="warning-text">${esc(m)}</p>`).join("")}${r.assumptions.length ? `<h3>Explicit assumptions</h3><ul>${r.assumptions.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}<p class="module-note">Formula: (target − actual contribution − assumed contribution) ÷ next assessment weight. This is a scenario, not an official grade prediction.</p></div>`;
}
export function gradesPage(s: UIState): string {
  const b = s.data.gradeBook;
  return `<div class="module-toolbar">${action("import-grades", `${icon("upload", 16)} Import grade CSV`, "button secondary")}${action("navigate", "Back to preferences", "text-button", 'data-view="preferences"')}</div>
  <p class="page-intro">Enter a simple weighted policy and your actual grades. Keep assumptions separate. This calculator does not infer official A/B thresholds.</p><div class="grade-layout"><section class="panel grade-policy"><label class="compact-label">Course / policy name<input id="grade-course" data-grade-field="course" value="${esc(b.course)}" /></label><label class="example-toggle"><input id="grade-example" type="checkbox" ${b.example ? "checked" : ""}/> Illustrative policy · not my actual course</label><div class="module-toolbar"><label class="compact-label">Desired overall grade threshold (%)<input id="grade-target" type="number" min="0" max="100" step="0.01" data-grade-field="targetTotal" value="${b.targetTotal ?? ""}" /></label><label class="compact-label">Solve for<select id="grade-target-id">${b.entries.map(e => `<option value="${esc(e.id)}" ${b.targetId === e.id ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></label></div><div class="grade-table-wrap"><table class="grade-table"><thead><tr><th>Assessment</th><th>Weight %</th><th>Actual %</th><th>Assumed %</th><th></th></tr></thead><tbody>${b.entries.map(e => `<tr><td><input id="grade-name-${esc(e.id)}" aria-label="Assessment name" data-grade-row="${esc(e.id)}" data-grade-field="name" value="${esc(e.name)}" />${b.targetId === e.id ? '<small class="soft-badge">SOLVING THIS</small>' : ""}</td><td><input id="grade-weight-${esc(e.id)}" aria-label="${esc(e.name)} weight" type="number" min="0" max="100" step="0.01" data-grade-row="${esc(e.id)}" data-grade-field="weight" value="${e.weight ?? ""}" /></td><td><input id="grade-actual-${esc(e.id)}" aria-label="${esc(e.name)} actual grade" type="number" min="0" max="100" step="0.01" data-grade-row="${esc(e.id)}" data-grade-field="actual" value="${e.actual ?? ""}" /></td><td><input id="grade-assumed-${esc(e.id)}" aria-label="${esc(e.name)} assumed grade" type="number" min="0" max="100" step="0.01" data-grade-row="${esc(e.id)}" data-grade-field="assumed" ${e.id === b.targetId || e.actual !== null ? "disabled" : ""} value="${b.assumptions[e.id] ?? ""}" /></td><td>${action("grade-remove", icon("x", 14), "icon-button", `data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)}"`)}</td></tr>`).join("")}</tbody></table></div><div class="module-toolbar">${action("grade-add", `${icon("plus", 14)} Add assessment`, "button secondary")}<span class="module-note">Total weight: <b id="grade-weight-total">${b.entries.reduce((n, e) => n + (e.weight || 0), 0).toFixed(2)}%</b></span></div><label class="compact-label">Unsupported rules present?<select id="grade-unsupported"><option value="">No · simple weighted model</option><option value="unsupported" ${b.unsupportedRules.length ? "selected" : ""}>Yes · drop lowest / curve / extra credit / nested weights</option></select></label><p class="module-note">Do not treat a current course average as final points already earned. Complex policies need a different engine and are blocked here.</p></section><section id="grade-result" class="panel">${gradeResult(s)}</section></div>`;
}
export function simulationPanel(s: UIState): string {
  const r = s.simulationResult;
  return `<section class="panel simulation-panel"><div class="section-eyebrow">CONTROLLED FIXTURE · NO LIVE CONNECTION</div><h2>Source reconciliation lab</h2><p>Compare IDs, versions, body availability and attachments. A matching count alone does not prove completeness.</p><div class="module-toolbar"><select id="simulation-scenario" aria-label="Simulation scenario">${SIMULATION_SCENARIOS.map(c => `<option value="${c}" ${s.simulationScenario === c ? "selected" : ""}>${c}</option>`).join("")}</select>${action("simulate-check", "Run simulated check", "button secondary")}${(r?.status === "partial" && s.simulationScenario !== "partial" || r?.status === "failed") ? action("simulate-recover", "Simulate recovery & recheck", "button secondary") : ""}</div>${r ? `<div class="simulation-result"><strong>SIMULATION: ${r.status === "checked" ? "Checked within fixture coverage" : r.status === "partial" ? "Partial / retry needed" : r.status === "failed" ? "Connection failed" : "Unable to verify"}</strong><p>Missing ${r.missing.length} · outdated ${r.outdated.length} · missing body ${r.bodyMissing.length} · missing attachments ${r.attachmentsMissing.length}</p>${r.notes.map(n => `<p>${esc(n)}</p>`).join("")}${r.retry.length ? `<ul>${r.retry.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</div>` : ""}<p class="module-note">School data may be unexposed, unauthorized, or deleted before retrieval. Repeating one restricted API cannot remove a shared blind spot.</p></section>`;
}
export function profilePanel(s: UIState): string {
  return `<details id="preference-course-settings" class="preference-details"><summary><span>${icon("book", 18)} Courses & time</span>${icon("chevron", 16)}</summary><div class="preference-details-body"><label class="preference-field" for="profile-courses">Your courses<input id="profile-courses" maxlength="4000" placeholder="e.g. COURSE 101 / 001, COURSE 202" value="${esc(s.data.profile.courses.map(c => `${c.code}${c.section ? ` / ${c.section}` : ""}`).join(", "))}" /></label><p>Separate courses with commas. Add notices to put their dates on your calendar.</p><div class="preference-timezone"><span>${icon("clock", 16)} Time zone</span><span>Eastern · New York</span></div>${s.data.feedback.length ? `<details id="preference-feedback" class="preference-details preference-feedback"><summary><span>Recommendation history</span>${icon("chevron", 14)}</summary><div class="feedback-list">${s.data.feedback.slice(-10).reverse().map(f => `<div><span>${f.type === "more" ? "More like this" : "Hidden"}: ${esc(s.data.items.find(i => i.id === f.itemId)?.title || "Notice")}</span>${action("undo-feedback", "Undo", "text-button", `data-id="${esc(f.id)}"`)}</div>`).join("")}</div></details>` : ""}</div></details>`;
}
export function itemFields(item: CampusItem): string {
  const field = (key: keyof CampusItem, label: string, type = "text") => `<label>${label}<input id="edit-${esc(item.id)}-${key}" data-edit-item="${esc(item.id)}" data-item-field="${key}" type="${type}" value="${esc(item[key] || "")}" ${type === "text" ? 'maxlength="1000"' : ""} /></label>`;
  return `<div class="item-edit-grid">${field("title", "Title")}${field("course", "Course · optional")}${field("section", "Section · optional")}${field("date", "Event date", "date")}${field("time", "Start time · Eastern", "time")}${field("endDate", "End date · optional", "date")}${field("endTime", "End time · optional", "time")}${field("deadline", "Deadline date", "date")}${field("deadlineTime", "Deadline time · Eastern", "time")}${field("location", "Location · blank if unknown")}${field("scope", "Exam / quiz scope · source fact")}${field("price", "Cost · blank means unknown")}${field("conditions", "Registration conditions")}${field("registrationUrl", "Official registration URL", "url")}<label>Academic type<select data-edit-item="${esc(item.id)}" data-item-field="academicType"><option value="">Not academic / unknown</option>${["quiz", "exam", "homework", "office_hours", "course_notice"].map(t => `<option value="${t}" ${item.academicType === t ? "selected" : ""}>${t.replaceAll("_", " ")}</option>`).join("")}</select></label><label>Event status<select data-edit-item="${esc(item.id)}" data-item-field="eventStatus">${["scheduled", "rescheduled", "cancelled"].map(t => `<option value="${t}" ${(item.eventStatus || "scheduled") === t ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>`;
}
function changeReview(item: CampusItem, s: UIState): string {
  const candidates = s.data.items.filter(current => isCurrentNotice(current) && item.relatedItemIds?.includes(current.id));
  const arrangement = (notice: CampusItem, title: string) => {
    const published = noticePublication(notice, s.data.rawMessages);
    return `<section class="change-arrangement"><h4>${title}</h4><p><strong>${esc(scheduleLabel(notice, s.now))}</strong>
      ${notice.course ? ` · ${esc(notice.course)}` : ""}${notice.section ? ` · Section ${esc(notice.section)}` : ""}</p>
      <p class="module-note">${esc(notice.sourceName)}${published ? ` · Published ${esc(published)}` : ""}</p>
      ${fieldEvidencePanel(notice, s.data.rawMessages, false, item.id)}</section>`;
  };
  const proposal = arrangement(item, "Proposed arrangement");
  const comparisons = candidates.map(current => {
    const blocked = changeBlocked(item, current, s.data.rawMessages);
    const attrs = `data-id="${esc(item.id)}" data-current="${esc(current.id)}"`;
    const currentArrangement = arrangement(current, candidates.length > 1 ? "Possible current arrangement" : "Current arrangement");
    return `<div class="change-candidate">${candidates.length === 1 ? `<div class="change-grid">${currentArrangement}${proposal}</div>` : currentArrangement}
      ${blocked ? `<p class="warning-text">${esc(blocked)}</p>` : ""}
      <div class="change-actions">${action("apply-change", "Confirm change", "button primary", `${attrs}${blocked ? " disabled" : ""}`)}
      ${action("decline-change", "Keep current", "button secondary", attrs)}</div></div>`;
  }).join("");
  return `<section class="conflict-box change-review"><h3>Review schedule change</h3>
    ${candidates.length > 1 ? "<p>Choose which arrangement this notice changes.</p>" : ""}
    ${candidates.length !== 1 ? proposal : ""}${comparisons}<div class="change-actions">
    ${action("defer-change", "Review later", "button secondary", `data-id="${esc(item.id)}"`)}
    ${action("separate-change", "Keep as separate notice", "text-button", `data-id="${esc(item.id)}"`)}</div></section>`;
}

export function itemExtra(item: CampusItem, s: UIState): string {
  const raws = s.data.rawMessages.filter(r => item.rawMessageIds?.includes(r.id));
  const importance = evaluateImportance(rawForItem(item, s.data.rawMessages), item, s.now);
  const history = s.data.items.filter(previous => previous.historicalOf === item.id).sort((a, b) => (b.revision || 0) - (a.revision || 0));
  const historyLink = (id: string, label: string) => action("detail", esc(label), "text-button", `data-id="${esc(id)}"`);
  return `${badges(item)}${item.pendingChange ? changeReview(item, s) : fieldEvidencePanel(item, raws)}
    ${item.historicalOf ? `<div class="conflict-box"><p>${item.historyReason === "declined" ? "Update declined." : "Earlier arrangement."}</p>${historyLink(item.historicalOf, "View current arrangement")}</div>` : ""}
    ${history.length ? `<div class="source-evidence"><h3>Schedule history</h3>${history.map(previous => historyLink(previous.id, `${previous.historyReason === "declined" ? "Declined" : "Earlier"} · ${scheduleLabel(previous, s.now)} · ${previous.sourceName}`)).join("")}</div>` : ""}
    <div class="extra-facts">${item.course ? `<p><b>Course</b> ${esc(item.course)}${item.section ? ` · Section ${esc(item.section)}` : ""}</p>` : ""}<p><b>Cost:</b> ${esc(item.price || "Unknown")} · <b>Conditions:</b> ${esc(item.conditions || "Not provided")}</p>${item.previousSchedule ? `<p><b>Previous arrangement:</b> ${esc(item.previousSchedule)}</p>` : ""}</div>${importance.important ? `<div class="evidence-box"><h3>Why this is protected</h3><ul>${importance.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>${importance.evidence.map(q => `<blockquote>${esc(q)}</blockquote>`).join("")}</div>` : ""}
    ${!item.pendingChange && !item.historicalOf && item.relatedItemIds?.length ? `<div class="conflict-box"><h3>Possible different sessions or conflicting arrangements</h3><p>No version was overwritten. Compare originals, confirm the correct details, and mark superseded tasks handled.</p>${item.relatedItemIds.map(id => action("detail", `Compare: ${esc(s.data.items.find(i => i.id === id)?.title || id)}`, "text-button", `data-id="${esc(id)}"`)).join("")}</div>` : ""}
    <div class="source-evidence"><h3>All source records (${raws.length})</h3>${raws.map(r => action("raw", `${esc(r.sourceName)}${r.sourceVersion ? ` · version ${esc(r.sourceVersion)}` : ""} ${icon("arrow", 13)}`, "text-button", `data-id="${esc(r.id)}"`)).join("")}</div>
    <div class="detail-links">${action("edit", "Correct details", "button secondary", `data-id="${esc(item.id)}"`)}${isCurrentNotice(item) ? action("verify-item", "Confirm reviewed details", "button secondary", `data-id="${esc(item.id)}"`) + action("complete", item.completed ? "Reopen item" : "Mark handled", "button secondary", `data-id="${esc(item.id)}"`) : ""}</div><div class="detail-links">${action("more", "More like this", "text-button", `data-id="${esc(item.id)}"`)}${safeUrl(item.registrationUrl) ? `<a class="button secondary" href="${esc(safeUrl(item.registrationUrl))}" target="_blank" rel="noopener noreferrer">Go to registration ${icon("external", 14)}</a>` : ""}</div>`;
}
function rawDialog(raw: RawMessage, s: UIState, modal: Extract<UIState["modal"], { type: "raw" }>): string {
  const importance = evaluateImportance(raw);
  const aiResult = raw.aiStatus && { used: "AI and local source checks", unconfigured: "Local extraction · AI unconfigured", empty: "Local extraction · AI returned no candidates", failed: "Local extraction · AI could not finish" }[raw.aiStatus];
  const previous: RawMessage[] = []; let id = raw.previousVersionId;
  const seen = new Set([raw.id]);
  while (id && !seen.has(id) && previous.length < 30) { seen.add(id); const r = s.data.rawMessages.find(r => r.id === id); if (!r) break; previous.push(r); id = r.previousVersionId; }
  return `<div class="modal-eyebrow">SAVED ORIGINAL · ${esc(raw.status.replaceAll("_", " "))}</div><h2 id="dialog-title">${esc(raw.sourceName)}</h2><p class="module-note">Captured ${esc(raw.capturedAt)}${raw.sourceMessageId ? ` · Source ID ${esc(raw.sourceMessageId)}` : ""}${raw.sourceVersion ? ` · Version ${esc(raw.sourceVersion)}` : ""}</p>${raw.course || raw.section ? `<p class="module-note">${esc(raw.course)}${raw.section ? ` · Section ${esc(raw.section)}` : ""}</p>` : ""}${raw.publishedLocal || raw.publishedAt || raw.sourceTimezone ? `<p class="module-note">Source publication ${esc(raw.publishedLocal?.replace("T", " ") || raw.publishedAt || "unknown")}${raw.sourceTimezone ? ` · ${esc(raw.sourceTimezone)}` : ""}${raw.publishedAt ? "" : " · needs review"}</p>` : ""}${aiResult ? `<p class="module-note">${esc(aiResult)}</p>` : ""}${raw.error ? `<p class="form-error">${esc(raw.error)}</p>` : ""}${importance.important ? `<div class="evidence-box">${importance.reasons.map(r => `<p>${esc(r)}</p>`).join("")}${importance.evidence.map(q => `<blockquote>${esc(q)}</blockquote>`).join("")}</div>` : ""}<pre class="original-text raw-full">${citedOriginal(raw, modal.evidence)}</pre>${modal.returnId ? action("detail", "Back to notice", "button secondary", `data-id="${esc(modal.returnId)}"`) : ""}
    ${raw.attachments.length ? `<h3>Attachment coverage</h3>${raw.attachments.map(a => `<p class="module-note">${esc(a.name)} · ${esc(a.status)}</p>${a.status === "parsed" ? `<pre class="original-text">${esc(a.text)}</pre>` : ""}`).join("")}` : '<p class="module-note">No attachment content supplied. Only the saved text is covered.</p>'}
    <div class="detail-links">${action("retry-raw", "Extract / retry from original", "button primary", `data-id="${esc(raw.id)}"`)}${action("new-version", "Add an updated version", "button secondary", `data-id="${esc(raw.id)}"`)}</div><div class="detail-links">${action("ack-raw", raw.attention === "acknowledged" ? "Reopen review" : "Acknowledge original", "text-button", `data-id="${esc(raw.id)}"`)}${action("defer-raw", "Defer for an hour", "text-button", `data-id="${esc(raw.id)}"`)}</div>${raw.snoozedUntil ? `<p class="module-note">Deferred until ${esc(raw.snoozedUntil)}. No notification is scheduled; protected items remain visible.</p>` : ""}
    <h3 class="original-heading">Derived items</h3>${raw.itemIds.map(id => action("detail", `${esc(s.data.items.find(i => i.id === id)?.title || id)} ${icon("arrow", 14)}`, "text-button", `data-id="${esc(id)}"`)).join("") || '<p class="module-note">No confirmed derived items. The original remains saved.</p>'}
    ${previous.length ? `<h3 class="original-heading">Earlier versions · retained in full</h3>${previous.map(r => `<details class="version-entry"><summary>${esc(r.sourceName)} · ${esc(r.sourceVersion || r.capturedAt)}</summary><pre class="original-text">${esc(r.originalText)}</pre></details>`).join("")}` : ""}`;
}
export function phaseModal(s: UIState): string | null {
  const m = s.modal;
  if (m?.type === "raw") { const r = s.data.rawMessages.find(r => r.id === m.id); return r ? rawDialog(r, s, m) : '<h2 id="dialog-title">Original not found.</h2>'; }
  if (m?.type === "edit") return `<div class="modal-eyebrow">MANUAL CORRECTION · ORIGINAL PRESERVED</div><h2 id="dialog-title">Check the details.</h2><p class="module-note">Use the original source. Blank means unknown. Correcting fields does not change the saved original or other versions.</p>${itemFields(m.item)}${m.error ? `<p class="form-error">${esc(m.error)}</p>` : ""}<div class="dialog-actions">${action("close-modal", "Cancel", "button secondary")}${action("save-edit", "Save reviewed details", "button primary")}</div>`;
  if (m?.type === "grade-import") {
    if (m.preview) return `<h2 id="dialog-title">Review imported assessments</h2><p class="module-note">Confirm to replace the assessment rows in your local grade calculator.</p>
      <ul class="grade-import-preview">${m.preview.entries.map(entry => `<li><strong>${esc(entry.name)}</strong><span>${entry.weight === null ? "Weight needed" : `${entry.weight}% weight`} · ${entry.actual === null ? "Ungraded" : `${entry.actual}% actual`}</span></li>`).join("")}</ul>
      ${m.error ? `<p class="form-error" role="alert">${esc(m.error)}</p>` : ""}
      <div class="dialog-actions">${action("grade-import-back", "Back", "button secondary")}${action("save-imported-grades", "Use these grades", "button primary")}</div>`;
    return `<h2 id="dialog-title">Import grade CSV</h2><p class="module-note">Use assessment,weight,actual as the header. Leave the actual score blank for ungraded work.</p>
      <form id="grade-csv-form"><label>Open grade CSV<input id="grade-csv-file" type="file" accept=".csv,text/csv"/></label>
      <label>Paste grade CSV<textarea id="grade-csv-text" rows="6" maxlength="${MAX_GRADE_CSV_CHARS}" required placeholder="assessment,weight,actual&#10;Completed work,80,90&#10;Final exam,20,">${esc(m.text)}</textarea></label>
      ${m.error ? `<p class="form-error" role="alert">${esc(m.error)}</p>` : ""}
      <div class="dialog-actions">${action("close-modal", "Cancel", "button secondary")}<button type="submit" class="button primary">Review grades</button></div></form>`;
  }
  if (m?.type === "ics") return `<h2 id="dialog-title">Review calendar export</h2><p class="module-note">This is a one-time file. If an arrangement changes, update your external calendar after downloading the revised event.</p>
    <ul class="calendar-preview-list">${m.entries.map(entry => `<li><strong>${esc(entry.title)}</strong><span>${esc(calendarLabel(entry))}</span>${entry.location ? `<span>${esc(entry.location)}</span>` : ""}${entry.url ? `<a href="${esc(entry.url)}" target="_blank" rel="noopener noreferrer">Source link</a>` : ""}</li>`).join("")}</ul>
    <details class="calendar-file-preview"><summary>View .ics file</summary><pre id="ics-preview" class="original-text raw-full">${esc(m.text)}</pre></details>
    <div class="dialog-actions">${action("close-modal", "Back", "button secondary")}${action("download-ics", `${icon("download", 15)} Download .ics`, "button primary")}</div>`;
  return null;
}
