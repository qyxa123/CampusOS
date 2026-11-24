# Validation record

Date: 2026-11-16. Runtime: Node.js 25.2.1 on macOS.

| Check | Result |
| --- | --- |
| `npm test` | 45 passed, 0 failed |
| Packaged offline UI in jsdom | 22 passed, 0 failed; no external requests or real browser |
| Full `npm run typecheck` | Passed, including Next.js, React, core, client, server and tests |
| `npm run preview:build` | Passed; generated HTML uses the actual shared app modules |
| Next.js dependencies | Installed successfully; npm generated the actual `package-lock.json` |
| HTTP preview | Successfully served on loopback; same-origin status API checked |
| Real browser layout / responsive QA | PSU revision checked at the default 825 × 773 viewport: three pages, six-card overview, focus expansion, automatic advance, calendar insertion and undo. Previous revision also checked at 390 × 844. |
| Next.js production build | Passed (`npm run build`) |
| Voice recognition / microphone | Capability detection and fallback implemented; real microphone and speech provider not used |
| RSVP | Supplied link, new-tab target and calendar insertion checked with a synthetic DOM fixture; no external page opened or registration submitted |
| Live LLM call | Not performed; adapter contract tested with mocked responses only |
| Supabase, Outlook, GroupMe | Not connected; no integration or RLS runtime claims |

The DOM tests use jsdom with a dialog API shim. They exercise the packaged application: save and reload, category/search filters, balance-driven card ordering, import review, original-source preservation, duplicate detection, example provenance, hide/undo, disconnected-source status, reset confirmation, and invalid-input handling. They do not verify CSS layout, native dialogs, download behavior, focus behavior in every browser, or real network/provider behavior.

The AI tests check the structured-output contract, refusal handling, invalid dates, and preservation of source provenance. JSON schema validation is not evidence that a model's extracted facts are grounded; all AI candidates require review.

New planner tests cover bilingual recurring plans, multiple weekdays, recurrence beyond the initial three weeks, end dates, unknown/ambiguous times, activity acceptance before calendar insertion and stored-data validation. New DOM tests cover the three-week view, sidebar persistence, RSVP presentation, skip/undo, task completion/undo, manual plan editing/removal/undo and confirming two recurring plans then reloading.

The simplified UI removes campus/location branding, breadcrumb/status copy, repeated helper captions, sample banners, decorative activity graphics and the page footer. Secondary navigation is a closed More disclosure by default, with outside-click and Escape dismissal. The sidebar DOM test covers opening More, dismissing it and reaching the balance view. At 390px the calendar shows all 21 dates with activity dots; selecting a day reveals its schedule without horizontal page overflow. Example provenance remains in details, hover titles and accessible labels.

The planning assistant is a labeled local command parser, not a connected conversation model. Browser voice recognition may use an online browser-vendor service; it starts only from the microphone control and does not submit the transcript automatically. Calendar plans stay in the current browser; no school account or external calendar synchronization is connected.

## PSU three-page revision

The main navigation now has Calendar, Coursework and Activity. Calendar is the
default page. Activity has a paged Focus mode and a three-column desktop overview
with six compact cards fitting the checked viewport; additional cards continue
below. Grid decisions retain their card positions. A new DOM scenario covers
paging, automatic advance, overview mode persistence, expansion and decision
preservation after reload. Built-in examples use a local AI-generated photo
atlas, embedded into the offline HTML. Imported notices receive neutral covers.
Club colors are stable by source.

In the real browser, an existing example was added in Focus, the next card
appeared, and its entry was observed in Calendar. The addition was then undone.
Existing notices, completed coursework, saved activities and the user's weekly
plan were retained. The current storage has no pending coursework, so the real
browser shows the empty state; nonempty coursework and exam behavior are covered
by the fixture-based DOM checks. The PSU mobile layout and real microphone or
external RSVP flow were not re-tested in this revision.

## Preferences settings revision

