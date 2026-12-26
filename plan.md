# CareQueue revamp plan


## Context

CareQueue solves three problems in Nigerian healthcare:
1. **Wasted days in queues.** Patients book a time ahead instead of waiting all day.
2. **No shared records.** Every new clinic opens a new (often paper) file. CareQueue keeps one record that follows the patient.
3. **Literacy.** A voice and text assistant that speaks English **and Yoruba**.

You asked for a full revamp. First the app's behaviour and data (not its purpose), then a new UI (taste skill, motion, Tailwind, 21st.dev charts), then the landing and auth pages. This plan is based on a full read of the code and the live test DB (via MongoDB MCP).

Your decisions (from the questions):
- 21st.dev `get_component`: **Admin Dashboard Cards (id 45805)** and **Dashboard Shell (id 43212)**. Both approved, so both are fetched on the same day in Phase 7.
- Landing and auth parts: **free MCPs (shadcn) + taste kit**. No 21st retrievals.
- After a patient changes clinic, the old clinic keeps **counts only; the patient's name is masked** and the old clinic loses all record access.
- Chat model: **`claude-haiku-5-5`**, after a Yoruba quality test against `claude-sonnet-5-5`.

## What I found (problems to fix)

| # | Problem | Where |
|---|---|---|
| 1 | **Pagination bug.** `getAppointments` has no `skip/limit`: it returns every appointment (3,000 in the test DB), each with 3 populates. The page then slices them in the browser. | `lib/services/appointment.service.ts:46`, `app/(dashboard)/dashboard/appointments/page.tsx:150,198` |
| 2 | The dashboard downloads the full list **2-3 times per load** (overview + `useAnalytics`), and the waitlist page does it too. | `app/(dashboard)/dashboard/page.tsx:38,142,295`, `lib/hooks/useAnalytics.ts:27` |
| 3 | **Peak-hours heatmap is always empty.** It reads the hour from `date`, but every appointment is stored at midnight (23:00 UTC, confirmed in DB). The time is only in `timeSlot`. | `lib/hooks/useAnalytics.ts` (peak hours) |
| 4 | Free-slot logic counts only `confirmed` as booked, but booking rejects any non-cancelled slot. So the AI offers pending slots that then fail. | `lib/utils/generateSlots.ts` (`status: "confirmed"`) |
| 5 | **AI chat cost.** Every message puts all free slots for 14 days and all doctors into the prompt as pretty JSON (~40k tokens), on `claude-haiku-4-5`, uncached, single turn (no memory). It also makes ~70 DB queries per message. | `lib/services/scheduling.service.ts` |
| 6 | The double-booking check is read-then-write, so two fast requests can book the same slot. There is no unique index. | `appointment.service.ts:125` |
| 7 | An admin "one clinic" guard reads the token claim, not the DB, so two quick requests can create two clinics. There is also a leftover `console.log(body, payload)`. | `app/api/clinics/route.ts:28,35` |
| 8 | `updateAppointment` has three copies of the waitlist-removal code, uses `patient.name`/`patient.phone` without null checks, and compares ObjectIds with `!==` (always true). | `appointment.service.ts:466-633` |
| 9 | Waitlist `position` numbers are updated with `forEach(async …)`, which is unawaited and races. | same file |
| 10 | A stale old plan is pasted as a comment at the bottom of the rate limiter. | `lib/security/rateLimit.ts:174+` |
| 11 | Receptionist role is in 19 files. No receptionist users exist in the DB (checked). | grep `receptionist` |
| 12 | Seed data is unrealistic: one clinic, 600 bookings per doctor in about 11 working days (doubled-up slots), all in the past, no risk scores. | `lib/db/seed.ts` |
| 13 | Heavy unused weight: MUI + Emotion (9 files), chart.js (1 chart), both `motion` and `framer-motion`, `@ngrok/ngrok` in prod deps, an unused `tailwind.config.js`. | `package.json` |

Already good, and kept: httpOnly JWT cookie, CSP with nonce, same-origin checks, rate limits, zod validation, live DB checks for patient access (`lib/auth/access.ts`). Visit records are already read by `patientId` alone, so cross-clinic records are half-built.

---

## Phase 0: Setup and cleanup

