import { createDemoData } from "../lib/demo.ts";
import { dayKey, validDay } from "../lib/dates.ts";
import { AI_EXTRACTION_STATUSES, EVIDENCE_FIELDS, INTERESTS } from "../lib/types.ts";
import { bindFieldEvidence, evidenceMatches } from "../lib/evidence.ts";
import type { CampusItem, EvidenceField, ExtractResult, Filter, ImportInput, PersonalEvent, Preferences, View } from "../lib/types.ts";
import { isCalendarText, MAX_CALENDAR_CHARS, MAX_CALENDAR_ITEMS, MAX_NOTICE_CHARS, normalizePreferences, validateImport, validateItem } from "../lib/validation.ts";
import { extractLocal } from "../server/connectors/manual.ts";
import { extractCalendarFile } from "../lib/calendar-import.ts";
import { LocalRepository } from "../lib/repository.ts";
import { finishImport, newRawMessage, originalImport, sameOriginal } from "../lib/messages.ts";
import { isCurrentNotice, reviewScheduleChange } from "../lib/notice-changes.ts";
import { completeSourceSamples, createSourceDemoData, prepareSourceSamples, sourceSampleAnchor, stageSourceSamples } from "../lib/source-demo.ts";
import { findSampleSource, SAMPLE_SOURCES } from "../lib/sources.ts";
import { simulatedCheck, SIMULATION_SCENARIOS } from "../lib/reconciliation.ts";
import { isAcademic, parsePlannerRequest, validatePersonalEvent } from "../lib/planner.ts";
import { adviceModelInput, noticeModelInput, preferenceModelInput } from "../lib/model-privacy.ts";
import { buildAdviceInput, isAdviceQuestion, localAdvice, readAdviceAnswer } from "../lib/advice.ts";
import type { AdviceInput } from "../lib/advice.ts";
import { gradeResult, visibleCalendarEntries } from "./phase1.ts";
import { MAX_PREFERENCE_DESCRIPTION, interpretPreferenceDescription, readAIPreferenceProposal } from "../lib/preference-setup.ts";
import { MAX_GRADE_CSV_CHARS, parseGradeCsv } from "../lib/grade-import.ts";
import { exportICS } from "../lib/calendar.ts";
import { PREFERENCE_SCENARIOS, activityFact, rememberPreference } from "../lib/preferences.ts";
import { activityConflicts } from "../lib/conflicts.ts";
import type { ScheduleConflict } from "../lib/conflicts.ts";
import { createStudentExample } from "../lib/student-example.ts";
import { exampleNotice, renderApp } from "./render.ts";
import { activityInventory, activityQueue, activityPhoto, focusedActivity } from "./planner-ui.ts";
import type { AssistantMessage, ImportModal, UIState } from "./state.ts";

export interface CampusTransport {
  extract: (input: ImportInput, signal: AbortSignal) => Promise<ExtractResult>;
  status: (signal: AbortSignal) => Promise<{ aiConfigured: boolean; aiProvider?: string }>;
  advise?: (input: AdviceInput, signal: AbortSignal) => Promise<unknown>;
  interpretPreferences?: (description: string, signal: AbortSignal) => Promise<unknown>;
}
const serverTransport: CampusTransport = {
  async extract(input, signal) {
    const response = await fetch("/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The notice could not be processed.");
    return result;
  },
  async status(signal) { const response = await fetch("/api/status", { signal }); return response.ok ? response.json() : { aiConfigured: false }; },
  async advise(input, signal) {
    const response = await fetch("/api/advice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal });
    if (!response.ok) throw new Error("AI advice could not finish.");
    return response.json();
  },
  async interpretPreferences(description, signal) {
    const response = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }), signal });
    if (!response.ok) throw new Error("AI could not interpret these preferences.");
    return response.json();
  }
};
interface VoiceRecognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { results: { [index: number]: { [index: number]: { transcript: string } }; length: number } }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; abort(): void;
}
type VoiceConstructor = new () => VoiceRecognition;

