export interface ManifestEntry { id: string; version: string; bodyAvailable: boolean; attachments: { id: string; available: boolean }[]; }
export interface SourceManifest { sourceId: string; entries: ManifestEntry[]; paginationComplete: boolean; coverage: "full" | "partial" | "unavailable"; note: string; }
export interface StoredSourceRecord { id: string; version: string; bodyStored: boolean; attachmentIds: string[]; }
export interface ReconcileResult { status: "checked" | "partial" | "unverifiable" | "failed"; missing: string[]; outdated: string[]; bodyMissing: string[]; attachmentsMissing: string[]; retry: string[]; notes: string[]; }
export function reconcileSource(manifest: SourceManifest, stored: StoredSourceRecord[]): ReconcileResult {
  const result: ReconcileResult = { status: "checked", missing: [], outdated: [], bodyMissing: [], attachmentsMissing: [], retry: [], notes: [manifest.note] };
  if (manifest.coverage === "unavailable") { result.status = "unverifiable"; result.notes.push("Source inventory cannot be accessed. No completeness claim can be made."); return result; }
  const map = new Map(stored.map(r => [r.id, r]));
  for (const expected of manifest.entries) {
    const local = map.get(expected.id);
    if (!local) { result.missing.push(expected.id); result.retry.push(`Fetch message ${expected.id}`); continue; }
    if (local.version !== expected.version) { result.outdated.push(expected.id); result.retry.push(`Fetch version ${expected.version} of ${expected.id}`); }
    if (!local.bodyStored) { result.bodyMissing.push(expected.id); if (expected.bodyAvailable) result.retry.push(`Fetch body ${expected.id}`); }
    if (!expected.bodyAvailable) result.notes.push(`Body ${expected.id} is unavailable at the source; it cannot be verified.`);
    for (const a of expected.attachments) {
      if (!local.attachmentIds.includes(a.id)) { result.attachmentsMissing.push(`${expected.id}/${a.id}`); if (a.available) result.retry.push(`Fetch attachment ${expected.id}/${a.id}`); }
      if (!a.available) result.notes.push(`Attachment ${a.id} is inaccessible; coverage remains partial.`);
    }
  }
  if (!manifest.paginationComplete) { result.retry.push("Fetch remaining inventory pages"); result.notes.push("Source pagination is incomplete."); }
  if (manifest.coverage !== "full") result.notes.push("Only the exposed inventory was checked. Unexposed or previously deleted records remain unverifiable.");
  if (result.missing.length || result.outdated.length || result.bodyMissing.length || result.attachmentsMissing.length || !manifest.paginationComplete || manifest.coverage !== "full" || manifest.entries.some(e => !e.bodyAvailable || e.attachments.some(a => !a.available))) result.status = "partial";
  return result;
}
export const SIMULATION_SCENARIOS = ["complete", "missing", "outdated", "attachment", "partial", "unavailable", "connection-failed"] as const;
export type SimulationScenario = typeof SIMULATION_SCENARIOS[number];
export function simulatedCheck(scenario: SimulationScenario): ReconcileResult {
  const manifest: SourceManifest = { sourceId: "SIMULATED-SOURCE", entries: [
    { id: "message-1", version: "2", bodyAvailable: true, attachments: [{ id: "attachment-1", available: true }] },
    { id: "message-2", version: "1", bodyAvailable: true, attachments: [] }
  ], paginationComplete: scenario !== "partial", coverage: scenario === "unavailable" ? "unavailable" : scenario === "partial" ? "partial" : "full", note: "SIMULATION ONLY. This is a controlled fixture, not a school account or live connector." };
  const stored: StoredSourceRecord[] = [{ id: "message-1", version: scenario === "outdated" ? "1" : "2", bodyStored: true, attachmentIds: scenario === "attachment" ? [] : ["attachment-1"] }, { id: "message-2", version: "1", bodyStored: true, attachmentIds: [] }];
  if (scenario === "connection-failed") return { status: "failed", missing: [], outdated: [], bodyMissing: [], attachmentsMissing: [],
    retry: ["Retry the fixture connection"], notes: [manifest.note, "Connection failed before the source inventory could be read."] };
  if (scenario === "missing") stored[1] = { id: "other-message", version: "1", bodyStored: true, attachmentIds: [] };
  return reconcileSource(manifest, stored);
}
