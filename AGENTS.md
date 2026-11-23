# Project guidance

Work inside this directory. Keep the implementation and documentation truthful about what is connected and what has actually been tested.

- The first version is a private local campus notice prototype, with explicit learning/life preferences and original-source access.
- Keep fictional examples labeled `example`, including examples added through the importer.
- Do not invent dates, locations, source links, model output, authorization, or successful sync.
- API keys remain server-side. Do not read school accounts, send messages, submit registrations, publish, or push remote Git changes without the user's authorization.
- The React host and offline preview must continue to use the same client/core modules. Clean up listeners, timers, and pending requests on unmount.
- Preserve the original notice and validate imported/stored/model-generated data. Escape every untrusted string inserted into HTML.
- The prototype has no authentication. Keep the HTTP server bound to loopback and its API same-origin/localhost-only until authentication and a user-scoped repository are implemented.
- Run `npm test` and `npm run preview:build` after relevant source changes. Run full typecheck/build once dependencies are available. Report verification limits explicitly.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
