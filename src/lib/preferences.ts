import { INTERESTS } from "./types.ts";
import type { CampusItem, Interest, PreferenceDecision, PreferenceFact, Preferences } from "./types.ts";

export const PREFERENCE_SCENARIOS: { id: string; prompt: string; left: PreferenceFact & { title: string; text: string; icon: string }; right: PreferenceFact & { title: string; text: string; icon: string } }[] = [
  { id: "talk-climbing", prompt: "A talk or a climb?", left: { title: "An AI talk", text: "Explore a new idea.", icon: "cap", category: "learning", interests: ["AI & tech"] }, right: { title: "Indoor climbing", text: "Move, recharge, try a new route.", icon: "mountain", category: "life", interests: ["Sports"] } },
  { id: "research-art", prompt: "Make something, or see something new?", left: { title: "A research workshop", text: "Get hands-on with a new project.", icon: "research", category: "learning", interests: ["Research", "Engineering"] }, right: { title: "A gallery visit", text: "Find a different perspective.", icon: "palette", category: "life", interests: ["Arts"] } },
  { id: "career-community", prompt: "Which invitation would you take?", left: { title: "A career conversation", text: "Meet someone in your field.", icon: "briefcase", category: "learning", interests: ["Career"] }, right: { title: "A club social", text: "Spend time with new people.", icon: "people", category: "life", interests: ["Community"] } },
  { id: "review-rehearsal", prompt: "A review session or a club rehearsal?", left: { title: "Quiz review", text: "Practice the material with your classmates.", icon: "book", category: "learning", interests: [] }, right: { title: "Club rehearsal", text: "Make progress with your arts group.", icon: "palette", category: "life", interests: ["Arts", "Community"] } },
  { id: "study-volunteer", prompt: "An assignment block or a volunteer shift?", left: { title: "Work on the assignment", text: "Use a quiet block to finish the next milestone.", icon: "book", category: "learning", interests: [] }, right: { title: "Volunteer with your club", text: "Join the group for a community shift.", icon: "people", category: "life", interests: ["Community"] } }
];

function fact(value: unknown): PreferenceFact | null {
  if (!value || typeof value !== "object") return null;
  const v = value as PreferenceFact;
  if (!["learning", "life"].includes(v.category) || !Array.isArray(v.interests)) return null;
  return { category: v.category, interests: INTERESTS.filter(i => v.interests.includes(i)) };
}
export function normalizeChoices(value: unknown): Pick<Preferences, "scenarioAnswers" | "decisions"> {
  const v = (value && typeof value === "object" ? value : {}) as Preferences;
  const answers: NonNullable<Preferences["scenarioAnswers"]> = {};
  if (v.scenarioAnswers && typeof v.scenarioAnswers === "object") for (const q of PREFERENCE_SCENARIOS) {
    const answer = v.scenarioAnswers[q.id];
    if (["left", "right", "depends"].includes(answer)) answers[q.id] = answer;
  }
  const decisions: PreferenceDecision[] = [];
  if (Array.isArray(v.decisions)) for (const d of v.decisions.slice(-100)) {
    if (!d || typeof d.key !== "string" || !d.key || d.key.length > 500) continue;
    const chosen = fact(d.chosen); const other = fact(d.other);
    if (chosen && other) { const old = decisions.findIndex(p => p.key === d.key); if (old >= 0) decisions.splice(old, 1); decisions.push({ key: d.key, chosen, other }); }
  }
  return { ...(Object.keys(answers).length ? { scenarioAnswers: answers } : {}), ...(decisions.length ? { decisions: decisions.slice(-30) } : {}) };
}
function* choicePairs(p: Preferences): Generator<[PreferenceFact, PreferenceFact]> {
  for (const q of PREFERENCE_SCENARIOS) {
    const answer = p.scenarioAnswers?.[q.id];
    if (answer === "left" || answer === "right") yield [q[answer], q[answer === "left" ? "right" : "left"]];
  }
  for (const d of p.decisions || []) yield [d.chosen, d.other];
}

export function preferenceAffinity(item: PreferenceFact, p: Preferences): number {
  const similarity = (option: PreferenceFact) => (item.category === option.category ? 2 : 0) + Math.min(2, item.interests.filter(i => option.interests.includes(i)).length) * 8;
  let score = 0;
  for (const [chosen, other] of choicePairs(p)) score += similarity(chosen) - similarity(other);
  return Math.max(-30, Math.min(30, score));
}

export interface LearnedPreferences {
  emphasis: PreferenceFact["category"] | null;
  interests: Interest[];
}

export function summarizeChoices(p: Preferences): LearnedPreferences | undefined {
  const pairs = [...choicePairs(p)];
  const balance = pairs.reduce((score, [chosen, other]) => score + (chosen.category === other.category ? 0 : chosen.category === "learning" ? 1 : -1), 0);
  const interests = INTERESTS.map(interest => ({
    interest, score: pairs.reduce((sum, [chosen, other]) => sum + Number(chosen.interests.includes(interest)) - Number(other.interests.includes(interest)), 0)
  })).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(entry => entry.interest);
  const emphasis = balance >= 2 ? "learning" : balance <= -2 ? "life" : null;
  return emphasis || interests.length ? { emphasis, interests } : undefined;
}

export function readLearnedPreferences(value: unknown): LearnedPreferences | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Partial<LearnedPreferences>;
  if (v.emphasis !== null && v.emphasis !== "learning" && v.emphasis !== "life") return undefined;
  const interests = v.interests;
  if (!Array.isArray(interests) || interests.length > 3 || interests.some(interest => !INTERESTS.includes(interest))) return undefined;
  return { emphasis: v.emphasis, interests: [...new Set(interests)] };
}

export function rememberPreference(p: Preferences, key: string, chosen: PreferenceFact, other: PreferenceFact): void {
  const compact = (v: PreferenceFact): PreferenceFact => ({ category: v.category, interests: [...v.interests] });
  p.decisions = [...(p.decisions || []).filter(d => d.key !== key), { key, chosen: compact(chosen), other: compact(other) }].slice(-30);
}
export function activityFact(item: CampusItem): PreferenceFact { return { category: item.category, interests: item.interests }; }
