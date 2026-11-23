import type { CampusItem, Feedback, Preferences, RankedItem } from "./types.ts";
import { campusTime, dayKey, daysAway } from "./dates.ts";
import { normalizePreferences } from "./validation.ts";
import { evaluateImportance, isOverdue } from "./importance.ts";
import { preferenceAffinity } from "./preferences.ts";

export function isExpired(item: CampusItem, now = new Date()): boolean {
  const today = dayKey(now);
  if (item.deadline) return `${item.deadline}T${item.deadlineTime || "23:59"}` < `${today}T${campusTime(now)}`;
  return item.date !== null && item.date < today;
}
export function rankItems(items: CampusItem[], preferences: Preferences, now = new Date(), feedback: Feedback[] = []): RankedItem[] {
  const p = normalizePreferences(preferences);
  return items.filter(item => !item.completed && (!isExpired(item, now) || isOverdue(item, now))).map(item => {
    const weight = item.category === "learning" ? p.learning : 100 - p.learning;
    const matches = item.interests.filter(i => p.interests.includes(i));
    const days = item.deadline ? daysAway(item.deadline, now) : null;
    const urgent = days !== null && days <= 2;
    const importance = evaluateImportance(null, item, now);
    const learned = preferenceAffinity(item, p);
    let score = weight * 0.6 + Math.min(matches.length, 3) * 12 + learned;
    if (item.date && daysAway(item.date, now) <= 3) score += 8;
    if (days !== null && days <= 7) score += 15;
    if (urgent) score += 120;
    if (importance.important) score += 1000;
    const more = feedback.some(f => f.itemId === item.id && f.type === "more");
    if (more) score += 10;
    const reason = isOverdue(item, now) ? "Overdue · stays visible until marked handled"
      : urgent ? `Deadline ${days === 0 ? "today" : days === 1 ? "tomorrow" : "in 2 days"} · kept visible at every balance`
      : importance.important ? `${importance.reasons[0]} · protected from preference changes`
      : more ? "You explicitly asked for more like this"
      : learned > 0 ? "Based on your scenario and activity choices"
      : matches.length ? `Matches your interest in ${matches.slice(0, 2).join(" + ")}`
      : `Fits your ${item.category === "learning" ? "learning" : "life"} balance`;
    return { item, score, reason, urgent: urgent || importance.important };
  }).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
}
