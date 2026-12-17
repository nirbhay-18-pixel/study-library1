# StudyHub Virtual Campus — Project Handoff

> **Purpose:** Complete engineering knowledge base and onboarding entry point for StudyHub and StudyHub Virtual Campus. Any developer or AI coding agent should read this file and the linked documents in [`docs/`](docs/) before inspecting or changing application code.

---

## 1. What StudyHub Is

StudyHub is a **React 18 + TypeScript + Vite PWA** study tracker paired with an interactive **Three.js / React Three Fiber 3D Virtual Campus**. It is designed to work **offline-first** (IndexedDB via Dexie + Zustand) for individual study timers, history, and analytics, while layering optional **Supabase Auth, PostgreSQL cloud sync, and real-time 3D multiplayer spaces** on top.

The workspace currently hosts two interconnected 3D environments inside the **Campus** tab:

1. **Original Shared 3D Study Library ([`src/components/Library3D.tsx`](src/components/Library3D.tsx))**: Preserved single global shared reading room (`8–160` dynamically expanding seats, Book & Lecture postures, integrated Study Timer HUD, `LibraryFocusWall` smartboard, `StudentInsights` privacy-aware peer modal, `CharacterCustomizer`, and 2D desk-grid fallback).
2. **StudyHub Virtual Campus ([`src/campus/`](src/campus/))**: An expanded **112 × 100m** outdoor **Central Plaza** with walk-in hinged double doors & entrance stairs connecting to the Study Library (`x = -9`) and Relax/Private Rooms (`x = +9`), public & private room management (`Directory`), an owner-only floor-plan furniture editor (`Builder`), interactive mini-activities (Watch TV, Two-player Star Pile console, Solo Phone game, outdoor bench reading, 35-item realistic eating/drinking, sleeping with blanket & bedside lighting), ECDSA P-256 signed real-time peer sync (`useNetwork` / `protocol.ts`), and a unified third-person camera (`SharedThirdPersonCamera`).

---

## 2. Current Workspace Status (`2026-12-16`)

### Git & Working Tree State (CRITICAL)
- **Current Branch:** `codex/virtual-campus` (branched at commit `6a65c35`, `Updated StudyHub`, dated `2026-12-16T10:58:35+05:30`).
- **Remotes:**
  - `origin`: `https://github.com/nirbhay-18-pixel/study-library.git`
  - `vercel`: `https://github.com/nirbhay-18-pixel/study-library1.git` *(correct production deployment repo targeting `study-library1.vercel.app`; see [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md))*
- **Important Uncommitted Work:** All Virtual Campus work (`src/campus/*`, `src/utils/thirdPersonCamera.ts`, `src/components/FacadeSignboard.tsx`, `scripts/*`, `supabase/migrations/*`, `CAMPUS.md`, 6 new test files, and modifications across `src/App.tsx`, `src/components/Navigation.tsx`, `src/components/Library3D.tsx`, `src/services/libraryPresence.ts`, `src/stores/useAuthStore.ts`, `src/utils/libraryLayout.ts`, `src/__tests__/libraryLayout.test.ts`) currently lives in the **uncommitted working tree** of `codex/virtual-campus`. **Never run `git reset`, `git checkout -- .`, or clean untracked files.**

### Latest Verification Snapshot (`2026-12-16`)
| Check | Command | Latest Result | Scope & Caveats |
| --- | --- | --- | --- |
| TypeScript | `npm.cmd run typecheck` | **Passed** (`0` errors) | Verified in current workspace |
| Unit & Integration Suite | `npm.cmd test` | **Passed — 15 files, 63/63 tests** | Uses `fake-indexeddb` + mocked Supabase Auth/RPC/Realtime |
| Production Build + PWA | `npm.cmd run build` | **Passed** (`4.66s`, 1,494 modules, 20 PWA precache entries) | Generates `dist/sw.js`; `vendor-three` (`666.65 kB`) chunk warning |
| Campus SQL & RLS Harness | `node scripts/check-campus.mjs` | **Passed historically** (Antigravity QA pass) | Ran locally on in-memory `@electric-sql/pglite` against `202612160001` + `202612160002` |
| Hosted Supabase Live Test | *Manual multi-device* | **Not independently verified** | Neither live 2-account Realtime nor `202612160001`/`202612160002` execution on hosted Supabase is confirmed |
| 100-User Load Test | *Manual stress test* | **Not tested** | PGlite verified 100 sequential DB admissions + 101st rejection; live 100-client WebGL/Realtime fan-out is unverified |

> [!CAUTION]
> **Database Migration Warning:** Both [`supabase/migrations/202612160001_virtual_campus.sql`](supabase/migrations/202612160001_virtual_campus.sql) and [`supabase/migrations/202612160002_campus_repairs.sql`](supabase/migrations/202612160002_campus_repairs.sql) were tested locally against PGlite only (`CAMPUS.md` + conversation logs). **Do not assume they have been applied to the hosted production Supabase database** until verified in the Supabase SQL Editor.

---

## 3. Non-Negotiable Preservation Rules & Warnings

1. **Never rebuild from scratch or replace StudyHub:** Work incrementally inside the existing React/Zustand/Dexie/Three.js architecture.
2. **Preserve all existing systems:** Student accounts, hosted Supabase project, profiles, study timers, session history, GitHub-style heatmap dashboard, IndexedDB offline functionality, compare-and-set cloud sync, Original Study Library (`Library3D.tsx` + `library_desks` + `studyhub-library-room-v1`), welcome/login screens, and privacy consent defaults (`shareStudyTimer: true`, all analytics/profile/subject toggles `false` by default).
3. **Preserve the architectural split unless explicitly directed otherwise:** Private/Campus rooms use `studyhub_campus.*` and private per-room Realtime channels (`studyhub-campus:<roomId>`); they must never share desk indices (`0..159`) or channel topics with the global `library_desks` Study Library.
4. **Never expose or modify credentials:** `.env.local` must stay untouched and unread by automated agents; never log or commit API keys, tokens, or `service_role` credentials.
5. **Never execute destructive SQL, push Git branches, or deploy to Vercel without explicit user instruction.**
6. **Follow the verification discipline:** Do not mark browser/multiplayer features verified without testing in a real browser or live Supabase environment; distinguish mocked unit/PGlite passes from hosted live checks.

