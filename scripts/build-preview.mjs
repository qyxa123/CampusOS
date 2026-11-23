import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { Script } from "node:vm";

// Small offline packager for this project's named-export TypeScript modules.
// No npm dependencies, copied framework, network request, or provider secrets.
const project = fileURLToPath(new URL("../", import.meta.url));
const modules = new Map();
const ordered = [];
async function visit(path) {
  const key = relative(project, path).replaceAll("\\", "/");
  if (modules.has(key)) return key;
  modules.set(key, "");
  let js = stripTypeScriptTypes(await readFile(path, "utf8"), { mode: "strip" });
  const dependencies = [...js.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g)];
  for (const match of dependencies) {
    if (!match[2].startsWith(".")) throw new Error(`Non-local dependency in offline bundle: ${match[2]}`);
    const dep = await visit(resolve(dirname(path), match[2]));
    js = js.replace(match[0], `const { ${match[1].replace(/\s+as\s+/g, ": ")} } = __campusModules[${JSON.stringify(dep)}];`);
  }
  const names = [...js.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)].map(m => m[1]);
  js = js.replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/g, "");
  if (/^\s*(?:import|export)\s/m.test(js)) throw new Error(`Unsupported ESM syntax: ${key}`);
  modules.set(key, `__campusModules[${JSON.stringify(key)}] = (() => {\n${js}\nreturn { ${names.join(", ")} };\n})();`);
  ordered.push(key);
  return key;
}
const mount = await visit(resolve(project, "src/client/mount.ts"));
const manual = await visit(resolve(project, "src/server/connectors/manual.ts"));
const bundle = `"use strict";\nconst __campusModules = Object.create(null);\n${ordered.map(k => modules.get(k)).join("\n")}\n__campusModules[${JSON.stringify(mount)}].mountCampusApp(document.getElementById("app"), {\nstatus: async () => ({ aiConfigured: false }),\nextract: async input => ({ items: __campusModules[${JSON.stringify(manual)}].extractLocal(input), mode: "local", warnings: ["Offline rule-based preview. Dates require Date: YYYY-MM-DD or Deadline: YYYY-MM-DD. Review against the original notice."] })\n});`;
new Script(bundle, { filename: "campus-preview.js" });
const photo = (await readFile(resolve(project, "public/activity/examples.jpg"))).toString("base64");
const css = (await readFile(resolve(project, "src/app/globals.css"), "utf8")).replace('@import "tailwindcss";', "").replaceAll("/activity/examples.jpg", `data:image/jpeg;base64,${photo}`);
const favicon = (await readFile(resolve(project, "public/compass.svg"))).toString("base64");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Offline local prototype. All EXAMPLE cards are fictional. No school accounts or AI services connected."><title>Campus Compass — Offline Preview</title><link rel="icon" href="data:image/svg+xml;base64,${favicon}"><style>${css}</style></head><body><div id="app"><div class="boot">Finding your campus compass…</div></div><script>${bundle.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
const folder = resolve(project, "preview"); await mkdir(folder, { recursive: true });
await writeFile(resolve(folder, "index.html"), html);
console.log(`Created offline preview: ${resolve(folder, "index.html")}\nUses the same interface, ranking, validation, and rule-based extraction as the Next.js application.`);
