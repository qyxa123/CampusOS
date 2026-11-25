import type { AdviceInput } from "./advice.ts";
import { noticeBlocks } from "./evidence.ts";
import { publication } from "./source-time.ts";
import type { ImportInput } from "./types.ts";

export function redactModelText(text: string): string {
  return text
    .replace(/(^|\n)([ \t]*(?:from|to|cc|bcc|reply-to|sent by|name|preferred name|mailing address|home address|sender|recipient|姓名|寄件人|收件人|住址)\s*[:：])[ \t]*[^\r\n]+/gi, "$1$2 [redacted]")
    .replace(/(?:https?:\/\/|www\.|mailto:)[^\s<>"'，。；！？]+/gi, "[link]")
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[email]")
    .replace(/(^|[\s(])@[a-z0-9_.-]+/gi, "$1[handle]")
    .replace(/(?<!\d)(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}(?!\d)|(?<!\d)(?:\+?86[ .-]?)?1[3-9]\d{9}(?!\d)/g, "[phone or identifier]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[identifier]")
    .replace(/((?:\b(?:student\s*(?:id|number)|psu\s*id|access\s*id|account\s*(?:id|number)|verification\s*code|passcode|password|api[ -]?key|one[ -]?time code)\b|学号|验证码|密码)\s*(?:is\b\s*|[:：#=]\s*)?)[\p{L}\p{N}._+/=-]{4,}/giu, "$1[redacted]")
    .replace(/\b\d{1,6}\s+(?:[\p{L}\p{N}.'-]+\s+){1,5}(?:street|st\.?|road|rd\.?|avenue|ave\.?|drive|dr\.?|lane|ln\.?|court|ct\.?|boulevard|blvd\.?|way)\b/giu, "[street address]")
    .replace(/(\b(?:GPA|grade point average)\b|绩点)\s*(?:target|goal|of|is|目标|[:：])?\s*\d(?:\.\d{1,3})?/gi, "$1 [redacted]")
    .replace(/((?:\b(?:current grade|actual grade|final grade|exam score|quiz score|my grade|my score)\b|成绩|分数)\s*(?:is\b|of\b|为|是|[:：])?\s*)(?:\d{1,3}(?:\.\d+)?(?:[ \t]*(?:%|\/[ \t]*\d{1,3}))?|[A-F][+-]?\b)/gi, "$1[redacted]");
}

export function adviceModelInput(input: AdviceInput) {
  const { question, previousQuestion, today, date, start, end, truncated, preferences, facts } = input;
  return {
    question: redactModelText(question), previousQuestion: previousQuestion ? redactModelText(previousQuestion) : null,
    today, date, start, end, truncated,
    preferences: { learning: preferences.learning, interests: preferences.interests, learned: preferences.learned },
    facts: facts.map(({ kind, date, time, endDate, endTime, deadline, example, needsReview }, index) =>
      ({ number: index + 1, kind, date, time, endDate, endTime, deadline, example, needsReview }))
  };
}

export function preferenceModelInput(description: string) {
  return { description: redactModelText(description) };
}

export function noticeModelInput(input: ImportInput, blocks = noticeBlocks(input.text)) {
  return {
    notices: blocks.map((block, noticeIndex) => ({ noticeIndex, text: redactModelText(block.quote) })),
    publishedAt: publication(input)?.instant || null,
    sourceTimezone: input.sourceTimezone || null
  };
}
