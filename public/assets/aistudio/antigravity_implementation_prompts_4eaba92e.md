# Antigravity Prompt Pack: Implement the PRD on the Existing Codebase

## How to use this in Antigravity

1. Open the project folder (the unzipped repo) in Antigravity.
2. Set the agent to **Planning mode**.
3. Paste the **Master Prompt** first. It sets the context and rules for the whole project.
4. Then paste **Phase 0**. Review the implementation plan the agent writes before it codes.
5. When a phase passes its checks, paste the next one. Do not paste all phases at once; the agent works better one phase at a time.
6. Ask for a walkthrough and a browser check at the end of every phase.

---

## MASTER PROMPT (paste first)

You are the lead engineer finishing an existing project: an **offline-capable, AI-powered interactive training platform for IT maintenance and networking, with an integrated Student Management System (SMS)**. The product requirements are in my PRD (I will refer to requirement IDs such as FR-3.15). Work on the **existing repository**; do not start a new project and do not change the technology stack.

### What already exists (inspect it before planning)

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `motion`, `lucide-react`, `three` (3D hardware lab). Glassmorphic dark/light design system. English/French `LanguageContext`.
- **Backend:** Node + Express in `server.ts` with routes `/api/tutor/chat`, `/api/tutor/analyze-cli`, `/api/verify/:hash`, `/api/live-chatbot/message`, using `@google/genai` on the server only.
- **Firebase:** `src/lib/firebase.ts` (Auth with Google and GitHub providers, Firestore with a named database ID from `firebase-applet-config.json`), `src/services/firestoreService.ts`, `firestore.rules`, `firebase-blueprint.json`.
- **UI:** landing page and sandboxes (Cisco CLI, 3D hardware viewer, cable crimper, Wireshark sniffer, AI tutor demo), auth pages, and portals for student, instructor, lab technician, org manager, guardian and admin. Navigation is a state-based `currentView` in `AuthContext` (no URL router). Much of the data still comes from `src/data/mockData.ts`, `platformData.ts` and `TEST_PERSONAS`.

### Target architecture (same technology)

- Firebase Authentication: email/password, phone one-time code, **Google and GitHub sign-in**.
- Cloud Firestore with **offline persistence**; Firebase Storage for media and offline packs; Firebase Hosting or Cloud Run for deployment.
- **Trusted backend = the existing Express server**, extended with `firebase-admin`. Treat it as the equivalent of Cloud Functions: official grades, certificate signing, role changes, payments, notifications, AI calls and audit logging happen only here, never in the browser. Organise it into `server/routes`, `server/services`, `server/middleware` while keeping `server.ts` as the entry point.
- Roles (PRD): Student, Instructor, Admin (registrar), Manager, Guardian, System Admin. The repo also has `lab_tech` and `org_manager`; keep them as extra roles and add `manager` and `system_admin`. Roles live in **Firebase custom claims**, set only by the server.

### Non-negotiable rules

1. **Security first.** Every `/api/*` route that is not public must verify a Firebase ID token with `firebase-admin` and check the role. Never trust a role sent from the browser.
2. **No secrets in the browser.** The Gemini key and any signing keys stay in server environment variables. Update `.env.example`.
3. **Offline-first for learning features** (see PRD section 7.2 and the offline capability table). Official grades are always confirmed by the server.
4. **Keep the existing design system, file structure and tooling.** Reuse components. Do not add large new frameworks. Small, justified additions are allowed: `react-router-dom`, `firebase-admin`, `vite-plugin-pwa`, `idb` or Dexie, `vitest`, `@firebase/rules-unit-testing`, `playwright`.
5. **TypeScript strict, `npm run lint` (`tsc --noEmit`) must pass** at the end of every phase.
6. **Replace mock data with Firestore** progressively. Keep mock data only for a dev-only seed script. `TEST_PERSONAS` may remain only behind a dev flag (`VITE_ENABLE_DEMO_PERSONAS=true`) and must be off in production builds.
7. Work in **phases**. Before coding each phase, write an implementation plan listing files to change, data models and tests. Stop at the end of each phase with: what changed, how to run it, what was tested, and what is left.
8. Update `README.md` (feature ledger), `firebase-blueprint.json` and `firestore.rules` as part of each phase. Do not edit `firebase-applet-config.json` values.
9. Ask me before any destructive change (deleting collections, rewriting auth flow, dependency major upgrades).

### Known problems to fix (found by reviewing the current code)

- `firestore.rules`: any user can create or update **their own user document with any role** (including `admin`), so users can promote themselves; an admin email is hard-coded in the rules; `lab_submissions` can be listed by any signed-in user; `system_audit_logs` can be created by any signed-in user (should be server-only); guardians can read **all** attendance instead of only their linked students.
- AI routes in `server.ts` are unauthenticated and have no rate limit; model IDs (`gemini-3.8-flash`, `gemini-4-argon`) are hard-coded and should come from environment variables with a safe default.
- Navigation is state-only, so deep links such as `/guardian` or `/verify/:hash` do not work on refresh.
- There are duplicate page folders (`src/pages/*` and `src/components/*` views) and a duplicate `src/firebase.ts` re-export; consolidate without breaking imports.