Preferences now has a direct sidebar entry. The page contains interest selection,
learning/life balance, and the existing Focus/Grid preference. Course input and
the fixed Eastern timezone are under a closed disclosure; source identity and
feedback remain intact. Reset restores interests, balance, and the activity view
with Undo, while retaining notices, courses, and calendar plans. Open course
settings and focused interest buttons survive settings re-renders.

A new packaged DOM scenario verifies direct access, interest and balance
persistence, activity view selection, course editing without closing the
disclosure, reload, reset/undo, and return to Activity. Real browser checks at the
default viewport confirmed the sidebar entry, interest persistence after reload,
keyboard slider changes, and the course disclosure. The temporary browser test
changes to interest and balance were restored to their previous values. The
settings are local browser preferences; no account or calendar sync was added.

## Scenario choices and scheduling conflicts

Three fictional pairwise scenarios are shown one at a time. Explicit left/right
answers and remembered scheduling decisions contribute bounded local ranking
weights; Depends has no directional contribution. Existing manual interests and
learning/life balance are retained. The optional records are validated,
deduplicated and bounded during load. They can be revised or cleared, and reset
has Undo. This is local scoring, not a connected or trained conversation model.

Activity additions compare supplied time intervals against accepted activities,
dated academic events, and personal/weekly plans. Adjacent intervals do not
conflict. Unknown durations remain unknown; shared starts or a known interval
containing the other start produce a possible-overlap prompt. Different starts
with both end times unknown cannot be fully checked. Fictional schedules do not
block real notices. Manual/assistant-created personal plans do not yet open this
conflict flow; the new prompt applies to Activity additions.

Choosing a new activity can replace overlapping optional activity entries, with
Undo, while preserving source notices. Classes, exams and entire recurring
personal plans cannot be removed by this action; Add anyway explicitly retains
both. Remembering is optional, and Keep both contributes no directional vote.

Seven new core checks cover ranking, validation, revised pair choices, interval
boundaries, unknown durations, overnight events, recurrence and fixed plans.
Three new packaged DOM scenarios cover question progression/reload/clear/undo,
activity switching/keeping/both/opt-out, original preservation and retention of a
weekly series. Browser QA uses a separate loopback fixture origin for the
lecture/climbing decision, apart from the user's calendar and preferences.

The real browser fixture confirmed the conflict prompt's preference hint,
switching to climbing, the resulting single climbing calendar entry, and the
remembered-choice count in Preferences. The main browser displayed the new
unanswered scenario; its existing preference values were retained.

## Single student example

The `?simulation=sample` URL seeds one fictional STEM student with two course
series, three coursework items and six activities. The example uses separate
`sample:` storage keys. A new DOM scenario verifies all notices retain fictional
provenance, the climbing/lecture conflict can be resolved, and the ordinary
workspace remains unchanged. Core tests, all 22 DOM tests, typecheck, offline
packaging and the production build passed after this change.

The real browser showed the six-activity overview and the lecture/climbing
conflict prompt. The sample was left open with its original lecture selection;
no external RSVP or account synchronization was performed. No private mail or
GroupMe messages are included in the sample.

## Calendar file import and schedule advice

Calendar snapshots follow the existing save, review and confirm flow. The tests
verify UTC-to-Eastern conversion, Canvas quiz deadlines, preservation of the
complete source text, and coverage reporting for recurring entries. A packaged
browser test uploads a synthetic calendar file, confirms a quiz in Coursework,
asks for its date, and opens the linked notice from the answer.

The local browser preview answered the fictional Saturday-night party question
using the Sunday club meeting, homework deadline and later quiz. The club
meeting reference opened the fictional original notice. The model request and
response were tested with a simulated provider, including rejecting unsupported
references and sending only the approved schedule fields. The preview had no
configured API key.

All 49 core/API tests and 24 packaged DOM tests passed. The offline preview,
TypeScript check and Webpack production build passed. Turbopack's temporary
build worker could not bind a local port in this environment.

## Local handoff baseline and field evidence

