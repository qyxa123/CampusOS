import type { AppData, CampusItem, FieldEvidence, Filter, GradeBook, ImportInput, PersonalEvent, View } from "../lib/types.ts";
import type { ReconcileResult, SimulationScenario } from "../lib/reconciliation.ts";
import type { CalendarEntry } from "../lib/calendar.ts";
import type { AdviceSource } from "../lib/advice.ts";
import type { SourceSamplePreview } from "../lib/source-demo.ts";

export interface AssistantMessage {
  role: "user" | "assistant";
  text: string;
  advice?: { mode: "ai" | "local" | "fallback"; sources: AdviceSource[] };
}
export interface ImportModal {
  type: "import"; form: ImportInput; stage: "input" | "preview";
  items: CampusItem[]; selected: string[]; busy: boolean; error: string;
  warnings: string[]; mode: "local" | "ai"; example: boolean;
  rawId: string | null; sourceMessageId: string; sourceVersion: string; previousVersionId: string | null;
}
export type Modal = ImportModal | { type: "detail"; id: string } | { type: "raw"; id: string; evidence?: FieldEvidence; returnId?: string } | { type: "edit"; item: CampusItem; error: string } | { type: "ics"; text: string; entries: CalendarEntry[] } | { type: "grade-import"; text: string; preview: GradeBook | null; error: string } | { type: "source"; name: string } | { type: "source-sample"; preview: SourceSamplePreview; error?: string } | { type: "personal"; event: PersonalEvent; error: string } | { type: "rsvp"; id: string } | { type: "activity-preview"; id: string; from?: DOMRect } | { type: "schedule-conflict"; id: string; remember: boolean; from?: DOMRect } | { type: "reset" } | null;
export interface UIState {
  data: AppData; view: View; filter: Filter; query: string; hideExamples: boolean;
  sampleMode?: boolean;
  sourceDemo?: boolean;
  modal: Modal; aiConfigured: boolean; aiProvider?: string; storageWritable: boolean;
  toast: string; undoId: string | null; mobileNav: boolean; now: Date;
  storageWarning?: string; courseFilter?: string; sourceFilter?: string; noticeStatus?: string; calendarType?: "all" | "event" | "deadline" | "activity";
  selectedCalendar?: string[]; simulationScenario?: SimulationScenario; simulationResult?: ReconcileResult | null;
  calendarOffset?: number; calendarDay?: string | null; taskFilter?: "all" | "homework" | "exam";
  activityId?: string;
  preferenceStep?: number;
  preferenceStage?: "describe" | "choices" | "summary";
  preferenceDescription?: string;
  preferenceGradeGuidance?: boolean;
  preferenceBusy?: boolean;
  preferenceUseAI?: boolean;
  preferenceError?: string;
  assistantOpen?: boolean; assistantText?: string; assistantMessages?: AssistantMessage[];
  assistantUseAI?: boolean; assistantBusy?: boolean;
  assistantDrafts?: PersonalEvent[]; voiceSupported?: boolean; listening?: boolean; voiceLang?: string; voiceTarget?: "assistant" | "preferences";
}
