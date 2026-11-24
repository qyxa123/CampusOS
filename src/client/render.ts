import type { CampusItem, Filter, RankedItem, View } from "../lib/types.ts";
import { INTERESTS } from "../lib/types.ts";
import { addDays, dayKey, prettyDay, prettyTime } from "../lib/dates.ts";
import { isExpired, rankItems } from "../lib/ranking.ts";
import { isCalendarText, MAX_CALENDAR_CHARS, safeUrl } from "../lib/validation.ts";
import type { ImportModal, UIState } from "./state.ts";
import { icon } from "./icons.ts";
import { esc as escapeHTML, action } from "./html.ts";
import { activityPage, noticesPage, gradesPage, profilePanel, itemFields, itemExtra, phaseModal, dashboard, calendarPage, simulationPanel } from "./phase1.ts";
import { assistant, calendarBoard, coursework, activityDeck, plannerModal } from "./planner-ui.ts";
import { preferenceQuiz } from "./preference-quiz.ts";
import { isCurrentNotice } from "../lib/notice-changes.ts";
import { fieldEvidencePanel } from "./field-evidence.ts";
export function esc(value: unknown): string { return escapeHTML(value); }

const sourceIcon = (i: CampusItem) => i.sourceKind === "email" ? "mail" : i.sourceKind === "groupme" ? "people" : "globe";
const sourceName = (i: CampusItem) => i.sourceName.replace(/ · example$/, "");
const viewNames: Record<View, string> = { today: "Dashboard", calendar: "Calendar", academics: "Coursework", activities: "Activity", updates: "Campus updates", notices: "Notices", grades: "Grade calculator", discover: "Discover", saved: "Saved", sources: "Sources", preferences: "Preferences" };

export function visibleItems(s: UIState): RankedItem[] {
  const eligible = s.data.items.filter(i => isCurrentNotice(i) && !s.data.dismissed.includes(i.id) && (!s.hideExamples || i.mode !== "example"));
  const ranked = s.view === "saved" ? eligible.filter(i => s.data.saved.includes(i.id)).map(item => ({ item, score: 0, reason: isExpired(item, s.now) ? "Past item · saved for reference" : "Saved to your collection", urgent: false })) : rankItems(eligible, s.data.preferences, s.now, s.data.feedback);
  const q = s.query.trim().toLocaleLowerCase();
  return ranked.filter(({ item: i }) => (s.filter === "all" || (s.filter === "deadline" ? Boolean(i.deadline) : i.category === s.filter)) && (!q || [i.title, i.summary, i.sourceName, i.location || "", ...i.interests].join(" ").toLocaleLowerCase().includes(q)));
}

