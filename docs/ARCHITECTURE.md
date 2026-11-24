# Architecture and scope

## Implemented shape

The project is a TypeScript modular monolith. Next.js owns the route boundary. A React component mounts a browser interaction island and disposes it on unmount; the island owns its DOM. This lets the exact same UI run in an offline file while framework dependencies are unavailable. It is an intentional local-prototype choice, not a claim that the offline file runs Next.js.

| Layer | Implementation | Persistence / boundary |
| --- | --- | --- |
| UI | `src/client`, React host in `src/components` | Browser only |
| Preferences and ranking | `src/lib/ranking.ts` | Explicit settings, deterministic scores |
| Input and item validation | `src/lib/validation.ts` | Shared by browser and server |
| HTTP boundary | `src/server/api.ts`, Next Route Handlers | Same-origin loopback only |
| Local extraction | `src/server/connectors/manual.ts` | No external request |
| AI extraction | `src/server/ai/extract.ts` | OpenAI Responses API, opt-in, server-only key |
| Calendar file import | `src/lib/calendar-import.ts` | Reads locally and retains the source file text |
| Schedule advice | `src/lib/advice.ts` and `src/server/ai/advice.ts` | Local schedule check with opt-in model advice |
| Local storage | `campus-compass:v2` localStorage key with v1 migration | One browser/origin; no authentication or cross-device sync |
| Future database | SQL migration | Prepared only; no adapter wired |

## Notice lifecycle

1. A student pastes or opens a notice and can supply a course, section, publication time and source time zone.
2. The repository saves the original text and capture metadata before extraction. Inbox retains originals across extraction failures, retries and source revisions.
3. Local rules extract facts and exact source excerpts. The optional model pass can add importance signals. The server checks proposed fields against the original and returns a labeled local result on provider failure or empty output.
4. The student can correct candidates before adding them. Source citations point to offsets in a specific saved message. Manual corrections carry their own provenance.
5. Matching uses available source identifiers and course, section, assessment and schedule information. Pending updates keep the current schedule visible until the student confirms, defers or retains a separate notice. Confirmation advances the existing item ID and preserves its earlier schedule and source evidence.
6. Dashboard, Coursework, Calendar and Compass use the same current items. Important changes and overdue coursework have priority independent of the activity recommendations. Calendar export uses confirmed, selected items and retains source-backed time precision and UID.

## Source demo and mailbox scope

The eight platform samples run in a local workspace with a separate storage
prefix. The mailbox demo passes only the sender domain and labels to its
filter. A private or transactional label wins, and eligibility requires
both the Campus label and an allowlisted sender domain. The filter opens
the body callback only after eligibility is established. Reports retain
counts, while the approved originals follow the normal save and extraction
path after confirmation. The source demo uses the same implementation
from a Next.js browser session and the packaged offline file.

## Data provenance

Each notice records `mode` (`example`, `local`, or `ai`), the original text, source type, source name, optional safe URL, and import timestamp. Example organization links do not verify the fictional sample events. Unknown dates and locations stay unknown. AI outputs pass structural validation and require user review; grounding is not guaranteed by JSON Schema.

## Schedule advice

Compass uses the same calendar projection as the Calendar view, including recurring local plans and incomplete coursework. It keeps fictional examples out of the ordinary workspace's advice. Each answer can link to the saved entries it used. Asking for advice reads the current schedule and leaves it editable by the student.

The browser assembles a limited set of schedule facts for the question. The model receives these fields only when the student enables the AI option. The server checks the request and response, then returns plain text and references to the submitted facts. Those references are resolved back to saved records in the browser.

## Next integrations

1. Finish dependency installation, full TypeScript/build verification, and desktop/mobile browser QA.
2. Add Supabase Auth and a repository adapter; scope all private operations by verified user ID. Exercise RLS using two users before rollout.
3. Verify a registered Microsoft Graph app against Penn State's consent policy using minimal read-only delegated scopes.
4. Add the official GroupMe adapter only after a permitted, revocable authorization flow exists. Keep tokens out of browser storage and public database tables.
5. Add selected public campus sources with source-specific parsing, provenance, caching, robots/terms review, and revalidation.
6. Confirm whether a school-provided LLM exposes an API before adding another model adapter.

Do not expose the current unauthenticated API to the Internet. The prepared schema is not proof of working authentication, cloud sync, or evaluated database access control.
