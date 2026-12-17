# StudyHub Virtual Campus — Feature Inventory & Development Goals Status

> **Classification Key:**
> - **Implemented & Browser-Verified:** Verified in live Chromium/Edge screenshot/DOM checks as well as unit checks.
> - **Implemented (Unit/Build Verified — Needs Live Browser/Hosted Verification):** Implemented completely in source/SQL and covered by TypeScript + Vitest + PGlite/Build checks, awaiting full live desktop/mobile browser and hosted Supabase two-account walkthrough.
> - **Partially Implemented:** Core flow works, with specific sub-features local-only, asymmetric between Library & Campus, or missing polish.
> - **Placeholder / Decorative Only:** Visual 3D geometry only; non-interactive or stubbed.
> - **Not Implemented:** Requested/planned capability absent from current code.

---

## Part 1 — Current Feature Inventory

### A. Core StudyHub (Timer, Ledger, Analytics, Sync, Accounts)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| Offline-first Study Timer (`StudyTimer.tsx`, `useTimer`, `useStudyStore`) | **Implemented & Browser-Verified** | Quick-start, subject/topic editing, Pause/Resume/Finish/Abandon, cross-tab Dexie queue, background timestamp accuracy (`timer.test.ts`, `database.test.ts`). |
| History Accordion & Interval Inspector (`History.tsx`) | **Implemented & Browser-Verified** | Day grouping, filters (`all`/`today`/`week`/`month`), inline editing, interval pause/resume log. |
| Analytics & 7-Row Heatmap (`Dashboard.tsx`, `dates.ts`) | **Implemented & Browser-Verified** | Today/Yesterday/7d/This Week/Streak, Total/Month/Prev Month, `2y` + yearly heatmap, top 6 subjects & topics. |
| Accounts, Backup & 10 Privacy Consents (`AccountModal.tsx`, `WelcomeScreen.tsx`) | **Implemented (Auth/Live Sync unverified locally)** | Guest-to-account migration, JSON import (`<= 20,000` cap) & non-mutating export, `shareStudyTimer: true` default, cascading opt-out redaction (`privacy.test.ts`). |
| Mood & Character Studio (`CharacterCustomizer.tsx`, `characterAppearance.ts`) | **Implemented & Browser-Verified** | 6 expressions, 7 hairstyles, 3 eye styles, 3 glasses, 4 facial hair, 4 headwear, 6 skin/7 hair/8 shirt/5 trouser colors, Dexie v6 + SQL persistence (`QA-REPORT.md`). |

### B. Outdoor Campus (`src/campus/world.ts`, `Scenery.tsx`, `Campus.tsx`)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| `112 × 100m` Walkable Central Plaza & 360° Landmarks | **Implemented (Unit/Build Verified — Needs Browser Check)** | Procedural `380×380` grounds, avenues, Central Fountain water jets, North Clock Tower, East/West ponds, South Arch Gate, park trees, street lamps, distant skyline silhouettes (`campus.test.ts`, `Scenery.tsx`). |
| Exterior West Science Hall & East Campus Café Buildings | **Placeholder / Decorative Only** | Exterior architecture & AABB collision boxes exist; doors/interiors/café ordering menus do not exist. (The 2 patio benches `bench-12`/`13` with open notebooks/mugs are interactive sittable seats.) |
| Study Library & Relax Room Plaza Entrance Stairs, Hinged Doors & See-Through Foyers | **Implemented (Unit/Build Verified — Needs Browser Check)** | 3 ascending stone steps (`0 -> 0.66m`), openable double doors synced via `doorMask`, auto-open on approach, auto-close (`3s` pass / `18s` idle), see-through lit vestibules, auto-transition at `z <= -9.15`, outward courtyard walkout (`z = -3.2`) (`campus.test.ts`). |
| World-Aligned 3D Building & Directional Boards (`FacadeSignboard.tsx`) | **Implemented (Build Verified — Needs Browser Check)** | Canvas-textured 3D signs immune to billboard camera clipping (`Study Library`, `Relax Room`, directional `← Library` / `Relax →`). |
| 14 Sittable Outdoor Benches & Café Patio Seats (`bench-0..13`) | **Implemented (FK/Unit Verified — Needs Browser Check)** | Defaults to `'read'` (comfortable upright posture holding open 3D book) with toggle to `'rest'` (hands lowered to lap), `KeyR` stand-up, synced to Plaza peers via `useNetwork`. |