1. Work on a new branch `revamp`. Copy this plan to `plan.md`.
2. Read the Next 16 docs in `node_modules/next/dist/docs/` for route handlers, streaming, `cookies()`/`redirect()`, fonts, CSP and caching (AGENTS.md rule).
3. Dependencies:
   - **Remove:** `@mui/*`, `@emotion/*`, `chart.js`, `react-chartjs-2`, `framer-motion` (same library as `motion`; we import from `motion/react`), `@ngrok/ngrok`. Delete `tailwind.config.js` (Tailwind v4 is set up in CSS).
   - **Add:** `@anthropic-ai/sdk`, `swr`, `lucide-react`, `sonner`. Run shadcn init in Tailwind v4 mode.
   - Move `@types/*` to devDependencies.
4. Delete the stale comment in `rateLimit.ts` and the `console.log` in `clinics/route.ts`.
5. Install the free shadcn MCP: `npx shadcn@latest mcp init --client claude`.

## Phase 1: Data schema and test data (test DB, full reseed)

| Collection | Change |
|---|---|
| `users` | `role`: `admin`/`doctor`/`patient`. Add `preferredLanguage: "en" \| "yo"` (default `en`). |
| `clinics` | Remove the embedded `inviteCodes` array (it grows forever). Unique index on `adminId` (one clinic per admin). |
| `invitecodes` (new) | `code` (unique), `clinicId`, `role: "doctor"`, `expiresAt` (TTL index deletes expired unused codes), `usedBy`, `usedAt`. |
| `appointments` | Add `startsAt`/`endsAt` (real date-time, Africa/Lagos). Keep `date` + `timeSlot` for display. Indexes: `{clinicId, startsAt}`, `{doctorId, startsAt}`, `{patientId, startsAt}`. **Partial unique** `{doctorId, startsAt}` and `{patientId, date}`, both only where `status ∈ [pending, confirmed]`. These stop double booking at the DB level. |
| `medicalprofiles` | Drop `clinicId`; the profile belongs to the patient, not a clinic. |
| `visitrecords`, `medicaldocuments` | Keep `clinicId` as "seen at" / "uploaded at", so the timeline shows which clinic did what. |
| `waitlists` | Drop the stored `position`; order by `createdAt`. Index `{doctorId, status, createdAt}`. |
| `clinictransfers` (new) | `patientId`, `fromClinicId`, `toClinicId`, `reason`, `note`, `consentAt`, `cancelledAppointmentIds`, `createdAt`. |
| `chatsessions` (new) | `userId`, `clinicId`, `language`, `slotSnapshot`, `messages` (last 12), `usage` (tokens), `expiresAt` (TTL 24h). |
| `recordaccesslogs` (new) | `viewerId`, `viewerRole`, `patientId`, `clinicId`, `resource`, `createdAt` (TTL 365 days). |

Steps:
1. Update the models in `lib/models/*`. Add `lib/utils/time.ts`, which builds `startsAt` from date + timeSlot in Lagos time (UTC+1, no DST).
2. Add `npm run db:indexes` (calls `Model.syncIndexes()`).
3. Rewrite `lib/db/seed.ts`:
   - 3 clinics (Ilorin, Lagos, Ibadan) with different hours;
   - 1 admin and 4 doctors each, 90 patients;
   - ~2,000 appointments over the last 120 days and next 21 days, on valid slots with no overlaps, and statuses that fit the time (past: completed/no-show/cancelled; future: pending/confirmed);
   - visit records across clinics, medical profiles, and 5 clinic transfers.
4. Reseed, train the no-show model so `noShowRisk` is filled, then check counts and indexes with MongoDB MCP.

## Phase 2: Roles and access rules

**2.1 Remove the receptionist role** from models, zod schemas, signup, invite codes, `access.ts`, appointment permissions, nav, settings, landing copy, tests and seed.

**2.2 Doctors and admins set their clinic once, forever**
- Doctors get their clinic only from an invite code at signup. The doctor path in `PATCH /api/users/clinic` is removed; that route becomes patient-only.
- Admins get their clinic when they create it, through an atomic `User.updateOne({_id, clinicId: null}, …)`. If no document matches, the request fails, which closes the two-clinics race. The `clinics.adminId` unique index backs this up.
- No route can unset or change a staff `clinicId`.

