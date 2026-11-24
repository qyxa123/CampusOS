import type { SourceKind } from "./types.ts";

export const SAMPLE_SOURCES = [
  { id: "campusWeb", name: "Campus websites", icon: "globe", kind: "announcement", scope: "Selected university news and event pages" },
  { id: "instagram", name: "Instagram", icon: "palette", kind: "announcement", scope: "Posts from selected campus organizations" },
  { id: "teams", name: "Teams", icon: "people", kind: "groupme", scope: "A selected course channel" },
  { id: "outlook", name: "Outlook", icon: "mail", kind: "email", scope: "A campus folder in a school mailbox" },
  { id: "gmail", name: "Gmail", icon: "mail", kind: "email", scope: "Campus-labelled mail from a personal mailbox" },
  { id: "mail163", name: "163 Mail", icon: "mail", kind: "email", scope: "A campus folder in a personal mailbox" },
  { id: "groupme", name: "GroupMe", icon: "people", kind: "groupme", scope: "A selected student organization group" },
  { id: "canvas", name: "Canvas", icon: "book", kind: "announcement", scope: "Course announcements and coursework deadlines" }
] as const satisfies readonly { id: string; name: string; icon: string; kind: SourceKind; scope: string }[];

export type SampleSource = typeof SAMPLE_SOURCES[number];
export type SampleSourceId = SampleSource["id"];

export function findSampleSource(id: string | undefined): SampleSource | undefined {
  return SAMPLE_SOURCES.find(source => source.id === id);
}
