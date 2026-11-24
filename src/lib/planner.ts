import type { AppData, CampusItem, PersonalEvent, PlannerData } from "./types.ts";
import { addDays, dayKey, validDay, validTime } from "./dates.ts";
import { isCurrentNotice } from "./notice-changes.ts";

export interface PlannerEntry {
  id: string; itemId?: string; eventId?: string; date: string; title: string;
  time: string | null; location: string | null; course: string | null; example: boolean;
  tone: "course" | "assignment" | "exam" | "activity" | "personal";
}
export const emptyPlanner = (): PlannerData => ({ collapsed: true, activityMode: "focus", activityIds: [], skippedIds: [], events: [] });
export function validatePersonalEvent(value: unknown): PersonalEvent | null {
  if (!value || typeof value !== "object") return null;
  const v = value as PersonalEvent;
  if (typeof v.id !== "string" || !v.id || typeof v.title !== "string" || !v.title.trim() || v.title.length > 160 || !validDay(v.date)) return null;
  if (v.time !== null && !validTime(v.time) || v.endTime !== null && !validTime(v.endTime)) return null;
  if (v.endTime && (!v.time || v.endTime <= v.time)) return null;
  if (!["none", "weekly"].includes(v.repeat) || !Array.isArray(v.weekdays) || v.weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return null;
  if (v.repeat === "weekly" && !v.weekdays.length || v.until !== null && (!validDay(v.until) || v.until < v.date)) return null;
  if (typeof v.createdAt !== "string" || !Number.isFinite(Date.parse(v.createdAt)) || typeof v.originalText !== "string") return null;
  return { id: v.id.slice(0, 120), title: v.title.trim(), date: v.date, time: v.time, endTime: v.endTime,
    location: typeof v.location === "string" ? v.location.slice(0, 200) : null, repeat: v.repeat,
    weekdays: [...new Set(v.weekdays)].sort(), until: v.until, category: v.category === "course" ? "course" : "personal",
    createdAt: v.createdAt, originalText: v.originalText.slice(0, 4000), example: v.example === true };
}
export function normalizePlanner(value: unknown, itemIds: Set<string>): PlannerData {
  const v = (value && typeof value === "object" ? value : {}) as Partial<PlannerData>;
  const ids = (a: unknown) => Array.isArray(a) ? [...new Set(a.filter((id): id is string => typeof id === "string" && itemIds.has(id)))] : [];
  const activityIds = ids(v.activityIds);
  return { collapsed: typeof v.collapsed === "boolean" ? v.collapsed : true, activityMode: v.activityMode === "grid" ? "grid" : "focus", hideExamples: v.hideExamples === true, activityIds, skippedIds: ids(v.skippedIds).filter(id => !activityIds.includes(id)),
    events: Array.isArray(v.events) ? v.events.slice(0, 500).map(validatePersonalEvent).filter((e): e is PersonalEvent => e !== null) : [] };
}
export function isAcademic(item: CampusItem): boolean {
  return Boolean(item.academicType || item.course || item.category === "learning" && item.deadline);
}
export function plannerEntries(data: AppData, start: string, count = 21, hideExamples = false): PlannerEntry[] {
  const end = addDays(start, Math.max(1, Math.min(count, 90)) - 1);
  const entries: PlannerEntry[] = [];
  for (const i of data.items) {
    if (!isCurrentNotice(i) || i.completed || i.eventStatus === "cancelled" || hideExamples && i.mode === "example") continue;
    if (!isAcademic(i) && !(data.planner?.activityIds || []).includes(i.id)) continue;
    const dates = [{ date: i.date, time: i.time, deadline: false }, { date: i.deadline, time: i.deadlineTime, deadline: true }];
    for (const d of dates) {
      if (!d.date || d.date < start || d.date > end) continue;
      entries.push({ id: `${i.id}:${d.deadline ? "deadline" : "event"}`, itemId: i.id, date: d.date, title: i.title,
        time: d.time, location: i.location, course: i.course || null, example: i.mode === "example",
        tone: i.academicType === "exam" || i.academicType === "quiz" ? "exam" : isAcademic(i) ? d.deadline || i.academicType === "homework" ? "assignment" : "course" : "activity" });
    }
  }
  for (const e of data.planner?.events || []) {
    if (hideExamples && e.example) continue;
    for (let n = 0; n < count && n < 90; n++) {
      const date = addDays(start, n);
      if (date < e.date || e.until && date > e.until) continue;
      if (e.repeat === "none" ? date !== e.date : !e.weekdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
      entries.push({ id: `${e.id}:${date}`, eventId: e.id, date, title: e.title, time: e.time, location: e.location,
        course: null, example: e.example, tone: e.category === "course" ? "course" : "personal" });
    }
  }
  return entries.sort((a, b) => `${a.date}T${a.time || "00:00"}`.localeCompare(`${b.date}T${b.time || "00:00"}`));
}

const weekdayName = /(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)/i;
const englishDays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const chineseDays: Record<string, number> = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 0 };
export interface PlanParseResult { events: PersonalEvent[]; message: string; }
// Deliberately bounded local scheduling commands. No model output or invented times.
export function parsePlannerRequest(input: string, now = new Date()): PlanParseResult {
  const text = input.trim().slice(0, 2000); const chinese = /[\u3400-\u9fff]/.test(text);
  const fail = (message: string): PlanParseResult => ({ events: [], message });
  if (/\b(delete|remove|cancel)\b|删除|取消/.test(text.toLowerCase())) return fail(chinese ? "点击日历中的安排，可以编辑或移除。你也可以告诉我想添加什么。" : "Open a calendar event to edit or remove it. Tell me what you’d like to add.");
  const clauses = text.split(/(?:[;；\n。]+|[,，]\s*(?=(?:我|然后|以后|从现在起|and\s+)?(?:每|every))|(?=每(?:个)?(?:周|星期|礼拜)))/i).map(s => s.trim()).filter(s => s && !/^(我|以后|我以后|从现在起|请|请帮我|帮我|然后|and)$/i.test(s));
  const events: PersonalEvent[] = [];
  for (const clause of clauses.slice(0, 6)) {
    const weeklyCN = clause.match(/每(?:个)?(?:周|星期|礼拜)([一二三四五六日天1-7](?:[、和及,，][一二三四五六日天1-7])*)/);
    const weeklyEN = clause.match(new RegExp(`every\\s+(${weekdayName.source}(?:\\s*(?:and|,)\\s*${weekdayName.source})*)`, "i"));
    let weekdays: number[] = [];
    if (weeklyCN) weekdays = [...weeklyCN[1]].filter(c => c in chineseDays).map(c => chineseDays[c]);
    else if (weeklyEN) weekdays = [...weeklyEN[1].matchAll(new RegExp(weekdayName.source, "gi"))].map(m => englishDays.indexOf(m[0].slice(0, 3).toLowerCase()));
    const explicitDate = clause.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
    let date = explicitDate || (/明天|\btomorrow\b/i.test(clause) ? addDays(dayKey(now), 1) : /今天|\btoday\b/i.test(clause) ? dayKey(now) : null);
    if (!weekdays.length && !date) continue;
    if (date && !validDay(date)) return fail(chinese ? "这个日期不存在，请使用 YYYY-MM-DD 格式。" : "That date doesn’t exist. Use YYYY-MM-DD.");
    const timeEN = clause.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    const timeCN = clause.match(/(早上|上午|中午|下午|傍晚|晚上|晚间)?\s*(\d{1,2})[点时](半|\d{1,2}分?)?/);
    const time24 = clause.match(/\b([0-2]?\d):([0-5]\d)\b/);
    let time: string | null = null; let timeMatch = "";
    if (timeEN) { const h = Number(timeEN[1]); if (h < 1 || h > 12) return fail("Use a valid time, such as 6 PM or 18:00."); time = `${String(h % 12 + (/pm/i.test(timeEN[3]) ? 12 : 0)).padStart(2, "0")}:${timeEN[2] || "00"}`; timeMatch = timeEN[0]; }
    else if (timeCN) { let h = Number(timeCN[2]); if (/下午|傍晚|晚上|晚间/.test(timeCN[1] || "") && h < 12) h += 12; if (/早上|上午/.test(timeCN[1] || "") && h === 12) h = 0; time = `${String(h).padStart(2, "0")}:${timeCN[3] === "半" ? "30" : String(parseInt(timeCN[3] || "0", 10)).padStart(2, "0")}`; timeMatch = timeCN[0]; }
    else if (time24) { time = `${time24[1].padStart(2, "0")}:${time24[2]}`; timeMatch = time24[0]; }
    if (time && !validTime(time)) return fail(chinese ? "时间需要在 00:00 到 23:59 之间。" : "Use a time between 00:00 and 23:59.");
    // Ambiguous day periods and time ranges need explicit correction rather than guessing.
    const timeText = explicitDate ? clause.replace(explicitDate, "") : clause;
    if ((!time && /早上|上午|中午|下午|晚上|\bat\s+\d|\b(?:morning|afternoon|evening)\b/i.test(clause)) || timeCN && !timeCN[1] && Number(timeCN[2]) >= 1 && Number(timeCN[2]) <= 12 || /(?:\d|点|am|pm)\s*(?:-|–|到|至)\s*\d/i.test(timeText)) return fail(chinese ? "请写清楚开始时间，例如“每周五晚上7点参加羽毛球”。时间段可以在添加后编辑。" : "Please give one explicit start time, such as “Badminton every Friday at 7 PM”. You can edit the end time afterward.");
    const locationMatch = clause.match(/(?:地点|location)\s*[:：]\s*(.+)$/i);
    let title = clause.replace(weeklyCN?.[0] || weeklyEN?.[0] || /$^/, "").replace(timeMatch || /$^/, "");
    if (explicitDate) title = title.replace(explicitDate, "");
    if (locationMatch) title = title.replace(locationMatch[0], "");
    title = title.replace(/\b(?:today|tomorrow|at|on)\b/gi, " ").replace(/^(?:请帮我|帮我|请|我|以后|从现在起|都要|要|参加|添加|安排|记得|然后|，|,|\s)+/g, "").replace(/^(?:add|schedule|plan|attend|and)\s+/i, "").replace(/[，,;；。\s]+$/g, "").trim();
    if (!title || title.length > 160) return fail(chinese ? "告诉我活动名称，例如“每周五晚上7点打羽毛球”。" : "Include an activity name, for example “Badminton every Friday at 7 PM”.");
    date ||= dayKey(now);
    if (weekdays.length) { for (let n = 0; n < 7; n++) { const candidate = addDays(date, n); if (weekdays.includes(new Date(`${candidate}T12:00:00Z`).getUTCDay())) { date = candidate; break; } } }
    events.push({ id: `plan-${crypto.randomUUID()}`, title, date, time, endTime: null,
      location: locationMatch?.[1].trim().slice(0, 200) || null, repeat: weekdays.length ? "weekly" : "none", weekdays: [...new Set(weekdays)], until: null,
      category: /上课|课程|lecture|class\b/i.test(title) ? "course" : "personal", originalText: text, createdAt: now.toISOString(), example: false });
  }
  if (!events.length) return fail(chinese ? "我可以整理每周安排和指定日期。试试：“每周五晚上7点打羽毛球”或“2026-12-01 18:00 读书会”。也可以点日历上的 + 手动添加。" : "I can organize weekly plans and dated events. Try “Badminton every Friday at 7 PM” or “Book club 2026-12-01 at 6 PM”. You can also use + on the calendar.");
  return { events, message: chinese ? "安排已整理好。确认下面的名称和时间后，就可以加入日历。" : "Here’s your plan. Check the details below, then add it to your calendar." };
}
