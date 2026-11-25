import { addDays, dayKey, prettyTime, validDay } from "./dates.ts";
import { summarizeChoices } from "./preferences.ts";
import type { LearnedPreferences } from "./preferences.ts";
import { plannerEntries } from "./planner.ts";
import type { AppData, Interest } from "./types.ts";

export const MAX_ADVICE_FACTS = 48;
export const ADVICE_KINDS = ["course", "activity", "personal", "assignment", "deadline", "quiz", "exam", "office_hours"] as const;
export interface AdviceFact {
  title: string;
  kind: (typeof ADVICE_KINDS)[number];
  date: string;
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  course: string | null;
  deadline: boolean;
  example: boolean;
  needsReview: boolean;
}
export interface AdviceInput {
  question: string;
  previousQuestion: string | null;
  today: string;
  date: string | null;
  start: string;
  end: string;
  truncated: boolean;
  preferences: { learning: number; interests: Interest[]; learned?: LearnedPreferences };
  facts: AdviceFact[];
}
export interface AdviceAnswer { text: string; references: number[]; }
export interface AdviceSource { fact: AdviceFact; itemId?: string; }

const weekdaysEN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const weekdaysCN = ["日", "一", "二", "三", "四", "五", "六"];
const followUp = /^(?:那[如果要可提我]?|如果|要是|假如|what if\b|and if\b|how about\b)/i;
const decision = /要不要|要不去|去不去|该不该|合适吗|可以吗|行不行|能不能|建议|值不值得|你觉得|\b(?:should|recommend|worth it|good idea)\b|\b(?:can|could)\s+i\s+(?:go|attend|fit|make)\b/i;
const chinese = /[\u3400-\u9fff]/;

export function isAdviceQuestion(text: string): boolean {
  if (/^(?:请\s*)?(?:帮我)?(?:添加|加入|记到|加到|记下)|^(?:(?:can|could|would) you )?(?:please )?(?:add|schedule|put|remove|delete|cancel)\b|^(?:取消|删除)/i.test(text)) return false;
  return decision.test(text) || followUp.test(text) || /[?？]|呢\s*$|有空|什么时候|有什么|有没有|怎么安排|怎么排|怎么办|怎么准备|如何|^(?:what|when|which|how|am|is|are|do|does|can|will|would)\b/i.test(text);
}

function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

function dayOfWeek(today: string, day: number, weeks: number): string {
  const current = weekday(today);
  if (!weeks) return addDays(today, (day - current + 7) % 7);
  const daysSinceMonday = (current + 6) % 7;
  const targetFromMonday = (day + 6) % 7;
  return addDays(today, weeks * 7 + targetFromMonday - daysSinceMonday);
}

export function upcomingSaturday(today: string): string {
  return dayOfWeek(today, 6, 0);
}

function questionDate(text: string, today: string): string | null {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso) return validDay(iso) ? iso : null;
  const relative = text.match(/今天|今晚|明天|后天|\b(?:today|tonight|tomorrow)\b/i)?.[0].toLowerCase();
  if (relative) return addDays(today, relative === "后天" ? 2 : ["明天", "tomorrow"].includes(relative) ? 1 : 0);
  const cn = text.match(/(下下|下|本|这)?个?(?:周|星期|礼拜)\s*([一二三四五六日天末])/);
  if (cn) {
    const index = cn[2] === "末" ? 6 : cn[2] === "天" ? 0 : weekdaysCN.indexOf(cn[2]);
    return dayOfWeek(today, index, cn[1] === "下下" ? 2 : cn[1] === "下" ? 1 : 0);
  }
  const en = text.match(/\b(?:(this|next)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend)\b/i);
  if (!en) return null;
  return dayOfWeek(today, en[2].toLowerCase() === "weekend" ? 6 : weekdaysEN.indexOf(en[2].toLowerCase()), en[1]?.toLowerCase() === "next" ? 1 : 0);
}

