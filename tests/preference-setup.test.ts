import test from "node:test";
import assert from "node:assert/strict";
import { interpretPreferenceDescription, readAIPreferenceProposal } from "../src/lib/preference-setup.ts";
import { normalizePreferences } from "../src/lib/validation.ts";
import { parseGradeCsv } from "../src/lib/grade-import.ts";
import { calculateGrade } from "../src/lib/grades.ts";

test("bilingual descriptions retain a stated study split, GPA goal, and interests", () => {
  assert.deepEqual(interpretPreferenceDescription("学业占 70%，社团 30%。希望 GPA 3.6，多参加摄影社团。"),
    { learning: 70, interests: ["Arts", "Community"], gpaGoal: 3.6 });
  assert.deepEqual(interpretPreferenceDescription("I'm aiming for a 3.7 GPA; prioritize coursework. I'd like photography, but I don't want climbing."),
    { learning: 70, interests: ["Arts"], gpaGoal: 3.7 });
  assert.deepEqual(interpretPreferenceDescription("40% academics, 80% campus life. My goal is GPA 5.6."),
    { learning: null, interests: [], gpaGoal: null });
  assert.equal(interpretPreferenceDescription("100% campus life").learning, 0);
  assert.equal(interpretPreferenceDescription("I like it here.").gpaGoal, null);
});

test("stored setup is optional and provider output cannot invent unknown interests or scores", () => {
  assert.equal(normalizePreferences({ learning: 40, interests: ["Sports"] }).setup, undefined);
  const setup = normalizePreferences({ setup: { description: "Photography", gpaGoal: 3.5, gradeGuidance: true, complete: true, mode: "local" } }).setup;
  assert.equal(setup?.gradeGuidance, true);
  assert.equal(setup?.gpaGoal, 3.5);
  assert.equal(readAIPreferenceProposal({ learning: 130, interests: ["Arts"] }), null);
  assert.equal(readAIPreferenceProposal({ learning: 70, interests: ["Other"] }), null);
});

test("a local grade CSV handles quoted names, ungraded items, and invalid percentages", () => {
  const book = parseGradeCsv('assessment,weight,actual\r\n"Completed, part A",80%,90\r\nFinal exam,20,');
  assert.equal(book.entries[0].name, "Completed, part A");
  assert.equal(book.entries[1].actual, null);
  assert.equal(book.example, false);
  assert.equal(book.targetTotal, null);
  assert.equal(calculateGrade({ ...book, targetTotal: 90 }).required, 90);
  assert.equal(calculateGrade({ ...book, targetTotal: 94 }).state, "impossible");
  assert.throws(() => parseGradeCsv("assessment,weight,actual\nLab,0.5,110"), /between 0 and 100/);
});
