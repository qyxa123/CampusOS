import type { AppData } from "./types.ts";
import { readAppData } from "./validation.ts";

export const STORAGE_KEY = "campus-compass:v2";
export const LEGACY_KEY = "campus-compass:v1";
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void; }
export class LocalRepository {
  storage: StorageLike | null;
  recoveryText: string | null = null;
  blocked = false;
  warning = "";
  constructor(storage: StorageLike | null) { this.storage = storage; }
  load(fallback: AppData): AppData {
    try {
      if (!this.storage) throw new Error("Storage unavailable");
      const current = this.storage.getItem(STORAGE_KEY);
      const old = current === null ? this.storage.getItem(LEGACY_KEY) : null;
      const text = current ?? old;
      if (text === null) return fallback;
      const parsed = readAppData(text);
      if (!parsed) {
        this.recoveryText = text; this.blocked = true;
        this.warning = "Saved data could not be read. It has NOT been overwritten. Export a recovery copy before resetting local data.";
        return fallback;
      }
      let interrupted = false;
      for (const raw of parsed.rawMessages) if (raw.status === "processing") { raw.status = "failed"; raw.error = "Processing was interrupted. The original is safe; retry extraction."; interrupted = true; }
      if (old !== null || interrupted) this.save(parsed);
      return parsed;
    } catch {
      this.warning = "Browser storage is unavailable. Changes are temporary; export your data to keep a copy.";
      return fallback;
    }
  }
  save(data: AppData): boolean {
    if (this.blocked) return false;
    try {
      if (!this.storage) throw new Error("Storage unavailable");
      this.storage.setItem(STORAGE_KEY, JSON.stringify(data)); this.warning = ""; return true;
    } catch {
      this.warning = "Saving failed. Changes are only in memory and can be lost on refresh. Export a copy; extraction will not start until the original is saved.";
      return false;
    }
  }
  reset(data: AppData): boolean {
    this.blocked = false;
    if (!this.save(data)) return false;
    try { this.storage?.removeItem(LEGACY_KEY); } catch { /* old backup can remain */ }
    this.recoveryText = null; return true;
  }
}
