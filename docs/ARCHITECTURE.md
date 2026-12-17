# StudyHub Technical Architecture & Complete File Inventory

---

## 1. Frontend Architecture

### Entry, Routing & Shell
- **[`src/main.tsx`](../src/main.tsx)**: Registers VitePWA Workbox service worker (`registerSW({ immediate: true })` from `virtual:pwa-register`) and mounts React 18 `<StrictMode><App /></StrictMode>`.
- **[`src/App.tsx`](../src/App.tsx)**:
  - Root tab router with 4 tabs: `'timer'` (Study), `'dashboard'` (Stats), `'history'` (History), `'library'` (Campus). No URL router library is used; initial tab switches to `'library'` automatically when `location.hash.startsWith('#room=')` for room invite deep links.
  - Boot sequence (`boot()`): `useAuthStore.getState().initializeAuth()` → `useStudyStore.getState().initialize()` → `startAutoSync()`.
  - Entry states (`EntryMode`): `'loading' | 'welcome' | 'guest' | 'signed-in'`. Uses `sessionStorage['studyhub-entry-choice']` (`'guest'`) so choosing Guest persists across soft reloads when Supabase is configured.
  - Lazy-loads `Dashboard`, `History`, `AccountModal`, and [`src/campus/Campus.tsx`](../src/campus/Campus.tsx) (keeping `Campus` mounted once opened via `hasOpenedLibrary` and toggling `.hidden` + `isActive` so 3D scenes & seats survive switching to Study/Stats/History tabs).
  - Wraps `<Campus>` in `LibraryTabErrorBoundary` and re-keys it with `key={user?.id || 'guest'}` on account switch.
  - Listens to `prefers-color-scheme: dark` media queries to update `'system'` theme dynamically.
- **[`src/components/Navigation.tsx`](../src/components/Navigation.tsx)**: Fixed bottom 4-tab navigation bar (`Study`, `Stats`, `History`, `Campus` mapping to `'timer' | 'dashboard' | 'history' | 'library'`).

### Vite Build & PWA Configuration ([`vite.config.js`](../vite.config.js))
- Plugins: `@vitejs/plugin-react`, `@tailwindcss/vite`, `VitePWA` (`registerType: 'autoUpdate'`, `skipWaiting: true`, `clientsClaim: true`, `cleanupOutdatedCaches: true`, `NetworkOnly` runtime caching for `https://*.supabase.co/**`).
- Environment prefix & compile-time Supabase fallback (`envPrefix: ['VITE_', 'NEXT_PUBLIC_']`): Reads `VITE_SUPABASE_*`, `NEXT_PUBLIC_SUPABASE_*`, and unprefixed `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY`, stripping whitespace/quotes/placeholders, explicitly rejecting `sb_secret_` / `SUPABASE_SERVICE_ROLE_KEY`, and injecting `__STUDYHUB_SUPABASE_URL__` & `__STUDYHUB_SUPABASE_KEY__`.
- Rollup manual chunks: `vendor-three`, `vendor-r3f`, `vendor-supabase`, `vendor-dexie`, `vendor-icons`, `vendor-react`.
- Dev server: `0.0.0.0:3000` (`strictPort: true`, HMR port `3000`).