export function buildAdviceInput(data: AppData, question: string, now: Date, includeExamples: boolean, previous?: Pick<AdviceInput, "question" | "date">): { input: AdviceInput; sources: AdviceSource[] } {
  const today = dayKey(now);
  const isFollowUp = Boolean(previous && (followUp.test(question) || /(?:呢|instead|leave early)[?？]?$/i.test(question)));
  const date = questionDate(question, today) || (isFollowUp ? previous?.date || null : null);
  const anchor = date || today;
  // Start a day earlier for events running past midnight.
  const start = addDays(anchor, -1);
  const end = addDays(anchor, 20);
  const items = new Map(data.items.map(item => [item.id, item]));
  const events = new Map(data.planner.events.map(event => [event.id, event]));
  const available: AdviceSource[] = plannerEntries(data, start, 22, !includeExamples).map(entry => {
    const item = entry.itemId ? items.get(entry.itemId) : undefined;
    const event = entry.eventId ? events.get(entry.eventId) : undefined;
    const isDeadline = Boolean(item && entry.id.endsWith(":deadline"));
    const kind = item?.academicType === "quiz" || item?.academicType === "exam" || item?.academicType === "office_hours" ? item.academicType : isDeadline ? "deadline" : entry.tone;
    return {
      itemId: entry.itemId,
      fact: { title: entry.title.slice(0, 200), kind, date: entry.date, time: entry.time, course: entry.course,
        endDate: isDeadline ? null : item?.endDate || null,
        endTime: isDeadline ? null : item?.endTime || event?.endTime || null,
        deadline: isDeadline, example: entry.example, needsReview: item?.reviewState === "conflict" }
    };
  });
  const dayAfter = addDays(anchor, 1);
  const priority = (f: AdviceFact) => f.date >= start && f.date <= dayAfter ? 0 : ["quiz", "exam", "deadline", "assignment"].includes(f.kind) ? 1 : 2;
  // Preserve near-term commitments and upcoming coursework when a calendar is dense.
  const sources = [...available].sort((a, b) => priority(a.fact) - priority(b.fact)).slice(0, MAX_ADVICE_FACTS);
  return { input: { question, previousQuestion: isFollowUp ? previous?.question || null : null, today, date, start, end,
    truncated: available.length > sources.length, preferences: { learning: data.preferences.learning, interests: data.preferences.interests, learned: summarizeChoices(data.preferences) },
    facts: sources.map(source => source.fact) }, sources };
}

export function readAdviceAnswer(value: unknown, factCount: number): AdviceAnswer | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<AdviceAnswer>;
  if (typeof v.text !== "string" || !v.text.trim() || v.text.length > 1500 || !Array.isArray(v.references) || v.references.length > 8 ||
      v.references.some(ref => !Number.isInteger(ref) || ref < 1 || ref > factCount)) return null;
  return { text: v.text.trim(), references: [...new Set(v.references)] };
}