### C. Original Shared 3D Study Library (`src/components/Library3D.tsx`, `libraryPresence.ts`, `libraryLayout.ts`)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| Dynamic `8–160` Desk Grid, All-Side Sitting, Book/Lecture Kinematics & Entrance Stairs | **Implemented (FK/Unit/Build Verified)** | `SEATED_STUDY_POSE` hand contact, exterior 3-step descending stairs to Plaza, auto-open approach door + `18s` auto-close, `+Z` forward spawn facing `StudyHubFocusWall`, 2D desk fallback (`libraryLayout.test.ts`). |
| `StudyHubFocusWall` Smartboard, Posters & Cork Noticeboard | **Implemented & Browser-Verified** | Local challenge cycle click, live clock, anonymous active count & shared community hours (`QA-REPORT.md`). |
| Integrated Seated Timer, Standing Head Timers & `StudentInsights` | **Implemented (Unit/Mocked Verified)** | Public-by-default timer synced via `desk_state` + clock-skew anchor, `get_public_study_analytics` modal (`multiplayer.test.ts`). *Minor quirk: seated 3D HUD only quick-starts `'General Study'`; open `studentAnalytics.ts` line 103 UI guard bug.* |
| Tab-Switching Persistence & 10h Sleep/Wake Healing (`libraryPresence.ts`) | **Implemented (Automated Mock Verified — Live Hosted Unverified)** | Worker timers (`20s` heartbeat / `8s` keepalive), Phoenix `leave` `currentPresences` guard, `StandAvatarSnapshot`, sleep-jump auth refresh (`authTabResume.test.ts`, `multiplayer.test.ts`). |

### D. Relax & Private Rooms (`src/campus/Interior.tsx`, `foods.tsx`, `ActivityPanel.tsx`, `Campus.tsx`)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| Redesigned Cozy Interior, Walls, Double Exit Doors & Courtyard Vista | **Implemented (Build Verified — Needs Browser Check)** | Plank floor, wainscoting, curtains, wall clock, framed art, rug, dining place settings, hinged South double exit doors + 3 exterior steps + Plaza backdrop + `18s`/`2.4s` auto-close. |
| **35-Item Food & Drink Catalogue (`foods.tsx`) & Card Menu (`ActivityPanel.tsx`)** | **Implemented (Unit/Build Verified — Needs Browser Check)** | `16` fruits (`Mango`, `Apple`, `Grapes`, `Guava`, `Banana`, `Orange`, `Watermelon`, `Pineapple`, `Papaya`, `Strawberry`, `Pomegranate`, `Pear`, `Peach`, `Kiwi`, `Coconut`, `Cherry`), `8` meals, `6` snacks, `5` drinks; illustrated SVG cards, mobile grid, Back/Close, live progress bar. |
| **Part-by-Part Plate-to-Mouth Eating & Full-Glass Human Drinking** | **Implemented (FK Matrix / Unit Verified — Needs Browser Check)** | Reach -> pickup -> mouth (`< 0.08m`) -> bite disappears near lips (`cycleProgress >= 0.415`), full-size plate hiding eaten segments (`eatenParts`), lower -> 4-pulse chew -> swallow -> finished empty dish; upright-to-lips tilt drinking draining inner `liquidFill` while keeping glass at `1.0` scale; synced across peers via `{ food, foodAt }` (`activities.test.ts`). |
| **Bed Sleeping, Breathing Blanket & Night Lights (`SleepBlanket`, `lightsOff`)** | **Partially Implemented (Sleep Animation Works; Lights Local-Only; No Wake Animation or Audio)** | Character lies horizontally at `[0, 0.78, 0.88]`, closes eyes (`scale.y * 0.1`), gentle head nod, breathing quilted duvet (`SleepBlanket`), `Wake up · R`, night `Lights off` button dimming ambient/sun & turning on bedside warm light. **Missing:** `lightsOff` peer sync, dedicated wake-up/stand-up animation clip, optional sleep sounds. |
| **Sofa (`rest`), Shared Television (`watch`), Console (`play`), Phone (`phone`), Study Chairs (`study`)** | **Implemented (Unit/PGlite Verified — Needs Hosted Verification)** | Sofa/dining lowered lap/tabletop hand poses (`activities.test.ts`); TV 60s Orbit loop (`campus_act` play/pause); 2-player signed-in Star Pile Nim game (blocked in Solo guest mode); Solo 1–9 Phone reaction game; `DeskTimer` for study room chairs. |

