# Campus Compass · NittanyAI_2026

Campus Compass is a local campus planning prototype. Import course notices, calendar files, and campus announcements to build a schedule, track coursework, and find activities that fit your priorities. Open any extracted detail to see the source text behind it.

## Quick start

**Try it offline.** Download or clone the repository, then open [preview/index.html](preview/index.html) directly in your browser. The offline preview runs without installing dependencies or connecting to a school account or model provider. If your browser blocks storage for local files, the app displays a notice. You can still export your data from **More → Sources**.

**Run the Next.js app.** Use Node.js **22.18 or later** and npm.

```sh
git clone https://github.com/qyxa123/CampusOS.git
cd CampusOS
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000), or use the URL printed in the terminal.

To serve the same interface and local API without installing npm dependencies, run `npm run preview:local`. After editing the source, run `npm run preview:build` to regenerate the standalone HTML file. The offline and server versions share the interface, ranking, validation, and extraction logic. The offline version runs extraction in the browser, and the server versions expose it through the local API.

## Try the demos

Each demo uses fictional data in its own browser workspace, so your saved notices and preferences stay separate.

| Demo | How to open it | What to try |
| --- | --- | --- |
| Sample student | [Open the student demo](http://127.0.0.1:3000/?simulation=sample#activity) with the local server running | Explore two sample courses, three coursework items, and six activities scheduled relative to the day you open the demo. Try adding the lecture or climbing session to see how the app handles their time conflict. |
| Weekend planning | Open **Compass → Try the weekend example** | Send the prefilled question about a Saturday party. Follow the answer's references to a Sunday club meeting, an assignment deadline, and an upcoming quiz. |
| Source imports | Open **More → Sources → Open source demo** or [open the source demo](http://127.0.0.1:3000/?simulation=sources#sources) with the local server running | Preview and confirm fictional items from a campus news site, Instagram, Teams, Outlook, Gmail, 163 Mail, GroupMe, and Canvas. The matching Instagram and GroupMe announcements become one activity with both sources preserved. |

In the source demo, **Preview Gmail** shows how the mailbox filter works. A message needs both a campus label and an allowlisted sender domain. Private, family, transactional, and account-security labels take precedence. Of the five fictional messages, one quiz notice qualifies. The remaining four appear only in category counts. The filter runs before reading the body, saving the message, or extracting details. The Outlook and 163 Mail samples follow the same rules. The standard **Sources** page shows the status of live connections.

## What you can do

- **Dashboard and Coursework.** See today's schedule, important changes, upcoming assignments, and the next exam or quiz. Overdue work stays visible until you mark it complete, with an option to undo.
- **Calendar.** Browse the next 21 days by week, course, or event type. Open a date for details or add a plan manually. Classes, exams, and due dates appear automatically once saved. Activities appear after you confirm them. Use **Export selected notices (.ics)** to preview and download selected items. Timed entries are encoded in UTC and date-only items export as all-day events. The export flags uncertain times and pending changes for review.
- **Course changes.** Open **All notices** to see the saved original and the excerpts that support details such as the date, location, exam scope, and change status. When two notices describe a change to the same event, compare the old and new details before applying it. Dashboard, Coursework, and Calendar update after confirmation, and **Schedule history** retains the previous plan.
- **Activity.** Browse in **Focus** mode one card at a time or scan **Grid** mode, which shows six cards across three columns on desktop. **Not now** skips an activity, while **Show skipped** and Undo let you revisit it. **Add to calendar** opens a review of the date, time, location, and source. Any RSVP link opens separately, and registration happens through that link. Fictional images carry an **Example** label, and imported activities without a photo use a neutral cover.
- **Scheduling conflicts.** When adding an activity, keep the existing entry, switch activities, or keep both. Switching preserves the original notice. Classes and recurring personal plans stay on the calendar. If an end time is missing, Compass uses the times it has to flag a possible overlap. You can choose to remember a decision for future suggestions.
- **Compass.** Add dated or recurring weekly plans in English or Chinese. Review the plan before saving, then edit it, set an end date, or remove it later. Ask schedule questions for answers based on your saved calendar, assignments, and quizzes, with links to the relevant entries. Voice input uses the browser's speech recognition and requires microphone permission. Audio processing depends on the browser. The microphone control is disabled when speech recognition is unavailable.
- **Search and storage.** Search, filter, bookmark, or hide items. Imports retain original text and source links, and duplicate notices can be combined. Due dates within two days stay prioritized. Past activities leave the active feed, and saved items remain accessible. Calendar entries, preferences, bookmarks, and sidebar state use browser storage. You can export your data as JSON or reset it after confirmation.

## Import your own notices

Paste an announcement into **Import**, or open a `.txt`, `.md`, or `.ics` file. The app saves the original before extraction and lets you review, correct, and select the resulting items. The local extractor uses explicit dates and locations and flags unclear fields for review.

```text
Title: Embedded sensor workshop
Date: 2026-11-18
Time: 6 PM
Location: Engineering studio, Room 101