function labelDate(date: string, zh: boolean): string {
  return new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function localAdvice(input: AdviceInput): AdviceAnswer {
  const { question, previousQuestion, date, today, facts, end, truncated } = input;
  const zh = chinese.test(question);
  const assessment = (f: AdviceFact) => f.kind === "quiz" || f.kind === "exam";
  const work = (f: AdviceFact) => f.deadline || f.kind === "assignment";
  const commitment = (f: AdviceFact) => !work(f) && f.kind !== "office_hours";
  const references = (selected: AdviceFact[]) => [...new Set(selected)].map(fact => facts.indexOf(fact) + 1);
  const list = (selected: AdviceFact[]) => selected.map(f => {
    const time = f.time ? ` ${zh ? f.time : prettyTime(f.time)}` : "";
    return `${labelDate(f.date, zh)}${time} · ${f.title}${f.needsReview ? (zh ? "（时间待核对）" : " (check details)") : ""}`;
  }).join("\n");
  const future = facts.filter(f => f.date >= (date || today));
  const isDecision = decision.test(question) || Boolean(previousQuestion && decision.test(previousQuestion));
  if (isDecision && !date) return { text: zh ? "你说的是哪一天？告诉我日期，有大致的开始和结束时间也可以。我会一起看当天安排、第二天的事和接下来的作业测验。" : "Which day are you considering? A rough start and end time will also help. I can look at that day, the next day, and upcoming coursework.", references: [] };

  if (isDecision && date) {
    const nextDate = addDays(date, 1);
    const sameDay = facts.filter(f => commitment(f) && f.date <= date && (f.endDate || f.date) >= date).slice(0, 2);
    const nextDay = facts.filter(f => commitment(f) && f.date === nextDate).slice(0, 2);
    const due = future.filter(f => work(f) && f.date <= nextDate).slice(0, 2);
    const quiz = future.find(f => assessment(f) && f.date > nextDate);
    const used = [...sameDay, ...nextDay, ...due, ...(quiz ? [quiz] : [])];
    if (!used.length) return { text: zh ? `按 ${labelDate(date, true)} 看，已记录的日历和作业中没找到当天或次日的安排，也没找到接下来的测验。你可以按自己的时间决定。` : `For ${labelDate(date, false)}, I found no recorded plans for that day or the next day and no upcoming assessment in this view. You can decide based on your time.`, references: [] };
    const caution = sameDay.length || nextDay.length || due.length;
    const task = due.find(f => !f.needsReview);
    const tomorrow = nextDay.find(f => !f.needsReview);
    const study = quiz && !quiz.needsReview ? quiz : null;
    const { learning, learned } = input.preferences;
    const favorsLearning = learning >= 70 || (learning >= 50 && learned?.emphasis === "learning");
    const preferredTime = favorsLearning && (task || sameDay.some(f => assessment(f) && !f.needsReview));
    const recommendation = zh
      ? preferredTime ? "我会先安排好课业，再看还有没有时间去。" : "可以考虑短去，给已有安排留足时间。"
      : preferredTime ? "I’d make time for coursework first, then see if there’s room to go." : "A short visit could fit if you protect time for the plans below.";
    const reasons = zh
      ? [tomorrow && `第二天${tomorrow.time ? ` ${tomorrow.time}` : ""} 有${tomorrow.title.slice(0, 48)}。`,
        task && `${labelDate(task.date, true)}有课业截止。`,
        study && `也给${labelDate(study.date, true)}的${study.kind === "quiz" ? "小测" : "考试"}留一段复习时间。`,
        caution && "如果聚会会挤掉这些安排，建议早点走，或者这次先不去。"]
      : [tomorrow && `You have ${tomorrow.title.slice(0, 60)} the next day${tomorrow.time ? ` at ${prettyTime(tomorrow.time)}` : ""}.`,
        task && `Coursework is due ${labelDate(task.date, false)}.`,
        study && `Set aside study time for the ${study.kind} on ${labelDate(study.date, false)}.`,
        caution && "If staying late would crowd out any of that, leave early or skip this one."];
    return { text: `${labelDate(date, zh)}${zh ? "，" : ". "}${recommendation}\n\n${reasons.filter(Boolean).join(zh ? "" : " ")}`, references: references(used) };
  }

  const asksAboutAssessments = /\b(?:quiz|quizzes|exams?|midterm)\b|小测|考试/i.test(question);
  const asksAboutWork = /\b(?:homework|assignments?|deadlines?)\b|作业|截止/i.test(question);
  const range = date && /周末|weekend/i.test(question) ? addDays(date, 1) : date;
  const relevant = future.filter(f => (!range || f.date <= range) && (!asksAboutAssessments || assessment(f)) && (!asksAboutWork || asksAboutAssessments || work(f)));
  const selected = relevant.slice(0, 6);
  const heading = date ? labelDate(date, zh) : zh ? `到 ${labelDate(end, true)}` : `Through ${labelDate(end, false)}`;
  const more = relevant.length > selected.length || truncated ? (zh ? "\n打开日历或作业列表可以看其余条目。" : "\nOpen Calendar or Coursework to see the rest.") : "";
  const text = selected.length ? `${heading}${zh ? "，我查到这些已记录的安排。" : ", here’s what I found in your saved schedule."}\n\n${list(selected)}${more}`
    : `${heading}${zh ? "，没有找到符合这条问题的已记录安排。" : ", I found no saved entries matching that question."}${more}`;
  return { text, references: references(selected) };
}
