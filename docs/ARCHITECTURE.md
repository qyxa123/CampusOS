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
| Local storage | `campus-compass:v1` localStorage key | One browser/origin; no authentication or cross-device sync |
| Future database | SQL migration | Prepared only; no adapter wired |

## Notice lifecycle

1. A user explicitly pastes or opens a notice; no mailbox or chat group is read automatically.
2. Import limits and URL schemes are checked.
3. Local rules or an explicitly selected, configured AI service extract candidate notices.
4. The user reviews candidates and selects which to add. Editing original text and re-extracting is available before confirmation.
5. Stable field fingerprints skip duplicate sessions while retaining different dates, times, deadlines, or locations.
6. Notices are persisted in this browser, preserving original content and provenance.
7. Ranking applies the chosen learning weight, selected interest matches, near-date boosts, and a protected two-day deadline boost. Expired deadlines and prior-day events leave the active feed. A deadline without a time remains active through that Eastern calendar day.

A calendar file follows the same save and review steps. The app reads event times directly, converts them to Eastern time, and keeps the full file on its original record. Canvas assignment events enter the Coursework view with the due date from the file. Calendar event IDs help identify revisions of the same source event. Entries with recurrence rules remain available in the original file and are reported in the review.

The learning/life slider controls ranking weight, not an exact quota. Interest count is capped when scoring. Sorting is deterministic, and each card gives a human-readable reason. A selected balance does not automatically train or fine-tune a model.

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
