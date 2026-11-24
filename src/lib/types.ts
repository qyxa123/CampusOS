export const INTERESTS = ["Engineering", "AI & tech", "Research", "Career", "Sports", "Arts", "Community"] as const;
export type Interest = (typeof INTERESTS)[number];
export type Category = "learning" | "life";
export type ItemKind = "event" | "opportunity" | "deadline" | "announcement";
export type SourceKind = "announcement" | "email" | "groupme";
export type ExtractionMode = "example" | "local" | "ai";

export interface CampusItem {
  id: string;
  title: string;
  summary: string;
  category: Category;
  kind: ItemKind;
  interests: Interest[];
  date: string | null;
  time: string | null;
  deadline: string | null;
  deadlineTime: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  dueAt?: string | null;
  location: string | null;
  sourceKind: SourceKind;
  sourceName: string;
  sourceUrl: string | null;
  originalText: string;
  mode: ExtractionMode;
  importedAt: string;
  rawMessageIds?: string[];
  sourceEventId?: string | null;
  course?: string | null;
  section?: string | null;
  academicType?: AcademicType | null;
  scope?: string | null;
  price?: string | null;
  conditions?: string | null;
  registrationUrl?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  aiImportant?: boolean;
  aiImportanceQuote?: string | null;
  reviewState?: "unreviewed" | "verified" | "conflict";
  eventStatus?: "scheduled" | "rescheduled" | "cancelled";
  completed?: boolean;
  relatedItemIds?: string[];
  revision?: number;
  previousSchedule?: string | null;
  fieldEvidence?: FieldEvidence[];
  correctedFields?: EvidenceField[];
  pendingChange?: boolean;
  changeDeferredUntil?: string | null;
  historicalOf?: string | null;
  historyReason?: "superseded" | "declined";
}
export const EVIDENCE_FIELDS = ["date", "time", "endDate", "endTime", "deadline", "deadlineTime", "location", "scope", "eventStatus"] as const;
export type EvidenceField = typeof EVIDENCE_FIELDS[number];
export interface FieldEvidence {
  field: EvidenceField;
  value: string | null;
  start: number;
  quote: string;
  rawId?: string;
}
export interface PreferenceFact { category: Category; interests: Interest[]; }
export interface PreferenceDecision { key: string; chosen: PreferenceFact; other: PreferenceFact; }
export interface PreferenceSetup {
  description: string;
  gpaGoal: number | null;
  gradeGuidance: boolean;
  complete: boolean;
  mode: "local" | "ai";
}
export interface Preferences {
  learning: number; interests: Interest[];
  setup?: PreferenceSetup;
  scenarioAnswers?: Record<string, "left" | "right" | "depends">;
  decisions?: PreferenceDecision[];
}
export type AcademicType = "quiz" | "exam" | "homework" | "office_hours" | "course_notice";
export interface AttachmentRecord { id: string; name: string; status: "unread" | "parsed" | "failed"; text: string | null; }
export interface RawMessage {
  id: string; sourceKind: SourceKind; sourceName: string; sourceUrl: string | null;
  sourceMessageId: string | null; sourceVersion: string | null; previousVersionId: string | null;
  originalText: string; capturedAt: string; publishedAt: string | null;
  publishedLocal?: string | null; sourceTimezone?: string | null;
  course?: string | null; section?: string | null;
  status: "saved" | "processing" | "needs_review" | "ready" | "empty" | "failed";
  aiStatus?: ExtractionAIStatus;
  error: string | null; itemIds: string[]; attachments: AttachmentRecord[];
  example: boolean; attention: "open" | "acknowledged"; snoozedUntil: string | null;
}
export interface Profile { courses: { code: string; section: string | null }[]; timezone: string; }
export interface Feedback { id: string; itemId: string; type: "more" | "less"; at: string; }
export interface GradeEntry { id: string; name: string; weight: number | null; actual: number | null; }
export interface GradeBook {
  course: string; example: boolean; entries: GradeEntry[]; targetId: string; targetTotal: number | null;
  assumptions: Record<string, number | null>; unsupportedRules: string[];
}
export interface PersonalEvent {
  id: string; title: string; date: string; time: string | null; endTime: string | null;
  location: string | null; repeat: "none" | "weekly"; weekdays: number[]; until: string | null;
  category: "personal" | "course"; originalText: string; createdAt: string; example: boolean;
}
export interface PlannerData {
  collapsed: boolean; activityIds: string[]; skippedIds: string[]; events: PersonalEvent[];
  activityMode?: "focus" | "grid";
  hideExamples?: boolean;
}
export interface AppData {
  version: 2; items: CampusItem[]; saved: string[]; dismissed: string[]; preferences: Preferences;
  rawMessages: RawMessage[]; profile: Profile; feedback: Feedback[]; gradeBook: GradeBook;
  planner: PlannerData;
}
export interface RankedItem { item: CampusItem; score: number; reason: string; urgent: boolean; }
export interface ImportInput {
  text: string;
  sourceKind: SourceKind;
  sourceName: string;
  sourceUrl: string | null;
  useAI: boolean;
  course?: string | null;
  section?: string | null;
  publishedLocal?: string | null;
  sourceTimezone?: string | null;
}
export const AI_EXTRACTION_STATUSES = ["used", "unconfigured", "empty", "failed"] as const;
export type ExtractionAIStatus = typeof AI_EXTRACTION_STATUSES[number];
export interface ExtractResult { items: CampusItem[]; mode: "local" | "ai"; warnings: string[]; aiStatus?: ExtractionAIStatus; }
export type View = "today" | "calendar" | "academics" | "activities" | "updates" | "notices" | "grades" | "discover" | "saved" | "sources" | "preferences";
export type Filter = "all" | "learning" | "life" | "deadline";