### State Management (Zustand)
- **[`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts)**:
  - Manages `user`, `profile`, `isAuthLoading`, `authError`, `guestSessionsAvailable`.
  - Single-flight `initializeAuth()` registers one `supabase.auth.onAuthStateChange` subscription (`queueMicrotask` deferred) and **skips `switchUser()` when `userId` is unchanged** (prevents background-tab `TOKEN_REFRESHED` from unmounting the 3D scene).
  - `signOut()` explicitly calls `release_library_desk` RPC and `releaseAllActiveCampusTickets()` (`campus_leave` per active ticket) *before* `supabase.auth.signOut()` clears the JWT.
  - `updateProfile()` enforces string bounds (`displayName <= 60`, `className <= 80`, `academicYear <= 40`, `institutionName <= 120`, `courseName <= 100`, `profileBio <= 180`), sanitizes `avatarAppearance`, enforces stat hierarchy (`shareStudyStats = shareWeeklyStats || shareMonthlyStats`, breakdowns require parent stat consent), strictly bumps `updatedAt`, saves locally, calls `release_library_desk` if `leaderboardOptIn === false` or `redact_library_desk_subject` if `shareSubjectTopic === false`, and triggers `syncWithCloud(true)`.
- **[`src/stores/useStudyStore.ts`](../src/stores/useStudyStore.ts)**:
  - Persists `guest_id` in `localStorage` (`guest-<uuid>`).
  - Serializes all session mutations through an in-tab promise queue (`runSerialized` / `operationQueue`) and cross-tab Dexie `'rw'` transactions (`createOrGetActiveSession`, `commitSessionMutation`).
  - `startSession`, `pauseSession`, `resumeSession`, `finishSession`, `abandonSession`, `updateCurrentSessionDetails`, `updatePastSessionDetails` enforce monotonic timestamps (`Math.max(Date.now(), prior)`), strict `updatedAt` progression (`nextUpdatedAt`), field length caps (`subject <= 120`, `topic <= 160`), atomic `syncQueue` enqueuing, and opportunistic `syncWithCloud(false)`.

### Timer, Date Aggregation & Local Storage (`Dexie` / IndexedDB)
- **[`src/utils/timer.ts`](../src/utils/timer.ts)** & **[`src/hooks/useTimer.ts`](../src/hooks/useTimer.ts)**:
  - Active study time is stored as closed intervals in `totalActiveDuration` plus `resumeTimestamps[]` / `pauseTimestamps[]` arrays; live active duration is computed non-destructively at read time via `calculateLiveElapsed(session, now)` so tab crashes/closes never lose elapsed time.
  - `useTimer()` ticks every `500ms` while active and recalculates immediately on `visibilitychange` and `focus`.
- **[`src/utils/dates.ts`](../src/utils/dates.ts)**: Local-timezone (`YYYY-MM-DD`) date keys, DST-safe day boundaries, midnight interval splitting (`splitIntervalAcrossLocalDays`), read-only aggregation across active/paused/completed/abandoned sessions (`aggregateSessionsByLocalDay`), and streak computation (`calculateCurrentStreak`).
- **[`src/db/database.ts`](../src/db/database.ts)**:
  - `StudyDatabase` (`'StudyLibraryDB'`) across **7 schema versions (v1–v7)** (`sessions`, `preferences`, `syncQueue`). Version 6 backfills `avatarAppearance`; version 7 upgrades falsy `shareStudyTimer` to `true` (public by default) and queues cloud sync.
  - `enqueueSyncItem` coalesces pending mutations per `sessionId` (`create` survives subsequent updates until cloud confirmation; `delete` supersedes).
  - `exportStudyData` / `importStudyData`: Exports non-mutating JSON backup (version 1); import caps at `20_000` records, deduplicates by `id` and timing signature, prevents cross-user ID theft, normalizes open sessions to `'completed'`, and queues imports for cloud sync.
- **[`src/services/syncService.ts`](../src/services/syncService.ts)**:
  - `syncProfileWithCloud` & `syncWithCloud(force)`: Single-flight mutex (`isSyncInFlight`), account-switch abort checks after every `await`, pushes coalesced `syncQueue` items via monotonic `upsert_study_session_if_newer` / `delete_study_session_if_owned` RPCs with exponential backoff (`2s..300s`, max 8 auto attempts), pulls up to `1,000` latest cloud sessions (updating synced rows with newer remote `updated_at`), and reconciles profile CAS conflicts via `upsert_profile_if_newer`.

---

## 2. 3D Architecture & Scene Hierarchy

### Scene Routing & Canvas Lifecycle
```
App.tsx (lazy mounts <Campus /> once visited, preserves state via CSS .hidden + isActive)
 └── Campus.tsx (Root 3D Manager)
      ├── room.kind === 'plaza' (or layout === null) -> Plaza WebGL <Canvas> (dpr [1, 1.5], fov 54)
      │    ├── SharedThirdPersonCamera + Walker (local player)
      │    ├── Scenery (InstancedMesh Plaza, landmarks, CampusBuildingDoors, FacadeSignboards)
      │    └── Peers (LOD remote avatars & door bitmasks)
      ├── Entered Study Library (library === true) -> Unmounts Plaza Canvas, mounts <Library3D />
      │    ├── Canvas (dpr [1, 2] / [1, 1.35] reduced, fov 56/62, ACESFilmicToneMapping 1.08)
      │    ├── WarmLibraryEnvironment (PMREMGenerator reflections)
      │    ├── SharedThirdPersonCamera + PlayerCharacter + RemotePlayerCharacter[]
      │    ├── Floor, Walls, LibraryEntrance (exterior stairs & Courtyard view), StudyHubFocusWall
      │    └── Dynamic 4-column Desk[] grid (8..160) with DeskBook / DeskComputer & LibraryChair
      └── Entered Relax or Private Room (layout != null) -> Campus WebGL <Canvas>
           ├── SharedThirdPersonCamera + Walker
           ├── Interior (Room walls, InteriorDoors + exit stairs, Batches furniture, ServedDish, TV Screen)
           └── Peers (LOD remote avatars + SleepBlanket + ServedDish)
```

### Shared Character Rig & Procedural Animations (`StudentCharacter` in [`Library3D.tsx`](../src/components/Library3D.tsx))
- Used across **all three** 3D contexts (`Library3D` local & remote, `Campus` `Walker`, `Campus` `Peers` near LOD).
- **Articulated Bone Hierarchy:** Torso group (`torsoRef`), neck/head (`headRef`), left/right eyes (`leftEyeRef`, `rightEyeRef`), eyebrows, mouth (`mouthMeshRef`), hair (7 styles), eyewear (2 shapes), facial hair (3 styles), headwear (3 styles), left/right upper arms, forearms, hands + articulated fingers (`heldFoodRef`, `heldUtensilRef`, held book, held phone/console), thighs, shins, shoes.
- **Supported Pose & Activity States:**
  - `Walk / Sprint`: Alternating leg/arm swing (`step = t * 8.5` or `10.8`).
  - `book` / `lecture` (Library Desk Study): `SEATED_STUDY_POSE` forward lean (`0.18`), calibrated shoulder/forearm/wrist angles so palms rest physically on the open book pages (`~0.816m`) or type over the laptop keyboard (`~0.813m`).
  - `sit` (Dining Table): Forearms/palms positioned flat on tabletop height (`~0.92m`).
  - `rest` / `watch` (Bench / Sofa): Shoulders inward, forearms/palms lowered cleanly to lap/thighs (`~0.64–0.69m`).
  - `read` (Outdoor Plaza Bench & Café Patio Table): Seated upright (`0.05`), forearms cradling a 3D open hardcover book (`heldBook`).
  - `phone` / `play`: Holding glowing handheld phone/console screen toward eyes.
  - `sleep` (Bed): Body rotated `-Math.PI / 2` horizontally at `[0, 0.78, 0.88]` on mattress, pinched closed eyes (`scale.y * 0.1`), gentle head nod, paired with breathing [`SleepBlanket`](../src/campus/Interior.tsx).
  - `eat` (Dining Food/Drink via [`foods.tsx`](../src/campus/foods.tsx)):
    - Solid/utensil food (`evaluateEatingState`): Deterministic loop per bite from `foodAt` timestamp (`reach` -> `pickup` -> `bring` mouth-reach `< 0.08m` -> `bite` at `cycleProgress >= 0.415` where held bite vanishes and plate keeps `platePortionScale = 1` hiding eaten segments `0..eatenParts-1` -> `lower` -> `chew` 4 jaw pulses -> `swallow` -> `finished`). Utensils remain visible returning to plate after food disappears.
    - Drinks (`evaluateDrinkingPose`): Glasses/mugs/coconuts keep `1.0` geometry scale while inner `liquidFill` drains from `1.0` to `0.0` per sip; hand stays upright (`-PI / 2`) while raising/lowering, tilts rim to lips (`+0.58` rad) with chin-up head tilt (`-0.28` rad).

### Shared Third-Person Camera & Controls ([`src/utils/thirdPersonCamera.ts`](../src/utils/thirdPersonCamera.ts))
- **`<SharedThirdPersonCamera />`**: Continuous 360° `yaw`, clamped vertical `pitch` (Plaza `[-0.14, 1.15]`, Relax/Private `[0.02, 1.15]`, Library `[0.04, 1.15]`), smooth exponential damping (`dt <= 0.05`, orbit `18`, follow `10`, fast pull-in `22` / slow release `8` on obstacle clearance), snaps on first frame, notifies `onCameraStateChange` across scene transitions.
- **`useThirdPersonCameraControls`**: Unified desktop + mobile input controller bound to `.campus-stage` / `<canvas>`:
  - Desktop: Right-click (`button === 2`) and Left-click (`button === 0`) drag to orbit, canvas context-menu suppression, drag threshold `6px`, non-passive mouse wheel zoom.
  - Mobile: Single-finger canvas orbit (`1.32×`), two-finger pinch zoom, UI overlay isolation via `UI_OVERLAY_SELECTOR` (never blocks [`VirtualJoystick`](../src/components/VirtualJoystick.tsx), buttons, or panels), pointer cleanup on `blur` / `visibilitychange`.
  - Sensitivity persisted in `localStorage['studyhub_cam_sens']` (`[0.4, 2.0]`).
- **`resolveObstructedCameraPosition`**: Analytic wall/floor/ceiling ray clip + 16-step ray march with 5-step binary refinement against padded (`0.22m`) tall obstacles (`maxY > 1.35m` — deliberately ignoring low seats enclosing the camera target so seated views never snap).
- **`computeCameraRelativeMovement`**: Maps camera-relative WASD/Arrows/Joystick/D-pad vectors into world XZ displacement and smooth character heading via [`shortestAngleDelta`](../src/utils/mobileControls.ts).

### Doors, Exterior Stairs & Collisions
- **Outdoor Campus (`src/campus/world.ts`, `Scenery.tsx`):** `112 × 100m` walkable world containing Central Fountain, 14 `CAMPUS_BENCHES` (`bench-0..13`, including patio tables), decorative West Science Hall & East Campus Café, North Clock Tower, East/West ponds, South Arch Gate, and left/right walkable building facades (`x = -9`, `x = +9`) with 3-step ascending limestone stairs (`CAMPUS_STAIR_FOOT_Z = -5.75` up to `0.66m`) and see-through interior foyer alcoves behind hinged double doors (`doorMask` bitmask synced across Plaza peers).
- **Study Library (`src/utils/libraryLayout.ts`, `Library3D.tsx`):** Fixed `minZ = -5.0` back wall with dual walnut/glass double doors and 3-step descending exterior stairs (`ENTRANCE_STAIRS_MIN_Z = -8.1`, `getLibraryEntranceElevation` down to `-0.66m`) facing a sunlit Central Plaza backdrop. Spawn heading faces `+Z` (`0` rad, camera `yaw: Math.PI`) straight toward the desks and `StudyHubFocusWall`.
- **Relax / Private Rooms (`src/campus/Interior.tsx`, `Campus.tsx`):** South wall centered `2.4m` double doors (`InteriorDoors`) + 3-step descending exterior stairs (`getInteriorDoorElevation` to `-0.58m`) facing sunlit Plaza courtyard preview.
- **Auto-Door & Walkout Mechanics:** Closed doors block movement in `walk()` and `isBlockedPlayerPosition()`. Approaching any entrance/exit mat automatically swings open doors (`onAutoOpenDoor` / `onAutoOpenPlazaDoor` / `onAutoOpenRoomDoor`), doors auto-close `3s` (`DOOR_PASS_CLOSE_MS`) after passage and at most `18s` (`DOOR_AUTO_CLOSE_MS < 30s`) if idle; crossing out of Library or Relax doors transitions seamlessly to an `AutoWalk` promenade path (`z = -3.2`) on Central Plaza (cancellable anytime).

---

## 3. Multiplayer & Realtime Internals

### Dual Multiplayer Architectures (Keep Separated!)

| Dimension | Original Study Library (`libraryPresence.ts`) | Campus Plaza & Rooms (`useNetwork.ts` + `rooms.ts` + `protocol.ts`) |
| --- | --- | --- |
| **PostgreSQL Backing** | `public.library_desks` (`0..159`), `reserve/renew/release_library_desk` | `studyhub_campus.*`, `campus_join/leave/leave_all/act/read/save/rotate_invite/kick/delete` |
| **Realtime Channels** | 2 **public** channels:<br>1. `'studyhub-library-room-v1'` (Presence + Broadcast)<br>2. `'studyhub-library-desks-db-v1'` (`postgres_changes`) | 1 **private** channel per room:<br>`'studyhub-campus:' + roomId` gated by `realtime.messages` RLS (`may_connect`) |
| **Seat Lease TTL / Heartbeat** | `45s` (`schema.sql`) or `5m` (`extend-library-desk-lease.sql`), renewed every **`20s`** via Worker timer | **`3m`** (`now() + 3 minutes`), renewed every **`40s`** via Worker `createBackgroundInterval` |
| **Broadcast Signing** | Unsigned JSON payloads | **Signed** `Frame` packets with ephemeral non-extractable **ECDSA P-256 / SHA-256** keypair per room visit |
| **Timer Sharing** | `DeskBroadcastPayload` sends `elapsedMs` + `isRunningTimer`; receiver re-anchors `lastResumeAt` locally | Desk timer uses local `useStudyStore` session in `ActivityPanel`; `foodAt` syncs eating/drinking animations |
| **Privacy Filtering** | `library_desks` trigger + RPCs mask `displayName`, `subject`/`topic`, profile fields, status, timer | `snapshot()` masks `name` (`'Anonymous Student'` when `!share_display_name`); Campus `Frame` carries `name` + `color` (not full `avatarAppearance`) |
| **Background / Wake Healing** | Worker `createBackgroundInterval`, `SLEEP_JUMP_THRESHOLD_MS` (`20s`), `ensureFreshAuth`, `teardownChannels` backoff, `RESUME_GRACE_MS` (`12s`), `PRESENCE_BACKED_STALE_AVATAR_MS` (`70s`) | Worker `createBackgroundInterval`, `SLEEP_JUMP` detection, JWT refresh + channel rebuild, `presence:leave` eviction, `pendingFrames` seat buffer, `4.5s` TV/game reconcile |
| **Peer Capacity / Rendering** | Dynamic 4-col grid up to `160` desks; all avatars rendered | DB cap `100` members (`FOR UPDATE` serialized); Peer LOD renders max `32` (`16` `<700px`), closest `6` within `12m` (`3` on mobile) as `StudentCharacter`, others as capsules |

### Extending Synchronized Character Activities Safely (Rule for Future Developers)
1. **Never write high-frequency animation frames or coordinates to Postgres.** Use Supabase Broadcast (`avatar_move` or signed `step` `Frame`).
2. For durable exclusive interactions (occupying a seat/bed/sofa, toggling shared TV state, taking Game turns), add or validate the action via server `SECURITY DEFINER` RPCs (`campus_act`), enforce room/lease ownership, and return `snapshot()`.
3. For deterministic multi-second animations (eating, drinking, reading, future sleep phases), broadcast **only the enum identifier + integer start timestamp** (`food`, `foodAt`) inside the existing signed `step` packet, validate strict field bounds in [`protocol.ts`](../src/campus/protocol.ts), and evaluate animation keyframes locally in `useFrame`.

---

## 4. Complete File & Module Inventory

### Root & Config Files
| File | Responsibility | Critical |
| --- | --- | --- |
| [`package.json`](../package.json) | Declares React 18, R3F 8, Three `0.160.0`, Dexie `4.4.7`, Supabase `2.98.0`, Zustand `5.1.0`, Vite `6.3.5`, Vitest `5.1.2`, Tailwind v4, `engines.node: "22.x"` | Critical |
| [`vite.config.js`](../vite.config.js) | Vite bundler, Workbox PWA, multi-prefix Supabase build fallback env resolution (`__STUDYHUB_*`), manual vendor chunks | Critical |
| [`vercel.json`](../vercel.json) | Vercel build settings, SPA rewrite rules, immutable `/assets/*` + no-cache `/sw.js`, security headers | Critical |
| [`tsconfig.json`](../tsconfig.json) | Strict ES2020 bundler TS checking over `src/` (`noEmit: true`) | Critical |
| [`vitest.config.ts`](../vitest.config.ts) | Node test env running `src/__tests__/**/*.test.ts` with `setup.ts` | Critical |
| [`index.html`](../index.html) / [`public/*`](../public/manifest.webmanifest) | HTML shell, viewport-fit safe areas, PWA manifest, `icon.svg`, Netlify `_redirects` | Critical |
| [`.env.example`](../.env.example), [`.gitignore`](../.gitignore), [`.vercelignore`](../.vercelignore) | Env template and ignore patterns blocking `.env*` uploads | Critical |

### Core Application (`src/`)
| File | Lines | Key Exports & Responsibility | Callers | Critical |
| --- | --- | --- | --- | --- |
| [`src/main.tsx`](../src/main.tsx) | 25 | PWA registration + React root mount | `index.html` | Yes |
| [`src/App.tsx`](../src/App.tsx) | 225 | App shell, boot auth/study init, tab routing, kept-mounted `<Campus>`, ErrorBoundary | `main.tsx` | Yes |
| [`src/index.css`](../src/index.css) | 502 | Tailwind v4 theme, responsive library HUD/D-pad/joystick CSS, `.is-css-fullscreen` | `main.tsx` | Yes |
| [`src/vite-env.d.ts`](../src/vite-env.d.ts) | 20 | Vite/PWA env types + `__STUDYHUB_SUPABASE_*` globals | Global TS | Yes |
| [`src/types/index.ts`](../src/types/index.ts) | 85 | `StudySession`, `UserPreferences`, `SyncQueueItem`, `DailyStats` (unused), `StudyMode` | Stores, DB, Sync, Components | Yes |
| [`src/lib/supabase.ts`](../src/lib/supabase.ts) | 130 | `resolveSupabaseConfig`, `isSupabaseConfigured`, `supabase` (with Realtime Worker) | Auth, Sync, Presence, Campus | Yes |
| [`src/db/database.ts`](../src/db/database.ts) | 502 | Dexie `StudyDatabase` v1–v7, coalesced sync queue, backup `exportStudyData`/`importStudyData` | Stores, Sync, AccountModal | Yes |
| [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts) | 385 | Auth lifecycle, tab-resume guard, `signOut` dual lease cleanup, privacy profile updates | App, Components, Campus | Yes |
| [`src/stores/useStudyStore.ts`](../src/stores/useStudyStore.ts) | 454 | Serialized study timer CRUD, guest UUID, atomic Dexie+queue commits | App, Components, `useTimer`, Campus | Yes |
| [`src/hooks/useTimer.ts`](../src/hooks/useTimer.ts) | 78 | `500ms` live elapsed clock + visibility/focus snap | `StudyTimer`, `Library3D`, `ActivityPanel` | Yes |
| [`src/services/libraryPresence.ts`](../src/services/libraryPresence.ts) | **2067** | `LibraryPresenceClient`, Worker timers, Presence+Broadcast, DB leases, sleep recovery | `Library3D`, `StudentInsights`, `useNetwork` | Yes |
| [`src/services/syncService.ts`](../src/services/syncService.ts) | 573 | `syncWithCloud`, `syncProfileWithCloud`, `startAutoSync` (60s + online/visibility) | `App`, Stores, `StatusBar` | Yes |
| [`src/services/studentAnalytics.ts`](../src/services/studentAnalytics.ts) | 122 | `fetchPublicStudyAnalytics` RPC wrapper (`PublicStudyAnalytics`) | `StudentInsights` | Yes |
| [`src/utils/characterAppearance.ts`](../src/utils/characterAppearance.ts) | 170 | 6 moods, 7 hairs, eyes/glasses/headwear/facial hair constants + `sanitizeCharacterAppearance` | UI, DB, Sync, `Library3D` | Yes |
| [`src/utils/dates.ts`](../src/utils/dates.ts) | 249 | Local `YYYY-MM-DD`, midnight splits, heatmap aggregates, streaks | `Dashboard`, `History`, `AccountModal` | Yes |
| [`src/utils/libraryLayout.ts`](../src/utils/libraryLayout.ts) | 360 | `8..160` desk layout, stairs elevation, collisions, desk proximity, safe stand | `Library3D`, `libraryPresence`, `Campus` | Yes |
| [`src/utils/mobileControls.ts`](../src/utils/mobileControls.ts) | 175 | `computeJoystickVector`, `combineMovementInputs`, `shortestAngleDelta`, `detectDeviceProfile` | `VirtualJoystick`, `Library3D`, `Campus`, `Peers` | Yes |
| [`src/utils/thirdPersonCamera.ts`](../src/utils/thirdPersonCamera.ts) | 784 | `SharedThirdPersonCamera`, `useThirdPersonCameraControls`, obstruction ray-march | `Library3D`, `Campus`, `libraryLayout` | Yes |
| [`src/utils/timer.ts`](../src/utils/timer.ts) | 116 | `calculateLiveElapsed`, `getSessionActiveIntervals`, formatters | `useTimer`, DB, Dates, UI | Yes |

### UI & Library Components (`src/components/`)
| File | Lines | Key Exports & Responsibility | Callers | Critical |
| --- | --- | --- | --- | --- |
| [`src/components/Library3D.tsx`](../src/components/Library3D.tsx) | **5452** | `Library3D`, `StudentCharacter`, `SpriteLabel`, `createSharedAssets`, `SEATED_STUDY_POSE`, textures, controllers, 2D fallback | `Campus` (scene + exports to `Peers`) | Yes |
| [`src/components/LibraryFocusWall.tsx`](../src/components/LibraryFocusWall.tsx) | **969** | `StudyHubFocusWall`, 2048px chalkboard, posters, noticeboard, emissive sconces | `Library3D` | Yes |
| [`src/components/Dashboard.tsx`](../src/components/Dashboard.tsx) | 612 | Stats cards, 2y/yearly 7-row heatmap, subject/topic charts | Lazy in `App` | Yes |
| [`src/components/AccountModal.tsx`](../src/components/AccountModal.tsx) | 585 | Profile editor, `CharacterCustomizer`, theme/graphics toggles, 10 privacy switches, JSON backup | Lazy in `App` | Yes |
| [`src/components/CharacterCustomizer.tsx`](../src/components/CharacterCustomizer.tsx) | 524 | SVG live preview + 4-tab character/mood studio | `AccountModal`, `Library3D` | Yes |
| [`src/components/History.tsx`](../src/components/History.tsx) | 406 | Filterable day-grouped session accordion, inline editing, interval breakdown | Lazy in `App` | Yes |
| [`src/components/StudentInsights.tsx`](../src/components/StudentInsights.tsx) | 371 | Remote occupant modal (live timer, profile details, `fetchPublicStudyAnalytics`) | `Library3D` | Yes |
| [`src/components/StudyTimer.tsx`](../src/components/StudyTimer.tsx) | 352 | Focus timer UI, Subject/Topic editing, Pause/Resume/Finish/Abandon | `App` | Yes |
| [`src/components/WelcomeScreen.tsx`](../src/components/WelcomeScreen.tsx) | 267 | Sign In / Sign Up / Continue as Guest screen | `App` | Yes |
| [`src/components/VirtualJoystick.tsx`](../src/components/VirtualJoystick.tsx) | 178 | Multi-touch analog thumbstick via direct DOM transforms | `Library3D`, `Campus` | Yes |
| [`src/components/StatusBar.tsx`](../src/components/StatusBar.tsx) | 87 | Online/offline + manual Sync trigger pill | `App` | Yes |
| [`src/components/FacadeSignboard.tsx`](../src/components/FacadeSignboard.tsx) | 86 | World-aligned 3D canvas-textured signboard (fixes camera clipping) | `Library3D`, `Scenery`, `Interior` | Yes |
| [`src/components/Navigation.tsx`](../src/components/Navigation.tsx) | 43 | Bottom 4-tab bar | `App` | Yes |
| [`src/components/README.txt`](../src/components/README.txt) | 24 | Stale historical seated-view timer patch note (no code imports) | None | Optional |

### Virtual Campus Subsystem (`src/campus/`)
| File | Lines | Key Exports & Responsibility | Callers |
| --- | --- | --- | --- |
| [`src/campus/Campus.tsx`](../src/campus/Campus.tsx) | **1226** | Main Campus stage, `Walker`, entrance `AutoWalk`, `lightsOff`, door timers, WebGL2 probe + 2D fallback | Lazy in `App` |
| [`src/campus/foods.tsx`](../src/campus/foods.tsx) | **955** | `FOOD_CATALOG` (35 procedural 3D models), `evaluateEatingState`, `evaluateDrinkingPose`, `FoodIllustration`, `FoodMesh` | `ActivityPanel`, `Interior`, `Library3D` |
| [`src/campus/Scenery.tsx`](../src/campus/Scenery.tsx) | 573 | `kit`/`Batches` geometry batcher, `112×100` outdoor Plaza, fountain, landmarks, `CampusBuildingDoors` | `Campus`, `Interior` |
| [`src/campus/Interior.tsx`](../src/campus/Interior.tsx) | 566 | Relax/Private 3D room, instanced furniture, `InteriorDoors` + stairs, TV `Screen`, `ServedDish`, `SleepBlanket` | `Campus`, `Peers` |
| [`src/campus/useNetwork.ts`](../src/campus/useNetwork.ts) | 480 | Signed private-channel multiplayer, Worker 40s leases, sleep/wake healing, `pendingFrames`, TV/game poll | `Campus`, `Interior`, `Peers`, `Scenery` |
| [`src/campus/campus.css`](../src/campus/campus.css) | 440 | Campus HUD, food cards, floorplan editor, mobile panels & camera popover CSS | `Campus` |
| [`src/campus/ActivityPanel.tsx`](../src/campus/ActivityPanel.tsx) | 418 | Dining cards, Night light button, Orbit TV modal, 2P Star Pile, Phone sprint, `DeskTimer`, `KeyR` hints | `Campus` |
| [`src/campus/Directory.tsx`](../src/campus/Directory.tsx) | 410 | Public/Private room browser, Room Creator, Invite Join, `RoomInfo` roster + Kick/Rotate/Delete | `Campus`, `ActivityPanel`, `Builder` |
| [`src/campus/Builder.tsx`](../src/campus/Builder.tsx) | 235 | Owner floor-plan editor (presets/10–32m sliders, 0.5m snap grid, rotation, `campus_save`) | `Campus` |
| [`src/campus/world.ts`](../src/campus/world.ts) | 190 | `plaza` AABB colliders, `14` `CAMPUS_BENCHES`, `getCampusElevation`, `getInteriorDoorElevation`, `walk` | `Campus`, `Peers`, `activities`, `placement`, `thirdPersonCamera` |
| [`src/campus/Peers.tsx`](../src/campus/Peers.tsx) | 131 | Remote peer interpolation, range/count filtering (`32`/`16`), near LOD (`6`/`3`), attached props | `Campus` |
| [`src/campus/rooms.ts`](../src/campus/rooms.ts) | 92 | `campus_*` RPC wrapper, ECDSA keygen `admit()`, active ticket registry for `signOut` | `Campus`, `useNetwork`, `Directory`, `Builder`, `useAuthStore` |
| [`src/campus/activities.ts`](../src/campus/activities.ts) | 81 | Proximity detection (`nearby`, `nearbyBench`) and `transform` helpers | `Campus`, `Peers`, `ActivityPanel`, `Interior` |
| [`src/campus/protocol.ts`](../src/campus/protocol.ts) | 68 | `packet()` & `verify()` ECDSA P-256 Broadcast frame validation | `useNetwork`, `protocol.test.ts` |
| [`src/campus/placement.ts`](../src/campus/placement.ts) | 55 | Bounds, entrance clearance (`2.5×3m`), overlap `validate()` & `findSpace()` | `Builder`, `placement.test.ts` |
| [`src/campus/catalog.ts`](../src/campus/catalog.ts) | 53 | 10 furniture specs (`[w, d, max]`) + `initialLayout(study?)` | `Campus`, `Builder`, `Interior`, `placement`, `activities` |

### SQL, Verification Scripts & Tests
- **SQL:** [`supabase/schema.sql`](../supabase/schema.sql) (`1016L`), [`supabase/fix-reserve-library-desk.sql`](../supabase/fix-reserve-library-desk.sql) (`132L`), [`supabase/extend-library-desk-lease.sql`](../supabase/extend-library-desk-lease.sql) (`198L`), [`supabase/migrations/202612160001_virtual_campus.sql`](../supabase/migrations/202612160001_virtual_campus.sql) (`279L`), [`supabase/migrations/202612160002_campus_repairs.sql`](../supabase/migrations/202612160002_campus_repairs.sql) (`331L`).
- **Scripts:** [`scripts/campus-fixture.mjs`](../scripts/campus-fixture.mjs), [`scripts/check-campus.mjs`](../scripts/check-campus.mjs), [`scripts/campus-smoke.mjs`](../scripts/campus-smoke.mjs), [`scripts/room-smoke.mjs`](../scripts/room-smoke.mjs).
- **Tests:** 15 unit/integration files under [`src/__tests__/`](../src/__tests__/) + `setup.ts` (`fake-indexeddb/auto`).

---

## 5. Oversized Files & Recommended Future Modularization

*Do not refactor these speculatively; split cleanly only alongside scheduled work in the corresponding subsystem:*

1. **[`src/components/Library3D.tsx`](../src/components/Library3D.tsx) (`5,452` lines — Critical):** Extract procedural canvas texture generators + `createSharedAssets`, `StudentCharacter` + `SpriteLabel` (so `Campus` / `Peers` import a lightweight module without pulling `Library3D`'s 4,000+ lines into dependencies), architectural meshes (`Desk`, `LibraryChair`, `LibraryEntrance`, `Bookshelf`, `WarmLibraryEnvironment`), player/remote/camera scene logic, 2D fallback grid, and HUD overlays.
2. **[`src/services/libraryPresence.ts`](../src/services/libraryPresence.ts) (`2,067` lines — High):** Extract `createBackgroundInterval` into a shared worker utility (`useNetwork.ts` currently imports it from `libraryPresence.ts`), split payload sanitizers/types from `LibraryPresenceClient`, and separate Realtime channel recovery/backoff helpers.
3. **[`src/campus/Campus.tsx`](../src/campus/Campus.tsx) (`1,226` lines — High):** Extract `Walker` + `AutoWalk` physics controller and WebGL2/context-loss shell (`CampusFallback2D`) into dedicated campus submodules.
4. **[`src/components/LibraryFocusWall.tsx`](../src/components/LibraryFocusWall.tsx) (`969` lines — Medium):** Separate canvas poster/noticeboard generators from the 3D wall frame assembly.
5. **[`src/campus/foods.tsx`](../src/campus/foods.tsx) (`955` lines — Medium):** Split data (`FOOD_CATALOG`), deterministic kinematics (`evaluateEatingState` / `evaluateDrinkingPose`), 2D SVG `<FoodIllustration>`, and 3D `<FoodMesh>` builders.
