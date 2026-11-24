import { addDays, dayKey } from "./dates.ts";
import { createDemoData } from "./demo.ts";
import { finishImport, newRawMessage, originalImport } from "./messages.ts";
import type { SampleSource, SampleSourceId } from "./sources.ts";
import type { AppData, ImportInput, RawMessage } from "./types.ts";
import { CAMPUS_MAIL_SCOPE, filterCampusMail } from "./source-mail-filter.ts";
import type { MailEnvelope, MailFilterCounts } from "./source-mail-filter.ts";
import { validateImport } from "./validation.ts";
import { extractLocal } from "../server/connectors/manual.ts";

interface FixtureNotice {
  key: string;
  title: string;
  details?: string[];
  body: string;
}

export interface SourceSample {
  source: SampleSource;
  id: string;
  title: string;
  input: ImportInput;
}

export interface SourceSamplePreview {
  samples: SourceSample[];
  mailReports: { source: SampleSource; counts: MailFilterCounts }[];
}

const SAMPLE_MESSAGE_PREFIX = "source-demo:";
const SAMPLE_VERSION = "1";

export function createSourceDemoData(now = new Date()): AppData {
  return { ...createDemoData(now), items: [], rawMessages: [], saved: [], dismissed: [] };
}

export function isSourceDemoOriginal(raw: RawMessage): boolean {
  return Boolean(raw.example && raw.sourceMessageId?.startsWith(SAMPLE_MESSAGE_PREFIX));
}

function sampleMail(source: SampleSource, readCampusNotice: () => FixtureNotice): MailEnvelope<FixtureNotice>[] {
  const campusSender = `instructor@${CAMPUS_MAIL_SCOPE.senderDomains[0]}`;
  const campus: MailEnvelope<FixtureNotice> = {
    metadata: { sender: campusSender, labels: [CAMPUS_MAIL_SCOPE.label] },
    readNotice: readCampusNotice
  };
  if (source.id === "gmail") {
    return [campus,
      { metadata: { sender: campusSender, labels: ["Campus", "Personal"] },
        readNotice: () => ({ key: "family-picnic", title: "Fictional family picnic", body: "A private family invitation for the synthetic mailbox." }) },
      { metadata: { sender: "shop@receipts.example", labels: ["Purchases"] },
        readNotice: () => ({ key: "purchase-receipt", title: "Fictional purchase receipt", body: "A synthetic payment confirmation." }) },
      { metadata: { sender: "digest@faculty.campus.example.other.example", labels: ["Campus"] },
        readNotice: () => ({ key: "outside-domain-digest", title: "Fictional outside-domain digest", body: "A mock email with a domain outside the selected scope." }) },
      { metadata: { sender: campusSender, labels: ["Inbox"] },
        readNotice: () => ({ key: "unlabelled-email", title: "Fictional unlabelled instructor email", body: "A sample with no campus label on its envelope." }) }
    ];
  }
  return [campus, {
    metadata: { sender: campusSender, labels: ["Campus", "Private"] },
    readNotice: () => ({ key: "private-message", title: "Fictional private message", body: "A synthetic private message contributed by another demo mailbox." })
  }];
}

