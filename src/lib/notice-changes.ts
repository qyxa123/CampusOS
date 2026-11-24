import type { AppData, CampusItem, RawMessage } from "./types.ts";

export const normalizeIdentity = (value?: string | null): string => (value || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export const isCurrentNotice = (item: CampusItem): boolean => !item.pendingChange && !item.historicalOf;

function assessmentId(item: CampusItem): string {
  const match = /\b(quiz|exam|midterm|homework|assignment)\s*(?:(?:no\.?|#)\s*)?(\d+[a-z]?)\b/i.exec(item.title);
  return match ? normalizeIdentity(match[1] + match[2]) : "";
}

function previousVersions(raw: RawMessage, messages: RawMessage[]): Set<string> {
  const previous = new Set<string>();
  let id = raw.previousVersionId;
  while (id && !previous.has(id)) {
    previous.add(id);
    id = messages.find(message => message.id === id)?.previousVersionId || null;
  }
  return previous;
}

function sharesSchedule(current: CampusItem, incoming: CampusItem): boolean {
  const date = incoming.deadline || incoming.date;
  const time = incoming.deadline ? incoming.deadlineTime : incoming.time;
  return Boolean(date && date === (current.deadline || current.date)
    && (!time || time === (current.deadline ? current.deadlineTime : current.time)));
}

export function scheduleCandidates(incoming: CampusItem, raw: RawMessage, items: CampusItem[], messages: RawMessage[]): string[] {
  const previous = previousVersions(raw, messages);
  const course = normalizeIdentity(incoming.course);
  const section = normalizeIdentity(incoming.section);
  const title = normalizeIdentity(incoming.title);
  const number = assessmentId(incoming);
  const explicitChange = incoming.eventStatus === "cancelled" || incoming.eventStatus === "rescheduled";
  const matches = items.flatMap(current => {
    if (current.id === incoming.id || !isCurrentNotice(current) || (current.mode === "example") !== (incoming.mode === "example")) return [];
    const currentCourse = normalizeIdentity(current.course);
    const currentSection = normalizeIdentity(current.section);
    if (course && currentCourse && course !== currentCourse || section && currentSection && section !== currentSection) return [];
    const sameExternalEvent = incoming.sourceEventId && incoming.sourceEventId === current.sourceEventId
      && incoming.sourceName === current.sourceName && incoming.sourceKind === current.sourceKind;
    if (sameExternalEvent) return [{ id: current.id, rank: 0 }];
    if (incoming.sourceEventId && current.sourceEventId) return [];
    const sameTitle = title === normalizeIdentity(current.title);
    const sameAssessment = Boolean(number && number === assessmentId(current));
    if (!sameTitle && !sameAssessment) return [];
    if (current.rawMessageIds?.some(id => previous.has(id))) return [{ id: current.id, rank: 0 }];
    if (!course || !currentCourse) return [];
    if (!explicitChange && !(sameAssessment && section && section === currentSection)) return [];
    return [{ id: current.id, rank: incoming.eventStatus === "cancelled" && sharesSchedule(current, incoming) ? 1 : 2 }];
  });
  const best = Math.min(...matches.map(match => match.rank));
  return matches.filter(match => match.rank === best).slice(0, 200).map(match => match.id);
}

export function noticePublication(item: CampusItem, messages: RawMessage[]): string | null {
  return messages.filter(raw => item.rawMessageIds?.includes(raw.id) && raw.publishedAt)
    .map(raw => new Date(raw.publishedAt!).toISOString()).sort().at(-1) || null;
}

export function isEarlierPublication(incoming: CampusItem, current: CampusItem, messages: RawMessage[]): boolean {
  const newer = noticePublication(incoming, messages);
  const older = noticePublication(current, messages);
  return Boolean(newer && older && newer < older);
}

export function changeBlocked(incoming: CampusItem, current: CampusItem, messages: RawMessage[]): string | null {
  if (isEarlierPublication(incoming, current, messages)) return "This notice was published before the current arrangement.";
  if (incoming.eventStatus !== "cancelled" && (current.date || current.deadline) && !incoming.date && !incoming.deadline) {
    return "Confirm the new date in Correct details before applying the change.";
  }
  return null;
}

export function reviewScheduleChange(data: AppData, changeId: string, currentId: string, useUpdate: boolean): AppData | null {
  const update = data.items.find(item => item.id === changeId && item.pendingChange);
  const current = data.items.find(item => item.id === currentId && isCurrentNotice(item));
  if (!update || !current || !update.relatedItemIds?.includes(currentId)) return null;
  if (useUpdate && changeBlocked(update, current, data.rawMessages)) return null;
  const history: CampusItem = { ...(useUpdate ? current : update), id: changeId, historicalOf: currentId,
    historyReason: useUpdate ? "superseded" : "declined", pendingChange: false, changeDeferredUntil: null, relatedItemIds: [] };
  const revised: CampusItem = { ...update, id: currentId, completed: current.completed, pendingChange: false, changeDeferredUntil: null,
    reviewState: "verified", relatedItemIds: [], revision: (current.revision || 0) + 1 };
  const items = data.items.map(item => item.id === changeId ? history : useUpdate && item.id === currentId ? revised : item);
  const migrate = (ids: string[]) => [...new Set(ids.map(id => id === changeId ? currentId : id))];
  const rawMessages = useUpdate ? data.rawMessages.map(raw => {
    const links = raw.itemIds.filter(id => id !== currentId && id !== changeId);
    if (history.rawMessageIds?.includes(raw.id)) links.push(changeId);
    if (revised.rawMessageIds?.includes(raw.id)) links.push(currentId);
    return { ...raw, itemIds: links };
  }) : data.rawMessages;
  const activityIds = migrate(data.planner.activityIds);
  return { ...data, items, rawMessages, saved: migrate(data.saved), dismissed: migrate(data.dismissed),
    planner: { ...data.planner, activityIds, skippedIds: migrate(data.planner.skippedIds).filter(id => !activityIds.includes(id)) },
    feedback: data.feedback.map(entry => entry.itemId === changeId ? { ...entry, itemId: currentId } : entry) };
}