export function mountCampusApp(root: HTMLElement, transport: CampusTransport = serverTransport): () => void {
  let storage: Storage | null = null; try { storage = window.localStorage; } catch { /* repository reports unavailable storage */ }
  const simulation = new URLSearchParams(window.location.search).get("simulation");
  const weekendDemo = simulation === "weekend";
  const sourceDemo = simulation === "sources";
  const sampleMode = simulation === "sample" || weekendDemo || sourceDemo;
  const examplePrefix = sourceDemo ? "sources:" : weekendDemo ? "weekend:" : "sample:";
  const workspaceView = sourceDemo ? "sources" : "today";
  const workspaceDefaults = (now = new Date()) => sourceDemo ? createSourceDemoData(now) : sampleMode ? createStudentExample(now, weekendDemo) : createDemoData(now);
  const sampleStorage = storage && sampleMode ? {
    getItem: (key: string) => storage!.getItem(examplePrefix + key),
    setItem: (key: string, value: string) => storage!.setItem(examplePrefix + key, value),
    removeItem: (key: string) => storage!.removeItem(examplePrefix + key)
  } : storage;
  const repository = new LocalRepository(sampleStorage);
  const voices = window as unknown as { SpeechRecognition?: VoiceConstructor; webkitSpeechRecognition?: VoiceConstructor };
  const Voice = voices.SpeechRecognition || voices.webkitSpeechRecognition;
  const initialView: Record<string, View> = { "#today": "today", "#dashboard": "today", "#calendar": "calendar", "#coursework": "academics", "#activity": "activities", "#preferences": "preferences", "#notices": "notices", "#saved": "saved", "#sources": "sources", "#grades": "grades", "#discover": "discover", "#updates": "updates" };
  const initialData = repository.load(workspaceDefaults());
  const accessibleView = (view: View, data: UIState["data"]): View => view === "grades" && !data.preferences.setup?.gradeGuidance ? "preferences" : view;
  const s: UIState = { data: initialData, sampleMode, sourceDemo, view: accessibleView(initialView[window.location.hash] || workspaceView, initialData), filter: "all", query: "", hideExamples: initialData.planner.hideExamples === true,
    modal: null, aiConfigured: false, storageWritable: !repository.warning, storageWarning: repository.warning,
    toast: "", undoId: null, mobileNav: false, now: new Date(), calendarOffset: 0, calendarDay: null,
    taskFilter: "all", assistantOpen: weekendDemo, assistantText: weekendDemo ? "这周六晚上朋友约我去聚会，我要不要去？" : "",
    assistantMessages: [], assistantDrafts: [],
    preferenceDescription: initialData.preferences.setup?.description,
    preferenceGradeGuidance: initialData.preferences.setup?.gradeGuidance,
    voiceSupported: Boolean(Voice), listening: false, voiceLang: "zh-CN" };
  let disposed = false; let request: AbortController | null = null; let recognition: VoiceRecognition | null = null;
  let adviceRequest: AbortController | null = null;
  let preferenceRequest: AbortController | null = null;
  let cancelAIReview: (() => void) | undefined;
  let lastAdvice: Pick<AdviceInput, "question" | "date"> | undefined;
  const statusRequest = new AbortController(); const timers = new Set<ReturnType<typeof setTimeout>>(); const objectURLs = new Set<string>();
  let modalOpener: { action?: string; id?: string; date?: string; view?: string; source?: string } | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined; let undo: (() => void) | null = null;
  function later(fn: () => void, delay: number) { const timer = setTimeout(() => { timers.delete(timer); if (!disposed) fn(); }, delay); timers.add(timer); return timer; }
  function persist(): boolean { const ok = repository.save(s.data); s.storageWritable = ok; s.storageWarning = repository.warning; return ok; }
  function saveChange(next: UIState["data"]): boolean {
    s.storageWritable = repository.save(next);
    s.storageWarning = repository.warning;
    if (s.storageWritable) s.data = next;
    return s.storageWritable;
  }
  function render() {
    if (disposed) return;
    const focused = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const id = focused && root.contains(focused) ? focused.id : "";
    let selection: [number | null, number | null] | null = null;
    if (focused && (focused instanceof HTMLTextAreaElement || focused instanceof HTMLInputElement && ["text", "search", "url"].includes(focused.type))) selection = [focused.selectionStart, focused.selectionEnd];
    const calendarScroll = root.querySelector(".calendar-scroll")?.scrollLeft || 0;
    const chatScroll = root.querySelector(".assistant-body")?.scrollTop || 0;
    const hadDialog = Boolean(root.querySelector("dialog[open]"));
    const openPreferences = Array.from(root.querySelectorAll<HTMLDetailsElement>(".preference-details[open], #source-metadata[open], #calendar-export[open]")).map(d => d.id);
    root.innerHTML = renderApp(s);
    for (const detailId of openPreferences) { const detail = document.getElementById(detailId); if (detail instanceof HTMLDetailsElement && root.contains(detail)) detail.open = true; }
    const dialog = root.querySelector<HTMLDialogElement>("#app-dialog");
    if (dialog) { dialog.showModal(); if (!hadDialog) dialog.querySelector<HTMLElement>("textarea, input:not([type=checkbox]), button")?.focus(); }
    if (id) {
      const replacement = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
      if (replacement && root.contains(replacement)) { replacement.focus({ preventScroll: true }); if (selection && selection[0] !== null) replacement.setSelectionRange(selection[0], selection[1]); }
    }
    if (hadDialog && !dialog && modalOpener) {
      const opener = modalOpener;
      modalOpener = null;
      const candidates = Array.from(root.querySelectorAll<HTMLElement>("[data-action]"));
      const target = candidates.find(el => el.dataset.action === opener.action && el.dataset.id === opener.id && el.dataset.date === opener.date && el.dataset.view === opener.view && el.dataset.source === opener.source && el.getClientRects().length);
      (target || root.querySelector<HTMLElement>(".page-heading h1"))?.focus({ preventScroll: true });
    }
    const calendar = root.querySelector(".calendar-scroll"); if (calendar) calendar.scrollLeft = calendarScroll;
    const chat = root.querySelector(".assistant-body"); if (chat) chat.scrollTop = chatScroll;
  }
  function toast(message: string, restore?: () => void) {
    if (toastTimer) { clearTimeout(toastTimer); timers.delete(toastTimer); }
    s.toast = message; undo = restore || null; s.undoId = restore ? "last" : null;
    toastTimer = later(() => { s.toast = ""; s.undoId = null; undo = null; root.querySelector(".toast")?.remove(); }, restore ? 12000 : 5000);
  }
  function download(text: string, filename: string, type = "application/json") {
    const url = URL.createObjectURL(new Blob([text], { type })); objectURLs.add(url);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    later(() => { URL.revokeObjectURL(url); objectURLs.delete(url); }, 1000);
  }
  function openImport() {
    s.modal = { type: "import", form: { text: "", sourceKind: "email", sourceName: "", sourceUrl: null, useAI: false },
      stage: "input", items: [], selected: [], busy: false, error: "", warnings: [], mode: "local", example: false,
      rawId: null, sourceMessageId: "", sourceVersion: "", previousVersionId: null };
  }
  function closeModal() { if (s.modal?.type !== "import" || !s.modal.busy) s.modal = null; }
  function showDate(date: string) { s.view = "calendar"; window.history.replaceState(null, "", "#calendar"); const away = Math.round((Date.parse(date) - Date.parse(dayKey(s.now))) / 86400000); s.calendarOffset = away < 0 || away > 20 ? away : 0; s.calendarDay = date; s.modal = null; }
  function newEvent(date: string): PersonalEvent { return { id: `plan-${crypto.randomUUID()}`, title: "", date, time: null, endTime: null, location: null,
    repeat: "none", weekdays: [new Date(`${date}T12:00:00Z`).getUTCDay()], until: null, category: "personal", originalText: "", createdAt: s.now.toISOString(), example: false }; }
  function addChat(role: AssistantMessage["role"], text: string, advice?: AssistantMessage["advice"]) {
    s.assistantMessages = [...(s.assistantMessages || []), { role, text, advice }].slice(-12);
  }
  function scrollChat() {
    const body = root.querySelector(".assistant-body");
    if (body) body.scrollTop = body.scrollHeight;
  }
  function reviewOnlineRequest(preview: string): Promise<boolean> {
    if (cancelAIReview || disposed) return Promise.resolve(false);
    const dialog = document.createElement("dialog");
    dialog.className = "app-dialog ai-review";
    dialog.setAttribute("aria-labelledby", "ai-review-title");
    dialog.innerHTML = `<h2 id="ai-review-title">Review before sending</h2>
      <p class="detail-summary"></p><pre class="original-text" tabindex="0" aria-label="Information to send"></pre>
      <div class="dialog-actions"><button type="button" class="button secondary" autofocus>Use local</button><button type="button" class="button primary">Send to AI</button></div>`;
    dialog.querySelector("p")!.textContent = `This is the information ${s.aiProvider || "the configured model"} will receive. Check for names or other details you want to keep private. Choose Use local to keep this request on this device.`;
    dialog.querySelector("pre")!.textContent = preview;
    const [local, send] = dialog.querySelectorAll("button");
    document.body.append(dialog);
    return new Promise(resolve => {
      const finish = (confirmed: boolean) => {
        cancelAIReview = undefined;
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(confirmed);
      };
      cancelAIReview = () => finish(false);
      local.addEventListener("click", cancelAIReview);
      send.addEventListener("click", () => finish(true));
      dialog.addEventListener("cancel", event => { event.preventDefault(); finish(false); });
      try { dialog.showModal(); } catch { finish(false); }
    });
  }
  function reviewAdvice(input: AdviceInput): Promise<boolean> {
    const { question, previousQuestion, facts, preferences, start, end } = adviceModelInput(input);
    const { learning, interests, learned } = preferences;
    const plans = facts.map(f => [`#${f.number} ${f.kind.replaceAll("_", " ")}`, f.date, f.time, f.endDate, f.endTime,
      f.deadline && "due", f.needsReview && "details need review", f.example && "example"].filter(Boolean).join(" · "));
    return reviewOnlineRequest([
      question, previousQuestion && `Earlier question: ${previousQuestion}`,
      `Preferences: ${learning}% coursework${interests.length ? ` · ${interests.join(", ")}` : ""}.`,
      learned && `From your choices: ${[learned.emphasis === "learning" ? "coursework" : learned.emphasis === "life" ? "campus life" : null, ...learned.interests].filter(Boolean).join(", ")}.`,
      `Schedule window: ${start} to ${end}`, plans.length ? plans.join("\n") : "No schedule entries."
    ].filter(Boolean).join("\n\n"));
  }
  async function sendAssistant(text: string) {
    const question = text.trim().slice(0, 2000);
    if (!question || s.assistantBusy) return;
    s.now = new Date();
    addChat("user", question);
    s.assistantText = "";
    if (!isAdviceQuestion(question)) {
      const result = parsePlannerRequest(question, s.now);
      addChat("assistant", result.message);
      s.assistantDrafts = result.events;
      lastAdvice = undefined;
      render();
      scrollChat();
      root.querySelector<HTMLElement>("#assistant-input")?.focus();
      return;
    }
    const { input, sources } = buildAdviceInput(s.data, question, s.now, sampleMode && !s.hideExamples, lastAdvice);
    lastAdvice = { question: input.previousQuestion || question, date: input.date };
    let answer = localAdvice(input);
    let mode: "local" | "ai" | "fallback" = "local";
    if (s.assistantUseAI && s.aiConfigured && transport.advise && await reviewAdvice(input)) {
      if (disposed) return;
      const currentRequest = new AbortController();
      adviceRequest = currentRequest;
      const timeout = later(() => currentRequest.abort(), 45000);
      s.assistantBusy = true;
      render();
      scrollChat();
      try {
        const reply = readAdviceAnswer(await transport.advise(input, currentRequest.signal), sources.length);
        if (!reply) throw new Error("Invalid advice response.");
        answer = reply;
        mode = "ai";
      } catch {
        mode = "fallback";
      } finally {
        clearTimeout(timeout);
        timers.delete(timeout);
      }
      if (disposed || adviceRequest !== currentRequest) return;
      adviceRequest = null;
      s.assistantBusy = false;
    }
    if (disposed) return;
    addChat("assistant", answer.text, { mode, sources: answer.references.map(number => sources[number - 1]) });
    render();
    scrollChat();
  }
  function stopVoice() { if (recognition) { recognition.onresult = null; recognition.onerror = null; recognition.onend = null; recognition.abort(); recognition = null; } s.listening = false; s.voiceTarget = undefined; }
  function advanceActivity(id: string, previousOrder = activityInventory(s)) {
    const index = previousOrder.findIndex(item => item.id === id);
    const pending = new Set(activityQueue(s).map(item => item.id));
    const next = [...previousOrder.slice(index + 1), ...previousOrder.slice(0, Math.max(0, index))].find(item => pending.has(item.id));
    s.activityId = next?.id || activityInventory(s)[0]?.id;
  }
  function animateAddition(item: CampusItem, from: DOMRect | undefined) {
    const destination = root.querySelector('[data-view="calendar"]');
    if (!from?.width || !destination || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const to = destination.getBoundingClientRect();
    const flight = document.createElement("div"); flight.className = "activity-flight"; flight.setAttribute("aria-hidden", "true");
    flight.innerHTML = activityPhoto(item);
    flight.style.cssText = `left:${from.x + from.width / 2 - 60}px;top:${from.y + from.height / 2 - 30}px;--flight-x:${to.x + to.width / 2 - from.x - from.width / 2}px;--flight-y:${to.y + to.height / 2 - from.y - from.height / 2}px`;
    root.append(flight); destination.classList.add("calendar-pulse");
    later(() => { flight.remove(); destination.classList.remove("calendar-pulse"); }, 800);
  }
  function learnConflict(preferences: Preferences, item: CampusItem, conflicts: ScheduleConflict[], preferNew: boolean) {
    for (const other of conflicts) {
      const key = JSON.stringify([item.id, other.id].sort());
      if (key.length <= 500) rememberPreference(preferences, key, preferNew ? activityFact(item) : other, preferNew ? other : activityFact(item));
    }
  }
  function commitActivity(item: CampusItem, replace: ScheduleConflict[] = [], remember = false): boolean {
    const id = item.id;
    const removed = [...new Set(replace.filter(conflict => conflict.replaceable && conflict.itemId).map(conflict => conflict.itemId!))];
    const affected = [id, ...removed];
    const before = s.data;
    const skipped = new Set(before.planner.skippedIds);
    const previousOrder = activityInventory(s);
    const planner = { ...before.planner,
      activityIds: [...new Set([...before.planner.activityIds.filter(value => !removed.includes(value)), id])],
      skippedIds: [...new Set([...before.planner.skippedIds, ...removed])].filter(value => value !== id) };
    const preferences = { ...before.preferences };
    if (remember) learnConflict(preferences, item, replace.length ? replace : activityConflicts(before, item), true);
    const items = before.items.map(candidate => candidate.id === id ? { ...candidate, reviewState: "verified" as const } : candidate);
    if (!saveChange({ ...before, planner, preferences, items })) return false;
    if (s.data.planner.activityMode !== "grid") advanceActivity(id, previousOrder);
    s.modal = item.registrationUrl ? { type: "rsvp", id } : null;
    toast(removed.length ? "Activity switched" : "Added to calendar", () => {
      const restoredPlanner = { ...s.data.planner,
        activityIds: [...new Set([...s.data.planner.activityIds.filter(value => value !== id), ...removed])],
        skippedIds: [...s.data.planner.skippedIds.filter(value => !affected.includes(value)), ...affected.filter(value => skipped.has(value))] };
      const restored = s.data.items.map(candidate => candidate.id === id ? { ...candidate, reviewState: item.reviewState } : candidate);
      const restoredPreferences = remember ? { ...s.data.preferences, decisions: before.preferences.decisions } : s.data.preferences;
      if (saveChange({ ...s.data, planner: restoredPlanner, items: restored, preferences: restoredPreferences })) s.activityId = id;
    });
    return true;
  }
  function skipActivity(item: CampusItem, conflicts?: ScheduleConflict[], remember = false) {
    const id = item.id;
    const before = s.data;
    if (before.planner.activityIds.includes(id) || before.planner.skippedIds.includes(id)) return;
    const previousOrder = activityInventory(s);
    const planner = { ...before.planner, skippedIds: [...before.planner.skippedIds, id] };
    const preferences = { ...before.preferences };
    if (conflicts && remember) learnConflict(preferences, item, conflicts, false);
    if (!saveChange({ ...before, planner, preferences })) return;
    if (s.data.planner.activityMode !== "grid") advanceActivity(id, previousOrder);
    s.modal = null;
    toast(conflicts ? "Kept your current plan" : "Skipped for now", () => {
      const restoredPlanner = { ...s.data.planner, skippedIds: s.data.planner.skippedIds.filter(value => value !== id) };
      const restoredPreferences = remember ? { ...s.data.preferences, decisions: before.preferences.decisions } : s.data.preferences;
      if (saveChange({ ...s.data, planner: restoredPlanner, preferences: restoredPreferences })) s.activityId = id;
    });
  }
  function startVoice(destination: "assistant" | "preferences") {
    if (s.listening && s.voiceTarget === destination) { stopVoice(); return; }
    if (!Voice) return;
    stopVoice();
    const voice = new Voice();
    recognition = voice;
    s.voiceTarget = destination;
    voice.lang = s.voiceLang || "zh-CN";
    voice.continuous = false;
    voice.interimResults = false;
    const report = (message: string) => {
      if (destination === "preferences") s.preferenceError = message;
      else addChat("assistant", message);
    };
    if (destination === "preferences") s.preferenceError = "";
    voice.onresult = event => {
      if (disposed || recognition !== voice) return;
      const transcript = Array.from({ length: event.results.length }, (_, index) => event.results[index][0].transcript).join(" ");
      if (destination === "preferences") s.preferenceDescription = `${s.preferenceDescription || ""} ${transcript}`.trim().slice(0, MAX_PREFERENCE_DESCRIPTION);
      else s.assistantText = `${s.assistantText || ""} ${transcript}`.trim().slice(0, 2000);
      render();
    };
    voice.onerror = event => {
      if (disposed || recognition !== voice) return;
      s.listening = false;
      report(event.error === "not-allowed" ? "Microphone access was declined. You can type your answer." : "Voice input could not finish. You can try again or type.");
      render();
    };
    voice.onend = () => {
      if (disposed || recognition !== voice) return;
      s.listening = false;
      s.voiceTarget = undefined;
      recognition = null;
      render();
    };
    try { s.listening = true; voice.start(); }
    catch { stopVoice(); report("Voice input is unavailable. You can type your answer."); }
  }
  function leavePreferences() {
    if (s.voiceTarget === "preferences") stopVoice();
    preferenceRequest?.abort();
    preferenceRequest = null;
    s.preferenceBusy = false;
  }
  async function continuePreferences(form: HTMLFormElement) {
    if (s.preferenceBusy) return;
    stopVoice();
    const fields = new FormData(form);
    const description = String(fields.get("description") || "").trim().slice(0, MAX_PREFERENCE_DESCRIPTION);
    const gradeGuidance = fields.has("gradeGuidance");
    const local = interpretPreferenceDescription(description);
    let proposal = local;
    let mode: "local" | "ai" = "local";
    if (description && fields.has("useAI") && s.aiConfigured && transport.interpretPreferences && await reviewOnlineRequest(preferenceModelInput(description).description)) {
      if (disposed || s.view !== "preferences") return;
      const controller = new AbortController();
      preferenceRequest = controller;
      const timeout = later(() => controller.abort(), 30000);
      s.preferenceBusy = true;
      s.preferenceError = "";
      render();
      try {
        const remote = readAIPreferenceProposal(await transport.interpretPreferences(description, controller.signal));
        if (remote) {
          proposal = { ...local, learning: local.learning ?? remote.learning, interests: [...new Set([...local.interests, ...remote.interests])] };
          mode = "ai";
        }
      } catch { /* the local proposal is ready */ }
      finally { clearTimeout(timeout); timers.delete(timeout); }
      if (disposed || preferenceRequest !== controller || s.view !== "preferences") return;
      preferenceRequest = null;
      s.preferenceBusy = false;
      if (mode === "local") toast("Used the local interpretation.");
    }
    if (disposed || s.view !== "preferences") return;
    const current = s.data.preferences;
    const next = { ...current, learning: proposal.learning ?? current.learning,
      interests: proposal.interests.length ? proposal.interests : current.interests,
      setup: { description, gradeGuidance, gpaGoal: proposal.gpaGoal, complete: false, mode } };
    s.preferenceDescription = description;
    s.preferenceGradeGuidance = gradeGuidance;
    if (saveChange({ ...s.data, preferences: next })) {
      s.preferenceStage = "choices";
      s.preferenceStep = 0;
      s.preferenceError = "";
    } else s.preferenceError = "Your description could not be saved. Try again when browser storage is available.";
    render();
    root.querySelector<HTMLElement>("#choice-title")?.focus();
  }
  function onClick(event: Event) {
    const more = root.querySelector<HTMLDetailsElement>(".workspace-menu");
    if (more?.open && event.target instanceof Node && !more.contains(event.target)) more.open = false;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
    if (!target || !root.contains(target) || (target as HTMLButtonElement).disabled) return;
    const action = target.dataset.action; const id = target.dataset.id || ""; const item = s.data.items.find(i => i.id === id);
    const hadModal = Boolean(s.modal);
    let addition: { item: CampusItem; from: DOMRect | undefined } | undefined;
    if (action === "sidebar-toggle") {
      if (more) more.open = false;
      s.data.planner.collapsed = !s.data.planner.collapsed; persist(); root.querySelector(".app-layout")?.classList.toggle("sidebar-collapsed", s.data.planner.collapsed);
      target.setAttribute("aria-expanded", String(!s.data.planner.collapsed)); target.setAttribute("aria-label", `${s.data.planner.collapsed ? "Expand" : "Collapse"} sidebar`); return;
    }
    if (action === "navigate") {
      const view = target.dataset.view as View;
      if (["today", "calendar", "academics", "activities", "updates", "notices", "grades", "discover", "saved", "sources", "preferences"].includes(view)) s.view = accessibleView(view, s.data);
      if (s.view !== "preferences") leavePreferences();
      window.history.replaceState(null, "", ({ calendar: "#calendar", academics: "#coursework", activities: "#activity" } as Record<string, string>)[s.view] || `#${s.view}`);
      s.query = ""; s.filter = "all"; s.mobileNav = false; s.calendarDay = null; window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "mobile-menu") s.mobileNav = !s.mobileNav;
    else if (action === "import") openImport();
    else if (action === "close-modal") closeModal();
    else if (action === "detail") s.modal = { type: "detail", id };
    else if (action === "source") s.modal = { type: "source", name: target.dataset.source || "campusWeb" };
    else if (action === "preview-source-sample" && sourceDemo) {
      const source = findSampleSource(target.dataset.source);
      const selected = target.dataset.source === "all" ? SAMPLE_SOURCES : source ? [source] : [];
      if (selected.length) s.modal = { type: "source-sample", preview: prepareSourceSamples(selected, sourceSampleAnchor(s.data, s.now)) };
    }
    else if (action === "add-source-samples" && sourceDemo && s.modal?.type === "source-sample") {
      const modal = s.modal;
      try {
        const staged = stageSourceSamples(s.data, modal.preview.samples, s.now);
        if (!staged.pending.length) {
          s.modal = null;
          toast("These examples are already in the demo.");
        } else if (saveChange(staged.data) && saveChange(completeSourceSamples(s.data, staged.pending, s.now))) {
          s.modal = null;
          toast(`${staged.pending.length} fictional notices added.`);
        } else {
          modal.error = "The demo could not save every result. Try again to finish adding the examples.";
        }
      } catch (error) {
        modal.error = error instanceof Error ? error.message : "The demo could not add the examples.";
      }
    }
    else if (action === "filter") s.filter = target.dataset.value as Filter;
    else if (action === "clear-filters") { s.filter = "all"; s.query = ""; }
    else if (action === "edit-preference-description") {
      s.preferenceStage = "describe";
      s.preferenceDescription = s.data.preferences.setup?.description || "";
      s.preferenceGradeGuidance = s.data.preferences.setup?.gradeGuidance || false;
      s.preferenceError = "";
    }
    else if (action === "preferences-voice") startVoice("preferences");
    else if (action === "scenario-answer") {
      const index = PREFERENCE_SCENARIOS.findIndex(question => question.id === target.dataset.question);
      const choice = target.dataset.choice;
      const old = s.data.preferences;
      if (old.setup && index >= 0 && (choice === "left" || choice === "right" || choice === "depends")) {
        const answers: NonNullable<typeof old.scenarioAnswers> = { ...old.scenarioAnswers, [PREFERENCE_SCENARIOS[index].id]: choice };
        const nextUnanswered = PREFERENCE_SCENARIOS.findIndex(question => !answers[question.id]);
        const finished = index === PREFERENCE_SCENARIOS.length - 1 && nextUnanswered < 0;
        const preferences = { ...old, scenarioAnswers: answers, setup: { ...old.setup, complete: finished || old.setup.complete } };
        if (saveChange({ ...s.data, preferences })) {
          s.preferenceStage = finished ? "summary" : "choices";
          s.preferenceStep = index + 1 < PREFERENCE_SCENARIOS.length ? index + 1 : Math.max(0, nextUnanswered);
          toast(finished ? "Preferences saved." : "Choice saved.", () => {
            if (saveChange({ ...s.data, preferences: old })) { s.preferenceStage = "choices"; s.preferenceStep = index; }
          });
        }
      }
    }
    else if (action === "scenario-step") {
      const early = PREFERENCE_SCENARIOS.findIndex(question => !s.data.preferences.scenarioAnswers?.[question.id]);
      s.preferenceStep = Math.max(0, (s.preferenceStep ?? Math.max(0, early)) - 1);
    }
    else if (action === "scenario-edit") { s.preferenceStage = "choices"; s.preferenceStep = 0; }
    else if (action === "scenario-clear" || action === "clear-choice-learning") {
      const old = s.data.preferences;
      const setup = old.setup ? { ...old.setup, complete: false } : undefined;
      const next = { ...old, ...(setup ? { setup } : {}) };
      delete next.scenarioAnswers;
      if (action === "clear-choice-learning") delete next.decisions;
      if (saveChange({ ...s.data, preferences: next })) {
        s.preferenceStage = "choices"; s.preferenceStep = 0;
        toast("Choices cleared.", () => { if (saveChange({ ...s.data, preferences: old })) { s.preferenceStage = undefined; s.preferenceStep = undefined; } });
      }
    }
    else if (action === "task-filter") s.taskFilter = target.dataset.filter as UIState["taskFilter"];
    else if (action === "activity-mode") { s.data.planner.activityMode = target.dataset.mode === "grid" ? "grid" : "focus"; persist(); }
    else if (action === "activity-focus" && item) { s.activityId = item.id; s.data.planner.activityMode = "focus"; persist(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    else if (action === "activity-step") { const all = activityInventory(s); const index = all.findIndex(i => i.id === focusedActivity(s)?.id); const step = Number(target.dataset.step); if (Math.abs(step) === 1) s.activityId = all[index + step]?.id || all[index]?.id; }
    else if (action === "calendar-shift") { s.calendarOffset = Math.max(-3650, Math.min(3650, (s.calendarOffset || 0) + Number(target.dataset.shift || 0))); s.calendarDay = null; }
    else if (action === "calendar-today") { s.calendarOffset = 0; s.calendarDay = dayKey(s.now); }
    else if (action === "calendar-day") s.calendarDay = target.dataset.date === s.calendarDay ? null : target.dataset.date;
    else if (action === "close-day") s.calendarDay = null;
    else if (action === "show-added-day") { if (validDay(target.dataset.date)) showDate(target.dataset.date); }
    else if (action === "new-event") { const date = validDay(target.dataset.date) ? target.dataset.date : s.calendarDay || dayKey(s.now); s.modal = { type: "personal", event: newEvent(date), error: "" }; }
    else if (action === "edit-personal") { const found = s.data.planner.events.find(e => e.id === id); if (found) s.modal = { type: "personal", event: { ...found, weekdays: [...found.weekdays] }, error: "" }; }
    else if (action === "remove-personal") { const old = s.data.planner.events.find(e => e.id === id); if (old) { s.data.planner.events = s.data.planner.events.filter(e => e.id !== id); s.modal = null; persist(); toast("A little space, made.", () => { s.data.planner.events.push(old); persist(); }); } }
    else if (action === "add-activity" && item?.date && !s.data.planner.activityIds.includes(id)) {
      const from = target.closest(".activity-card")?.querySelector(".activity-cover")?.getBoundingClientRect();
      s.modal = { type: "activity-preview", id, from };
    }
    else if (action === "confirm-add-activity" && item?.date && s.modal?.type === "activity-preview" && s.modal.id === id) {
      const from = s.modal.from;
      if (item.reviewState === "conflict") {
        s.modal = { type: "detail", id };
        toast("Resolve the conflicting details before adding this activity.");
      } else if (!s.data.planner.activityIds.includes(id) && !s.data.planner.skippedIds.includes(id)) {
        if (activityConflicts(s.data, item).length) s.modal = { type: "schedule-conflict", id, remember: true, from };
        else if (commitActivity(item)) addition = { item, from };
      }
    }
    else if (["conflict-choose", "conflict-keep", "conflict-both", "show-conflict-day"].includes(action || "") && item && s.modal?.type === "schedule-conflict" && s.modal.id === id) {
      const conflicts = activityConflicts(s.data, item);
      const { from, remember } = s.modal;
      if (action === "show-conflict-day" && item.date) showDate(item.date);
      else if (action === "conflict-keep") skipActivity(item, conflicts, remember);
      else {
        const replace = action === "conflict-choose" && conflicts.every(conflict => conflict.replaceable) ? conflicts : [];
        if (commitActivity(item, replace, action === "conflict-choose" && remember)) addition = { item, from };
      }
    }
    else if (action === "skip-activity" && item) skipActivity(item);
    else if (action === "reset-skipped") saveChange({ ...s.data, planner: { ...s.data.planner, skippedIds: [] } });
    else if (action === "assistant-toggle") { s.assistantOpen = !s.assistantOpen; if (!s.assistantOpen) stopVoice(); }
    else if (action === "assistant-suggest") {
      s.assistantText = target.dataset.prompt || "";
      render();
      root.querySelector<HTMLElement>("#assistant-input")?.focus();
      return;
    }
    else if (action === "assistant-source") {
      if (item) s.modal = { type: "detail", id: item.id };
      else if (validDay(target.dataset.date)) showDate(target.dataset.date);
      s.assistantOpen = false;
      stopVoice();
    }
    else if (action === "assistant-discard") { s.assistantDrafts = []; addChat("assistant", "Plan discarded. Nothing was added."); }
    else if (action === "assistant-voice") startVoice("assistant");
    else if (action === "assistant-confirm") {
      const drafts = (s.assistantDrafts || []).map(validatePersonalEvent);
      if (!drafts.length || drafts.some(e => !e)) addChat("assistant", "Please check the event name, date and time before adding.");
      else if (s.data.planner.events.length + drafts.length > 500) addChat("assistant", "Your calendar supports up to 500 personal plans. Remove a plan to make room.");
      else {
        const key = (e: PersonalEvent) => [e.title.toLocaleLowerCase(), e.date, e.time, e.repeat, [...e.weekdays].sort().join(",")].join("|"); const keys = new Set(s.data.planner.events.map(key)); let added = 0;
        for (const e of drafts as PersonalEvent[]) if (!keys.has(key(e))) { s.data.planner.events.push(e); keys.add(key(e)); added++; }
        persist(); s.assistantDrafts = []; showDate(drafts[0]!.date);
        addChat("assistant", added ? `${added === 1 ? "Your plan is" : `${added} plans are`} on the calendar. Weekly plans repeat until you edit or remove them. 日历已更新。` : "Those plans are already on your calendar. No duplicates added.");
        toast(added ? "A little more organized. Your calendar is updated." : "Already in your calendar.");
      }
    } else if (action === "interest") { const interest = INTERESTS.find(i => i === target.dataset.value); if (interest) { const selected = s.data.preferences.interests; s.data.preferences.interests = selected.includes(interest) ? selected.filter(i => i !== interest) : [...selected, interest]; persist(); } }
    else if (action === "save" && item) { const saved = s.data.saved.includes(id); s.data.saved = saved ? s.data.saved.filter(i => i !== id) : [...s.data.saved, id]; persist(); toast(saved ? "Removed from your saved collection." : "A good thing, saved for later."); }
    else if (action === "dismiss" && item) { s.data.dismissed = [...new Set([...s.data.dismissed, id])]; s.modal = null; persist(); toast("Notice hidden from discovery.", () => { s.data.dismissed = s.data.dismissed.filter(i => i !== id); persist(); }); }
    else if (action === "undo-dismiss" && undo) { const restore = undo; undo = null; restore(); toast("Restored. A little room to reconsider."); }
    else if (action === "complete" && item && isCurrentNotice(item)) { const old = item.completed; item.completed = !old; s.modal = null; persist(); toast(old ? "Task reopened." : "One less thing on your mind.", () => { const current = s.data.items.find(i => i.id === id); if (current) current.completed = old; persist(); }); }
    else if (action === "close-toast") { s.toast = ""; s.undoId = null; undo = null; }
    else if (action === "sample-notice" && s.modal?.type === "import") { s.modal.form.text = exampleNotice(s.now); s.modal.form.sourceName = "Workshop example"; s.modal.form.sourceKind = "announcement"; s.modal.example = true; s.modal.error = ""; }
    else if (action === "import-back" && s.modal?.type === "import") s.modal.stage = "input";
    else if (action === "confirm-import" && s.modal?.type === "import") {
      const m = s.modal; const selected = m.items.filter(i => m.selected.includes(i.id)); const checked = selected.map(validateItem);
      if (checked.some(i => !i)) m.error = "Please correct the extracted dates and times before adding.";
      else if (s.data.items.length + checked.length > 2000) m.error = "This workspace supports up to 2,000 notices. Export your data to keep a copy.";
      else if (m.rawId && checked.length) {
        const result = finishImport(s.data, m.rawId, checked as CampusItem[]);
        const next = result.data;
        const calendarImport = isCalendarText(m.form.text);
        const ids = new Set(next.rawMessages.find(raw => raw.id === m.rawId)?.itemIds || []);
        const calendarItems = calendarImport ? next.items.filter(item => ids.has(item.id) && isCurrentNotice(item) && item.date && !isAcademic(item) && item.eventStatus !== "cancelled" && item.reviewState !== "conflict") : [];
        next.planner = { ...next.planner, activityIds: [...new Set([...next.planner.activityIds, ...calendarItems.map(item => item.id)])] };
        if (!saveChange(next)) {
          m.error = "The extracted details could not be saved. Your original is still in All notices.";
        } else {
          s.view = result.pending ? "today" : calendarImport ? (calendarItems.length ? "calendar" : "academics") : "discover";
          window.history.replaceState(null, "", s.view === "academics" ? "#coursework" : `#${s.view}`);
          s.modal = null; s.query = ""; s.filter = "all";
          toast(result.pending ? `${result.pending} schedule change${result.pending === 1 ? "" : "s"} to review.`
            : `${result.added} ${result.added === 1 ? "notice" : "notices"} added${result.duplicates ? ` · ${result.duplicates} duplicate skipped` : ""}.`);
        }
      }
    } else if (action === "calendar-select") {
      s.selectedCalendar = visibleCalendarEntries(s).filter(entry => !entry.blocked).map(entry => entry.id);
    } else if (action === "calendar-preview") {
      const entries = visibleCalendarEntries(s).filter(entry => !entry.blocked && s.selectedCalendar?.includes(entry.id));
      if (entries.length) s.modal = { type: "ics", entries, text: exportICS(entries, s.now) };
    } else if (action === "download-ics" && s.modal?.type === "ics") {
      download(s.modal.text, `campus-compass-${dayKey(s.now)}.ics`, "text/calendar;charset=utf-8");
      toast("Calendar file downloaded.");
    } else if (action === "export") { download(repository.recoveryText || JSON.stringify(s.data, null, 2), `campus-compass-${dayKey(s.now)}.json`); toast("Your data export is ready."); }
    else if (action === "reset") s.modal = { type: "reset" };
    else if (action === "confirm-reset") {
      adviceRequest?.abort();
      adviceRequest = null;
      lastAdvice = undefined;
      s.assistantBusy = false;
      s.assistantUseAI = false;
      s.assistantMessages = [];
      s.assistantDrafts = [];
      s.assistantText = "";
      leavePreferences();
      s.preferenceStage = undefined;
      s.preferenceStep = undefined;
      s.preferenceDescription = "";
      s.preferenceGradeGuidance = false;
      s.preferenceUseAI = false;
      s.preferenceError = "";
      s.data = workspaceDefaults(s.now); repository.reset(s.data); s.storageWarning = repository.warning; s.storageWritable = !repository.warning; s.modal = null; s.query = ""; s.filter = "all"; s.hideExamples = false; s.calendarDay = null; s.calendarOffset = 0; toast("Your local space has a fresh start.");
    }
    else if (action === "reset-preferences") {
      leavePreferences();
      const old = s.data.preferences; const activityMode = s.data.planner.activityMode;
      if (saveChange({ ...s.data, preferences: normalizePreferences(null), planner: { ...s.data.planner, activityMode: "focus" } })) {
        s.preferenceStage = undefined; s.preferenceStep = undefined; s.preferenceDescription = ""; s.preferenceGradeGuidance = false; s.preferenceUseAI = false; s.preferenceError = "";
        toast("Default preferences restored", () => {
          if (saveChange({ ...s.data, preferences: old, planner: { ...s.data.planner, activityMode } })) {
            s.preferenceStage = undefined; s.preferenceDescription = old.setup?.description; s.preferenceGradeGuidance = old.setup?.gradeGuidance;
          }
        });
      }
    }
    else if (action === "raw") s.modal = { type: "raw", id };
    else if (action === "field-evidence" && item) {
      const evidence = item.fieldEvidence?.[Number(target.dataset.evidence)];
      const raw = evidence && s.data.rawMessages.find(message => message.id === evidence.rawId);
      if (raw && evidenceMatches(evidence, raw.originalText)) s.modal = { type: "raw", id: raw.id, evidence, returnId: target.dataset.return || item.id };
    }
    else if (action === "edit" && item) s.modal = { type: "edit", item: { ...item }, error: "" };
    else if ((action === "apply-change" || action === "decline-change") && item?.pendingChange) {
      const currentId = target.dataset.current || "";
      const next = reviewScheduleChange(s.data, item.id, currentId, action === "apply-change");
      if (next && saveChange(next)) {
        s.modal = { type: "detail", id: currentId };
        toast(action === "apply-change" ? "Schedule change confirmed." : "Current arrangement retained.");
      }
    }
    else if ((action === "separate-change" || action === "defer-change") && item?.pendingChange) {
      const later = action === "defer-change";
      const updated: CampusItem = later ? { ...item, changeDeferredUntil: new Date(s.now.getTime() + 3600000).toISOString() }
        : { ...item, pendingChange: false, relatedItemIds: [], reviewState: "verified" };
      if (saveChange({ ...s.data, items: s.data.items.map(i => i.id === id ? updated : i) })) {
        if (later) s.modal = null;
        toast(later ? "Review deferred for one hour." : "Saved as a separate notice.");
      }
    }
    else if (action === "verify-item" && item && isCurrentNotice(item)) {
      if (saveChange({ ...s.data, items: s.data.items.map(i => i.id === id ? { ...i, reviewState: "verified" } : i) })) toast("Details marked reviewed.");
    }
    else if (action === "save-edit" && s.modal?.type === "edit") {
      const m = s.modal;
      const valid = validateItem(m.item);
      if (!valid) m.error = "Please check the title, dates and times.";
      else {
        valid.reviewState = valid.pendingChange ? "conflict" : "verified";
        valid.revision = (valid.revision || 0) + 1;
        if (saveChange({ ...s.data, items: s.data.items.map(i => i.id === valid.id ? valid : i) })) s.modal = { type: "detail", id: valid.id };
        else m.error = "The corrected details could not be saved.";
      }
    }
    else if (action === "simulate-check" || action === "simulate-recover") {
      if (action === "simulate-recover") s.simulationScenario = "complete";
      s.simulationResult = simulatedCheck(s.simulationScenario || "complete");
    }
    else if (action === "retry-raw" || action === "new-version") { const raw = s.data.rawMessages.find(r => r.id === id); if (raw) { openImport(); const m = s.modal as ImportModal; m.form = originalImport(raw); m.example = raw.example; m.rawId = action === "retry-raw" ? raw.id : null; m.previousVersionId = action === "new-version" ? raw.id : raw.previousVersionId; m.sourceMessageId = raw.sourceMessageId || ""; m.sourceVersion = action === "retry-raw" ? raw.sourceVersion || "" : ""; if (action === "new-version") m.form.publishedLocal = null; } }
    else if (action === "ack-raw" || action === "defer-raw") { const raw = s.data.rawMessages.find(r => r.id === id); if (raw) { if (action === "ack-raw") raw.attention = raw.attention === "open" ? "acknowledged" : "open"; else raw.snoozedUntil = new Date(Date.now() + 3600000).toISOString(); persist(); } }
    else if (action === "more" && item) { s.data.feedback.push({ id: crypto.randomUUID(), itemId: id, type: "more", at: new Date().toISOString() }); persist(); toast("A little more of what you like."); }
    else if (action === "undo-feedback") { s.data.feedback = s.data.feedback.filter(f => f.id !== id); persist(); }
    else if (action === "import-grades" && s.data.preferences.setup?.gradeGuidance) s.modal = { type: "grade-import", text: "", preview: null, error: "" };
    else if (action === "grade-import-back" && s.modal?.type === "grade-import") s.modal.preview = null;
    else if (action === "save-imported-grades" && s.modal?.type === "grade-import" && s.modal.preview && s.data.preferences.setup?.gradeGuidance) {
      const previous = s.data.gradeBook;
      if (saveChange({ ...s.data, gradeBook: s.modal.preview })) {
        s.modal = null;
        toast("Grades imported into the local calculator.", () => { saveChange({ ...s.data, gradeBook: previous }); });
      }
      else s.modal.error = "The imported grades could not be saved.";
    }
    else if (action === "grade-add") { s.data.gradeBook.entries.push({ id: crypto.randomUUID(), name: "New assessment", weight: null, actual: null }); persist(); }
    else if (action === "grade-remove") { s.data.gradeBook.entries = s.data.gradeBook.entries.filter(e => e.id !== id); persist(); }
    if (!hadModal && s.modal) modalOpener = { action, id: target.dataset.id, date: target.dataset.date, view: target.dataset.view, source: target.dataset.source };
    render(); if (addition) animateAddition(addition.item, addition.from);
    if (action === "field-evidence") {
      const quote = root.querySelector<HTMLElement>("#source-evidence-quote");
      quote?.focus();
      quote?.scrollIntoView?.({ block: "center" });
    }
    if (["scenario-answer", "scenario-step", "scenario-edit", "edit-preference-description"].includes(action || "")) root.querySelector<HTMLElement>("#choice-title, #preference-setup-title")?.focus({ preventScroll: true });
    if (action === "assistant-toggle" && s.assistantOpen) root.querySelector<HTMLElement>("#assistant-input")?.focus();
    if (action === "activity-mode") root.querySelector<HTMLElement>(`.mode-button[data-mode="${s.data.planner.activityMode}"]`)?.focus({ preventScroll: true });
    if (action === "skip-activity" && !s.modal) {
      (root.querySelector<HTMLElement>('.activity-card [data-action="skip-activity"]') || root.querySelector<HTMLElement>(".page-heading h1"))?.focus({ preventScroll: true });
    }
    if (action === "navigate") root.querySelector(".page-content")?.classList.add("view-enter");
  }
  function updateItemField(t: HTMLInputElement | HTMLSelectElement) {
    const m = s.modal;
    const item = m?.type === "edit" ? m.item : m?.type === "import" ? m.items.find(i => i.id === t.dataset.editItem) : null;
    const field = t.dataset.itemField;
    if (!item || !field) return;
    const value = t.value || (field === "title" ? "" : null);
    const fields = item as unknown as Record<string, unknown>;
    if (fields[field] === value) return;
    fields[field] = value;
    if (EVIDENCE_FIELDS.includes(field as EvidenceField)) {
      item.correctedFields = [...new Set([...(item.correctedFields || []), field as EvidenceField])];
    }
  }
  function onInput(event: Event) {
    const t = event.target as HTMLInputElement;
    if (t.id === "campus-search") { s.query = t.value; render(); }
    else if (t.id === "assistant-input") s.assistantText = t.value;
    else if (t.dataset.draftIndex !== undefined && s.assistantDrafts) { const e = s.assistantDrafts[Number(t.dataset.draftIndex)]; if (e && ["title", "date", "time"].includes(t.dataset.draftField || "")) (e as unknown as Record<string, unknown>)[t.dataset.draftField!] = t.value || (t.dataset.draftField === "time" ? null : ""); }
    else if (t.dataset.itemField) updateItemField(t);
    else if (t.id === "preference-description") s.preferenceDescription = t.value;
    else if (t.id === "grade-csv-text" && s.modal?.type === "grade-import") s.modal.text = t.value;
    else if (s.modal?.type === "import" && t.closest("#import-form")) { const m = s.modal; if (["text", "sourceName", "sourceUrl", "course", "section", "publishedLocal", "sourceTimezone"].includes(t.name)) (m.form as unknown as Record<string, unknown>)[t.name] = t.value || (["text", "sourceName"].includes(t.name) ? "" : null); if (t.name === "sourceMessageId") m.sourceMessageId = t.value; if (t.name === "sourceVersion") m.sourceVersion = t.value; }
    else if (t.dataset.gradeField) { const book = s.data.gradeBook; const row = book.entries.find(e => e.id === t.dataset.gradeRow); const field = t.dataset.gradeField;
      if (row && field === "name") row.name = t.value; else if (row && field === "assumed") book.assumptions[row.id] = t.value === "" ? null : Number(t.value); else if (row && (field === "weight" || field === "actual")) row[field] = t.value === "" ? null : Number(t.value); else if (field === "course") book.course = t.value; else if (field === "targetTotal") book.targetTotal = t.value === "" ? null : Number(t.value);
      persist(); const result = root.querySelector("#grade-result"); if (result) result.innerHTML = gradeResult(s); const total = root.querySelector("#grade-weight-total"); if (total) total.textContent = `${book.entries.reduce((n, e) => n + (e.weight || 0), 0).toFixed(2)}%`; }
  }
  async function onChange(event: Event) {
    const t = event.target as HTMLInputElement;
    if (t.id === "remember-conflict" && s.modal?.type === "schedule-conflict") { s.modal.remember = t.checked; return; }
    if (t.id === "personal-repeat") { const days = root.querySelector<HTMLElement>(".repeat-days"); if (days) days.hidden = t.value !== "weekly"; return; }
    if (t.id === "assistant-use-ai") { s.assistantUseAI = t.checked && s.aiConfigured; return; }
    if (t.id === "voice-language" || t.id === "preferences-voice-language") { s.voiceLang = t.value; stopVoice(); }
    else if (t.id === "setup-grade-guidance") { s.preferenceGradeGuidance = t.checked; return; }
    else if (t.id === "setup-use-ai") { s.preferenceUseAI = t.checked; return; }
    else if (t.id === "grade-guidance" && s.data.preferences.setup) {
      const preferences = { ...s.data.preferences, setup: { ...s.data.preferences.setup, gradeGuidance: t.checked } };
      if (saveChange({ ...s.data, preferences })) s.preferenceGradeGuidance = t.checked;
    }
    else if (t.id === "grade-csv-file" && t.files?.[0] && s.modal?.type === "grade-import") {
      const modal = s.modal;
      const file = t.files[0];
      if (!/\.csv$/i.test(file.name) || file.size > MAX_GRADE_CSV_CHARS) modal.error = "Choose a .csv file under 24 KB.";
      else {
        try {
          const text = await file.text();
          if (disposed || s.modal !== modal) return;
          modal.text = text;
          modal.error = "";
        } catch { modal.error = "The file could not be read. You can paste the CSV instead."; }
      }
    }
    else if (t.id === "hide-examples") { s.hideExamples = t.checked; s.data.planner.hideExamples = t.checked; persist(); }
    else if (t.id === "course-filter") { s.courseFilter = t.value; s.selectedCalendar = []; }
    else if (t.id === "calendar-type") {
      const type = t.value;
      if (type === "all" || type === "event" || type === "deadline" || type === "activity") s.calendarType = type;
      s.selectedCalendar = [];
    }
    else if (t.dataset.calendarId) {
      const id = t.dataset.calendarId;
      const selected = new Set(s.selectedCalendar);
      if (t.checked && visibleCalendarEntries(s).some(entry => entry.id === id && !entry.blocked)) selected.add(id);
      else selected.delete(id);
      s.selectedCalendar = [...selected];
    }
    else if (t.id === "source-filter") s.sourceFilter = t.value;
    else if (t.id === "notice-status") s.noticeStatus = t.value;
    else if (t.id === "simulation-scenario") {
      s.simulationScenario = SIMULATION_SCENARIOS.find(scenario => scenario === t.value);
      s.simulationResult = null;
    }
    else if (t.id === "profile-courses") { s.data.profile.courses = t.value.split(",").map(v => { const [code, section] = v.split("/").map(s => s.trim()); return { code: code.slice(0, 100), section: section?.slice(0, 30) || null }; }).filter(c => c.code).slice(0, 30); persist(); }
    else if (t.id === "grade-target-id") { s.data.gradeBook.targetId = t.value; persist(); }
    else if (t.id === "grade-example") { s.data.gradeBook.example = t.checked; persist(); }
    else if (t.id === "grade-unsupported") { s.data.gradeBook.unsupportedRules = t.value ? ["Complex grading policy"] : []; persist(); }
    else if (t.dataset.itemField) { updateItemField(t); return; }
    else if (s.modal?.type === "import") { const m = s.modal;
      if (t.name === "sourceKind") { m.form.sourceKind = t.value as ImportInput["sourceKind"]; return; }
      if (t.name === "useAI") { m.form.useAI = t.checked && s.aiConfigured; return; }
      if (t.name === "example") { m.example = t.checked; return; }
      if (!t.dataset.previewId && (t.id !== "notice-file" || !t.files?.length)) return;
      if (t.dataset.previewId) m.selected = t.checked ? [...new Set([...m.selected, t.dataset.previewId])] : m.selected.filter(i => i !== t.dataset.previewId);
      if (t.id === "notice-file" && t.files?.[0]) {
        const file = t.files[0];
        if (!/\.(txt|md|ics)$/i.test(file.name) || file.size > 100_000) { m.error = "Choose a .txt, .md, or .ics file under 100 KB."; render(); return; }
        try {
          const text = await file.text();
          if (disposed || s.modal !== m) return;
          const calendar = isCalendarText(text);
          if (/\.ics$/i.test(file.name) && !calendar) m.error = "This file does not start with an iCalendar record.";
          else if (text.length > (calendar ? MAX_CALENDAR_CHARS : MAX_NOTICE_CHARS)) m.error = "Keep each text notice under 25,000 characters.";
          else {
            m.form.text = text; m.example = false; m.error = "";
            if (calendar) { m.form.sourceKind = "announcement"; m.form.useAI = false; }
            if (!m.form.sourceName) m.form.sourceName = file.name;
          }
        } catch { m.error = "This file could not be read. Try pasting its contents instead."; }
      }
    } else return;
    render();
  }
  async function onSubmit(event: Event) {
    const form = event.target as HTMLFormElement;
    if (form.id === "preference-description-form" && s.view === "preferences") { event.preventDefault(); void continuePreferences(form); return; }
    if (form.id === "grade-csv-form" && s.modal?.type === "grade-import") {
      event.preventDefault();
      const modal = s.modal;
      try { modal.preview = parseGradeCsv(modal.text); modal.error = ""; }
      catch (error) { modal.error = error instanceof Error ? error.message : "Check the grade CSV."; }
      render();
      return;
    }
    if (form.id === "assistant-form") { event.preventDefault(); void sendAssistant(s.assistantText || ""); return; }
    if (form.id === "personal-form" && s.modal?.type === "personal") {
      event.preventDefault(); const m = s.modal; const f = new FormData(form); const text = (key: string) => String(f.get(key) || "").trim();
      const candidate = { ...m.event, title: text("title"), date: text("date"), time: text("time") || null, endTime: text("endTime") || null, location: text("location") || null, repeat: text("repeat"), weekdays: f.getAll("weekday").map(Number), until: text("repeat") === "weekly" ? text("until") || null : null, category: text("category") };
      m.event = candidate as PersonalEvent; const valid = validatePersonalEvent(candidate);
      if (!valid) m.error = "Check the title, date and times. A weekly plan needs at least one weekday, and its end must be after its start.";
      else if (s.data.planner.events.length >= 500 && !s.data.planner.events.some(e => e.id === valid.id)) m.error = "Your calendar supports up to 500 personal plans.";
      else { valid.originalText ||= JSON.stringify({ title: valid.title, date: valid.date, time: valid.time, repeat: valid.repeat, weekdays: valid.weekdays }); s.data.planner.events = [...s.data.planner.events.filter(e => e.id !== valid.id), valid]; persist(); showDate(valid.date); toast("Your calendar, a little more you."); }
      render(); return;
    }
    if (form.id !== "import-form") return;
    event.preventDefault(); if (s.modal?.type !== "import" || s.modal.busy) return;
    const m = s.modal; try { m.form = validateImport(m.form); } catch (error) { m.error = (error as Error).message; render(); return; }
    const calendar = isCalendarText(m.form.text);
    let useAI = false;
    if (!calendar && m.form.useAI && s.aiConfigured) {
      const { notices, publishedAt, sourceTimezone } = noticeModelInput(m.form);
      const publication = publishedAt ? `Published: ${publishedAt}` : "";
      useAI = await reviewOnlineRequest([publication, sourceTimezone, ...notices.map(notice => notice.text)].filter(Boolean).join("\n\n"));
      if (disposed || s.modal !== m) return;
    }
    const identity = { example: m.example, sourceMessageId: m.sourceMessageId, sourceVersion: m.sourceVersion };
    const previous = s.data.rawMessages.find(r => r.id === m.rawId);
    if (previous && !sameOriginal(previous, m.form, identity)) { m.previousVersionId = previous.id; m.rawId = null; }
    if (!m.rawId) {
      const existing = s.data.rawMessages.find(raw => sameOriginal(raw, m.form, identity));
      if (existing) m.rawId = existing.id;
      else {
        if (s.data.rawMessages.length >= 4000) { m.error = "This workspace supports up to 4,000 saved originals. Export a copy before resetting."; render(); return; }
        const raw = newRawMessage(m.form, s.data.rawMessages, { ...identity, previousVersionId: m.previousVersionId || undefined });
        s.data.rawMessages.push(raw);
        m.rawId = raw.id;
      }
    }
    const raw = s.data.rawMessages.find(r => r.id === m.rawId)!;
    if (!persist()) { m.error = "The original could not be saved. Export your data or allow browser storage before extracting."; render(); return; }
    raw.status = "processing"; raw.error = null; persist(); m.busy = true; m.error = ""; render();
    request = new AbortController(); const currentRequest = request; const timeout = later(() => currentRequest.abort(), 45000);
    try {
      const result: ExtractResult = calendar ? extractCalendarFile(m.form, new Date()) : await transport.extract({ ...m.form, useAI }, currentRequest.signal).catch(error => {
        if (!useAI) throw error;
        return { items: extractLocal(m.form), mode: "local", aiStatus: "failed", warnings: ["AI could not finish. Local extraction completed."] };
      });
      if (disposed || s.modal !== m) return;
      if (!Array.isArray(result.items) || result.items.length > (calendar ? MAX_CALENDAR_ITEMS : 12)) throw new Error("The extraction response was invalid.");
      const checked = result.items.map(validateItem); if (checked.some(i => !i)) throw new Error("The response included invalid details. Your original is saved; please retry.");
      m.items = (checked as CampusItem[]).map(i => ({ ...i, originalText: calendar ? i.originalText : m.form.text, sourceName: m.form.sourceName, sourceUrl: m.form.sourceUrl || i.sourceUrl, rawMessageIds: [raw.id], fieldEvidence: bindFieldEvidence(i, raw), ...(m.example ? { mode: "example" as const } : {}) }));
      m.selected = m.items.map(i => i.id); m.mode = result.mode === "ai" ? "ai" : "local"; m.warnings = Array.isArray(result.warnings) ? result.warnings.filter(i => typeof i === "string") : []; m.stage = "preview"; raw.aiStatus = AI_EXTRACTION_STATUSES.find(status => status === result.aiStatus); raw.status = m.items.length ? "needs_review" : "empty"; persist();
    } catch (error) { raw.status = "failed"; raw.error = error instanceof Error && error.name !== "AbortError" ? error.message : "Extraction timed out. Please try again."; persist(); if (!disposed && s.modal === m) m.error = raw.error; }
    finally { clearTimeout(timeout); timers.delete(timeout); m.busy = false; if (request === currentRequest) request = null; render(); }
  }
  function onCancel(event: Event) { if ((event.target as HTMLElement).id === "app-dialog") { event.preventDefault(); closeModal(); render(); } }
  function onKey(event: KeyboardEvent) {
    const t = event.target as HTMLElement;
    const more = root.querySelector<HTMLDetailsElement>(".workspace-menu[open]");
    if (event.key === "Escape" && more) { more.open = false; more.querySelector<HTMLElement>("summary")?.focus(); return; }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "j" && !s.modal) { event.preventDefault(); s.assistantOpen = !s.assistantOpen; if (!s.assistantOpen) stopVoice(); render(); if (s.assistantOpen) root.querySelector<HTMLElement>("#assistant-input")?.focus(); }
    else if (event.key === "Escape" && s.mobileNav && !s.modal) { s.mobileNav = false; render(); }
    else if (event.key === "Escape" && s.assistantOpen && !s.modal) { s.assistantOpen = false; stopVoice(); render(); }
    else if (event.key === "Enter" && !event.shiftKey && t.id === "assistant-input" && !event.isComposing) { event.preventDefault(); void sendAssistant(s.assistantText || ""); }
    else if (event.key === "/" && !s.modal && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) { const search = root.querySelector<HTMLInputElement>("#campus-search"); if (search) { event.preventDefault(); search.focus(); } }
  }
  function onHashChange() {
    const view = accessibleView(initialView[window.location.hash] || workspaceView, s.data);
    if (view === s.view) return;
    if (view !== "preferences") leavePreferences();
    s.view = view; s.query = ""; s.filter = "all"; s.calendarDay = null; s.mobileNav = false; render();
  }
  root.addEventListener("click", onClick); root.addEventListener("input", onInput); root.addEventListener("change", onChange); root.addEventListener("submit", onSubmit); root.addEventListener("cancel", onCancel, true); document.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", onHashChange);
  const clock = setInterval(() => { s.now = new Date(); if (!s.modal && !s.listening && !root.querySelector(".workspace-menu[open]") && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")) render(); }, 60000);
  if (!repository.warning) persist(); render();
  if (!sourceDemo) transport.status(statusRequest.signal).then(status => { if (disposed) return; s.aiConfigured = status?.aiConfigured === true; s.aiProvider = status?.aiProvider; if (!s.modal) render(); }).catch(() => {});
  return () => { disposed = true; cancelAIReview?.(); request?.abort(); adviceRequest?.abort(); preferenceRequest?.abort(); statusRequest.abort(); stopVoice(); clearInterval(clock); for (const timer of timers) clearTimeout(timer); for (const url of objectURLs) URL.revokeObjectURL(url); root.removeEventListener("click", onClick); root.removeEventListener("input", onInput); root.removeEventListener("change", onChange); root.removeEventListener("submit", onSubmit); root.removeEventListener("cancel", onCancel, true); document.removeEventListener("keydown", onKey); window.removeEventListener("hashchange", onHashChange); };
}