On 2026-11-23, the desktop checkout at `8b71c85` passed 49 core/API tests,
24 DOM tests, `npm run typecheck`, `npm run preview:build`, and the default
Turbopack `npm run build` on macOS with Node.js 25.2.1. The HTTP preview served
the same-origin status endpoint on loopback and reported AI unconfigured.

Phase P0-1 passed 51 core/API tests and 25 DOM tests. They cover exact bilingual
and folded iCalendar excerpts, retention of the saved source version, unknown
fields, and opening the highlighted location in the original with keyboard
focus. Changes entered by the user do not inherit a citation for a prior value.

Phase P0-2 passed 53 core/API and 26 DOM tests. Publication time and source zone
are stored separately from capture time. The same old Quiz notice resolved to
November 17 at noon when imported on two different dates. Tests verified
date-only precision, Tokyo-to-Eastern conversion across midnight,
and review for missing publication data and ambiguous DST wall times.

Phase P0-3 passed 54 core/API and 27 DOM tests. The Quiz change rehearsal
compared both source notices, exercised a failed confirmation write and a
successful retry, and verified the stable item, historical room, coursework,
calendar projection and persistence. A separate core test kept different
sections and two same-title events on different weeks distinct.

## P0-4 extraction evaluation

Run `npm run evaluate:notices` to print the expected labels, actual fields and
cited excerpts for all 11 fictional samples in
`tests/fixtures/notice-evaluation.json`. Append `-- --json` for structured
output or `-- --live` to opt into sending these fixtures to the configured
model. The fixture evaluation keeps rule and provider signals independent.

| Path | Alert precision | Important recall | Critical change recall | Field results |
| --- | --- | --- | --- | --- |
| Rules and source fields | 6/7 | 6/7 | 3/3 | 21 correct, 10 expected unknown |
| Simulated Responses API | 4/4 | 4/7 | 0/3 | 13 correct, 10 expected unknown, 7 missed, 1 wrong status |
| Combined with the simulated provider | 7/8 | 7/7 | 3/3 | 21 correct, 10 expected unknown |

The mock timed out once and returned an empty array once. The combined path
retained the two Office Hours alerts, rejected three unsupported proposals,
and surfaced the mock's lab-clearance alert. The optional practice Quiz still
triggered the keyword rule. These scores describe the fixtures and injected
responses. Live evaluation reported `OPENAI_API_KEY unconfigured`.
All 56 core/API tests, 27 DOM tests, typecheck and offline packaging passed.

## P0-5 release checks

The desktop checkout passed these checks on macOS 26.6.2 with Node.js 25.2.1
and Next.js 16.4.6.

| Check | Result |
| --- | --- |
| `npm ci` | Installed the locked dependencies |
| `npm test` | 61 passed, including source identity, revisions, grade inputs, reconciliation and calendar edge cases |
| `npm run test:dom` | 27 passed, including reload, legacy recovery and failed-write retry |
| `npm run preview:build` | Built the offline HTML from shared client and core modules |
| `npm run build` and `npm run typecheck` | Both passed, using the default Turbopack build |
| `npm run test:browser` | Four scenarios passed in Chrome 158.0.8127.38, including desktop 1440 × 1000, mobile layout 390 × 844, offline HTML and the source/registration fixture |
| `npm run evaluate:notices` | Reproduced all 11 fixture results above |

The browser suite starts the production application on a loopback port and
fixes the browser clock at 2026-12-09. It verifies pasted originals, text and
Markdown uploads, the two sourced Quiz schedules, keyboard focus on the
highlighted excerpt, Escape focus restoration, the confirmed schedule after a
reload, course and type filters, and the downloaded calendar file. The export
kept the same UID and advanced the revision to sequence 1. It excluded the
ambiguous clock and the original room. The link test opened a simulated
registration page in a separate tab.

Two issues reproduced during browser validation were fixed. The import
metadata disclosure had been interrupted by a form re-render on blur. The
production API now recognizes the matching inbound loopback Host and port
when Next.js normalizes the internal request URL. Cross-origin requests retain
the same-origin check.