Confirm you have inspected the repo, then wait for the Phase 0 prompt.

---

## PHASE 0: Foundation and hardening

Goal: make the existing app secure and routable, with real roles.

1. Add **react-router-dom** and map existing `AppView` values to real URLs (`/`, `/courses`, `/learn/:courseId/:lessonId`, `/labs/:id`, `/dashboard`, `/teach`, `/guardian`, `/admin`, `/verify/:hash`, auth routes). Keep `AuthContext` for session state; add route guards by role.
2. Add `firebase-admin` to the server. Create middleware `requireAuth` (verify ID token) and `requireRole(...roles)`.
3. Roles via **custom claims** (FR-13.1 to FR-13.6): add `POST /api/admin/change-role` implementing the exact flow: verify caller claims, check the change is allowed (Admin can manage Student and Guardian only; System Admin manages staff roles; nobody changes their own role; an Admin cannot create an Admin; at least two System Admins must remain), set the claim, update the user doc, append an audit entry, revoke refresh tokens if the role is reduced.
4. Rewrite `firestore.rules`: roles read from `request.auth.token.role`; users cannot write `role`; server-only writes for grades, certificates, audit logs and guardian links; guardians limited to linked students; default deny; no hard-coded emails.
5. New user flow: first sign-in (email, phone or GitHub) creates a user doc with **no role** and status `pending`; the UI shows "awaiting approval" until an Admin assigns a role (see PRD workflow W1).
6. Add **rate limiting** and basic input validation to all `/api/*` routes; put model IDs and limits in env.
7. Firestore **emulator** setup, a seed script (`scripts/seed.ts`) that loads current mock data into Firestore, and rules unit tests for every collection.

Definition of done: user cannot self-promote (test proves it); AI routes return 401 without a valid token; deep links work on refresh; `npm run lint` and rules tests pass.

---

## PHASE 1: Offline foundation (PWA, local cache, sync)

Goal: build the offline layer once so every later feature reuses it (FR-3.15 to FR-3.19, FR-5.13, section 7.2).

1. Add a PWA with **vite-plugin-pwa (Workbox)**: app shell cache, runtime caching for lesson media, installable manifest (English/French names), update prompt.
2. Switch Firestore to **persistent local cache with multi-tab support** and raise the cache size so lab packs are not evicted.
3. Build a reusable **sync queue** (IndexedDB): queue writes while offline, retry with backoff, show per-item status (`pending sync`, `synced`, `failed`), and a global online/offline indicator.
4. Build the **Download Manager**: download a course or the **Offline Lab Pack** (at least 5 network and 3 hardware labs), show storage used, allow removal, version-check content when online.
5. Add a server endpoint `POST /api/sync/attempts` that accepts queued attempts, **re-verifies** them (replay command log, recompute score) and writes the official grade. The client never writes official grades.
6. Mark data that is cached vs online-only using the PRD offline capability table.

Definition of done: with the network disabled (Playwright `context.setOffline(true)`), a student can open a downloaded lab, finish it, see "pending sync", then reconnect and see the confirmed grade with no lost attempts.

---

## PHASE 2: Student Management System (SMS)

Goal: real records for the school side (FR-5.x, FR-13.x, workflows W2, W8, W9, W11).

1. **Applications and enrolment:** public application form on the landing page writes to `applications`; Admin approval via `POST /api/admin/approve-application` creates student, enrolment and role, then sends the invitation (use a notification service interface).
2. **Cohorts and sessions:** CRUD for cohorts, class sessions, instructor assignment (Admin).
3. **Attendance:** instructor marking (manual and the existing QR check-in), **offline-capable**, with absence triggers that notify guardians.
4. **Gradebook:** weighted components (quizzes, labs, exams, attendance); instructors enter drafts, the server calculates and publishes official grades; corrections by Admin are audited.
5. **Fees and payments:** invoices, instalment plans, receipts; a `PaymentProvider` interface with a mock provider and a **mobile-money webhook** handler that verifies the signature before recording the payment (workflow W9).
6. **Certificates:** server issues certificates with unique ID, HMAC signature and QR; the existing public verification page and widget call `/api/verify/:hash`; revocation supported (workflow W11).
7. **Audit log:** every sensitive action calls one `auditLog()` service; append-only; System Admin search, filter and export (FR-13.7 to FR-13.10).

Definition of done: an applicant can apply, an Admin can approve, the new student can sign in, attend, be graded, pay, and receive a verifiable certificate, all from real Firestore data.

---

## PHASE 3: Learning experience

Goal: finish the course player, placement test, quizzes, progress and skills (FR-2.x, FR-8.x, FR-9.1, FR-6.8 to FR-6.12).

