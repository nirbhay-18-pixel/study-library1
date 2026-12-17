# StudyHub campus

## Repository audit

App initializes Supabase Auth through useAuthStore, loads Dexie through useStudyStore, then starts syncService. WelcomeScreen and AccountModal handle registration and preferences. StudyTimer and the library use the shared session store. Dashboard and History consume those sessions. The queue and profile sync use the existing schema.sql RPCs. Existing Vitest tests cover local storage, timer math, privacy, auth resume, movement and mocked multiplayer. They do not exercise live sign-up, sync or concurrent production leases.

The existing public library has a dynamic 8–160 desk layout, a porch, 2D fallback, demo mode, and its own LibraryPresenceClient backed by library_desks and a shared channel. Its desk indices have global scope. Keep this library intact. Never reuse those indices or its channel for private spaces.

Campus is loaded on demand in the former library tab. Keep the timer accessible and preserve the tab's mounted state. Reuse StudentCharacter, procedural assets, movement normalization, joystick and Box2D. Separate static batching from per-frame input. Use a single campus world at a time, a configuration-driven interior for new rooms and separate membership leases for shared spaces.

## How to try it

Study remains the first screen. Choose Campus. Walk with WASD, the arrow keys or the joystick. Hold left Shift to run. Press E or tap a nearby action. The left path goes to the original Study Library. Walk straight through its entrance porch to leave, or stand up and choose Campus. The right path goes to Sunset Lounge. A guest can explore a local lounge without joining a shared room. Rooms also offers direct entry and a solo preview. A browser without WebGL 2 or a user who disabled 3D can open the original library's lightweight view.

For shared rooms, sign in through StudyHub. Rooms lists the fixed public reading room and lounge. Open Create room and choose Study or Relax. Info shows room details and the owner's shareable code and link. A recipient signs in, uses Join using code, and confirms the invitation. The owner can also retrieve the link in My private rooms. Treat the code and link as bearer invitations. They are reusable and currently have no rotation or expiration UI.

Build opens the owner's floor plan. Select a preset or adjust each dimension between 10 and 32 whole metres. Choose an object with the list or map. Tap a free spot, nudge by half a metre, rotate by 90 degrees or remove it. Add more copies from the quantity menu. A shaded strip reserves the entrance. Resolve collisions before shrinking. Save applies the entire layout atomically and resets room activities, with a version check for concurrent edits. The validation checks footprints and the entrance, but a user can still construct an inaccessible enclosure.

In a study room, use a chair to reserve it and operate the existing study session. Leaving a seat does not finish the study timer. The original public library retains its separate desk and privacy features. In the lounge, approach a bed, sofa, dining chair, TV or console. The phone game is solo. The console game needs two signed-in participants. Take 1–3 stars per turn. Whoever takes the last star wins. The shared TV is limited to Orbit, an original 60-second animation with play, pause and seek. It does not stream external media.

## Existing project migration

1. Back up the current database and confirm the project identifier against the existing client configuration. Check that the deployed StudyHub schema already has public.profiles with id, display_name and share_display_name, auth.users, auth.uid(), realtime.messages, realtime.topic(), anon and authenticated. Review existing Realtime RLS policies. The app needs private channel authorization and the legacy public library channel must remain usable.
2. Review `supabase/migrations/202612160001_virtual_campus.sql`. It is a single transaction intended to run once. It creates an isolated schema, five tables, three seeded locations and narrowly granted public RPCs. It adds policies to realtime.messages. It does not require a new publication or changes to existing profile, history or desk tables. Do not rerun the legacy schema or desk scripts for this upgrade.
3. In the existing project's Supabase SQL Editor, run the complete file once as the database owner. If it fails, roll back any aborted transaction and inspect the error before retrying. Check the following in the editor. The location count should be three on fresh installation and all five tables should have RLS enabled.

```sql
select kind, name, visibility, capacity from studyhub_campus.rooms;
select relname, relrowsecurity from pg_class
where relnamespace='studyhub_campus'::regnamespace and relkind='r';
select policyname from pg_policies
where schemaname='realtime' and tablename='messages' and policyname like 'campus_%';
```

4. Leave studyhub_campus out of the exposed API schemas. Leave the existing URL and public key in place. No server credential belongs in the client. Test with two existing accounts in separate browser profiles before any release. Verify the original desk system first, then create a private room, check a wrong code, join by invitation, verify synchronized positions, seats, layout changes, TV and match turns, and try hiding and reopening a tab. Confirm a third account sees no private room or traffic.
5. For an application rollback, serve the prior application version and retain new data. Review policy changes independently before rolling them back. No destructive downgrade is provided.

## Security and recovery

- The authenticated role has no direct table access in the campus schema. Security-definer functions use an empty search path and derive identity from auth.uid(). Public rooms are system-owned with a null owner. Only the authenticated private owner can replace a layout. The server validates IDs, object fields, counts, rotations, rectangles, bounds, entrance and version. An account occupies at most one position per room and has one exclusive seat claim. The room row serializes admission and updates.
- A lease lasts three minutes and normally renews every 40 seconds. Visibility and online events also refresh it. A new visit from the same account replaces that room's old lease. An old tab cannot release the replacement. Expired leases stop counting immediately and are pruned on the next join, renewal or activity. Long suspension can require rejoining. Existing app tab switches keep the active room mounted.
- Movement uses a private channel per room with Presence for connection signals and signed Broadcast packets. Roster keys come from the database. The client verifies signatures, room scope and sequence before interpolating movement. Personal study details are omitted. Name sharing and avatar visibility honor the corresponding profile preferences. Joining still creates a membership visible by ID to fellow members. Shared TV and game state are authoritative RPC snapshots. Lost signals reconcile on refresh.
- [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization) caches permissions during a connection. Verify the existing project's authorization configuration and test revocation with an already connected client. The UI detaches on leave. Immediate forced disconnection of a malicious lingering subscriber is not guaranteed. Activity RPCs recheck the lease, object and distance. Positions are self-reported, so a modified client could falsify its own coordinates. No server movement simulation, abuse rate limiting or moderation console is included.

