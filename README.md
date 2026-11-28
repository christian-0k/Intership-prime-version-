# NetMentor.AI / NetPulse: IT Maintenance & Networking Training Platform

NetMentor.AI is a bilingual (English / French) hands-on IT & Networking training platform combining cert-aligned courses, interactive browser sandboxes (3D hardware diagnostics, RJ-45 cable crimper, stateful Cisco IOS CLI, Wireshark packet capture), Socratic Gemini AI tutoring, and institutional Student Management & Credential Verification.

---

## Feature Implementation Ledger & Phase 0 Status

| Module & Feature Component | Target Route | Persona / Domain | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0: URL Routing & Route Guards** | Global (`react-router-dom`) | All Users | `[COMPLETED]` | Bookmarkable URLs + `RequireAuth` / `RequireRole` |
| **Phase 0: 8-Role Custom-Claim RBAC** | `/admin/users` & Server API | Admin / SysAdmin | `[COMPLETED]` | Server-verified tokens, min-2 SysAdmin invariant, token revocation |
| **Phase 0: Pending Approval & Suspended Flow** | `/pending-approval`, `/suspended` | New Signups | `[COMPLETED]` | Real signups start `role: null, status: 'pending'` (no self-promotion) |
| **Phase 0: Firebase Auth (Email, Phone OTP, OAuth)** | `/login`, `/signup` | Auth | `[COMPLETED]` | Dev demo personas gated behind `VITE_ENABLE_DEMO_PERSONAS` |
| **Phase 0: Zero-Trust Firestore Security Rules** | `firestore.rules` | Database | `[COMPLETED]` | Claim-based `role` + `status`, server-only grades/audit/certs |
| **Phase 0: Server Rate Limiting & AI Auth** | `/api/tutor/*`, `/api/live-chatbot/*` | Backend | `[COMPLETED]` | Sliding-window 429 limits, Gemini via `@google/genai` server proxy |
| **Phase 0: Bilingual EN/FR Support** | Global | UI / Accessibility | `[COMPLETED]` | Complete EN/FR coverage across auth, pending, admin, and portals |
| **Phase 1: PWA & Service Worker App Shell** | Global (`manifest.webmanifest`, `sw.js`) | All Users | `[COMPLETED]` | Subtle install button (desktop + iOS guide), offline Workbox caching, Firestore multi-tab cache |
| **Phase 1: Encrypted Offline Sync Queue & Server Verifier** | `/downloads`, `/api/sync/attempts` | Learner / Backend | `[COMPLETED]` | AES-GCM IndexedDB (14-day TTL, clear-on-logout), backoff retries, deterministic server replay |
| **Phase 1: 8-Lab Offline Pack & Bundled Hints** | `/labs`, `/labs/:id`, `/learn` | Learner | `[COMPLETED]` | 5 Network + 3 Hardware simulators with 3-tier hint ladders & offline course fallback |
| **Public Course Catalog & Syllabus** | `/courses`, `/courses/:slug` | Guest / Learner | `[COMPLETED]` | Domain search & objective mapping |
| **Employer Credential Verification** | `/verify`, `/verify/:hash` | Public / Employer | `[COMPLETED]` | Server lookup (`/api/verify/:hash`) + SHA-256 display |
| **Learner Dashboard, Player, Labs & AI Tutor** | `/dashboard`, `/learn`, `/labs`, `/tutor` | Student | `[COMPLETED]` | Stateful CLI, 3D hardware, Socratic tutor |
| **Instructor, Lab Tech, Org, Manager & Guardian Portals** | `/teach`, `/lab-ops`, `/org`, `/guardian` | Staff & Sponsors | `[COMPLETED]` | Role-guarded workspaces |

---

## Local Development, Seeding & Verification

### 1. Environment Variables
Copy `.env.example` to `.env` and configure:
- `GEMINI_API_KEY`: Server-side Gemini API key (never exposed to browser)
- `GEMINI_TUTOR_MODEL`, `GEMINI_ANALYSIS_MODEL`, `GEMINI_CHATBOT_MODEL`: Default `gemini-4-hydrogen`
- `HMAC_SECRET`: Secret key used for tamper-evident audit log hashing
- `ROOT_SYSTEM_ADMIN_EMAIL`: Initial verified email permitted to bootstrap the first `system_admin`
- `VITE_ENABLE_DEMO_PERSONAS`: `"true"` in local dev; omit or `"false"` in production

### 2. Commands
```bash
# Install dependencies
npm install

# Run development server (Express + Vite on port 3000)
npm run dev

# Run server RBAC, auth, and rate-limit unit tests
npm test

# Run Firestore Security Rules unit tests (requires Java + Firebase Emulators)
npm run test:rules

# Seed development data (against Firestore Emulator or dev project)
npm run seed

# Typecheck & Production build
npm run lint
npm run build
```

---

## Architecture Overview
- **Frontend**: React 19 + TypeScript + `react-router-dom` + Vite + Tailwind CSS v4
- **Backend**: Modular Express (`server/app.ts`, `server/routes/*`, `server/services/*`, `server/middleware/*`)
- **Identity & Database**: Firebase Authentication (Email, Phone OTP, Google, GitHub) + Custom Claims + Firestore Security Rules
- **AI Core**: `@google/genai` server-side proxy (`gemini-4-hydrogen`) with sliding-window rate limiting