function balance(s: UIState): string {
  const learning = s.data.preferences.learning;
  const interestIcons: Record<string, string> = { Engineering: "tools", "AI & tech": "sparkle", Research: "research", Career: "briefcase", Sports: "sports", Arts: "palette", Community: "people" };
  return `<section class="panel preference-panel" aria-label="Recommendation preferences">
    <section class="preference-section" aria-labelledby="interests-title"><h2 id="interests-title">Your interests</h2><p>Choose what you’d like to see more of.</p><div class="preference-interests" role="group" aria-label="Interests">${INTERESTS.map((i, n) => {
      const selected = s.data.preferences.interests.includes(i);
      return action("interest", `${icon(interestIcons[i], 17)}<span>${esc(i)}</span><span class="interest-selection">${icon(selected ? "check" : "plus", 13)}</span>`, `preference-interest ${selected ? "selected" : ""}`, `id="preference-interest-${n}" data-value="${esc(i)}" aria-pressed="${selected}"`);
    }).join("")}</div></section>
    <section class="preference-section preference-mix" aria-labelledby="mix-title"><h2 id="mix-title">Learning & life</h2><p>Adjust the mix of your recommendations.</p><div class="preference-mix-labels"><span>${icon("leaf", 17)} Life <b id="life-value">${100 - learning}%</b></span><span>${icon("cap", 18)} Learning <b id="learning-value">${learning}%</b></span></div><label class="visually-hidden" for="balance-slider">Learning balance</label><input id="balance-slider" class="preference-slider" type="range" min="0" max="100" step="5" value="${learning}" aria-valuetext="${learning}% learning, ${100 - learning}% life" style="--balance:${learning}%" /><p class="preference-protection">${icon("info", 14)} Upcoming deadlines stay visible at every balance.</p></section>
    <section class="preference-section preference-view" aria-labelledby="activity-view-title"><div><h2 id="activity-view-title">Activity view</h2><p>How you prefer to browse.</p></div><div class="preference-view-choices" role="group" aria-label="Preferred activity view">${([['focus', 'focus', 'One at a time'], ['grid', 'grid', 'Six cards']] as const).map(([mode, glyph, label]) => action("activity-mode", `${icon(glyph, 18)}<span>${label}</span>`, `preference-view-choice mode-button ${s.data.planner.activityMode === mode || mode === "focus" && !s.data.planner.activityMode ? "active" : ""}`, `data-mode="${mode}" aria-pressed="${s.data.planner.activityMode === mode || mode === "focus" && !s.data.planner.activityMode}"`)).join("")}</div></section>
  </section>`;
}
function sidebar(s: UIState): string {
  const primary: [View, string, string][] = [["today", "home", "Dashboard"], ["calendar", "calendar", "Calendar"], ["academics", "book", "Coursework"], ["activities", "people", "Activity"]];
  const secondary: [View, string, string][] = [["notices", "file", "All notices"], ["updates", "globe", "Campus updates"], ["saved", "bookmark", "Saved"], ["sources", "layers", "Sources"], ["grades", "cap", "Grade what-if"], ["discover", "compass", "Discover"]];
  const links = (items: [View, string, string][]) => items.map(([v, i, label]) => action("navigate", `${icon(i, 19)}<span class="nav-text">${label}</span>`, `nav-link ${s.view === v ? "active" : ""}`, `data-view="${v}" aria-label="${label}" title="${label}" ${s.view === v ? 'aria-current="page"' : ""}`)).join("");
  return `${s.mobileNav ? action("mobile-menu", "", "sidebar-backdrop", 'aria-label="Close navigation overlay"') : ""}<aside class="sidebar ${s.mobileNav ? "is-open" : ""}"><div class="brand-row"><a class="brand" href="#today" aria-label="Campus Compass home"><span class="brand-mark">${icon("compass", 26)}</span><span class="brand-text">campus<br><strong>compass<span>.</span></strong></span></a>${action("sidebar-toggle", icon("panel", 17), "icon-button sidebar-toggle", `aria-label="${s.data.planner?.collapsed ? "Expand" : "Collapse"} sidebar" aria-expanded="${!s.data.planner?.collapsed}"`)}${action("mobile-menu", icon("x", 18), "icon-button mobile-nav-close", 'aria-label="Close navigation"')}</div>
    <nav class="primary-nav" aria-label="Main navigation">${links(primary)}</nav>
    <div class="sidebar-tools">${links([["preferences", "sliders", "Preferences"]])}<details class="workspace-menu"><summary aria-label="More options" title="More options">${icon("more", 19)}<span class="nav-text">More</span>${icon("chevron", 13)}</summary><div class="workspace-menu-panel"><nav aria-label="More navigation">${links(secondary)}</nav><label class="menu-option"><input id="hide-examples" type="checkbox" ${s.hideExamples ? "checked" : ""}/> Hide examples</label></div></details></div></aside>`;
}
function hero(): string {
  return `<section class="hero"><div class="hero-copy"><span class="hero-kicker"><span></span> A LITTLE CLARITY, EVERY DAY</span><h2>Make room for<br>what matters.</h2><p>The campus is full of possibilities.<br>Find the ones that fit you.</p><span class="hero-footer">Less scrolling. More showing up. ${icon("arrow", 17)}</span></div><div class="hero-art" aria-hidden="true"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div><div class="art-center">${icon("compass", 59)}</div><span class="art-pill pill-learn">${icon("cap", 16)} A new idea</span><span class="art-pill pill-life">${icon("leaf", 15)} A little reset</span><span class="art-spark spark-one">✦</span><span class="art-spark spark-two">✧</span></div></section>`;
}
function card(r: RankedItem, s: UIState): string {
  const { item: i, urgent } = r;
  const saved = s.data.saved.includes(i.id);
  const date = i.deadline || i.date;
  const time = i.deadline ? i.deadlineTime : i.time;
  return `<article class="item-card ${i.category} ${urgent ? "urgent-card" : ""}">
    <div class="card-top"><span class="category-tag ${urgent ? "deadline-tag" : i.category}">${icon(urgent ? "flag" : i.category === "learning" ? "cap" : "leaf", 14)}${urgent ? "COMING DUE" : i.category === "learning" ? "LEARNING" : "LIFE"}</span>${action("save", icon("bookmark", 19), `icon-button save-button ${saved ? "is-saved" : ""}`, `data-id="${esc(i.id)}" aria-label="${saved ? "Unsave" : "Save"} ${esc(i.title)}" aria-pressed="${saved}"`)}</div>
    ${action("detail", `<h3>${esc(i.title)}</h3>`, "card-title", `data-id="${esc(i.id)}"`)}<p class="card-summary">${esc(i.summary)}</p>
    <div class="card-meta"><span>${icon("calendar", 14)}${i.deadline ? "Due " : ""}${esc(prettyDay(date, s.now))}${time ? ` <span class="meta-dot">·</span> ${esc(prettyTime(time))} ET` : ""}</span>${i.location ? `<span>${icon("pin", 14)}${esc(i.location)}</span>` : ""}</div>
    <div class="match-reason">${icon("sparkle", 13)}<span>${esc(r.reason)}</span></div>
    <div class="card-bottom"><span class="card-source">${icon(sourceIcon(i), 14)}${esc(sourceName(i))}</span><span class="provenance ${i.mode === "example" ? "example" : "imported"}">${i.mode === "example" ? "EXAMPLE" : i.mode === "ai" ? "AI EXTRACTED" : "IMPORTED"}</span></div>
  </article>`;
}
function comingUp(s: UIState): string {
  const upcoming = s.data.items.filter(i => (i.deadline || i.date) && !isExpired(i, s.now) && !s.data.dismissed.includes(i.id) && (!s.hideExamples || i.mode !== "example")).sort((a, b) => (a.deadline || a.date || "").localeCompare(b.deadline || b.date || "")).slice(0, 4);
  return `<section class="panel upcoming"><div class="panel-heading"><h2>On the horizon</h2>${icon("calendar", 18)}</div><p class="muted">A little heads-up for your week.</p><div class="timeline">${upcoming.map(i => {
    const d = (i.deadline || i.date)!; const date = new Date(`${d}T12:00:00Z`);
    return action("detail", `<span class="date-tile"><small>${date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }).toUpperCase()}</small><strong>${date.getUTCDate()}</strong></span><span class="timeline-content"><b>${esc(i.title)}</b><span>${i.deadline ? "Deadline" : prettyTime(i.time) || "Time not provided"}${i.mode === "example" ? " · Example" : ""}</span></span>`, "timeline-item", `data-id="${esc(i.id)}"`);
  }).join("") || '<p class="empty-small">Your next opportunity will appear here.</p>'}</div></section>
  <section class="capture-card"><div class="capture-icon">${icon("mail", 22)}</div><h3>Got a notice?<br>Give it a home.</h3><p>Turn a saved email or message into something you can act on.</p>${action("import", `Import a notice ${icon("arrow", 16)}`, "text-button")}</section>
  <p class="aside-footnote">Built for a fuller campus life.<br>One thoughtful choice at a time.</p>`;
}
function filterBar(s: UIState): string {
  const filters: [Filter, string][] = [["all", "For you"], ["learning", "Learning"], ["life", "Life"], ["deadline", "Deadlines"]];
  return `<div class="feed-controls"><div class="filter-tabs" role="group" aria-label="Filter notices">${filters.map(([key, label]) => action("filter", label, `filter-tab ${s.filter === key ? "active" : ""}`, `data-value="${key}" aria-pressed="${s.filter === key}"`)).join("")}</div></div>`;
}
function feed(s: UIState): string {
  const list = visibleItems(s);
  const filtered = s.query.trim() || s.filter !== "all";
  const title = s.view === "saved" ? "Your saved collection" : s.view === "discover" ? "A campus worth exploring" : "A few things, picked for you";
  const intro = s.view === "saved" ? "The things you want to come back to." : "Shaped by your interests. Balanced around you.";
  return `<div class="feed-layout"><section class="feed"><div class="feed-heading"><div><h2>${title}</h2><p class="muted">${intro}</p></div><span class="result-count">${list.length} ${list.length === 1 ? "notice" : "notices"}</span></div>${filterBar(s)}
    ${list.length ? `<div class="cards">${list.map(i => card(i, s)).join("")}</div>` : `<div class="empty-state">${icon(s.view === "saved" ? "bookmark" : "compass", 36)}<h3>${filtered ? "Nothing here just yet." : s.view === "saved" ? "A little space for your next discovery." : "Your campus starts here."}</h3><p>${filtered ? "Try another search or clear your filters." : s.view === "saved" ? "Tap the bookmark on any notice to keep it here." : "Import a notice to make this space your own."}</p>${action(filtered ? "clear-filters" : "import", filtered ? "Clear filters" : "Import your first notice", "button secondary")}</div>`}
    </section><aside class="right-rail">${comingUp(s)}</aside></div>`;
}
function sources(s: UIState): string {
  const imported = s.data.items.filter(i => i.mode !== "example").length;
  const sources = [
    { key: "manual", icon: "file", name: "Your notices", status: "Ready to import", text: "Paste an email, group message, or announcement. Review the details before adding it.", action: "Import a notice" },
    { key: "outlook", icon: "mail", name: "Outlook", status: "Not connected", text: "A place for your academic and campus emails. University authorization must be verified first.", action: "View connection details" },
    { key: "groupme", icon: "people", name: "GroupMe", status: "Not connected", text: "Bring club and community updates into focus. An authorized GroupMe connection is a future integration.", action: "View connection details" },
    { key: "campus", icon: "globe", name: "Campus websites", status: "Not connected", text: "Keep links to public campus notices. Automated retrieval is planned; links are not fetched in this version.", action: "View connection details" }
  ];
  return `<p class="page-intro">Start with the information you choose to share. Every notice keeps its original source.</p><div class="source-grid">${sources.map(v => `<section class="panel source-panel"><div class="source-top"><span class="source-logo ${v.key}">${icon(v.icon, 25)}</span><span class="status-pill ${v.key === "manual" ? "ready" : ""}"><span></span>${v.status}</span></div><h2>${v.name}</h2><p>${v.text}</p>${action(v.key === "manual" ? "import" : "source", `${v.action} ${icon("arrow", 16)}`, "button secondary", `data-source="${v.key}"`)}</section>`).join("")}</div>
    <section class="panel data-panel"><div>${icon("layers", 24)}<h2>Your data, your space.</h2><p>${imported} imported notices · Saved in this browser on this device. No account or cloud sync is connected.</p></div><div class="data-actions">${action("export", `${icon("download", 16)} Export my data`, "button secondary")}${action("reset", "Reset local data", "text-button danger")}</div></section>`;
}
function preferences(s: UIState): string {
  return `<div class="preferences-content">${preferenceQuiz(s)}${balance(s)}${profilePanel(s)}<div class="preferences-footer"><span>${s.storageWritable ? `${icon("check", 14)} Saved automatically` : "Changes are temporary"}</span>${action("reset-preferences", "Reset preferences", "text-button preference-reset")}</div></div>`;
}
function importDialog(m: ImportModal, s: UIState): string {
  const calendar = isCalendarText(m.form.text);
  if (m.stage === "preview") return `<div class="modal-eyebrow">ONE LAST LOOK</div><h2 id="dialog-title">Make it yours.</h2><p class="muted">${calendar ? "Review the items you want to add to Calendar and Coursework." : "The original is saved independently. Review and correct details before confirming them."}</p><div class="extraction-notice">${icon("info", 18)}<div><b>${calendar ? "Calendar file" : m.mode === "ai" ? "AI extraction with local source checks" : "Local, rule-based extraction"}</b><p>${esc(m.warnings.join(" "))}</p></div></div>
    <div class="preview-items">${m.items.map(i => `<div class="preview-item"><input type="checkbox" aria-label="Include notice" data-preview-id="${esc(i.id)}" ${m.selected.includes(i.id) ? "checked" : ""} /><div><strong>${esc(i.title)}</strong><span>${i.category === "learning" ? "Learning" : "Life"} · ${esc(prettyDay(i.deadline || i.date, s.now))}${i.deadline ? " · Due" : ""}${i.deadlineTime || i.time ? ` · ${prettyTime(i.deadlineTime || i.time)} ET` : ""}${i.eventStatus === "cancelled" ? " · Cancelled" : ""}</span><p>${esc(i.summary)}</p>${!i.date && !i.deadline ? '<small class="missing-detail">Date needs review.</small>' : ""}<details class="candidate-edit"><summary>Source evidence</summary>${fieldEvidencePanel(i, s.data.rawMessages, true)}</details><details class="candidate-edit"><summary>Review / correct extracted fields</summary>${itemFields(i)}</details></div></div>`).join("") || '<p class="empty-small">No derived items were found. The original remains available in All notices; you can retry or correct the source text.</p>'}</div>${m.error ? `<p class="form-error" role="alert">${esc(m.error)}</p>` : ""}<div class="dialog-actions">${action("import-back", "Back to text", "button secondary")}${action("confirm-import", `Add ${m.selected.length} ${m.selected.length === 1 ? "notice" : "notices"}`, "button primary", m.selected.length ? "" : "disabled")}</div>`;
  return `<div class="modal-eyebrow">A LITTLE LESS COPY & PASTE</div><h2 id="dialog-title">Give that notice a home.</h2><p class="muted">Paste a notice or open a calendar file.</p>
    <form id="import-form"><div class="form-row"><label>Source type<select name="sourceKind"><option value="email" ${m.form.sourceKind === "email" ? "selected" : ""}>Email</option><option value="groupme" ${m.form.sourceKind === "groupme" ? "selected" : ""}>Group message</option><option value="announcement" ${m.form.sourceKind === "announcement" ? "selected" : ""}>Campus announcement</option></select></label><label>Source name<input name="sourceName" maxlength="100" placeholder="e.g. Engineering newsletter" value="${esc(m.form.sourceName)}" /></label></div>
    <label>Original notice<textarea id="notice-text" name="text" rows="8" minlength="10" maxlength="${MAX_CALENDAR_CHARS}" required placeholder="Paste the full notice here…\n\nFor local extraction, use:\nTitle: Sensor workshop\nDate: 2026-11-18\nTime: 6 PM\nLocation: Room 101">${esc(m.form.text)}</textarea></label>
    <div class="import-tools">${action("sample-notice", "Try an example", "text-button")}<label class="upload-link">${icon("upload", 14)} Open .txt, .md or .ics<input id="notice-file" type="file" accept=".txt,.md,.ics,text/plain,text/markdown,text/calendar" class="visually-hidden" /></label></div>
    <label class="import-example"><input name="example" type="checkbox" ${m.example ? "checked" : ""} /> Mark as a fictional example</label>
    <label>Original link <span class="optional">optional · saved as a reference, not fetched</span><input name="sourceUrl" type="url" placeholder="https://…" value="${esc(m.form.sourceUrl || "")}" /></label>
    <details id="source-metadata" class="source-metadata" ${m.form.course || m.form.section || m.form.publishedLocal || m.form.sourceTimezone ? "open" : ""}><summary>Course, section &amp; source publication</summary><p class="module-note">Add publication time and time zone to interpret phrases such as “tomorrow.”</p><div class="form-row"><label>Course<input name="course" value="${esc(m.form.course)}" placeholder="e.g. DEMO 101" maxlength="100" /></label><label>Section<input name="section" value="${esc(m.form.section)}" placeholder="e.g. 001" maxlength="30" /></label></div><div class="form-row"><label>Source publication time<input name="publishedLocal" type="datetime-local" value="${esc(m.form.publishedLocal)}" /></label><label>Source time zone<input name="sourceTimezone" value="${esc(m.form.sourceTimezone)}" placeholder="America/New_York" maxlength="60" /></label></div><div class="form-row"><label>Source message ID<input name="sourceMessageId" value="${esc(m.sourceMessageId)}" maxlength="200" /></label><label>Source version<input name="sourceVersion" value="${esc(m.sourceVersion)}" maxlength="100" /></label></div></details>
    ${calendar ? "" : `<label class="ai-toggle"><input name="useAI" type="checkbox" ${m.form.useAI ? "checked" : ""} ${!s.aiConfigured ? "disabled" : ""} /><span><strong>Use AI extraction ${!s.aiConfigured ? '<span class="optional">· API key not configured</span>' : ""}</strong><small>${s.aiConfigured ? "Sends this text to your configured OpenAI API. Review any personal information before enabling." : "Local extraction works without an API key and keeps the notice on this device."}</small></span></label>`}
    <p class="form-help">${calendar ? "Calendar files are read on this device. Times are shown in Eastern time." : "Schedules are shown in Eastern time. Separate notices with a line containing <code>---</code>."}</p>${m.error ? `<p class="form-error" role="alert">${esc(m.error)}</p>` : ""}
    <div class="dialog-actions">${action("close-modal", "Cancel", "button secondary", m.busy ? "disabled" : "")}<button class="button primary" type="submit" ${m.busy ? "disabled" : ""}>${m.busy ? '<span class="spinner"></span> Extracting…' : `Save original & review ${icon("arrow", 16)}`}</button></div></form>`;
}
function detailDialog(id: string, s: UIState): string {
  const i = s.data.items.find(item => item.id === id);
  if (!i) return '<h2 id="dialog-title">This notice is no longer here.</h2>';
  const saved = s.data.saved.includes(id);
  const url = safeUrl(i.sourceUrl);
  return `<span class="category-tag ${i.category}">${icon(i.category === "learning" ? "cap" : "leaf", 14)}${i.category.toUpperCase()}</span><h2 id="dialog-title">${esc(i.title)}</h2><p class="detail-summary">${esc(i.summary)}</p>
    ${i.pendingChange ? "" : `<div class="detail-facts"><span>${icon("calendar", 18)}<div><small>${i.deadline ? "DEADLINE" : "WHEN"}</small><b>${esc(prettyDay(i.deadline || i.date, s.now))} ${(i.deadline ? i.deadlineTime : i.time) ? `· ${prettyTime(i.deadline ? i.deadlineTime : i.time)} ET` : ""}</b></div></span><span>${icon("pin", 18)}<div><small>WHERE</small><b>${esc(i.location || "Not provided in the source")}</b></div></span></div>
    <div class="extraction-notice">${icon("info", 18)}<p>${i.mode === "example" ? "This is fictional example content, not a verified campus event. The source link points to the organization’s website for real information." : i.mode === "ai" ? "AI-extracted details. Check the original notice before making plans." : "Locally extracted details. Check the original notice before making plans."}</p></div>`}
    ${itemExtra(i, s)}<h3 class="original-heading">Original notice <span>${esc(i.sourceName)}</span></h3><pre class="original-text">${esc(i.originalText)}</pre>
    <div class="detail-links">${url ? `<a class="button secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${i.mode === "example" ? "Visit organization website" : "Open original link"} ${icon("external", 15)}</a>` : '<span class="muted">No source link provided.</span>'}${action("save", `${icon("bookmark", 16)} ${saved ? "Saved" : "Save notice"}`, `button ${saved ? "secondary" : "primary"}`, `data-id="${esc(id)}" aria-pressed="${saved}"`)}</div>
    <div class="detail-dismiss">${action("dismiss", "Less like this · hide notice", "text-button", `data-id="${esc(id)}"`)}</div>`;
}
function modal(s: UIState): string {
  const m = s.modal; if (!m) return "";
  let body = "";
  const extra = plannerModal(s) ?? phaseModal(s);
  if (extra !== null) body = extra;
  else if (m.type === "import") body = importDialog(m, s);
  else if (m.type === "detail") body = detailDialog(m.id, s);
  else if (m.type === "reset") body = `<div class="modal-eyebrow">YOUR LOCAL SPACE</div><h2 id="dialog-title">Start fresh?</h2><p class="detail-summary">This removes saved originals, derived items, grades, feedback, bookmarks and preferences from this browser. Example content will be restored.</p><p class="muted">You can export your data from Sources before resetting.</p><div class="dialog-actions">${action("close-modal", "Keep my data", "button secondary")}${action("confirm-reset", "Reset this browser’s data", "button danger-button")}</div>`;
  else if (m.type === "source") {
    const details: Record<string, [string, string, string]> = {
      outlook: ["Outlook", "Not connected", "The planned connector uses Microsoft Graph with delegated, read-only email permissions. Penn State may restrict third-party consent, so this must be tested with an approved app registration. In this version you can paste a notice you choose to share."],
      groupme: ["GroupMe", "Not connected", "The planned connector uses the official GroupMe API with your authorization. No account, access token, or group messages have been connected. You can paste a selected message using the importer."],
      campus: ["Campus websites", "Not connected", "Automated retrieval is not implemented. You can paste public notice text and attach its original URL; the importer saves that link without requesting the website."]
    };
    const [name, status, text] = details[m.name] || details.campus;
    body = `<div class="modal-eyebrow">SOURCE DETAILS</div><h2 id="dialog-title">${name}</h2><span class="status-pill">${status}</span><p class="detail-summary">${text}</p>${action("import", `Import a selected notice ${icon("arrow", 16)}`, "button primary")}`;
  }
  return `<dialog id="app-dialog" class="app-dialog" aria-labelledby="dialog-title">${action("close-modal", icon("x", 21), "icon-button dialog-close", `aria-label="Close dialog" ${m.type === "import" && m.busy ? "disabled" : ""}`)}${s.storageWarning ? `<p class="form-error" role="alert">${esc(s.storageWarning)}</p>` : ""}${body}</dialog>`;
}
export function renderApp(s: UIState): string {
  const searchable = ["notices", "updates", "discover", "saved"].includes(s.view);
  return `<div class="app-layout quiet-layout psu-layout ${s.data.planner?.collapsed ? "sidebar-collapsed" : ""}">${sidebar(s)}<main class="main-shell"><div class="page-content view-${s.view}"><header class="page-heading"><div class="page-title">${action("mobile-menu", icon("menu", 21), "icon-button mobile-menu", `aria-label="Toggle navigation" aria-expanded="${s.mobileNav}"`)}<h1 tabindex="-1">${viewNames[s.view]}</h1></div><div class="page-actions">${s.sampleMode ? '<span class="sample-workspace-label">Student example</span>' : ""}${searchable ? `<label class="search-box">${icon("search", 17)}<input id="campus-search" type="search" placeholder="Search" aria-label="Search notices" value="${esc(s.query)}" /></label>` : ""}${s.view === "preferences" ? action("navigate", `Done ${icon("arrow", 15)}`, "button primary small", 'data-view="activities" aria-label="Done, return to Activity"') : action("import", `${icon("plus", 16)} Import`, "button secondary small", 'aria-label="Import notice"')}</div></header>
    ${s.storageWarning || !s.storageWritable ? `<div class="storage-warning" role="alert">${esc(s.storageWarning || "Changes are temporary. Export your data to keep a copy.")} ${action("export", "Export / recovery copy", "text-button")}</div>` : ""}
    ${s.view === "today" ? dashboard(s) : s.view === "calendar" ? calendarPage(s, calendarBoard(s)) : s.view === "academics" ? coursework(s, true) : s.view === "activities" ? activityDeck(s) : s.view === "updates" ? activityPage(s) : s.view === "notices" ? noticesPage(s) : s.view === "grades" ? gradesPage(s) : s.view === "sources" ? sources(s) + simulationPanel(s) : s.view === "preferences" ? preferences(s) : feed(s)}
    </div></main>${assistant(s)}${modal(s)}${s.toast ? `<div class="toast" role="status">${icon("check", 17)}<span>${esc(s.toast)}</span>${s.undoId ? action("undo-dismiss", "Undo", "toast-undo") : ""}${action("close-toast", icon("x", 14), "icon-button", 'aria-label="Dismiss notification"')}</div>` : ""}</div>`;
}
export function exampleNotice(now: Date): string {
  return `Title: Hands-on sensor workshop\nDate: ${addDays(dayKey(now), 3)}\nTime: 6 PM\nLocation: Engineering studio, Room 101\n\nEXAMPLE NOTICE — not a real event. Explore sensors, microcontrollers, and your first embedded prototype with other student builders.\nBring an idea and your curiosity.`;
}
