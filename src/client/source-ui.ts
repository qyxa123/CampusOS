import { isSourceDemoOriginal, sampleSourceStatus } from "../lib/source-demo.ts";
import { CAMPUS_MAIL_SCOPE } from "../lib/source-mail-filter.ts";
import { findSampleSource, SAMPLE_SOURCES } from "../lib/sources.ts";
import { action, esc } from "./html.ts";
import { icon } from "./icons.ts";
import type { UIState } from "./state.ts";

const DEMO_URL = "?simulation=sources#sources";

export function sources(s: UIState): string {
  const exampleCount = s.data.rawMessages.filter(isSourceDemoOriginal).length;
  const heading = s.sourceDemo
    ? `<div><h2>Source samples</h2><p>Preview and add fictional notices from the selected sources.</p></div><div class="source-demo-actions">
      ${action("preview-source-sample", "Preview all sources", "button primary", 'data-source="all"')}
      ${exampleCount ? action("navigate", "View all notices", "button secondary", 'data-view="notices"') : ""}</div>`
    : `<div><h2>Source samples</h2><p>Explore eight platforms with fictional notices in a separate workspace.</p></div>
      <a class="button primary" href="${DEMO_URL}">Open source demo ${icon("arrow", 16)}</a>`;
  const catalog = SAMPLE_SOURCES.map(source => {
    const saved = s.sourceDemo && sampleSourceStatus(s.data, source);
    const status = !s.sourceDemo ? "Not connected" : saved ? "Sample saved" : "Sample available";
    const button = s.sourceDemo
      ? action("preview-source-sample", `Preview ${source.name}`, "button secondary", `data-source="${source.id}"`)
      : action("source", "View source details", "button secondary", `data-source="${source.id}" aria-label="${source.name} source details"`);
    return `<section class="panel source-panel" data-source-card="${source.id}">
      <div class="source-top"><span class="source-logo ${source.id}">${icon(source.icon, 25)}</span><span class="status-pill ${saved ? "ready" : ""}">${status}</span></div>
      <h2>${source.name}</h2><p>${source.scope}</p>${button}</section>`;
  }).join("");
  const manual = !s.sourceDemo ? `<section class="panel source-panel source-manual">
    <div><h2>Manual import</h2><p>Paste a notice or open a text or calendar file.</p></div>
    ${action("import", "Import a notice", "button secondary")}</section>` : "";
  const stored = s.sourceDemo ? `${exampleCount} fictional source notices` : `${s.data.rawMessages.filter(raw => !raw.example).length} saved originals`;
  return `<section class="panel source-demo-intro">${heading}</section>
    <div class="source-grid">${catalog}</div>${manual}
    <section class="panel data-panel"><div>${icon("layers", 24)}<h2>${s.sourceDemo ? "Local demo data" : "Local data"}</h2><p>${stored} · Saved in this browser</p></div>
    <div class="data-actions">${action("export", "Export data", "button secondary")}${action("reset", s.sourceDemo ? "Reset demo data" : "Reset local data", "text-button danger")}</div></section>`;
}

export function sourceModal(s: UIState): string | null {
  const modal = s.modal;
  if (modal?.type === "source") {
    const source = findSampleSource(modal.name);
    if (!source) return '<h2 id="dialog-title">Source unavailable</h2>';
    return `<h2 id="dialog-title">${source.name}</h2><span class="status-pill">Not connected</span>
      <p class="detail-summary">${source.scope}</p><a class="button primary" href="${DEMO_URL}">Open source demo ${icon("arrow", 16)}</a>`;
  }
  if (modal?.type !== "source-sample") return null;
  const { samples, mailReports } = modal.preview;
  const kept = samples.length;
  return `<h2 id="dialog-title">Preview source samples</h2><p class="module-note">Eligible fictional notices can be saved in this demo workspace.</p>
    ${mailReports.length ? `<section class="source-mail-filter" aria-labelledby="source-mail-filter-title">
      <h3 id="source-mail-filter-title">Mailbox filter</h3>
      <p>Keep mail with the <strong>${CAMPUS_MAIL_SCOPE.label}</strong> label and an approved sender domain. Personal and transactional labels take priority.</p>
      <ul class="mail-filter-results">${mailReports.map(({ source, counts }) => `<li data-mail-report="${source.id}">
        <strong>${source.name}</strong><span>${counts.inspected} checked · ${counts.accepted} eligible · ${counts.privateExcluded} private or transactional · ${counts.outsideScope} outside scope</span></li>`).join("")}</ul>
      <p class="module-note">The filter checks metadata. Only eligible message bodies are opened.</p>
      <details><summary>Approved sample sender domains</summary><p>${CAMPUS_MAIL_SCOPE.senderDomains.join(", ")}</p></details></section>` : ""}
    <h3 class="source-sample-heading">Eligible examples (${kept})</h3>
    <ul class="source-sample-list">${samples.map(sample => `<li><span>${sample.source.name}</span><strong>${esc(sample.title)}</strong></li>`).join("")}</ul>
    ${modal.error ? `<p class="form-error" role="alert">${esc(modal.error)}</p>` : ""}
    <div class="dialog-actions">${action("close-modal", "Back", "button secondary")}${action("add-source-samples", "Add eligible examples", "button primary", kept ? "" : "disabled")}</div>`;
}