export function prepareSourceSamples(sources: readonly SampleSource[], now: Date): SourceSamplePreview {
  const today = dayKey(now);
  const openStudio = {
    key: "notice",
    title: "Student design club open studio",
    details: [`Date: ${addDays(today, 4)}`, "Time: 6 PM", "Location: Example Design Lab", "Category: life"]
  };
  const fixtures: Record<SampleSourceId, () => FixtureNotice> = {
    campusWeb: () => ({
      key: "notice",
      title: "Library study space hours",
      body: "The fictional university library has added study seating on the second floor."
    }),
    instagram: () => ({ ...openStudio, body: "The fictional design club posted an invitation to meet its members and try a model-building activity." }),
    teams: () => ({
      key: "notice",
      title: "Office hours for DEMO 220",
      details: ["Course: DEMO 220", "Section: 001", `Date: ${addDays(today, 2)}`, "Time: 3 PM", "Location: Example Science Hall"],
      body: "The instructor will answer questions about this week's material in the fictional course channel."
    }),
    outlook: () => ({
      key: "notice",
      title: "Lab safety check-in",
      details: ["Course: DEMO 220", `Date: ${addDays(today, 3)}`, "Time: 11 AM"],
      body: "A fictional course mailbox sent a reminder to review the lab safety guide."
    }),
    gmail: () => ({
      key: "notice",
      title: "Quiz 4 reminder",
      details: ["Course: DEMO 101", "Section: 001", `Date: ${addDays(today, 3)}`, "Time: 4 PM", "Scope: Units 2 and 3"],
      body: "The fictional instructor confirmed the material covered by Quiz 4."
    }),
    mail163: () => ({
      key: "notice",
      title: "国际交流活动报名截止",
      details: [`截止日期：${addDays(today, 6)}`, "截止时间：5 PM"],
      body: "这是一封虚构的校园交流活动邮件，用于演示 163 邮箱来源。"
    }),
    groupme: () => ({ ...openStudio, body: "The fictional design club shared the same studio invitation in its selected group." }),
    canvas: () => ({
      key: "notice",
      title: "Homework 2",
      details: ["Course: DEMO 220", "Section: 001", `Deadline: ${addDays(today, 5)}`, "Deadline time: 11:59 PM"],
      body: "The fictional assignment covers the practice questions listed in Week 2."
    })
  };
  const preview: SourceSamplePreview = { samples: [], mailReports: [] };
  for (const source of sources) {
    const readFixture = fixtures[source.id];
    const mail = source.kind === "email" ? filterCampusMail(sampleMail(source, readFixture)) : null;
    if (mail) preview.mailReports.push({ source, counts: mail.counts });
    const notices = mail ? mail.notices : [readFixture()];
    for (const notice of notices) {
      preview.samples.push({ source, id: `${SAMPLE_MESSAGE_PREFIX}${source.id}:${notice.key}`, title: notice.title,
        input: validateImport({ sourceKind: source.kind, sourceName: source.name, useAI: false,
          text: [`Title: ${notice.title}`, ...(notice.details || []), "", "FICTIONAL SOURCE SAMPLE", notice.body].join("\n") }) });
    }
  }
  return preview;
}

export function sampleSourceStatus(data: AppData, source: SampleSource): boolean {
  return data.rawMessages.some(raw => isSourceDemoOriginal(raw) && raw.sourceName === source.name && raw.status === "ready");
}

export function stageSourceSamples(data: AppData, samples: readonly SourceSample[], now: Date): { data: AppData; pending: RawMessage[] } {
  const originals = data.rawMessages.slice();
  const pending: RawMessage[] = [];
  for (const sample of samples) {
    const existing = originals.find(raw => isSourceDemoOriginal(raw) && raw.sourceMessageId === sample.id
      && raw.sourceName === sample.source.name && raw.sourceVersion === SAMPLE_VERSION);
    if (existing?.status === "ready") continue;
    const raw = existing || newRawMessage(sample.input, originals, { example: true, sourceMessageId: sample.id, sourceVersion: SAMPLE_VERSION }, now);
    if (!existing) originals.push(raw);
    pending.push(raw);
  }
  if (originals.length > 4_000 || data.items.length + pending.length > 2_000) {
    throw new Error("This workspace is full. Export the demo data and reset it before adding samples.");
  }
  return { data: { ...data, rawMessages: originals }, pending };
}

export function completeSourceSamples(data: AppData, originals: RawMessage[], now: Date): AppData {
  let next = data;
  for (const raw of originals) {
    const items = extractLocal(originalImport(raw), now).map(item => ({ ...item, mode: "example" as const }));
    next = finishImport(next, raw.id, items).data;
  }
  return next;
}

export function sourceSampleAnchor(data: AppData, now: Date): Date {
  const firstSample = data.rawMessages.find(isSourceDemoOriginal);
  return firstSample ? new Date(firstSample.capturedAt) : now;
}

