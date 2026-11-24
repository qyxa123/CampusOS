import type { UIState } from "./state.ts";
import { PREFERENCE_SCENARIOS } from "../lib/preferences.ts";
import { action, esc } from "./html.ts";
import { icon } from "./icons.ts";

export function preferenceQuiz(s: UIState): string {
  const answers = s.data.preferences.scenarioAnswers || {};
  const unanswered = PREFERENCE_SCENARIOS.findIndex(q => !answers[q.id]);
  const step = Math.max(0, Math.min(PREFERENCE_SCENARIOS.length - 1, s.preferenceStep ?? (unanswered < 0 ? 0 : unanswered)));
  const question = PREFERENCE_SCENARIOS[step];
  return `<section class="panel preference-quiz" aria-labelledby="choice-title">
    <p class="setup-step">Step 2 of 2 · Quick choices · Question ${step + 1} of ${PREFERENCE_SCENARIOS.length}</p>
    <h2 id="choice-title" tabindex="-1">${esc(question.prompt)}</h2>
    <p class="quiz-context">If they happened at the same time, which would you choose?</p>
    <div class="quiz-options" role="group" aria-label="Scenario choices">${(["left", "right"] as const).map(side => {
      const option = question[side];
      const selected = answers[question.id] === side;
      return action("scenario-answer", `<span class="quiz-option-icon">${icon(option.icon, 25)}</span><span><strong>${esc(option.title)}</strong><small>${esc(option.text)}</small></span><span class="quiz-option-check">${icon(selected ? "check" : "arrow", 16)}</span>`,
        `quiz-option ${selected ? "selected" : ""}`, `data-question="${question.id}" data-choice="${side}" aria-pressed="${selected}"`);
    }).join("")}</div>
    <div class="quiz-footer">${step === 0 ? action("edit-preference-description", "Back to description", "text-button")
      : action("scenario-step", "Previous question", "text-button", 'data-step="-1" aria-label="Previous preference question"')}
    ${action("scenario-answer", "Depends", "text-button quiz-depends", `data-question="${question.id}" data-choice="depends" aria-pressed="${answers[question.id] === "depends"}"`)}</div>
  </section>`;
}