**2.3 Patient clinic change, with guardrails** (new `GET/POST /api/users/clinic/transfer`)
- Setting a clinic for the first time is free and is not counted.
- At most **2 changes per rolling 12 months**, and at least **30 days** between changes.
- **Reason is required** (radio buttons): Moved to a new area · Closer to home or work · Referred by my doctor · Need a specialist this clinic lacks · Long waits or no free slots · Not happy with the care · HMO / insurance change · Other (a note of 10-300 characters is required).
- **Consent checkbox:** "My medical records will be shared with {new clinic}" (NDPA 2023 consent).
- **Password re-entry**, so a stolen session can't move someone's records.
- Blocked if an appointment is within the next 24 hours. Other upcoming appointments at the old clinic are listed and are cancelled on confirm (with notifications and waitlist cleanup).
- Same or inactive clinic is refused. `preferredDoctorId` is reset. The session cookie is re-issued. The route is rate limited.
- All writes run in one **MongoDB transaction** (the Atlas M0 tier supports transactions).
- UI is a 4-step flow in Settings: pick clinic → reason → review (appointments to be cancelled, "1 of 2 changes left this year") → password + consent.

**2.4 Who can see what** (point 1), all in `lib/auth/access.ts`
- Doctors and admins reach a patient only while that patient's **current** `clinicId` equals theirs (a live DB check, the existing pattern).
- **Doctor:** the patient's full record history from **every** clinic (this is gap 2).
- **Admin:** demographics and appointment history at their clinic. No clinical notes (minimum necessary access, as today).
- **Old clinic after a transfer:** appointment rows stay (charts stay correct) but show "Transferred patient", with no name, phone or email. No record access.
- Every clinical read writes a `recordaccesslogs` entry. Patients see a "Who viewed my records" list in My Records.

## Phase 3: Appointments (includes the pagination bug fix)

**3.1 Server-side pagination**
- `GET /api/appointments` takes `page`, `limit` (1-50, default 15), `status`, `q` (max 60 characters, regex-escaped), `sort`, `from`, `to`, `scope` (`today`/`upcoming`/`past`). All are validated with zod.
- The service runs `find().sort().skip().limit().populate()` and `countDocuments()` in parallel and returns `{ items, page, totalPages, total }`. A page number past the end is clamped.
- Name search first finds matching user ids in the clinic, then filters `patientId`/`doctorId` with `$in`.
- `hasVisitRecord` is computed for the current page's 15 items only.
- Client: `useSWR` with `keepPreviousData` (no flash between pages). Filters and page go in the URL (`?page=3&status=pending`), so refresh and the back button keep your place. Call `mutate()` after a status change. The browser-side `slice` is removed.
- The waitlist page uses `?scope=upcoming&status=confirmed`. The dashboard uses Phase 4.
- Check with MongoDB MCP `explain` that the query uses an index (IXSCAN, not COLLSCAN).

**3.2 Slot availability**
- `pending` and `confirmed` both count as taken, and past slots today are hidden.
- One query covers all doctors over the date range, instead of ~70 sequential queries.

**3.3 Booking integrity**
- The partial unique index catches races. Duplicate-key error 11000 becomes "That slot was just taken".
- A status rule table is enforced on the server: `pending → confirmed|cancelled`; `confirmed → completed|no-show|cancelled`.

**3.4 Clean up `updateAppointment`**
- One `removeFromWaitlist()` helper replaces the three copies.
- One `notifyParties(event, appt)` helper handles notifications, with null checks. It sends with `Promise.allSettled`, so a slow WhatsApp call doesn't slow the response.
- Fix the ObjectId `!==` comparison.

## Phase 4: Analytics API (server-side)

- New `GET /api/analytics?range=7d|30d|90d`. It runs one `$facet` aggregation scoped by role (clinic, doctor or patient) and returns a few KB instead of 3,000 rows.
- **Admin:**
  - KPIs with change vs the previous period: bookings, completion rate, no-show rate, cancellation rate, slot use %, average days booked ahead;
  - daily trend vs the previous period;
  - status split;
  - per-doctor table (bookings, no-show rate, slot use);
  - **peak hours from `startsAt`** (this fixes the empty heatmap);
  - risk bands plus the top 5 high-risk upcoming appointments;
  - transfers in and out;
  - waitlist slots refilled.
