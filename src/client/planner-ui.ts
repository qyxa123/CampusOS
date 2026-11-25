import type { CampusItem, PersonalEvent } from "../lib/types.ts";
import type { AssistantMessage, UIState } from "./state.ts";
import { addDays, dayKey, daysAway, prettyDay, prettyTime } from "../lib/dates.ts";
import { isAcademic, plannerEntries } from "../lib/planner.ts";
import { isOverdue } from "../lib/importance.ts";
import { isExpired, rankItems } from "../lib/ranking.ts";
import { safeUrl } from "../lib/validation.ts";
import { action, esc } from "./html.ts";
import { icon } from "./icons.ts";
import { isCurrentNotice } from "../lib/notice-changes.ts";
import { courseFilter } from "./phase1.ts";
import { activityConflicts } from "../lib/conflicts.ts";
import { activityFact, preferenceAffinity } from "../lib/preferences.ts";

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const example = (yes: boolean, quiet = false) => yes ? `<span class="${quiet ? "visually-hidden" : "example-label"}">Example</span>` : "";
const dateLabel = (date: string, format: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...format, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export function calendarBoard(s: UIState): string {
  const today = dayKey(s.now); const start = addDays(today, s.calendarOffset || 0); const end = addDays(start, 20);
  const entries = plannerEntries(s.data, start, 21, s.hideExamples).filter(entry => {
    if (s.courseFilter && entry.course !== s.courseFilter) return false;
    const type = s.calendarType || "all";
    const deadline = Boolean(entry.itemId && entry.id.endsWith(":deadline"));
    return type === "all" || (type === "deadline" && deadline) || (type === "event" && !deadline) || (type === "activity" && entry.tone === "activity");
  });
  const month = dateLabel(start, { month: "long" }) + (start.slice(0, 7) !== end.slice(0, 7) ? ` — ${dateLabel(end, { month: "long" })}` : "");
  const selected = s.calendarDay;
  const selectedEntries = entries.filter(e => e.date === selected);
  return `<section class="calendar-panel panel" aria-label="Three week calendar"><div class="calendar-heading"><h2>${month}<span>${dateLabel(end, { year: "numeric" })}</span></h2><div class="calendar-controls">${s.calendarOffset ? action("calendar-today", "Today", "button secondary calendar-today") : ""}${action("calendar-shift", icon("chevron", 17), "icon-button previous", 'data-shift="-7" aria-label="Previous week"')}${action("calendar-shift", icon("chevron", 17), "icon-button", 'data-shift="7" aria-label="Next week"')}${action("new-event", icon("plus", 19), "icon-button add-event", 'aria-label="Add an event"')}</div></div>
    <div class="calendar-scroll"><div class="calendar-grid"><div class="weekdays">${Array.from({ length: 7 }, (_, n) => `<span>${dateLabel(addDays(start, n), { weekday: "short" })}</span>`).join("")}</div><div class="calendar-days">${Array.from({ length: 21 }, (_, n) => {
      const date = addDays(start, n); const day = new Date(`${date}T12:00:00Z`).getUTCDay(); const events = entries.filter(e => e.date === date);
      return action("calendar-day", `<span class="day-top"><span class="day-number ${date === today ? "is-today" : ""}">${Number(date.slice(-2))}</span>${date.endsWith("-01") ? `<span class="month-word">${dateLabel(date, { month: "short" })}</span>` : ""}</span><span class="day-events">${events.slice(0, 3).map(e => `<span class="calendar-event ${e.tone}" title="${esc(e.title)}${e.example ? " · Example" : ""}"><span class="event-time">${e.time ? esc(prettyTime(e.time).replace(" AM", "a").replace(" PM", "p")) : ""}</span><span class="event-title">${esc(e.title)}</span>${example(e.example, true)}</span>`).join("")}${events.length > 3 ? `<span class="more-events">+${events.length - 3}</span>` : ""}</span>`, `calendar-cell ${day === 0 || day === 6 ? "weekend" : ""} ${date === selected ? "selected" : ""}`, `data-date="${date}" aria-label="${esc(dateLabel(date, { weekday: "long", month: "long", day: "numeric" }))}, ${events.length} plans" aria-pressed="${date === selected}"`);
    }).join("")}</div></div></div>
    ${selected ? `<div class="day-agenda"><div class="day-agenda-heading"><h3>${esc(prettyDay(selected, s.now))}</h3>${action("new-event", `${icon("plus", 14)} Add event`, "text-button", `data-date="${selected}"`)}${action("close-day", icon("x", 15), "icon-button", 'aria-label="Close day details"')}</div>${selectedEntries.length ? selectedEntries.map(e => action(e.itemId ? "detail" : "edit-personal", `<span class="agenda-dot ${e.tone}"></span><span class="agenda-time">${e.time ? esc(prettyTime(e.time)) : "Time not set"}</span><span class="agenda-title">${esc(e.title)} ${example(e.example)}${e.location ? `<small>${esc(e.location)}</small>` : ""}</span>${icon("chevron", 15)}`, "day-agenda-row", `data-id="${esc(e.itemId || e.eventId)}"`)).join("") : '<p class="quiet-day">No plans for this day.</p>'}</div>` : ""}
    </section>`;
}

export function academicItems(s: UIState): CampusItem[] {
  const today = dayKey(s.now);
  return s.data.items.filter(i => isCurrentNotice(i) && isAcademic(i) && !i.completed && (!s.hideExamples || i.mode !== "example") && (!s.courseFilter || i.course === s.courseFilter))
    .filter(i => !i.date && !i.deadline || (i.deadline || i.date || "") >= today || i.eventStatus === "cancelled" || isOverdue(i, s.now))
    .sort((a, b) => (a.deadline || a.date || "9999").localeCompare(b.deadline || b.date || "9999"));
}
export function coursework(s: UIState, full = false): string {
  const all = academicItems(s); const filter = full ? s.taskFilter || "all" : "all";
  const exams = all.filter(i => i.eventStatus !== "cancelled" && (i.academicType === "exam" || i.academicType === "quiz"));
  const nextExam = exams.find(i => i.academicType === "exam" && (i.date || i.deadline || "") >= dayKey(s.now)) || exams.find(i => (i.date || i.deadline || "") >= dayKey(s.now));
  const items = all.filter(i => filter === "all" || (filter === "exam" ? ["exam", "quiz"].includes(i.academicType || "") : i.academicType === "homework"));
  return `<section class="coursework-section" aria-labelledby="coursework-title"><div class="section-heading"><h2 id="coursework-title">Coursework</h2>${!full ? action("navigate", `View all ${icon("chevron", 14)}`, "text-button section-link", 'data-view="academics"') : ""}</div>
    <div class="panel coursework-panel">${nextExam ? `<div class="exam-reminder">${icon("bell", 17)}<div>${action("detail", esc(nextExam.title), "exam-title", `data-id="${esc(nextExam.id)}" aria-label="View upcoming exam"`)}${example(nextExam.mode === "example", true)}</div><span class="exam-countdown">${daysAway((nextExam.date || nextExam.deadline)!, s.now) === 0 ? "Today" : `In ${daysAway((nextExam.date || nextExam.deadline)!, s.now)} days`}</span></div>` : ""}
    ${full ? `<div class="task-toolbar">${courseFilter(s)}<div class="task-tabs" role="group" aria-label="Filter coursework">${([["all", "All tasks"], ["homework", "Assignments"], ["exam", "Exams & quizzes"]] as const).map(([key, label]) => action("task-filter", label, `task-tab ${filter === key ? "active" : ""}`, `data-filter="${key}" aria-pressed="${filter === key}"`)).join("")}</div></div>` : ""}
    <div class="task-list">${items.slice(0, full ? 100 : 4).map(i => {
      const overdue = isOverdue(i, s.now);
      const date = i.deadline || i.date; const time = i.deadline ? i.deadlineTime : i.time;
      return `<article class="task-row ${overdue ? "overdue" : ""}" title="${i.mode === "example" ? "Example coursework" : "Coursework"}">${action("complete", icon("check", 13), "task-check", `data-id="${esc(i.id)}" aria-label="Mark ${esc(i.title)} complete"`)}<div class="task-description">${i.course ? `<span class="task-course">${esc(i.course)}${i.section ? ` · Section ${esc(i.section)}` : ""}</span>` : ""}${action("detail", esc(i.title), "task-title", `data-id="${esc(i.id)}"`)}${example(i.mode === "example", true)}</div><div class="task-date ${overdue ? "overdue" : ""}"><strong>${i.eventStatus === "cancelled" ? "Cancelled" : overdue ? "Overdue" : date ? esc(prettyDay(date, s.now)) : "Date needs review"}</strong>${time ? `<span>${esc(prettyTime(time))}</span>` : ""}</div></article>`;
    }).join("") || '<div class="module-empty">No pending coursework.</div>'}</div></div></section>`;
}

// Keep reviewed activities in the overview, so adding one never shifts the grid.
export function activityInventory(s: UIState): CampusItem[] {
  return rankItems(s.data.items.filter(i => isCurrentNotice(i) && !isAcademic(i) && i.date && !i.completed && i.eventStatus !== "cancelled" && !isExpired(i, s.now) && !s.data.planner.skippedIds.includes(i.id) && !s.data.dismissed.includes(i.id) && (!s.hideExamples || i.mode !== "example")), s.data.preferences, s.now).map(r => r.item);
}
export function activityQueue(s: UIState): CampusItem[] {
  return activityInventory(s).filter(i => !s.data.planner.activityIds.includes(i.id));
}
export function focusedActivity(s: UIState): CampusItem | undefined {
  return activityInventory(s).find(i => i.id === s.activityId) || activityQueue(s)[0] || activityInventory(s)[0];
}
export function activityPhoto(i: CampusItem): string {
  // Illustrations only belong to the built-in fictional fixtures. Imported notices
  // get a neutral cover rather than a fabricated photograph of their event.
  const tiles: Record<string, number> = { "demo-build": 0, "demo-workshop": 0, "demo-outside": 1, "demo-arts": 2, "demo-research": 3, "demo-career": 3, "demo-court": 4, "sample-lecture": 3, "sample-climb": 4 };
  const tile = i.mode === "example" ? tiles[i.id] : undefined;
  return tile !== undefined ? `<span class="activity-photo photo-tile-${tile}" role="img" aria-label="Illustrative example photo"></span>` : `<span class="activity-photo photo-placeholder" aria-hidden="true">${icon(i.category === "learning" ? "cap" : "people", 64)}</span>`;
}
function clubTone(i: CampusItem): string {
  const source = i.sourceName.toLowerCase();
  if (/ai club|innovation|engineering/.test(source)) return "club-red";
  if (/arts|photo/.test(source)) return "club-amber";
  if (/outdoor|community|recreation/.test(source)) return "club-green";
  const hash = Array.from(i.sourceName).reduce((n, c) => n + c.charCodeAt(0), 0);
  return ["club-violet", "club-blue", "club-teal"][hash % 3];
}
function activityCard(s: UIState, i: CampusItem, compact: boolean): string {
  const added = s.data.planner.activityIds.includes(i.id);
  const source = i.sourceName.replace(/ · example$/, "");
  const duration = i.time ? `${prettyTime(i.time)}${i.endTime ? `–${prettyTime(i.endTime)}` : ""}` : "Time not provided";
  const controls = added ? `<span class="activity-added">${icon("check", 16)} Added to calendar</span>` : `${action("skip-activity", "Not now", "button secondary", `data-id="${esc(i.id)}"`)}${action("add-activity", `${icon("plus", 16)}<span>Add${compact ? "" : " to calendar"}</span>`, "button primary", `data-id="${esc(i.id)}" aria-label="Add ${esc(i.title)} to calendar"`)}`;
  const cover = `${activityPhoto(i)}<span class="club-badge ${clubTone(i)}">${esc(source)}</span>${i.mode === "example" ? '<span class="photo-example">Example</span>' : ""}${added ? `<span class="cover-added" aria-label="Added">${icon("check", 16)}</span>` : ""}`;
  return `<article class="activity-card ${added ? "is-added" : ""}" data-activity-id="${esc(i.id)}" title="${i.mode === "example" ? "Example activity · illustrative photo" : "Activity"}">${compact ? action("activity-focus", cover, "activity-cover", `data-id="${esc(i.id)}" aria-label="Expand ${esc(i.title)}"`) : `<div class="activity-cover">${cover}</div>`}<div class="activity-content"><div class="activity-title-row">${action(compact ? "activity-focus" : "detail", `<h3>${esc(i.title)}</h3>`, "activity-title", `data-id="${esc(i.id)}"`)}${action("detail", `Original ${icon("external", 13)}`, "text-button activity-original", `data-id="${esc(i.id)}" aria-label="Read original notice for ${esc(i.title)}"`)}</div><p class="activity-summary">${esc(i.summary)}</p><div class="activity-metadata">${icon("calendar", 15)}<span>${esc(dateLabel(i.date!, { weekday: "short", month: "short", day: "numeric" }))} · ${esc(duration)}</span></div>${!compact && i.location ? `<div class="activity-location">${icon("pin", 15)}${esc(i.location)}</div>` : ""}<div class="activity-card-footer"><div class="activity-actions">${controls}</div></div></div></article>`;
}
export function activityDeck(s: UIState): string {
  const items = activityInventory(s); const focused = focusedActivity(s); const grid = s.data.planner.activityMode === "grid";
  const index = focused ? items.findIndex(i => i.id === focused.id) : -1;
  return `<section class="activities-section activity-${grid ? "grid" : "focus"}" aria-label="Activities"><div class="activity-toolbar"><div class="activity-pagination">${!grid && focused ? `${action("activity-step", icon("chevron", 18), "icon-button previous", `data-step="-1" aria-label="Previous activity" ${index === 0 ? "disabled" : ""}`)}<span class="activity-page-count" aria-live="polite">${index + 1}<span> / ${items.length}</span></span>${action("activity-step", icon("chevron", 18), "icon-button", `data-step="1" aria-label="Next activity" ${index === items.length - 1 ? "disabled" : ""}`)}` : `<span class="activity-grid-count">${items.length} activities</span>`}</div><div class="activity-view-controls">${s.data.planner.skippedIds.length ? action("reset-skipped", "Show skipped", "text-button") : ""}${action("navigate", icon("sliders", 19), "icon-button activity-preferences", 'data-view="preferences" aria-label="Activity preferences" title="Preferences"')}<div class="activity-mode-switch" role="group" aria-label="Activity view">${action("activity-mode", `${icon("focus", 17)}<span>Focus</span>`, `mode-button ${!grid ? "active" : ""}`, `data-mode="focus" aria-pressed="${!grid}" aria-label="Show one activity per page"`)}${action("activity-mode", `${icon("grid", 17)}<span>Grid</span>`, `mode-button ${grid ? "active" : ""}`, `data-mode="grid" aria-pressed="${grid}" aria-label="Minimize to six-card overview"`)}</div></div></div>${items.length ? grid ? `<div class="activity-grid-list">${items.map(i => activityCard(s, i, true)).join("")}</div>` : `<div class="activity-focus-stage">${activityCard(s, focused!, false)}</div>` : `<div class="panel activity-empty"><p>No upcoming activities.</p>${action("import", "Import an activity", "button primary")}</div>`}</section>`;
}

const repeatLabel = (e: PersonalEvent) => e.repeat === "weekly" ? `Every ${e.weekdays.map(d => dayNames[d]).join(" & ")}` : e.date;
function assistantMessage(message: AssistantMessage): string {
  const advice = message.advice;
  const mode = advice?.mode === "ai" ? "AI advice" : advice?.mode === "fallback" ? "AI unavailable · local schedule check" : "Local schedule check";
  const sources = advice?.sources.length ? `<ul class="assistant-sources" aria-label="Schedule used for this advice">${
    advice.sources.map(({ fact, itemId }) => `<li>${action("assistant-source",
      `<span>${esc(fact.title)}</span><small>${fact.deadline ? "Due " : ""}${esc(fact.date)} ${esc(prettyTime(fact.time))}${fact.needsReview ? " · Check details" : ""}${fact.example ? " · Example" : ""}</small>`,
      "assistant-source", `data-date="${esc(fact.date)}" data-id="${esc(itemId)}"`)}</li>`).join("")
  }</ul>` : "";
  return `<div class="chat-message ${message.role}">${advice ? `<div class="assistant-answer-mode">${mode}</div>` : ""}<div class="chat-message-text">${esc(message.text)}</div>${sources}</div>`;
}

function assistantPlans(drafts: PersonalEvent[]): string {
  return `<div class="assistant-plan"><div class="plan-heading">Review plan</div>${drafts.map((e, n) => `<div class="plan-draft">
    <label>Activity<input data-draft-index="${n}" data-draft-field="title" value="${esc(e.title)}" maxlength="160" aria-label="Plan ${n + 1} title"/></label>
    <span>${icon("repeat", 13)} ${esc(repeatLabel(e))}</span>
    <div class="plan-draft-fields"><label>Starts<input data-draft-index="${n}" data-draft-field="date" type="date" value="${esc(e.date)}" aria-label="Plan ${n + 1} date"/></label>
    <label>Time · Eastern<input data-draft-index="${n}" data-draft-field="time" type="time" value="${esc(e.time)}" aria-label="Plan ${n + 1} time"/></label></div>
    ${!e.time ? "<small>Time not provided. Add a time or keep it date-only.</small>" : ""}</div>`).join("")}
    <div class="plan-actions">${action("assistant-discard", "Discard", "text-button")}${action("assistant-confirm", "Add to calendar", "button primary")}</div></div>`;
}

export function assistant(s: UIState): string {
  const listening = s.voiceTarget === "assistant" && s.listening;
  const launcher = action("assistant-toggle", icon(s.assistantOpen ? "x" : "sparkle", 23), "assistant-launcher",
    `aria-label="${s.assistantOpen ? "Minimize" : "Open"} planning assistant" title="Compass · ⌘ J" aria-expanded="${Boolean(s.assistantOpen)}"`);
  if (!s.assistantOpen) return `<div class="assistant-shell">${launcher}</div>`;
  const greeting = `<p class="assistant-greeting">Ask about your schedule or add a plan.</p><div class="assistant-suggestions">
    ${action("assistant-suggest", "Should I go out Saturday night?", "suggestion", 'data-prompt="Should I go to a party this Saturday night?"')}
    ${action("assistant-suggest", "Add a weekly plan", "suggestion", 'data-prompt="每周三晚上7点读书会"')}
    ${s.sampleMode ? "" : '<a class="assistant-example-link" href="?simulation=weekend#calendar">Try the weekend example</a>'}
  </div>`;
  const modeControl = s.aiConfigured
    ? `<label class="assistant-ai-option"><input id="assistant-use-ai" type="checkbox" ${s.assistantUseAI ? "checked" : ""} ${s.assistantBusy ? "disabled" : ""}/>
      <span>Use AI <small>Review the redacted question and schedule details before sending to ${esc(s.aiProvider || "the configured model")}.</small></span></label>`
    : '<p class="assistant-disclosure">Schedule checks use saved plans and coursework on this device.</p>';
  return `<div class="assistant-shell is-open"><section class="assistant-panel" role="region" aria-label="Compass planning assistant">
    <header class="assistant-header"><div><h2>Compass</h2></div>${action("assistant-toggle", icon("x", 18), "icon-button", 'aria-label="Close assistant"')}</header>
    <div class="assistant-body" aria-live="polite" aria-busy="${Boolean(s.assistantBusy)}">
      ${s.assistantMessages?.length ? `<div class="assistant-messages">${s.assistantMessages.slice(-6).map(assistantMessage).join("")}</div>` : greeting}
      ${s.assistantDrafts?.length ? assistantPlans(s.assistantDrafts) : ""}
      ${s.assistantBusy ? '<p class="assistant-thinking">Checking your schedule…</p>' : ""}
    </div>
    <form id="assistant-form"><label class="visually-hidden" for="assistant-input">Ask about your schedule or add a plan</label>
      <textarea id="assistant-input" placeholder="Ask Compass…" rows="2" maxlength="2000">${esc(s.assistantText || "")}</textarea>
      <div class="assistant-composer-tools">
        ${action("assistant-voice", icon(listening ? "x" : "mic", 18), `icon-button voice-button ${listening ? "listening" : ""}`,
          `aria-label="${listening ? "Stop voice input" : s.voiceSupported ? "Start browser voice input" : "Voice input unavailable in this browser"}" ${s.voiceSupported ? "" : "disabled"}`)}
        <select id="voice-language" aria-label="Voice input language"><option value="zh-CN" ${s.voiceLang !== "en-US" ? "selected" : ""}>中文</option>
        <option value="en-US" ${s.voiceLang === "en-US" ? "selected" : ""}>EN</option></select>
        <span class="voice-status">${listening ? "Voice may be processed online by your browser." : ""}</span>
        <button class="assistant-send" type="submit" aria-label="Send to Compass" ${s.assistantBusy ? "disabled" : ""}>${icon("send", 17)}</button>
      </div>
    </form>${modeControl}
  </section>${launcher}</div>`;
}

export function plannerModal(s: UIState): string | null {
  const m = s.modal;
  if (m?.type === "activity-preview") {
    const item = s.data.items.find(candidate => candidate.id === m.id);
    if (!item?.date) return '<h2 id="dialog-title">Activity unavailable</h2>';
    const day = dateLabel(item.date, { weekday: "long", month: "long", day: "numeric" });
    const end = item.endDate && item.endDate !== item.date ? dateLabel(item.endDate, { month: "short", day: "numeric" }) + " " : "";
    const clock = item.time ? `${prettyTime(item.time)}${item.endTime ? ` – ${end}${prettyTime(item.endTime)}` : ""} ET`
      : item.fieldEvidence?.some(evidence => evidence.field === "time" && evidence.value === null) ? "Time needs review" : "Time not provided";
    return `<p class="setup-step">Review before adding</p><h2 id="dialog-title">${esc(item.title)}</h2>
      <p class="detail-summary">${esc(item.summary)} ${example(item.mode === "example")}</p>
      <dl class="activity-preview-details">
        <div><dt>When</dt><dd>${esc(day)} · ${esc(clock)}</dd></div>
        <div><dt>Where</dt><dd>${esc(item.location || "Location not provided")}</dd></div>
        <div><dt>Source</dt><dd>${esc(item.sourceName)}</dd></div>
        ${item.price ? `<div><dt>Cost</dt><dd>${esc(item.price)}</dd></div>` : ""}
        ${item.conditions ? `<div><dt>Requirements</dt><dd>${esc(item.conditions)}</dd></div>` : ""}
      </dl>
      ${safeUrl(item.registrationUrl) ? '<p class="module-note">The original includes a separate registration link.</p>' : ""}
      <details class="activity-preview-original"><summary>Original notice</summary><pre class="original-text">${esc(item.originalText)}</pre></details>
      <div class="dialog-actions">${action("skip-activity", "Not now", "button secondary", `data-id="${esc(item.id)}"`)}
      ${action("confirm-add-activity", "Add", "button primary", `data-id="${esc(item.id)}"`)}</div>`;
  }
  if (m?.type === "schedule-conflict") {
    const i = s.data.items.find(i => i.id === m.id); if (!i?.date) return null;
    const conflicts = activityConflicts(s.data, i); const replaceable = conflicts.length > 0 && conflicts.every(c => c.replaceable);
    const possible = conflicts.some(c => c.possible);
    const incomingScore = preferenceAffinity(activityFact(i), s.data.preferences);
    const currentScore = conflicts.length ? Math.max(...conflicts.map(c => preferenceAffinity(c, s.data.preferences))) : 0;
    const timing = (date: string, time: string | null, endTime: string | null | undefined, endDate?: string | null) => `${dateLabel(date, { weekday: "short", month: "short", day: "numeric" })} · ${prettyTime(time)}${endTime ? endDate && endDate !== date ? ` — ${dateLabel(endDate, { month: "short", day: "numeric" })} ${prettyTime(endTime)}` : `–${prettyTime(endTime)}` : " · End time unknown"}`;
    const badge = '<span class="conflict-fit">Fits your choices</span>';
    return `<div class="conflict-heading-icon">${icon("calendar", 23)}</div><h2 id="dialog-title">${possible ? "These may overlap." : "These overlap."}</h2><p class="conflict-intro">Which would you rather make time for?</p><div class="conflict-options"><section class="conflict-plan current-plan"><div class="conflict-plan-label">On your calendar ${replaceable && currentScore - incomingScore >= 6 ? badge : ""}</div>${conflicts.slice(0, 5).map(c => `<div class="conflict-current-row"><h3>${esc(c.title)} ${example(c.example)}</h3><p>${esc(timing(c.date, c.time, c.endTime, c.endDate))}</p></div>`).join("")}${conflicts.length > 5 ? `<p>+${conflicts.length - 5} more overlapping plans</p>` : ""}</section><section class="conflict-plan new-plan"><div class="conflict-plan-label">You’re considering ${replaceable && incomingScore - currentScore >= 6 ? badge : ""}</div><h3>${esc(i.title)} ${example(i.mode === "example")}</h3><p>${esc(timing(i.date, i.time, i.endTime, i.endDate))}</p></section></div><p class="conflict-effect">${replaceable ? "Switching replaces the overlapping activities in your calendar. Their original notices stay saved." : "Your existing classes and personal plans stay on the calendar. Adding anyway keeps both."}${possible ? " An end time is missing; check the original schedule." : ""}</p><label class="conflict-remember"><input id="remember-conflict" type="checkbox" ${m.remember ? "checked" : ""}/> Use my preference for future suggestions</label><div class="conflict-actions">${action("conflict-keep", "Keep current plan", "button secondary", `data-id="${esc(i.id)}"`)}${action("conflict-choose", replaceable ? "Switch to this activity" : "Add anyway", "button primary", `data-id="${esc(i.id)}"`)}</div><div class="conflict-secondary-actions">${action("show-conflict-day", "View calendar", "text-button", `data-id="${esc(i.id)}"`)}${replaceable ? action("conflict-both", "Keep both", "text-button", `data-id="${esc(i.id)}"`) : ""}</div>`;
  }
  if (m?.type === "rsvp") {
    const i = s.data.items.find(i => i.id === m.id); if (!i) return null;
    const url = safeUrl(i.registrationUrl);
    return `<div class="success-orb">${icon("check", 27)}</div><div class="modal-eyebrow">A LITTLE SOMETHING TO LOOK FORWARD TO</div><h2 id="dialog-title">You’re on the calendar.</h2><p class="detail-summary">${esc(i.title)} ${example(i.mode === "example")}</p><div class="rsvp-summary">${icon("calendar", 18)}${esc(prettyDay(i.date, s.now))}${i.time ? ` · ${esc(prettyTime(i.time))} ET` : " · Time not provided"}</div>${url ? `<div class="rsvp-callout"><h3>One more thing: RSVP.</h3><p>Adding a plan doesn’t reserve your spot. Open the original registration page to finish signing up.${i.mode === "example" ? " This is an example link, not a real reservation." : ""}</p><a class="button primary rsvp-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open RSVP page ${icon("external", 16)}</a></div>` : '<p class="module-note">No RSVP link was provided. Check the original notice for any registration requirements.</p>'}<div class="dialog-actions">${action("close-modal", "Keep exploring", "button secondary")}${action("show-added-day", `View on calendar ${icon("arrow", 15)}`, "button primary", `data-date="${esc(i.date)}"`)}</div>`;
  }
  if (m?.type !== "personal") return null;
  const e = m.event; const existing = s.data.planner.events.some(p => p.id === e.id);
  return `<div class="modal-eyebrow">MAKE A LITTLE ROOM</div><h2 id="dialog-title">${existing ? "Your plan, your way." : "Something to look forward to."}</h2>${example(e.example)}<form id="personal-form"><label>Event name<input id="personal-title" name="title" value="${esc(e.title)}" maxlength="160" required placeholder="A class, a club, a little time for you…" /></label><div class="form-row"><label>Starts on<input name="date" type="date" value="${e.date}" required /></label><label>Type<select name="category"><option value="personal" ${e.category === "personal" ? "selected" : ""}>Life & personal</option><option value="course" ${e.category === "course" ? "selected" : ""}>Class / course</option></select></label></div><div class="form-row"><label>Start time · Eastern<input name="time" type="time" value="${e.time || ""}" /></label><label>End time · optional<input name="endTime" type="time" value="${e.endTime || ""}" /></label></div><label>Location · optional<input name="location" value="${esc(e.location || "")}" maxlength="200" placeholder="Leave blank if you don’t know yet" /></label><label>Repeat<select id="personal-repeat" name="repeat"><option value="none" ${e.repeat === "none" ? "selected" : ""}>Does not repeat</option><option value="weekly" ${e.repeat === "weekly" ? "selected" : ""}>Every week</option></select></label><fieldset class="repeat-days" ${e.repeat === "weekly" ? "" : "hidden"}><legend>On these days</legend>${dayNames.map((day, n) => `<label><input type="checkbox" name="weekday" value="${n}" ${e.weekdays.includes(n) ? "checked" : ""}/><span>${day.slice(0, 2)}</span></label>`).join("")}<label class="until-label">Until · optional<input type="date" name="until" value="${e.until || ""}" /></label></fieldset>${m.error ? `<p class="form-error" role="alert">${esc(m.error)}</p>` : ""}<div class="dialog-actions">${existing ? action("remove-personal", "Remove plan", "text-button danger", `data-id="${esc(e.id)}"`) : action("close-modal", "Cancel", "button secondary")}<button class="button primary" type="submit">${existing ? "Save changes" : "Add to calendar"} ${icon("check", 15)}</button></div></form>`;
}
