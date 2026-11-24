import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { adviceHandler, extractHandler, preferenceHandler, statusHandler } from "../src/server/api.ts";

// Offline development preview, using the SAME UI, styles, extraction, and ranking
// modules as the Next.js application. It is deliberately bound to loopback.
const project = fileURLToPath(new URL("../", import.meta.url));
const requestedPort = Number(process.env.PORT || 3000);
if (!Number.isInteger(requestedPort) || requestedPort < 1024 || requestedPort > 65535) throw new Error("Choose a port between 1024 and 65535.");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Campus Compass — a private local campus information prototype."><title>Campus Compass — Your campus, in focus</title><link rel="icon" href="/compass.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"></head><body><div id="app"><div class="boot">Finding your campus compass…</div></div><script type="module" src="/boot.js"></script></body></html>`;
const server = createServer(async (incoming, outgoing) => {
  outgoing.setHeader("X-Content-Type-Options", "nosniff");
  outgoing.setHeader("X-Frame-Options", "DENY");
  outgoing.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  outgoing.setHeader("Cache-Control", "no-store");
  outgoing.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const send = (status, text, type = "text/plain; charset=utf-8") => { outgoing.writeHead(status, { "Content-Type": type }); outgoing.end(text); };
  try {
    const base = `http://${incoming.headers.host || `127.0.0.1:${requestedPort}`}`;
    const url = new URL(incoming.url || "/", base);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) { send(403, "This prototype is localhost-only."); return; }
    const path = decodeURIComponent(url.pathname);
    if (path === "/api/status" || path === "/api/extract" || path === "/api/advice" || path === "/api/preferences") {
      if (incoming.method !== (path === "/api/status" ? "GET" : "POST")) { send(405, "Method not allowed"); return; }
      const chunks = []; let size = 0;
      for await (const chunk of incoming) { size += chunk.length; if (size > 120_000) { send(413, "Notice too large"); return; } chunks.push(chunk); }
      const headers = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) if (value) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
      const abort = new AbortController();
      outgoing.once("close", () => abort.abort());
      const request = new Request(url, { method: incoming.method, headers, signal: abort.signal, ...(incoming.method === "POST" ? { body: Buffer.concat(chunks) } : {}) });
      const handler = path === "/api/status" ? statusHandler : path === "/api/extract" ? extractHandler : path === "/api/advice" ? adviceHandler : preferenceHandler;
      const response = await handler(request);
      response.headers.forEach((value, key) => outgoing.setHeader(key, value));
      outgoing.writeHead(response.status); outgoing.end(await response.text()); return;
    }
    if (incoming.method !== "GET" && incoming.method !== "HEAD") { send(405, "Method not allowed"); return; }
    if (path === "/") { send(200, html, "text/html; charset=utf-8"); return; }
    if (path === "/boot.js") { send(200, 'import { mountCampusApp } from "/modules/client/mount.js"; mountCampusApp(document.getElementById("app"));', "text/javascript; charset=utf-8"); return; }
    if (path === "/styles.css") { const css = (await readFile(resolve(project, "src/app/globals.css"), "utf8")).replace('@import "tailwindcss";', ""); send(200, css, "text/css; charset=utf-8"); return; }
    if (path === "/compass.svg" || path === "/favicon.ico") { send(200, await readFile(resolve(project, "public/compass.svg")), "image/svg+xml"); return; }
    if (path === "/activity/examples.jpg") { send(200, await readFile(resolve(project, "public/activity/examples.jpg")), "image/jpeg"); return; }
    if (path.startsWith("/modules/")) {
      const relative = path.slice("/modules/".length).replace(/\.js$/, ".ts");
      const source = resolve(project, "src", relative);
      const allowed = [resolve(project, "src/client") + sep, resolve(project, "src/lib") + sep];
      if (!allowed.some(prefix => source.startsWith(prefix)) || !source.endsWith(".ts")) { send(403, "Module is not public"); return; }
      const ts = await readFile(source, "utf8");
      const js = stripTypeScriptTypes(ts, { mode: "strip" }).replace(/(from\s+["'][^"']+)\.ts(["'])/g, "$1.js$2");
      send(200, js, "text/javascript; charset=utf-8"); return;
    }
    send(404, "Not found");
  } catch (error) {
    if (error?.code === "ENOENT") send(404, "Not found");
    else { console.error("Preview request failed:", error instanceof Error ? error.message : "Unknown error"); send(500, "The local preview could not handle this request."); }
  }
});
server.on("error", error => { console.error(error.code === "EADDRINUSE" ? `Port ${requestedPort} is in use. Run PORT=3001 npm run preview:local instead.` : error.message); process.exitCode = 1; });
server.listen(requestedPort, "127.0.0.1", () => console.log(`Campus Compass local preview: http://127.0.0.1:${requestedPort}\nLocal data stays in this browser. Next.js entry: npm run dev (after npm install).`));
