import type { CampusItem, ImportInput, Interest } from "../../lib/types.ts";
import { safeUrl } from "../../lib/validation.ts";
import { academicType } from "../../lib/importance.ts";
import { isUnknownFact, labeledField, noticeBlocks } from "../../lib/evidence.ts";
import { noticeSchedule, parseNoticeClock } from "../../lib/notice-dates.ts";
import type { EvidenceField } from "../../lib/types.ts";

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
  return parseNoticeClock(text)?.time || null;
}

export function extractLocal(input: ImportInput, now = new Date()): CampusItem[] {
  return noticeBlocks(input.text).slice(0, 12).map(({ quote: raw, start }, index) => {
    const lines = raw.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const field = (label: string) => labeledField(raw, label)?.value;
    const type = academicType(raw);
    const numbered = raw.match(/\b(?:quiz|(?:midterm |final )?exam|midterm|homework|assignment)\s+(?:(?:no\.?|#)\s*)?\d+[a-z]?\b/i)?.[0];
    const title = (field("title|subject|标题|主题") || numbered || (type === "office_hours" && "Office hours") || lines[0] || "Imported notice").slice(0, 160);
    const course = field("course|课程")?.slice(0, 100) || input.course || null;
    const sections = new Set([...raw.matchAll(/\bsection\s*#?\s*(\d[\da-z]*)\b/gi)].map(match => match[1].toUpperCase()));
    const section = field("section|班级")?.slice(0, 30) || (sections.size === 1 ? [...sections][0] : sections.size ? null : input.section ?? null);
    const content = lines.filter(s => !/^(title|subject|date|time|location|deadline|deadline time|url|link|标题|主题|日期|时间|地点|截止日期)\s*[:：]/i.test(s)).join(" ");
    const interests = TAG_RULES.filter(([, pattern]) => pattern.test(raw)).map(([tag]) => tag);
    const explicitCategory = field("category|分类");
    const life = /^(life|生活)$/i.test(explicitCategory || "") || (!/^(learning|学习)$/i.test(explicitCategory || "") && interests.some(i => ["Sports", "Arts", "Community"].includes(i)) && !interests.some(i => ["Engineering", "AI & tech", "Research", "Career"].includes(i)));
    const schedule = noticeSchedule(raw, input, Boolean(type));
    const date = schedule.date?.value ?? null;
    const deadline = schedule.deadline?.value ?? null;
    const find = (pattern: RegExp) => {
      const match = pattern.exec(raw);
      return match ? { start: match.index, quote: match[0], value: match[1] || match[0] } : undefined;
    };
    const location = labeledField(raw, "location|venue|地点") || (type ? find(/\b(?:the\s+)?(?:room|location|venue)\s+is\s+(?:TBD|TBA|to be (?:announced|determined|confirmed))\b[.!]?/i) || find(/\b(?:in|at)\s+((?:room|lab)\s+[a-z]*\d[\da-z-]*)\b/i) : undefined);
    const scope = labeledField(raw, "scope|coverage|考试范围|范围") || (type ? find(/\b(?:covers|will cover)\s+([^.!?\n]+)(?=[.!?\n]|$)/i) : undefined);
    const status = labeledField(raw, "status|状态") || (type ? find(/\b(?:is|are|was|were|has been|have been|will be)\s+(?:now\s+)?(cancelled|canceled)\b/i) || find(/\b(moved|rescheduled|postponed|extended|changed)\s+(?:from|to|until)\b/i) : undefined);
    const reported = status?.value.toLowerCase() || "";
    const eventStatus = /^(?:cancelled|canceled|取消)$/.test(reported) ? "cancelled" : /^(?:rescheduled|moved|postponed|extended|changed|改期|延期)$/.test(reported) ? "rescheduled" : "scheduled";
    const item: CampusItem = {
      id: `import-${crypto.randomUUID()}`, title, summary: (content || title).slice(0, 320),
      category: life ? "life" : "learning",
      kind: deadline ? "deadline" : /apply|application|internship|scholarship|招募|申请/.test(raw.toLowerCase()) ? "opportunity" : date ? "event" : "announcement",
      interests, date, time: schedule.time?.value ?? null,
      deadline, deadlineTime: schedule.deadlineTime?.value ?? null,
      startsAt: schedule.time?.instant, endsAt: schedule.endTime?.instant, dueAt: schedule.deadlineTime?.instant,
      location: location && !isUnknownFact(location.value.replace(/^the\s+/i, "")) ? location.value.slice(0, 200) : null,
      sourceKind: input.sourceKind, sourceName: input.sourceName,
      sourceUrl: input.sourceUrl || safeUrl(field("url|link|链接")), originalText: raw.trim(),
      mode: "local", importedAt: new Date(now.getTime() + index).toISOString(),
      course, section, academicType: type || (course ? "course_notice" : null),
      scope: scope && !isUnknownFact(scope.value) ? scope.value.slice(0, 1000) : null,
      price: field("price|cost|费用|价格") || null,
      conditions: field("conditions|requirements|报名条件|要求") || null,
      registrationUrl: safeUrl(field("registration|register|报名链接")),
      endDate: schedule.endDate?.value ?? null,
      endTime: schedule.endTime?.value ?? null,
      previousSchedule: field("previous|before|原安排") || null,
      eventStatus,
      aiImportant: false, reviewState: "unreviewed", completed: false
    };
    const sources = { ...schedule, location, scope, eventStatus: eventStatus !== "scheduled" || /^(scheduled|正常)$/.test(reported) ? status : undefined };
    item.fieldEvidence = (Object.keys(sources) as EvidenceField[]).flatMap(key => {
      const source = sources[key];
      return source ? [{ field: key, value: item[key] ?? null, start: start + source.start, quote: source.quote }] : [];
    });
    return item;
  });
}
