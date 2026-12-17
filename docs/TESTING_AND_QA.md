# StudyHub Testing, Quality Assurance & Verification History

---

## 1. Test Commands (From `package.json`)

| Purpose | PowerShell Command | Notes |
| --- | --- | --- |
| **TypeScript Check** | `npm.cmd run typecheck` | Runs `tsc --noEmit` across `src/` |
| **Automated Test Suite** | `npm.cmd test` | Runs `vitest run` (`15` test files, Node env + `fake-indexeddb`) |
| **Production Build** | `npm.cmd run build` | Runs `tsc --noEmit && vite build` (Vite + Workbox PWA) |
| **Local Preview** | `npm.cmd run preview` | Serves built `dist/` bundle |
| **SQL Security / RLS Harness** | `node scripts/check-campus.mjs` | Runs both Campus migrations inside disposable in-memory `@electric-sql/pglite` |
| **Guest Browser Smoke** | `node scripts/campus-smoke.mjs` | Playwright Edge/Chrome test against `vite preview` on port `4185` |
| **Two-Account Room Smoke** | `node scripts/room-smoke.mjs` | Two Playwright pages + Vite dev middleware + PGlite + `BroadcastChannel` on port `4187` |

*(On Windows PowerShell inside restricted workspaces, use `npm.cmd` rather than bare `npm`.)*

---

## 2. Current Automated Test Suite Inventory (`2026-12-16` Latest Observed Run)

**Executed directly on the final workspace state:**
- **`npm.cmd run typecheck`**: **PASSED** (`exit code 0`, 0 TS errors).
- **`npm.cmd test`**: **PASSED — `15` test files passed (`15`), `63/63` tests passed (`0` failed, `0` skipped)** (`14.06s`).
  *(Note: stderr emits expected `WARNING: Multiple instances of Three.js being imported` inside Vitest JSDOM/Node module resolution across Three.js geometry tests.)*
- **`npm.cmd run build`**: **PASSED** (`vite v6.4.3`, `1494` modules transformed in `4.66s`; Workbox PWA v2.0.0 generated `dist/sw.js` with `20` precache entries / `1771.22 KiB`; `vendor-three` chunk `666.65 kB` / `172.41 kB` gzip; `Campus` chunk `293.54 kB` / `85.95 kB` gzip).

