import { ADVICE_KINDS, MAX_ADVICE_FACTS, readAdviceAnswer } from "../../lib/advice.ts";
import type { AdviceAnswer, AdviceFact, AdviceInput } from "../../lib/advice.ts";
import { CAMPUS_TIMEZONE, validDay, validTime } from "../../lib/dates.ts";
import { adviceModelInput } from "../../lib/model-privacy.ts";
import { readLearnedPreferences } from "../../lib/preferences.ts";
import { INTERESTS } from "../../lib/types.ts";
import { requestStructuredOutput } from "./responses.ts";

const textWithin = (value: unknown, limit: number): value is string => typeof value === "string" && Boolean(value.trim()) && value.length <= limit;

export function validateAdviceInput(value: unknown): AdviceInput | null {
  if (!value || typeof value !== "object") return null;
  const v = value as AdviceInput;
  if (!textWithin(v.question, 2000) || (v.previousQuestion !== null && !textWithin(v.previousQuestion, 2000)) ||
      !validDay(v.today) || (v.date !== null && !validDay(v.date)) || !validDay(v.start) || !validDay(v.end) ||
      v.end < v.start || typeof v.truncated !== "boolean" || !v.preferences || !Number.isFinite(v.preferences.learning) ||
      v.preferences.learning < 0 || v.preferences.learning > 100 || !Array.isArray(v.preferences.interests) ||
      v.preferences.interests.length > INTERESTS.length || v.preferences.interests.some(interest => !INTERESTS.includes(interest)) ||
      !Array.isArray(v.facts) || v.facts.length > MAX_ADVICE_FACTS) return null;
  const facts: AdviceFact[] = [];
  for (const f of v.facts) {
    if (!f || !textWithin(f.title, 200) || !ADVICE_KINDS.includes(f.kind) || !validDay(f.date) || f.date < v.start || f.date > v.end ||
        (f.time !== null && !validTime(f.time)) || (f.endTime !== null && !validTime(f.endTime)) ||
        (f.endDate !== null && !validDay(f.endDate)) || (f.course !== null && !textWithin(f.course, 100)) ||
        typeof f.deadline !== "boolean" || typeof f.example !== "boolean" || typeof f.needsReview !== "boolean") return null;
    facts.push({ title: f.title, kind: f.kind, date: f.date, time: f.time, endTime: f.endTime, endDate: f.endDate,
      course: f.course, deadline: f.deadline, example: f.example, needsReview: f.needsReview });
  }
  return { question: v.question.trim(), previousQuestion: v.previousQuestion, today: v.today, date: v.date,
    start: v.start, end: v.end, truncated: v.truncated, preferences: { learning: v.preferences.learning, interests: v.preferences.interests, learned: readLearnedPreferences(v.preferences.learned) }, facts };
}

export async function generateAdvice(input: AdviceInput, signal?: AbortSignal): Promise<AdviceAnswer> {
  const text = await requestStructuredOutput({
    name: "campus_schedule_advice", maxOutputTokens: 700, signal,
    instructions: `You are an academic and personal planning assistant. Answer in the language of the student's question. It is ${input.today} in ${CAMPUS_TIMEZONE}. Answer in at most three short paragraphs.
Use only the supplied calendar facts and details explicitly given by the student. Calendar facts use generic kinds and numbers because names are private. Refer to them by kind and time, and never invent titles. Facts marked deadline show when a task is due. The supplied date is a parsed hint. If the student gives conflicting dates or the exact time is essential and unknown, ask a short clarifying question.
For attendance decisions, consider actual overlaps, commitments the next day, and approaching coursework. Explain a practical tradeoff such as attending briefly, setting aside study time in advance, or declining if it would displace a commitment. Treat sleep, travel, and time needed for preparation as uncertain unless stated. Respect the student's stated preferences first. Learned tags and emphasis are weak signals from previous choices and do not predict what the student will do. Keep confirmed deadlines and assessments visible. Leave the decision with the student.
Report a direct conflict only when the date and times support it. If a source needs review, say that its details are uncertain. Mark fictional calendar evidence as example data. The supplied dates cover a limited part of the student's schedule. Never infer that an empty calendar is proof the student is free. Do not create, edit, or cancel plans. Only output plain text and the numbered references of facts used in the answer.`,
    input: adviceModelInput(input),
    schema: { type: "object", additionalProperties: false, required: ["text", "references"], properties: {
      text: { type: "string" }, references: { type: "array", items: { type: "integer" } }
    } }
  });
  const answer = text && readAdviceAnswer(JSON.parse(text), input.facts.length);
  if (!answer) throw new Error("The AI response did not contain usable advice and references.");
  return answer;
}