---

## 4. Knowledge Base Index

Read these documents in order when onboarding:

| Document | Contents |
| --- | --- |
| [`docs/PROJECT_HISTORY.md`](docs/PROJECT_HISTORY.md) | Chronological development history (Pre-Git -> `ee6f238`..`6a65c35` -> Codex MVP -> Antigravity QA -> Post-QA 3D upgrades) & architectural decisions |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Frontend, 3D scene/rig/camera, state, Dexie/sync, multiplayer Realtime/ECDSA protocols, and complete file-by-file inventory + modularization targets |
| [`docs/DATABASE_AND_SECURITY.md`](docs/DATABASE_AND_SECURITY.md) | Complete PostgreSQL schemas (`public`, `studyhub_campus`), tables, columns, RPCs, RLS policies, `realtime.messages` guards, triggers, migrations, and env var specs |
| [`docs/BUG_HISTORY.md`](docs/BUG_HISTORY.md) | Complete bug postmortems across all phases (`2026-11-28`, Dec 14–16 Library multiplayer/tab/wake bugs, 16 QA bugs `P0-1..P3-2`, post-QA fixes), root causes, & current status |
| [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md) | Honest classification (`Implemented & unit-verified`, `Needs browser/hosted verification`, `Partial`, `Placeholder`, `Missing`) + Part 8 goal gap analysis |
| [`docs/TESTING_AND_QA.md`](docs/TESTING_AND_QA.md) | Test suite breakdown (15 files / 62 tests), PGlite SQL harness, Playwright scripts, browser sandbox limits, and manual QA / load-test playbooks |
| [`docs/DEVELOPMENT_SETUP.md`](docs/DEVELOPMENT_SETUP.md) | Node/npm setup, env vars, local commands, Git remotes (`origin` vs `vercel`), Vercel deployment, Supabase migration steps, and troubleshooting |
| [`docs/NEXT_AGENT_PROMPT.md`](docs/NEXT_AGENT_PROMPT.md) | Ready-to-use system prompt & step-by-step checklist for handing off to the next AI coding agent |

### Historical Project Docs Already in Repo
- [`README.md`](README.md) — Core StudyHub overview and original feature/privacy summary
- [`DEPLOYMENT.md`](DEPLOYMENT.md) — Public HTTPS deployment guide for Supabase + Vercel/Netlify
- [`QA-REPORT.md`](QA-REPORT.md) — `2026-11-28` Release QA Report (Pre-campus 3D library overhaul)
- [`CAMPUS.md`](CAMPUS.md) — Codex's Virtual Campus implementation & local verification summary

---

## 5. Exact Immediate Next Task

Before starting new feature work, the next developer or agent should complete **Release Readiness Verification** (without discarding uncommitted work):

1. **Apply & Verify Hosted Supabase Migrations (requires project owner in Supabase Dashboard):**
   - Confirm `supabase/schema.sql` is current (especially `replica identity full` on `library_desks` and `share_study_timer = true`), decide whether `supabase/extend-library-desk-lease.sql` (5-minute library leases) is desired, and run `supabase/migrations/202612160001_virtual_campus.sql` followed by `supabase/migrations/202612160002_campus_repairs.sql` once in the hosted SQL Editor.
2. **Run End-to-End Live Browser & Two-Account Hosted Walkthrough (unblockable only outside automated sandbox / with real accounts):**
   - Test desktop + mobile Chrome/Edge on the dev/preview app: 360° orbit camera, camera collisions while sitting/eating/sleeping, exterior 3-step stairs & auto-open/auto-close (`<30s`) doors across Plaza/Library/Relax rooms, bench reading + tabletop hands, 35-item food/drink animations + `R` shortcut, plus two separate real accounts verifying Campus invite codes/links, owner Builder (`10–32m`), Console Star Pile, TV sync, sleep blankets, and Study Library seat persistence across tab switches.
3. **Commit & Deploy Cleanly (only when explicitly instructed by the user):**
   - Commit the verified `codex/virtual-campus` changes and push to the production `vercel` remote (`study-library1`) per user workflow.
4. **High-Priority Code Follow-ups (after verification):**
   - Sync `avatarAppearance` across Campus peers in [`src/campus/protocol.ts`](src/campus/protocol.ts) / [`src/campus/useNetwork.ts`](src/campus/useNetwork.ts) / [`src/campus/Peers.tsx`](src/campus/Peers.tsx) (currently Campus peers render default appearance, whereas `Library3D` syncs full appearance).
   - Fix the minor client-side guard bug in [`src/services/studentAnalytics.ts`](src/services/studentAnalytics.ts) lines 103–104 (`weeklyAllowed = result.weekly_allowed === true || result.allowed === true`).
   - Synchronize/complete remaining Relax Room wish-list items as prioritized by the user (shared `lightsOff` room state, wake-up transition animation, optional sleep audio, interactive Campus Café / Science Hall if desired) and modularize oversized files ([`Library3D.tsx`](src/components/Library3D.tsx) at 5,452 lines, [`libraryPresence.ts`](src/services/libraryPresence.ts) at 2,067 lines).