Bring a microcontroller and an idea you want to try.
```

For due dates, use `Deadline: YYYY-MM-DD` and `Deadline time: 11:59 PM`. Separate multiple notices with a line containing `---`. The extractor accepts the equivalent Chinese field names.

Under **Course, section & source publication**, you can set the course, section, publication time, and source time zone. Relative dates such as “tomorrow” and “this Friday” are resolved from the notice's publication time. If the app lacks enough information, it asks you to check the date. The interface displays Eastern Time, and structured dates and times without an explicit time zone are interpreted in Eastern Time.

An `.ics` import is a one-time snapshot, suitable for files downloaded from Canvas or another calendar. Files can be up to 100 KB, with up to 120 one-time events in the preview. The preview reports recurrence rules, unreadable dates or time zones, and events beyond its limit. Canvas assignments and quizzes appear in **Coursework**, and confirmed calendar events appear in **Calendar**.

## Preferences and Grade What-if

In **Preferences**, describe your ideal campus week by typing or using voice input. Include how you want to balance coursework, clubs, and personal time, plus a GPA goal if you have one. Answer five scheduling questions to finish setup. You can choose **Depends**, revisit your answers, or clear them. Your answers and any conflict decisions you choose to remember shape activity ranking and schedule advice. **What shapes your suggestions** shows the learned preferences and lets you clear them. Skipping an activity with **Not now** leaves its category's ranking weight unchanged.

To try grade planning, enable it during setup or in your preferences summary. Open **Preferences → Open Grade What-if → Import grade CSV** and review your data before confirming. Set a percentage target for each course, separately from your GPA preference. Leave `actual` blank for work that has yet to be graded.

```csv
assessment,weight,actual
Completed work,80,90
Final exam,20,
```

## Optional online AI

1. Copy [`.env.example`](.env.example) to `.env.local`. Set `AI_PROVIDER` to `openai`, `deepseek`, or `gemini` and fill in the selected provider's server-side API key. You can override its default model in the same file.
2. Start `npm run dev` or `npm run preview:local`.
3. Enable **Use AI** in Compass, opt in when interpreting your description in **Preferences**, or select the AI option in manual notice import. Review the outbound preview before choosing **Send to AI**. Choose **Use local** to keep processing on your device.

Compass shares a redacted question, relevant follow-ups, numbered schedule entries with event types and times, and a few preference labels. Event titles, course names, locations, original messages, attachments, grades, and decision history stay in the browser during schedule advice. Notice extraction shares the approved redacted excerpt and publication metadata. The preview lets you catch personal details in free text that automatic redaction may miss.

The model can flag potentially important notices. Confirm schedule details against the original source. Provider responses are validated, and the app falls back to local processing if the provider is unconfigured, fails, or returns an invalid response. API keys stay on the server. The provider integrations were verified with mocked responses.

## Reproduce a course schedule change

In a separate browser profile, import the two notices below in order. Select **Mark as a fictional example** each time. Under **Course, section & source publication**, enter course `DEMO 101`, section `001`, and time zone `America/New_York`.

| Notice | Publication time | Text to paste |
| --- | --- | --- |
| Original | 2026-12-04 10:00 | `Quiz 3 for Section 001 is Monday, December 14, at 6:00 p.m. in Room 210.` |
| Update | 2026-12-07 09:00 | `Quiz 3 for Section 001 moved to Friday, December 11, at 7:00 p.m. The room is TBD.` |

Choose **Review change** on the Dashboard, check both sources, and confirm. The new time is December 11 at 7:00 p.m. Eastern. The previous room remains in **Schedule history**. In **Calendar**, select the quiz under **Export selected notices (.ics)** to preview and download it. The browser test fixes the app date at December 9, 2026, to keep the same calendar window reproducible. See the [notice evaluation fixtures](tests/fixtures/notice-evaluation.json) for more cases.

## Development and validation

```sh
npm run typecheck
npm test
npm run test:dom
npm run build
npm run test:browser
npm run evaluate:notices
```

Browser tests use installed Chrome by default. Set `CAMPUSOS_CHROMIUM_EXECUTABLE` to use a specific Chromium executable. The suite starts the local Next.js production build, uses isolated browser contexts and fictional data, and saves downloads to `test-results/`. See the [validation record](docs/VALIDATION.md) for test results, validation limits, and steps for checking exports in calendar clients.

| Path | Purpose |
| --- | --- |
| [`src/app/`](src/app/) | Next.js pages, styles, and API routes |
| [`src/components/CampusApp.tsx`](src/components/CampusApp.tsx) | React host and lifecycle for the shared browser UI |
| [`src/client/`](src/client/) | Browser interactions, rendering, and planner views |
| [`src/lib/`](src/lib/) | Shared types, date handling, validation, deduplication, ranking, and samples |
| [`src/server/`](src/server/) | API validation, manual import, and model adapters |
| [`supabase/migrations/`](supabase/migrations/) | PostgreSQL schema and row-level security policies for future integration |
| [`scripts/`](scripts/) | Dependency-free HTTP preview, offline packaging, and evaluation |
| [`tests/`](tests/) | Core, DOM, and browser tests and fixtures |

See the [architecture notes](docs/ARCHITECTURE.md) for implementation details.

## Current scope

The prototype stores data in the current browser. Calendar exchange uses local `.ics` snapshots, and the eight source demos use fictional data. Live school, mail, messaging, and social connections still require authorization and testing. The Supabase schema and row-level security policies are prepared, with sign-in, a database adapter, and cloud sync still pending. The availability of a school-provided AI API remains unconfirmed. Recommendations use preferences you explicitly share, with implicit behavior learning, social features, and automatic registration outside the current scope.

The HTTP server binds to loopback and the API accepts same-origin localhost requests. A public multi-user deployment requires authentication, user-scoped data access, rate limiting, and database integration.