### E. Room Management & Private Room Builder (`Directory.tsx`, `Builder.tsx`, `placement.ts`, `rooms.ts`, `useNetwork.ts`, `Peers.tsx`)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| Public & Private Room Directory, 7-Day Expiry Invites, Kick, Delete, `100` Capacity | **Implemented (PGlite Verified — Hosted DB Migration Unapplied)** | Requires applying `202612160001` & `202612160002` on hosted Supabase. Includes owner roster privacy (`'Anonymous Student'`), `campus_rotate_invite` (`0` = revoke), `campus_kick`, `campus_delete`, `#room=` deep links, and pre-signOut `campus_leave_all`. |
| Owner Private Room Builder (`10–32m`, Presets, 10 Furniture Kinds, Version Lock) | **Implemented (Unit/PGlite Verified — Needs Browser Check)** | Small (`14×12`), Medium (`20×16`), Large (`28×24`), custom integer sliders (`10..32`), per-item quantity caps (`tv:1`, `console:1`, total `<= 100`), 2D 0.5m snap grid with directional rotation indicators, server overlap & `2.5×3m` south entrance enforcement. |
| Signed Peer Networking & LOD Peer Rendering (`useNetwork.ts`, `Peers.tsx`) | **Partially Synced (Appearance & Light Parity Gap)** | ECDSA P-256 signed movement/activity/door/food packets + Worker `40s` lease pulses work; **however**, remote Campus peers show `DEFAULT_CHARACTER_APPEARANCE` (only `name` + `color` in `Frame`). Cap 32/16 peers rendered (`6/3` full rigs within `12m`). |

### F. Shared Third-Person Camera & Controls (`thirdPersonCamera.ts`, `VirtualJoystick.tsx`)
| Feature | Classification | Notes & Evidence |
| --- | --- | --- |
| Unified 360° Orbit, Vertical Pitch, Zoom, Sensitivity, Posture Framing, Collisions & Mobile Gestures | **Implemented (Unit/Build Verified — Needs Browser Check)** | Right/left desktop drag, wheel, mobile touch drag + two-finger pinch, HUD isolation, low-furniture (`<= 1.35m`) self-occlusion skip, tall obstacle ray-march pull-in, `localStorage` sensitivity slider (`0.4–2.0`), Reset Camera, persistent across Plaza/Library/Relax/tabs (`thirdPersonCamera.test.ts`). |

---

## Part 2 — Developer Long-Term & Immediate Goals (Part 8 Gap Analysis)

| Developer Goal | Current Implementation Status | Remaining Gap / Next Engineering Work |
| --- | --- | --- |
| 1. High-quality outdoor multiplayer campus | Central Plaza (`112×100m`) + fountains/ponds/Clock Tower/benches + `useNetwork` built | Needs hosted Supabase migration + live 2+ player browser test; Science Hall & Café are exterior hulls |
| 2. Separate Study Library & Relax Room buildings | Complete architectural & DB separation maintained | `Campus.tsx` -> `<Library3D />` unmounts Plaza `<Canvas>` on transition; HUD buttons differ slightly (D-pad / StudentInsights only in Library3D) |
| 3–4. Public & Private Study/Relax Rooms | Supported (`Willow Reading Room`, `Sunset Lounge`, `campus_create`) | Needs `202612160001` & `202612160002` applied on hosted Supabase |
| 5–9. Owner-only editing, `10–32m` presets/custom, furniture limits, `<= 100` members | Implemented in `Builder.tsx` + `campus_save` + `rooms.capacity = 100` | Enclosing unreachable room zones inside non-overlapping furniture still possible; **100-user WebGL/Realtime fan-out never load-tested** |
| **Immediate A: Realistic Eating & Drinking** | **Implemented** (35 models, SVG cards, part-by-part plate eating, near-mouth vanish, upright-to-lips full-glass drinking, `foodAt` peer sync) | Live visual inspection by user recommended; verify mobile scrolling & exact utensil/cup alignments in WebGL |
| **Immediate B: Realistic Sleeping (Talking Tom Style)** | **Partially Implemented** (mattress lie-down, pinched closed eyes, breathing `SleepBlanket`, `Wake up · R`, bedside `Lights off`) | **Remaining:** Sync `lightsOff` across room peers; add optional wake-up stand transition animation; add optional sleep/lamp ambient sounds |
| **Immediate C: Shared Third-Person Camera** | **Implemented** (`SharedThirdPersonCamera` shared by Plaza, Library, Relax/Private rooms) | Live physical mobile pinch/joystick concurrency & doorway transition framing need browser verification |
| **Immediate D: Cozy Relax Room Visual Redesign** | **Implemented** (`Interior.tsx`, curtains, wall art, clock, rug, dining settings, lamps, exit doors/stairs) | Live user review needed; peer `avatarAppearance` sync in `Peers.tsx`/`protocol.ts` recommended so friends match their Study Library avatars |