### Detailed File-by-File Test Inventory (`src/__tests__/`)
1. [`placement.test.ts`](../src/__tests__/placement.test.ts) (**2 tests**) — Room builder bounds, entrance clearance (`2.5×3m`), overlap rejection, `findSpace()`.
2. [`campus.test.ts`](../src/__tests__/campus.test.ts) (**4 tests**) — Plaza AABB colliders (flowerbeds, pillars), `14` benches/patio seats, 3-step entrance stairs, `DOOR_AUTO_CLOSE_MS < 30_000`, Relax Room door blocking/opening/exit stairs.
3. [`mobileControls.test.ts`](../src/__tests__/mobileControls.test.ts) (**3 tests**) — Joystick dead-zone & analog scaling, `combineMovementInputs`, shortest-angle delta wrap, portrait/landscape/low-power detection (note: phones `<480px` remain HD).
4. [`campusNetwork.test.ts`](../src/__tests__/campusNetwork.test.ts) (**1 test**) — Signed `useNetwork` frame propagation, `pendingFrames` buffered seat match, Worker pulse/wake handling (mocked Supabase).
5. [`activities.test.ts`](../src/__tests__/activities.test.ts) (**8 tests**) — `35`-item catalog (`16` fruits, `8` meals, `6` snacks, `5` drinks), `evaluateEatingState` (`platePortionScale === 1`, `eatenParts`, `hasFoodInHand === false` near mouth), `evaluateDrinkingPose` full-size glass / liquid drain / lip tilt, Three.js `Vector3` matrix kinematics (`< 0.08m` hand-to-mouth bite, `0.90–0.95m` tabletop palm contact, `0.50m` bench cushion relaxed hand contact).
6. [`thirdPersonCamera.test.ts`](../src/__tests__/thirdPersonCamera.test.ts) (**7 tests**) — 360° camera-relative movement, sensitivity clamping (`0.4–2.0`), posture focus heights, rotated bed headboard & furniture obstacle collisions, low-seat self-occlusion exemption, Study Library entry framing (`yaw: Math.PI`).
7. [`supabaseConfig.test.ts`](../src/__tests__/supabaseConfig.test.ts) (**3 tests**) — `VITE_*`, `NEXT_PUBLIC_*`, build fallback env resolution, quote/URL cleanup, `sb_secret_*` and placeholder blocking.
8. [`protocol.test.ts`](../src/__tests__/protocol.test.ts) (**1 test**) — ECDSA P-256 packet signing & `verify()` rejection of tampering/oversized strings/`doorOpen`/`foodAt` bounds/wrong room.
9. [`authTabResume.test.ts`](../src/__tests__/authTabResume.test.ts) (**1 test**) — Verifies `SIGNED_IN`/`TOKEN_REFRESHED` tab focus events do not reset/unmount active user sessions.
10. [`multiplayer.test.ts`](../src/__tests__/multiplayer.test.ts) (**12 tests**) — Simultaneous desk conflict, optimistic `occupyDesk` & rollback, stand-up anti-resit epoch/rehydration guard, Phoenix `leave` `currentPresences` guard, separate `dbChannel`, `StandAvatarSnapshot`, clock-skew timer anchor, 35s presence retention, **10-hour mocked sleep wake recovery**, `CHANNEL_ERROR` auto-healing.
11. [`privacy.test.ts`](../src/__tests__/privacy.test.ts) (**3 tests**) — Public-by-default `shareStudyTimer: true`, cascading opt-out breakdown redaction, static SQL assertions on `schema.sql`.
12. [`characterAppearance.test.ts`](../src/__tests__/characterAppearance.test.ts) (**3 tests**) — Default `'happy'` mood, untrusted appearance sanitization, Dexie v6 persistence & SQL column check.
13. [`database.test.ts`](../src/__tests__/database.test.ts) (**2 tests**) — IndexedDB CRUD, user ownership isolation, export/import deduplication & cross-user isolation.
14. [`timer.test.ts`](../src/__tests__/timer.test.ts) (**3 tests**) — Start/pause/resume/finish accuracy, midnight local-day splits, rolling 7-day & previous-month ranges.
15. [`libraryLayout.test.ts`](../src/__tests__/libraryLayout.test.ts) (**10 tests**) — 8..160 seat grid expansion, entrance porch/stairs & remote doorway triggers, 4-side desk detection, per-desk mode isolation, Third-person camera bounds, Focus Wall bounds, Three.js seated palm-to-book/keyboard contact matrices.

---

## 3. Historical Testing Evolution

| Stage | Vitest Result | TypeScript & Build | Browser / SQL Checks |
| --- | --- | --- | --- |
| `2026-11-28` (`QA-REPORT.md`) | `7` files, `25` tests passed | Passed | Headless Edge Desktop (`1280×800`), Mobile Portrait (`390×844`), Landscape (`844×390`) — 0 errors, screenshots verified |
| `2026-12-14` (`ee6f238` base) | `8` files, `26` -> `9` files, `29` passed | Passed | Headless Edge verified tab switching & `dpr: 2` mobile rendering |
| `2026-12-15`–`16` (`2154a51`..`6a65c35`) | `9` files, `30` -> `38` tests passed | Passed | Added mocked 10h wake, Phoenix `leave`, & clock-skew tests |
| Codex Virtual Campus (`CAMPUS.md`) | `13` files, `44` tests passed | Passed | PGlite SQL checks passed (`100` sequential joins + 101st rejected); Edge smoke tests `campus-smoke.mjs` & `room-smoke.mjs` reported passing by Codex |
| Antigravity QA Pass (Pre-Polish) | `14` files, `46` tests passed | Passed (`5.21s`) | Re-ran PGlite SQL checks (`check-campus.mjs`) passing; `campus-smoke.mjs` blocked in Windows sandbox (Edge crashpad pipe error); live browser stopped early on `BROWSER_USER_TAKEOVER` |
| **Current Working Tree (`2026-12-16`)** | **`15` files, `63` tests passed** | **Passed (`4.66s`)** | Re-verified `typecheck`, `vitest`, & `vite build` after Phase 5 edits and stand-up/bench fixes. **Browser scripts and live two-device Supabase checks were NOT re-run.** |

