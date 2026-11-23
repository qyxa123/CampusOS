import type { CampusItem, ImportInput, Interest } from "../../lib/types.ts";
import { validDay, validTime } from "../../lib/dates.ts";
import { safeUrl } from "../../lib/validation.ts";
import { academicType } from "../../lib/importance.ts";

const TAG_RULES: [Interest, RegExp][] = [
  ["Engineering", /engineer|sensor|microcontroller|hardware|robot|embedded|breadboard|电路|工程|传感器/i],
  ["AI & tech", /\bai\b|artificial intelligence|software|coding|hackathon|programming|人工智能|编程/i],
  ["Research", /research|laboratory|\blab\b|thesis|科研|实验室/i],
  ["Career", /career|internship|résumé|resume|recruit|scholarship|职业|实习|奖学金/i],
  ["Sports", /sport|badminton|basketball|running|run club|fitness|hiking|recreation|羽毛球|运动|篮球/i],
  ["Arts", /\bart\b|arts|music|concert|gallery|museum|film|theatre|音乐|电影|艺术/i],
  ["Community", /community|volunteer|meetup|social|friends|club|社区|社团|志愿|聚会/i]
];
export function parseTime(text: string | undefined): string | null {
  if (!text) return null;
  const m = text.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:ET|EST|EDT|Eastern)?$/i);
  if (!m) return null;
  if (!m[2] && !m[3]) return null;
  let h = Number(m[1]); const minutes = Number(m[2] || 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = h % 12 + (m[3].toLowerCase() === "pm" ? 12 : 0); }
  const result = `${String(h).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return validTime(result) ? result : null;
}
export function extractLocal(input: ImportInput, now = new Date()): CampusItem[] {
  return input.text.split(/\n\s*-{3,}\s*\n/).filter(s => s.trim()).slice(0, 12).map((raw, index) => {
    const lines = raw.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const field = (label: string) => lines.find(s => new RegExp(`^(?:${label})\\s*[:：]`, "i").test(s))?.replace(/^[^:：]*[:：]\s*/, "");
    const title = (field("title|subject|标题|主题") || lines[0] || "Imported notice").slice(0, 160);
    const content = lines.filter(s => !/^(title|subject|date|time|location|deadline|deadline time|url|link|标题|主题|日期|时间|地点|截止日期)\s*[:：]/i.test(s)).join(" ");
    const interests = TAG_RULES.filter(([, pattern]) => pattern.test(raw)).map(([tag]) => tag);
    const explicitCategory = field("category|分类");
    const life = /^(life|生活)$/i.test(explicitCategory || "") || (!/^(learning|学习)$/i.test(explicitCategory || "") && interests.some(i => ["Sports", "Arts", "Community"].includes(i)) && !interests.some(i => ["Engineering", "AI & tech", "Research", "Career"].includes(i)));
    const dateText = field("date|日期");
    const deadlineText = field("deadline|截止日期");
    const dayFrom = (text: string | undefined) => { const day = text?.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]; return validDay(day) ? day : null; };
    const date = dayFrom(dateText);
    const deadline = dayFrom(deadlineText);
    return {
      id: `import-${crypto.randomUUID()}`, title, summary: (content || title).slice(0, 320),
      category: life ? "life" : "learning",
      kind: deadline ? "deadline" : /apply|application|internship|scholarship|招募|申请/.test(raw.toLowerCase()) ? "opportunity" : date ? "event" : "announcement",
      interests, date, time: date ? parseTime(field("time|时间")) : null,
      deadline, deadlineTime: deadline ? parseTime(field("deadline time|截止时间")) : null,
      location: field("location|venue|地点")?.slice(0, 200) || null,
      sourceKind: input.sourceKind, sourceName: input.sourceName,
      sourceUrl: input.sourceUrl || safeUrl(field("url|link|链接")), originalText: raw.trim(),
      mode: "local", importedAt: new Date(now.getTime() + index).toISOString()
      , course: field("course|课程")?.slice(0, 100) || null,
      academicType: academicType(raw) || (field("course|课程") ? "course_notice" : null),
      scope: field("scope|coverage|考试范围|范围") || null,
      price: field("price|cost|费用|价格") || null,
      conditions: field("conditions|requirements|报名条件|要求") || null,
      registrationUrl: safeUrl(field("registration|register|报名链接")),
      endDate: dayFrom(field("end date|结束日期")),
      endTime: parseTime(field("end time|结束时间")),
      previousSchedule: field("previous|before|原安排") || null,
      eventStatus: /^(cancelled|canceled|取消)$/i.test(field("status|状态") || "") ? "cancelled" : /^(rescheduled|moved|改期)$/i.test(field("status|状态") || "") ? "rescheduled" : "scheduled",
      aiImportant: false, reviewState: "unreviewed", completed: false
    };
  });
}