## Local checks

From the project root in PowerShell, use Node 22 per package.json. Existing dependencies can be reused. On a clean checkout install with `npm.cmd ci`. Leave .env.local unchanged. Start locally with `npm.cmd run dev` and open http://localhost:3000. Use HTTPS for remote devices that require Web Crypto. Run the following independently of the dev server.

```powershell
npm.cmd test
npm.cmd run build
node scripts/campus-smoke.mjs
$tools = Join-Path $env:TEMP 'studyhub-campus-check'
npm.cmd install --prefix $tools --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
$env:PGLITE_PATH = Join-Path $tools 'node_modules/@electric-sql/pglite'
node scripts/check-campus.mjs
node scripts/room-smoke.mjs
```

The guest smoke test uses Edge on localhost port 4185 and writes screenshots in the system temporary folder. The private-room test uses port 4187, synthetic identities, PGlite and BroadcastChannel. Set CAMPUS_BROWSER to chrome if using an installed Chrome instead. The optional SQL test engine lives outside the app dependencies.

## Load test before release

Use a controlled environment with authorized test identities and production-equivalent Realtime policies and quotas. Run separate browser sessions at 2, 10, 25, 50, 75 and 100 members, then race several joins for the last slot and confirm account 101 is rejected. Include the owner in the count. Repeat with two tabs for one identity, simultaneous edits, two claims on one chair, reconnects, abrupt closes, background tabs and a suspension over three minutes. Log server occupancy, transaction wait time, errors, dropped packets, p95 action delay, memory, CPU, frame time and disconnects. Check both mobile hardware and desktop. Observe traffic in another private room for cross-room leaks. Stop on authorization failure, capacity breach or rate limiting.

Movement sends at most about six updates per moving avatar per second with slower idle refresh. Fan-out and signature verification still grow with occupancy. Rendering batches static geometry, caps pixel ratio, interpolates positions and limits nearby peers to 16 on narrow screens or 32 on larger screens. Only the nearest 3 or 6 within 11 metres use full characters. Others in range use a simplified shape. The database cap does not establish a smooth 100-player experience.

## Implementation and verification record

The migration was tested locally and has not been run on the existing project. No account creation, hosted writes, push or deployment was performed. The workspace had Node 24.22.1. The app declares Node 22.

| Stage | Vitest | TypeScript and Vite |
| --- | --- | --- |
| Existing application | 38 passed | Passed |
| Plaza | 39 passed | Passed |
| Library transitions | 39 passed | Passed |
| Relax Room | 39 passed | Passed |
| Room directory and leases | 39 passed | Passed |
| Owner builder | 41 passed | Passed |
| Activities | 43 passed | Passed after resolving a case-sensitive module name collision |
| Room networking and final checks | 44 passed in 13 files | Passed |

The final production build generated the PWA and 20 precache entries. The campus chunk was 210.40 kB before gzip. Three.js was 666.65 kB and triggered the existing large chunk warning. The SQL harness verified denied anonymous and direct access, membership checks, private invitation access, Realtime policy predicates, capacity, expired slot recovery, stale tab protection, owner-only validation, seat conflicts, TV state and alternating console turns.

The production guest smoke test passed on Edge at 1200 × 780 and 390 × 820. It covered entry, movement, the lounge, the phone game, sofa use, plaza return, approach to the Relax entrance and the original library porch. A second Edge test passed with two pages, synthetic accounts, the real SQL in a temporary PostgreSQL engine and a local replacement for Realtime. It covered owner creation, builder controls, layout persistence, invitation joining, hidden editor access, console play, victory and occupancy after exit. The SQL capacity test used 100 sequential admissions, then rejected the 101st and recovered an expired slot. No hosted or 100-client performance result was measured. Physical touch hardware, live login, existing cloud sync, network interruption and long-running load remain unverified.

### Files

Modified existing files

- `src/App.tsx` loads Campus and recognizes an invitation fragment.
- `src/components/Navigation.tsx` labels the existing tab Campus.
- `src/components/Library3D.tsx` exports reusable assets and avatar components, adds activity poses, and connects the porch and return control.

Created files

- `src/campus/Campus.tsx`, `Scenery.tsx`, `world.ts`, `Interior.tsx`, `campus.css` provide the scene, input, layout and lighting.
- `src/campus/Directory.tsx`, `rooms.ts`, `Builder.tsx`, `catalog.ts`, `placement.ts` provide management, RPC access and editing.
- `src/campus/activities.ts`, `ActivityPanel.tsx`, `Peers.tsx`, `protocol.ts`, `useNetwork.ts` provide actions, games and synchronization.
- `src/__tests__/campus.test.ts`, `activities.test.ts`, `placement.test.ts`, `protocol.test.ts` cover the new logic.
- `scripts/campus-fixture.mjs`, `check-campus.mjs`, `campus-smoke.mjs`, `room-smoke.mjs` provide isolated checks.
- `supabase/migrations/202612160001_virtual_campus.sql` and this `CAMPUS.md` report.

