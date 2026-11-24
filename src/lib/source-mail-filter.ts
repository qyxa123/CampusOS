export const CAMPUS_MAIL_SCOPE = {
  label: "Campus",
  senderDomains: ["faculty.campus.example", "clubs.campus.example"]
} as const;

const PRIVATE_MAIL_LABELS = new Set(["personal", "private", "family", "purchases", "receipts", "account security", "spam", "promotions"]);

export interface MailMetadata {
  sender?: string | null;
  labels?: readonly string[];
}

export interface MailEnvelope<T> {
  metadata: MailMetadata;
  readNotice: () => T;
}

export interface MailFilterCounts {
  inspected: number;
  accepted: number;
  privateExcluded: number;
  outsideScope: number;
}

function campusMailDecision(metadata: MailMetadata): "campus" | "private" | "outside" {
  const labels = (metadata.labels || []).map(label => label.trim().toLowerCase());
  if (labels.some(label => PRIVATE_MAIL_LABELS.has(label))) return "private";

  const domain = /^[^\s@<>(),;:]+@([a-z0-9.-]+)$/i.exec(metadata.sender?.trim() || "")?.[1]?.toLowerCase();
  if (!labels.includes(CAMPUS_MAIL_SCOPE.label.toLowerCase()) || !CAMPUS_MAIL_SCOPE.senderDomains.some(allowed => allowed === domain)) return "outside";
  return "campus";
}

export function filterCampusMail<T>(messages: readonly MailEnvelope<T>[]): { notices: T[]; counts: MailFilterCounts } {
  const counts = { inspected: messages.length, accepted: 0, privateExcluded: 0, outsideScope: 0 };
  const notices: T[] = [];
  for (const message of messages) {
    const decision = campusMailDecision(message.metadata);
    if (decision === "private") counts.privateExcluded++;
    else if (decision === "outside") counts.outsideScope++;
    else {
      notices.push(message.readNotice());
      counts.accepted++;
    }
  }
  return { notices, counts };
}
