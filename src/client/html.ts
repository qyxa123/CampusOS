export function esc(v: unknown): string { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!); }
export const action = (name: string, label: string, classes = "", extra = "") => `<button type="button" class="${classes}" data-action="${name}" ${extra}>${label}</button>`;
