import { INTERESTS } from "./types.ts";
import type { Interest, PreferenceSetup } from "./types.ts";

export const MAX_PREFERENCE_DESCRIPTION = 2400;

export interface PreferenceProposal {
  learning: number | null;
  interests: Interest[];
  gpaGoal: number | null;
}

const interests: Record<Interest, RegExp> = {
  Engineering: /\b(?:engineering|robotics|electronics|hardware|makers?)\b|工程|机器人|电子|硬件/i,
  "AI & tech": /\b(?:ai|coding|computing|computer science|technology|tech)\b|人工智能|编程|计算机|科技/i,
  Research: /\b(?:research|undergraduate lab|lab work)\b|科研|研究|实验室/i,
  Career: /\b(?:career|internship|networking|recruiting)\b|职业|实习|求职/i,
  Sports: /\b(?:sports?|running|climbing|gym|fitness|badminton|soccer)\b|运动|健身|攀岩|跑步|羽毛球/i,
  Arts: /\b(?:arts?|photography|music|theat(?:er|re)|dance|design)\b|艺术|摄影|音乐|舞蹈|设计/i,
  Community: /\b(?:clubs?|volunteer(?:ing)?|community|organisations?|organizations?)\b|社团|志愿|社区/i
};

const STUDY = "\\b(?:academics|coursework|studying|study|learning|homework|school)\\b|学业|学习|作业";
const CAMPUS_LIFE = "\\b(?:campus life|social life|life|clubs?|activities)\\b|校园生活|生活|社团|课外活动";
const uninterested = /\b(?:don't want|do not want|not interested|avoid|no time for)\b|不想|不打算|不考虑|不参加/i;

function explicitShare(text: string, terms: string): number | null {
  const forward = new RegExp(`(?:${terms})[\\s:=：占]{0,10}(\\d{1,3})\\s*[%％]`, "i").exec(text);
  const reverse = new RegExp(`(?:^|[^\\d])(\\d{1,3})\\s*[%％]\\s*(?:of\\s+(?:my\\s+)?time\\s+)?(?:(?:on|for)\\s+)?(?:${terms})`, "i").exec(text);
  const number = Number((forward || reverse)?.[1]);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : null;
}

export function interpretPreferenceDescription(description: string): PreferenceProposal {
  const study = explicitShare(description, STUDY);
  const life = explicitShare(description, CAMPUS_LIFE);
  let learning = study ?? (life === null ? null : 100 - life);
  if (study !== null && life !== null && study + life !== 100) learning = null;
  if (study === null && life === null) {
    if (/\b(?:school comes first|academics come first|mostly focus on (?:school|studying|coursework)|prioriti[sz]e (?:academics|coursework|studying))\b|学业优先|学习为主|以学习为主/i.test(description)) learning = 70;
    else if (/\b(?:focus on campus life|mostly focus on clubs|prioriti[sz]e campus life)\b|生活优先|以社团为主|社团优先/i.test(description)) learning = 30;
    else if (/\b(?:balanced|balance (?:school|academics|studying)|equal time)\b|学业和生活平衡|学习生活平衡|各占一半/i.test(description)) learning = 50;
  }
  const clauses = description.split(/[.!?;,\n。！？；，]+/).filter(clause => !uninterested.test(clause));
  const mentioned = INTERESTS.filter(interest => clauses.some(clause => interests[interest].test(clause)));
  const goalBefore = /(?:\bgpa\b|绩点)[^\d.!?;\n。！？；]{0,20}(\d+(?:\.\d+)?)/i.exec(description)?.[1];
  const goalAfter = /(?:\b(?:aim(?:ing)? for|target|want|goal (?:is|of))\s+(?:a\s+)?|(?:目标|想拿|希望|争取)\s*)(\d+(?:\.\d+)?)\s*(?:\bgpa\b|绩点)/i.exec(description)?.[1];
  const value = Number(goalAfter ?? goalBefore);
  const gpaGoal = Number.isFinite(value) && value >= 0 && value <= 4 ? value : null;
  return { learning, interests: mentioned, gpaGoal };
}

export function readPreferenceSetup(value: unknown): PreferenceSetup | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<PreferenceSetup>;
  if (typeof v.description !== "string" || v.description.length > MAX_PREFERENCE_DESCRIPTION) return null;
  const goal = v.gpaGoal;
  return { description: v.description, gpaGoal: typeof goal === "number" && Number.isFinite(goal) && goal >= 0 && goal <= 4 ? goal : null,
    gradeGuidance: v.gradeGuidance === true, complete: v.complete === true, mode: v.mode === "ai" ? "ai" : "local" };
}

export function readAIPreferenceProposal(value: unknown): Pick<PreferenceProposal, "learning" | "interests"> | null {
  if (!value || typeof value !== "object") return null;
  const proposal = value as Partial<PreferenceProposal>;
  if (proposal.learning !== null && (typeof proposal.learning !== "number" || !Number.isInteger(proposal.learning) || proposal.learning < 0 || proposal.learning > 100)) return null;
  if (!Array.isArray(proposal.interests) || proposal.interests.some(interest => !INTERESTS.includes(interest))) return null;
  return { learning: proposal.learning, interests: INTERESTS.filter(interest => proposal.interests!.includes(interest)) };
}