---

## 4. PGlite SQL & Playwright Harness Details

- **SQL Harness ([`scripts/check-campus.mjs`](../scripts/check-campus.mjs) + [`scripts/campus-fixture.mjs`](../scripts/campus-fixture.mjs)):**
  - Creates mock `auth.users`, `auth.uid()`, `public.profiles(id, display_name, share_display_name)`, `realtime.messages`, `realtime.topic()`, executes `202612160001` & `202612160002`, and asserts:
    - `anon` denied on `campus_directory()` and direct table `SELECT` denied for `authenticated`.
    - Expired/stale leases cannot leave newer leases or steal Console matches.
    - Non-members blocked from `realtime.messages` (`campus_guard` RLS) and `campus_read()`.
    - Owner-only enforcement on `campus_save`, `campus_rotate_invite`, `campus_kick`, `campus_delete`, plus quantity/overlap/bounds/entrance checks.
    - `100` sequential joins succeed; `101st` fails with `Room is full`; manually expired slot #7 frees slot for #101.
    - Privacy roster shows `'Anonymous Student'` when `share_display_name = false`.
    - `campus_leave_all()` clears all active memberships.
- **Note on External PGlite Dependency:** `@electric-sql/pglite` is intentionally NOT in `package.json`; see [`docs/DEVELOPMENT_SETUP.md`](DEVELOPMENT_SETUP.md) to install it into `$env:TEMP\studyhub-campus-check` before running `check-campus.mjs` or `room-smoke.mjs`.

---

## 5. Explicitly Unverified Scopes & Mandatory Pre-Release Checklist

Do **not** claim production verification until the following are executed manually outside mocks/sandbox:

1. **Hosted Supabase Execution:** Run `202612160001_virtual_campus.sql` and `202612160002_campus_repairs.sql` in the live Supabase SQL Editor and verify `schema.sql` (`share_study_timer = true`, `replica identity full`).
2. **Real Two-Account Multi-Network Test:** Test Laptop (Wi-Fi) + Mobile (4G/5G) against deployed HTTPS build:
   - Study Library seat hold across tab switches, remote walk-through doors, 1s remote head timer sync, `StudentInsights` breakdown toggles.
   - Campus Private Room creation -> Invite code/link -> Join -> Builder save/resize/reload -> Simultaneous eating (`Foods` 4 categories + full-glass drink) + Sleeping (`SleepBlanket` + `Lights off`) + Orbit TV sync + Two-player Star Pile console match + `KeyR` stand/wake.
   - Sign out -> Verify instant member/seat removal on peer screens.
3. **Physical Touch & Desktop Camera Inspection:** Verify `VirtualJoystick` + right-thumb orbit + pinch zoom concurrency on real Android Chrome & iOS Safari, plus 3-step entrance/exit stairs, `<30s` door auto-close, `+Z` Study Library forward spawn, and seated hand placement.
4. **100-User Concurrency & WebGL Stress Test:** Per [`CAMPUS.md`](../CAMPUS.md), database `capacity = 100` does NOT prove smooth GPU frame timing or Realtime broadcast fan-out/signature verification under 100 active WebSocket clients (requires staged 2 -> 10 -> 25 -> 50 -> 75 -> 100 browser soak test).
