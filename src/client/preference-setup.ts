import { MAX_PREFERENCE_DESCRIPTION } from "../lib/preference-setup.ts";
import { PREFERENCE_SCENARIOS, summarizeChoices } from "../lib/preferences.ts";
import type { UIState } from "./state.ts";
import { action, esc } from "./html.ts";
import { icon } from "./icons.ts";
import { preferenceQuiz } from "./preference-quiz.ts";

export function preferenceStage(s: UIState): "describe" | "choices" | "summary" {
  const setup = s.data.preferences.setup;
  return s.preferenceStage || (setup?.complete ? "summary" : setup ? "choices" : "describe");
}

function describe(s: UIState): string {
  const listening = s.voiceTarget === "preferences" && s.listening;
  return `<section class="panel preference-setup" aria-labelledby="preference-setup-title">
    <p class="setup-step">Step 1 of 2 · Talk to Compass</p>
    <h2 id="preference-setup-title" tabindex="-1">What would you like your college life to look like?</h2>
    <form id="preference-description-form">
      <label for="preference-description">Describe a week that would feel right for you.</label>
      <textarea id="preference-description" name="description" rows="5" maxlength="${MAX_PREFERENCE_DESCRIPTION}" placeholder="I want time to keep up with my classes and join a club I care about." ${s.preferenceBusy ? "disabled" : ""}>${esc(s.preferenceDescription)}</textarea>
      <div class="setup-input-tools">
        ${action("preferences-voice", `${icon("mic", 17)} ${listening ? "Stop voice input" : "Speak your answer"}`, "button secondary", `aria-pressed="${Boolean(listening)}" ${s.voiceSupported && !s.preferenceBusy ? "" : "disabled"}`)}
        ${s.voiceSupported ? `<label class="setup-voice-language">Voice language<select id="preferences-voice-language" ${listening || s.preferenceBusy ? "disabled" : ""}><option value="zh-CN" ${s.voiceLang === "zh-CN" ? "selected" : ""}>中文</option><option value="en-US" ${s.voiceLang === "en-US" ? "selected" : ""}>English</option></select></label>` : '<span class="setup-note">Typing is available in this browser.</span>'}
      </div>
      ${listening ? '<p class="setup-note">Your browser may use its speech service to transcribe audio.</p>' : ""}
      <details id="preference-prompts" class="preference-details setup-prompts"><summary>Ideas to write or talk about</summary>
        <ul><li>How much of your week would you like to spend on academics and on life outside class?</li>
        <li>Do you have a GPA goal?</li><li>How much time do you want for homework, studying, and clubs? Are there groups or activities you want to try?</li></ul></details>
      <label class="setup-check"><input id="setup-grade-guidance" name="gradeGuidance" type="checkbox" ${s.preferenceGradeGuidance ? "checked" : ""} ${s.preferenceBusy ? "disabled" : ""}/>
        <span><strong>Use my grades for optional guidance</strong><small>You can import your own grades later to try What-if scenarios.</small></span></label>
      ${s.aiConfigured ? `<label class="setup-check"><input id="setup-use-ai" name="useAI" type="checkbox" ${s.preferenceUseAI ? "checked" : ""} ${s.preferenceBusy ? "disabled" : ""}/>
        <span><strong>Use AI to interpret my description</strong><small>Review the redacted description before sending to ${esc(s.aiProvider || "the configured model")}.</small></span></label>` : ""}
      ${s.preferenceError ? `<p class="form-error" role="alert">${esc(s.preferenceError)}</p>` : ""}
      <button type="submit" class="button primary" ${s.preferenceBusy ? "disabled" : ""}>${s.preferenceBusy ? "Interpreting description…" : `Continue to quick choices ${icon("arrow", 16)}`}</button>
    </form>
  </section>`;
}

function summary(s: UIState): string {
  const preferences = s.data.preferences;
  const setup = preferences.setup;
  const learned = summarizeChoices(preferences);
  const emphasis = preferences.learning >= 65 ? "More emphasis on coursework" : preferences.learning <= 35 ? "More emphasis on campus life" : "Room for academics and campus life";
  return `<section class="panel preference-setup" aria-labelledby="preference-setup-title">
    <h2 id="preference-setup-title" tabindex="-1">Your campus preferences</h2>
    <p class="setup-summary">${emphasis}${setup?.gpaGoal != null ? ` · GPA goal ${esc(setup.gpaGoal)}` : ""}</p>
    ${preferences.interests.length ? `<ul class="setup-interest-summary" aria-label="Interests">${preferences.interests.map(interest => `<li>${esc(interest)}</li>`).join("")}</ul>` : ""}
    ${setup?.description ? `<details id="preference-description-summary" class="preference-details setup-prompts"><summary>Your description</summary><p>${esc(setup.description)}</p><small>${setup.mode === "ai" ? "AI-assisted interpretation" : "Interpreted on this device"}</small></details>` : ""}
    <div class="setup-input-tools">${action("edit-preference-description", "Edit description", "button secondary")}${action("scenario-edit", "Review quick choices", "text-button")}</div>
    <label class="setup-check"><input id="grade-guidance" type="checkbox" ${setup?.gradeGuidance ? "checked" : ""}/><span><strong>Use my grades for guidance</strong><small>Import grades you choose to use for What-if calculations.</small></span></label>
    ${setup?.gradeGuidance ? action("navigate", `Open Grade What-if ${icon("arrow", 15)}`, "button secondary", 'data-view="grades"') : ""}
    <details id="preference-learning" class="preference-details setup-prompts"><summary>What shapes your suggestions</summary>
      <div class="learning-details"><p>${PREFERENCE_SCENARIOS.filter(q => preferences.scenarioAnswers?.[q.id]).length} quick choices and ${preferences.decisions?.length || 0} remembered activity decisions. Exams and deadlines stay visible.</p>${learned?.interests.length ? `<p>Your choices often favor ${learned.interests.map(esc).join(", ")}.</p>` : ""}${learned?.emphasis ? `<p>When plans conflict, your choices tend to favor ${learned.emphasis === "learning" ? "coursework" : "campus life"}.</p>` : ""}${action("clear-choice-learning", "Clear choices", "text-button")}</div></details>
  </section>`;
}

export function preferenceSetup(s: UIState): string {
  const stage = preferenceStage(s);
  if (stage === "describe") return describe(s);
  if (stage === "choices") return preferenceQuiz(s);
  return summary(s);
}