- **Doctor:** today's timeline, own trend, own no-show rate, high-risk upcoming list.
- **Patient:** next 3 appointments, visit count, clinics visited (records timeline).
- Delete `lib/hooks/useAnalytics.ts` and replace it with a `useSWR('/api/analytics?…')` hook.

## Phase 5: AI live chat, cost, and Yoruba

*(Tool calling and the agent upgrade are not part of this plan, as you asked.)*

**5.1 Live chat**
- New `POST /api/chat` replaces `/api/scheduling`. It uses the official `@anthropic-ai/sdk` with model `claude-haiku-5-5` and effort `low`.
- The reply **streams** to the browser as it is written.
- History is stored server-side in `chatsessions`, so the browser can't forge earlier turns. It is capped at 12 messages, and the session expires after 24h. There is a per-user daily message cap on top of the existing rate limit.

**5.2 How cost comes down**
- **Prompt order for caching:** [fixed rules + clinic info] → cache point 1 → [this chat's slot snapshot] → cache point 2 → messages.
  - On Haiku 5.5, anything over 512 tokens can be cached, and cached reads cost about 10% of normal.
  - The snapshot is refreshed after 10 minutes or after a booking. Booking always re-checks live availability, so an old snapshot can't double-book.
- **Compact slot list:** one line per doctor per day with short ids (`D1 Dr Ade | Wed 03 Dec | S14 08:00 S15 08:30 …`). That's about 8 tokens per slot, against about 45 today.
- **No more JSON parsing:** the model writes slot ids like `[[S14]]`. The server turns known ids into booking cards and drops unknown ones. This replaces the fragile `raw.slice(indexOf("{"))` parsing.
- Token use is logged per session, so real cost is measured, not guessed.

| Setup | Estimated cost per 6-message chat | Per 1,000 chats |
|---|---|---|
| Today (Haiku 4.5, ~40k-token prompt, no cache) | ~$0.22 | ~$220 |
| **Chosen: Haiku 5.5 + cache + compact slots** | ~$0.0024 | ~$2.40 |
| Sonnet 5.5 + cache + compact slots | ~$0.05 | ~$48 |

Prices: Haiku 5.5 costs $0.10 per million input tokens and $0.50 per million output; Sonnet 5.5 costs $2 / $10. These are estimates; the usage logs will confirm them.

**5.3 Yoruba**
- `preferredLanguage` on the user, plus an **EN | Yorùbá** toggle in the chat header.
- Prompt rule: reply in the chosen language, or in Yoruba if the patient writes Yoruba. Always also show dates and times in digits.
- The chat panel's own text is translated in a small dictionary (`lib/i18n/chat.ts`).
- **Quality test before launch:** 30 scripted Yoruba prompts run on Haiku 5.5 and Sonnet 5.5, and you grade them. Yoruba moves to Sonnet only if Haiku is clearly worse. The test costs a few cents.
- Optional: WhatsApp notification templates in Yoruba (`lib/notifications/templates.ts`).

**5.4 Voice in Yoruba (voice notes to text only)**
- **Cancelled (2026-12-26): Yoruba voice notes.** Spitch and `SPITCH_API_KEY` were removed. Voice notes are English only (Groq Whisper); the mic is hidden when the chat is in Yoruba. Yoruba text chat stays.
- **Speech to text:** English stays on Groq Whisper. Yoruba uses **Spitch** (about $0.00042/s, so a 15-second clip costs about $0.006).
- **Cancelled (2026-12-18): text to speech / live voice chat.** The assistant does not read replies aloud in any language. The `/api/voice/speak` route, Spitch TTS, the speaker button and the browser `speechSynthesis` code were removed. Replies are text only.
- Extend `scripts/score-voice-clips.mjs` and `tests/fixtures/voice/` with Yoruba clips.
- New env var `SPITCH_API_KEY` (use the add-env-var skill). Check Spitch's current pricing at docs.spitch.app first, because their pricing page has no date.

## Phase 6: Design system (taste skill)

1. Run the taste skill deal from the project folder.
   - Kind: **software** (CareQueue sells software).
   - Deal: hero (`deal.mjs`), palette and type pairing (`start.mjs deal --trade "healthcare scheduling"`), 1-2 moments, nav/footer/buttons lists.
   - No violet anywhere. Results are written at the top of the landing page as the skill requires.
2. Move the dealt `:root` tokens into `app/globals.css` `@theme`, so Tailwind, shadcn and the kit share one set of colours, radius and type. Fonts load through `next/font` (self-hosted, CSP-safe).
3. Run shadcn init and add: button, card, dialog, sheet, table, tabs, select, radio-group, input, label, badge, skeleton, tooltip, dropdown-menu, avatar, sonner. Point shadcn's CSS variables at the dealt tokens.
4. Motion primitives in `components/motion/`:
   - `MotionConfig reducedMotion="user"` at the root, and shared springs;
   - hover lifts 2px, press scales to 0.98;
   - **no fade-in on every section** as you scroll (a taste skill "Never").
5. lucide-react icons replace MUI icons.
6. **Risk:** the taste kit's own script is a plain `<script>`, which our nonce CSP blocks. Fix: load it with `next/script` plus the nonce, or rebuild its hover layer in `motion/react` (preferred).

## Phase 7: Dashboard UI and data visualisation

1. Call `get_component` for **45805** (Admin Dashboard Cards) and **43212** (Dashboard Shell), both approved. That uses both of that day's free retrievals.
   - Adapt both: remove demo data, connect them to `/api/analytics` and `/api/appointments`, recolour with the tokens, and keep their accessibility features.
   - The day-by-hour heatmap is not in either suite, so it is built by hand (CSS grid + motion).
   - Charts stay on Recharts.
2. **Layout:** `app/(dashboard)/layout.tsx` becomes a **server component**. It reads and verifies the session cookie and calls `redirect('/login')` if needed, so there is no loading flash. It then renders the Dashboard Shell client part.
   - The active nav item gets a sliding pill (motion `layoutId`). Mobile uses a drawer.
   - The localStorage hint is reduced to what the UI really needs.
3. **Pages:**
   - Overview, per role;
   - Appointments: paginated table, filters in the URL, details sheet, status actions with confirm dialog, optimistic update and toast;
   - Book: doctor → calendar → slot grid → confirm;
   - Waitlist;
   - My patients (doctor);
   - **Patient chart:** records from all clinics on one timeline, with clinic badges;
   - Health profile;
   - My records, plus who viewed them;
   - Users (admin);
   - Clinic (admin: settings, invite codes);
   - Settings: language, preferred doctor, change-clinic flow;
   - Profile.
4. Every `alert()` becomes a toast. "Loading..." text becomes skeletons. Empty states get one clear action.
5. Page changes get a short motion transition through `app/(dashboard)/template.tsx` (about 200ms, fade and small slide).
6. The chat panel is rebuilt as a Sheet: streaming text, slot cards, language toggle, mic.

## Phase 8: Landing page

1. **Wait for your Mobbin screenshots.** They are inspiration only; nothing is copied.
2. Run the full taste skill:
   - Write all copy first. The h1 names what is sold and who it's for, with one hard fact on screen one. No invented stats, reviews or customers.
   - Arm the gate: `gate.mjs --start http://localhost:3000/ --kind software --category "clinic appointment booking" --primary "Book an appointment"`.
3. **Sections, one screen each:**
   - Hero: book ahead and skip the day-long queue, with the **real booking UI as live HTML** in an app frame;
   - How it works;
   - Your records follow you (the cross-clinic timeline);
   - Chats in Yoruba (text replies, voice notes in);
   - For clinics (analytics in a frame);
   - For doctors;
   - Closing call to action and footer.
4. Parts come from the shadcn registry through the free shadcn MCP. 21st.dev search is used only for ideas.
   - Photographs come from the taste skill's `photos.mjs` (licensed stand-ins), credited in one footer line.
5. The hero enters once on load, with 1-2 dealt moments, hover micro-motion, and `prefers-reduced-motion` respected.

## Phase 9: Auth pages

- Login and signup match the landing: split layout with a photograph.
- Signup role cards: Patient (default) / Doctor (invite code) / Clinic owner.
- Field errors under each field, show/hide password, Nigerian phone hint, language toggle. Motion is used only between signup steps.
- All existing auth security stays: rate limits, one shared error message, timing-safe login. Invite codes move to the new `invitecodes` collection.

## Phase 10: Hardening

- **Unit tests:** update the vitest suites (access, appointment, auth, clinic). Add tests for pagination, transfer rules, analytics shape, chat slot-id parsing and language choice.
- **End-to-end (Playwright):** landing, login, booking, clinic transfer, chat (Anthropic mocked).
- Run `npm run lint`, `npm run build`, `npm run test:run`, `npm run test:e2e`, then `/code-review` and `/security-review`.
- **Speed:** taste `perf.mjs` on the landing page. Bundle size should drop (no MUI/chart.js).
- **Optional:** Next's experimental **SRI** (hashes checked at build time) lets the public landing page be cached under a strict CSP. Right now every page renders on each request because of the nonce.
- Update the README.

## New tech in this plan (short explanations)

- **SWR:** a React hook that fetches API data and caches it. It shows the old data while new data loads, and refetches on demand with `mutate()`.
- **shadcn/ui:** copies component source into your repo (you own and edit it). Built on Radix, which handles keyboard and screen-reader behaviour. 21st.dev components use the same format.
- **Partial unique index (MongoDB):** a "no duplicates" rule that applies only to documents matching a filter. Here, only active bookings.
- **TTL index:** MongoDB deletes a document automatically once its date passes (expired invite codes, old chat sessions).
- **Transaction:** several DB writes that all succeed or all fail together.
- **Prompt caching (Claude):** Claude keeps the repeated start of a prompt. Reading it again costs about 10% of the normal price.
- **Streaming:** the server sends the reply in small pieces while it is being written, so text appears live.
- **`layoutId` (motion):** animates one element moving between places, such as the active nav pill.
- **Spitch:** a Nigerian speech API (Yoruba, Igbo, Hausa). Used only for speech to text (Yoruba voice notes).
- **SRI:** build-time file hashes that let static pages be cached while keeping a strict CSP.

## Tasks worth saving as skills (AGENTS.md rule 8)

1. **new-api-route:** origin check → auth → role → clinic → rate limit → zod → service → error handler. This pattern repeats in about 40 routes.
2. **reseed-test-db:** seed → train model → check counts and indexes with MongoDB MCP.
3. **adapt-21st-component:** fetch → strip demo data → map tokens → accessibility check.
4. **taste-gate-check:** run the taste gate against the dev server and fix what it lists.
5. **add-notification-template:** add one WhatsApp template in English and Yoruba.

## Verification

1. **Pagination:** the network tab shows `/api/appointments?page=1&limit=15` returning 15 items plus `total`. Page 2 fetches only 15 more. MongoDB MCP `explain` shows IXSCAN.
2. **Heatmap:** shows real busy hours after the reseed.
3. **Double booking:** two parallel POSTs for one slot give one 201 and one "slot just taken".
4. **Clinic once:** a doctor or admin trying to change clinic gets 403. Two parallel admin clinic creations give one success.
5. **Transfer rules:** a 3rd change in 12 months is refused, as is a change within 30 days, or one with no reason, no consent, a wrong password, or an appointment within 24h. After a transfer, the old clinic sees "Transferred patient" and gets 404 on records. The new clinic's doctor sees the full history from both clinics.
6. **Chat:** a reply streams. The second message in a chat shows `cache_read_input_tokens > 0` in the usage log. `[[S14]]` becomes a booking card. A Yoruba prompt gets a Yoruba reply. A Yoruba voice note becomes text in the box.
7. **UI:** the taste gate ends with `GATE: PASS` on the landing page. Checked at 1440 / 1024 / 768 / 390 widths with reduced motion on.
8. Lint, build, unit and e2e tests all pass.

## Risks and open items

- The taste kit is written for static pages. Using it inside Next + Tailwind + our CSP needs care (Phase 6, item 6).
- The 21st.dev suites assume a shadcn setup, so Phase 6 must finish before Phase 7.
- Spitch pricing and availability must be confirmed (their page has no date).
- Next 16 behaves differently from older versions. Read the bundled docs before each phase.
- The Atlas M0 free tier (512 MB) is fine for the test data.