### Calendar client replay

The browser generated `test-results/campusos-qa.ics` and
`test-results/campusos-date-cases.ics`. Both were imported into a fresh local
khal 0.14.1 calendar configured for `America/New_York`. The client listed
three events.

| Fixture | Parsed file | Observed in khal |
| --- | --- | --- |
| Quiz 3 after confirmation | `DTSTART:20261212T000000Z` | 2026-12-11 19:00, `[EXAMPLE] Quiz 3` |
| Date-only coursework | `DTSTART;VALUE=DATE:20261212` | 2026-12-12, all-day `[EXAMPLE] Deadline: 作业, 第三章; A\B` |
| Summer Quiz | `DTSTART:20260701T230000Z` | 2026-07-01 19:00, `[EXAMPLE] Summer Quiz` |

To reproduce with khal, create a temporary calendar directory and set that
absolute path under a calendar named `campusos-qa` in `khal.conf`. Set
`local_timezone` and `default_timezone` to `America/New_York` and use a
temporary SQLite path. Run from the source directory after the browser suite.

```sh
khal -c /path/to/khal.conf import -a campusos-qa --batch test-results/campusos-qa.ics test-results/campusos-date-cases.ics
khal -c /path/to/khal.conf list -df '{date}' -f '{start-time} {title}' 2026-12-11 2026-12-13
khal -c /path/to/khal.conf list -df '{date}' -f '{start-time} {title}' 2026-07-01 2026-07-02
```

The live model evaluation awaits an API key. The school source pilot, real
attachment parsing, browser microphone, and import into Apple Calendar,
Google Calendar or Outlook remain unverified. The simulated source and RSVP
checks used only local fixture data.

## Source catalog and isolated sample workspace

The eight platform fixtures produced eight saved originals and seven items.
The Instagram and GroupMe copies of the design club event shared one item and
retained both originals. Core and DOM tests verified retry from a saved
original, replay without duplication, and separate storage for normal and
demo data. The suite passed 63 core/API and 28 DOM tests. Typecheck and
offline packaging passed.

## Mailbox filtering in the source demo

The Gmail fixture checks five envelopes. One Campus-labelled Quiz notice
passes, two personal or transactional envelopes are excluded, and two are
outside the selected label/sender scope. Unit tests use failing body
callbacks for exclusions to verify that the bodies are never opened.
The Chrome desktop test verified the report before confirmation, the
eligible original in All notices, the JSON export, and an unchanged
normal workspace. No extract/advice or external requests were made during
that demo. The offline file passed the same Gmail preview and save
interaction at 390 × 844. The run passed 65 core/API, 29 DOM and six Chrome
scenarios, plus typecheck and the production build.

## Guided preferences and opt-in grade planning

The preference description now precedes five quick choices. Core tests
checked English and Chinese proportions, GPA goals, interest detection and
stored setups. DOM tests verified the absence of the slider, persisted
choices, changes to recommendation order and reset/undo. A mocked model
request contained only the description and used a validated response.
The Chrome test exercised a mocked browser speech callback, the opt-in
grade entry, a local CSV upload and a What-if calculation that preserved
actual scores after reload. A real microphone and live model remain
unverified.

The run passed 69 core/API, 29 DOM and seven Chrome scenarios. Typecheck,
offline packaging and the production build passed.

## Dashboard and activity review

The Dashboard groups today's plans, important course updates and the upcoming
week. Chrome verified the desktop layout and the 390 × 844 stack. The activity
test clicked Not now and confirmed the card disappeared without a dialog.
Add to calendar opened the date, time, location and cost before the
calendar was changed. Escape left the calendar intact and Add placed the
activity in today's Dashboard. A DOM quota fixture verified that a failed
confirmation kept the preview open and the prior calendar intact.

The final pass completed 69 core/API tests, 30 DOM tests and eight Chrome
scenarios, plus the offline preview, typecheck and production build. The
11-sample extraction evaluation retained its recorded fixture results.