1. **Course player:** outline sidebar, resume position, completion rules, notes and bookmarks, embedded "Ask AI tutor" panel, low-data mode, offline resume.
2. **Video:** HLS or progressive video from Firebase Storage, captions, synced transcript (already prototyped), **timed quiz questions** at timestamps, downloads for offline.
3. **Quizzes and placement test:** question banks with randomisation, adaptive placement test that assigns a level and path.
4. **Progress and skills:** skills matrix scored from quiz and lab evidence, skill gaps with recommendations, readiness radar (already prototyped) fed by real data.
5. **Instructor tools:** course and lab authoring (existing YAML DSL) saved to Firestore with draft and publish.

Definition of done: a new student takes the placement test, follows the assigned path, answers timed quizzes, and sees a skills matrix based on real attempts.

---

## PHASE 4: Interactive labs

Goal: complete the lab workspace and fault simulation (FR-3.x).

1. Unify the existing sandboxes (Cisco CLI engine, 3D hardware, cable crimper, Wireshark) into one **lab workspace layout**: objectives panel, canvas or virtual PC, terminal, live objective checklist, undo/redo, screenshot export.
2. Lab definitions from Firestore, with modes: guided, challenge, exam (different hint and AI access).
3. Fault injection scenarios for hardware (no POST, beep codes, failing drive) and network (VLAN mismatch, wrong subnet, bad cable).
4. **Local objective checking** plus **server re-verification** from Phase 1.
5. Make the **Offline Lab Pack** labs fully self-contained, each with a bundled hint ladder.

Definition of done: every lab in the pack works offline and online, grades match between local and server checks, and attempts feed the skills matrix.

---

## PHASE 5: AI tutor and live chatbot

Goal: grounded, safe AI with offline fallback (FR-4.x, workflows W6, W7).

1. All AI calls go through authenticated server routes. Add a **hint ladder** (concept, direction, near-solution) with per-lab limits, and disable AI in exam mode.
2. **Grounding:** retrieve passages from course content and transcripts (Firestore vector search or a simple embedding index), cite the lesson and video timestamp.
3. The tutor reads **lab state** (topology, config, command log) to diagnose mistakes.
4. **Live chatbot** with two modes (visitor: admissions, fees, courses from approved FAQ; student: course and lab help); human **handoff** with transcript in office hours; lead capture outside hours; English and French.
5. **Guardrails:** refuse harmful requests against real systems, flag misuse, strip secrets and passwords from prompts, rate limit per user, log usage and cost (the admin AI cost monitor reads real numbers).
6. **Offline fallback:** cached FAQ, lesson search and bundled hints; queue questions to answer when back online.
7. Instructor **escalation inbox** is backed by Firestore and feeds approved answers back into the FAQ.

Definition of done: an evaluation script runs 100 test questions and reports accuracy and refusal behaviour; the chatbot hands off correctly; offline mode degrades gracefully.

---

## PHASE 6: Guardian portal, notifications and reports

Goal: finish the remaining roles and communication (FR-11.x, FR-12.x, FR-6.x).

1. **Guardian:** invite-code linking (Admin creates, guardian redeems via server), `/guardian` dashboard with attendance, lab and quiz grades, certificate download, fees, timetable; consent rules for adult students; no access to AI chats (workflow W12).
2. **Notifications:** FCM push, email, SMS and WhatsApp through a provider interface (mock in dev); channel preferences; triggers for absences, deadlines, results and unpaid fees.
3. **Dashboards and reports:** instructor, manager and admin dashboards from real queries; cohort skills heatmap; exportable CSV and PDF; scheduled Firestore export to BigQuery for heavy reports.
4. Org manager and lab technician modules (already prototyped) connected to Firestore (`equipment_assets`, `maintenance_logs`, `org_tenants`).

Definition of done: a guardian sees only their linked student; an absence triggers an alert; managers see real KPIs.

---

## PHASE 7: Quality, accessibility and release

1. **Tests:** rules unit tests for all roles, vitest for services (grading, RBAC flow, sync), Playwright end-to-end for the main workflows including offline.
2. **Accessibility** to WCAG 2.1 AA basics (contrast, keyboard navigation, captions, labels) and full **English and French** coverage.
3. **Performance:** code-split heavy pages (three.js, Wireshark), target core page load under 5 seconds on a throttled 3G profile.
4. **Observability:** structured server logs, error reporting, usage and cost dashboard.
5. **Deployment:** Dockerfile and Cloud Run (or Firebase Hosting plus server) instructions, environment variable checklist, backup schedule for Firestore exports, a short runbook.
6. Final pass: update the README feature ledger so each PRD requirement ID is marked done, partial or deferred, with notes.

Definition of done: all tests pass, README ledger is accurate, and a demo script walks through every role and every workflow W1 to W12.

---

## Handy follow-up prompts

- "Review your own Phase N work against the PRD requirement IDs and list anything missing or partial."
- "Run the Firestore rules tests and show me which roles can read or write each collection in a table."
- "Open the app in the browser, switch to offline mode, and record a walkthrough of the Offline Lab Pack flow."
- "Find and remove dead code, duplicate pages and unused mock data left over from earlier phases."
