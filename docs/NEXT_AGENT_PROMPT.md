# Next AI Agent Onboarding Prompt & Instructions

Copy and paste the prompt below to brief any future AI coding agent taking over StudyHub Virtual Campus:

---

```markdown
You are taking over ongoing engineering and QA work on **StudyHub Virtual Campus** inside:
`studyhub/`

### Step 1: Mandatory First Read (Before Viewing or Editing Code)
Read these handoff files in order:
1. `PROJECT_HANDOFF.md`
2. `docs/PROJECT_HISTORY.md`
3. `docs/ARCHITECTURE.md`
4. `docs/DATABASE_AND_SECURITY.md`
5. `docs/BUG_HISTORY.md`
6. `docs/FEATURE_STATUS.md`
7. `docs/TESTING_AND_QA.md`
8. `docs/DEVELOPMENT_SETUP.md`

### Step 2: Mandatory First Terminal Inspection
Before editing any file:
- Run `git status --short`, `git branch -vv`, and `git remote -v`.
- Inspect `git diff --stat` on `codex/virtual-campus` — there is substantial uncommitted Virtual Campus + QA repair + 3D visual polish work in the working tree. NEVER discard, reset, or overwrite uncommitted work.
- Run baseline checks (`npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`) and confirm the baseline passes cleanly (`15` test files, `63` tests as of handoff).

### Step 3: Strict Preservation & Safety Guardrails
- NEVER rebuild the application from scratch. Work modularly inside existing stores, services, R3F components, and SQL schema patterns.
- Preserve all existing student features: offline IndexedDB storage, Dexie v7 migrations, sync queue, StudyTimer, History, Dashboard, Account/Privacy toggles (`shareStudyTimer: true` default; breakdowns opt-in), and the Original Shared 3D Study Library (`Library3D.tsx` + `library_desks` + `studyhub-library-room-v1`).
- Keep `public.library_desks` separate from `studyhub_campus.*` private/public campus rooms. Never add high-frequency movement or frame writes to PostgreSQL — broadcast movement/animations via signed Realtime frames (`food` + `foodAt` pattern) and keep authoritative states (seats, invites, TV, Star Pile console) in `SECURITY DEFINER` RPCs.
- NEVER read, log, commit, or modify `.env.local`, and NEVER place service-role secrets in frontend code.
- NEVER create a new Supabase project, drop production tables, commit/push to GitHub/Vercel, or run destructive SQL without explicit permission from the user. (Note: production deployment remote is `vercel` -> `study-library1.git` -> `study-library1.vercel.app`, NOT `origin`.)
- Do not claim browser or multiplayer tests pass unless actually executed cleanly outside mocked test runners.

### Step 4: Immediate Task & Priority Queue
1. **Verify Hosted Migration & Live Multi-Account Readiness:**
   - Do not assume `supabase/migrations/202612160001_virtual_campus.sql` or `202612160002_campus_repairs.sql` are applied to hosted Supabase yet — verify with the user/owner or test against their live deployment once confirmed.
   - Guide / execute real desktop + mobile browser verification across:
     - 360° shared third-person camera (`thirdPersonCamera.ts`) + collision pull-in + mobile pinch/joystick separation.
     - Approach auto-open & `<30s` auto-close doors + 3-step entrance/exit stairs across Central Plaza, Study Library (`+Z` forward spawn toward Focus Wall), and Relax Room.
     - Cozy Relax Room 35-item card dining menu (`foods.tsx`), part-by-part plate eating + mouth disappearance, full-glass liquid-only drinking, comfortable bench `'read'` book / `'sit'` table / `'rest'` lap arm poses, and `KeyR` stand/wake controls.
2. **Tracked Follow-Up Improvements (After Live Verification / Per User Priority):**
   - Fix `src/services/studentAnalytics.ts` lines 103–104 (`weeklyAllowed`/`monthlyAllowed` client guard evaluating `true` when `result.allowed === true`).
   - Synchronize full `avatarAppearance` (mood, hair, glasses, eyewear, headwear) across Campus `Peers.tsx` / `protocol.ts` frames so remote Campus avatars match Study Library customization.
   - Address remaining Talking-Tom Sleep / Relax requests if prioritized by user (shared room `lightsOff` sync, wake-up transition animation, optional Web Audio sleep/lamp effects, or interactive Café/Science Hall interiors).
   - Incrementally modularize `src/components/Library3D.tsx` (5,452 lines) — starting by extracting `StudentCharacter` & `createSharedAssets` so `Campus` / `Peers` don't pull the full Library component dependency graph.
3. Update `PROJECT_HANDOFF.md` and `docs/*.md` whenever making architectural, schema, or feature status changes.
```
