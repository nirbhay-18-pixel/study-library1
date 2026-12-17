# StudyHub Database Schema, Migrations & Security Model

> **Security Hygiene Notice:** This document describes **environment variable names, SQL schemas, RPC contracts, triggers, and RLS policies** only. It contains zero credentials, URLs with project secrets, API keys, service-role keys, or tokens. `.env.local` is never tracked or read.

---

## 1. Environment Variables & Client Configuration

StudyHub operates offline without any env variables (`isSupabaseConfigured === false`, enabling local guest mode). Enabling accounts, cloud sync, and multiplayer requires public Supabase project config at **Vite build time**:

| Source | Variable Names Checked (Priority Order) | Notes |
| --- | --- | --- |
| **Manual Vite (.env.local / Vercel)** | 1. `VITE_SUPABASE_URL`<br>2. `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`) | Standard Vite variables (see [`.env.example`](../.env.example)). Must be `https://...` and public key (`sb_publishable_*` or `eyJ...`). |
| **Vercel Supabase Integration / Next-style** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, unprefixed `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` | Resolved at build time by [`vite.config.js`](../vite.config.js) (`__STUDYHUB_SUPABASE_URL__`, `__STUDYHUB_SUPABASE_KEY__`) and at runtime by [`src/lib/supabase.ts`](../src/lib/supabase.ts) (`resolveSupabaseConfig`). |
| **Explicitly Blocked** | `sb_secret_*`, `SUPABASE_SERVICE_ROLE_KEY`, placeholder strings (`your-project-id`, `your-supabase-*`, `your-anon-*`), non-`https:` URLs | Rejected both in `vite.config.js` and `resolveSupabaseConfig()`. |

Supabase client flags ([`src/lib/supabase.ts`](../src/lib/supabase.ts)): `auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }`, `realtime: { worker: canUseRealtimeWorker }`.

---

## 2. Schema 1: `public` (Core Accounts, Sessions, Global Library)

Defined in [`supabase/schema.sql`](../supabase/schema.sql) (plus optional/repair scripts [`fix-reserve-library-desk.sql`](../supabase/fix-reserve-library-desk.sql) and [`extend-library-desk-lease.sql`](../supabase/extend-library-desk-lease.sql)).

### Table: `public.profiles` (`25` columns)
- **Keys & Constraints:** `id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`, `theme IN ('light', 'dark', 'system')`.
- **Columns:**
  - Identity & Appearance: `display_name text ('Student')`, `avatar_color text ('#10b981')`, `avatar_appearance jsonb ('{"expression":"happy"}')`, `reduced_graphics boolean (false)`, `disable_3d boolean (false)`, `theme text ('system')`.
  - Optional Academic Details: `class_name`, `academic_year`, `institution_name`, `course_name`, `profile_bio` (all `text`, default `''`).
  - Privacy Consents: `leaderboard_opt_in boolean (true)`, `share_display_name boolean (true)`, `share_study_timer boolean (**true**)`, `share_subject_topic boolean (false)`, `share_profile_details boolean (false)`, `share_live_status boolean (false)`, `share_weekly_stats boolean (false)`, `share_monthly_stats boolean (false)`, `share_study_stats boolean (false)`, `share_subject_breakdown boolean (false)`, `share_topic_breakdown boolean (false)`.
  - Sync Timestamps: `created_at bigint`, `updated_at bigint` (epoch ms).
- **RLS & Privileges:** `RLS enabled`; `GRANT SELECT` to `authenticated` (`auth.uid() = id`). Direct `INSERT`/`UPDATE`/`DELETE` revoked; writes go strictly through `upsert_profile_if_newer`.
- **Trigger:** `trg_enforce_library_profile_privacy` (`AFTER INSERT OR UPDATE`) runs `enforce_library_profile_privacy()`, atomically updating or deleting the user's active `public.library_desks` row when preferences/privacy change.

### Table: `public.study_sessions` (`13` columns)
- **Keys & Indexes:** `id uuid PRIMARY KEY`, `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, `idx_study_sessions_user_start (user_id, start_time DESC)`, `status IN ('active', 'paused', 'completed', 'abandoned')`, `total_active_duration >= 0`.
- **Columns:** `subject`, `topic`, `start_time bigint`, `end_time bigint`, `last_pause_time bigint`, `resume_timestamps jsonb`, `pause_timestamps jsonb`, `total_active_duration bigint`, `status text`, `created_at bigint`, `updated_at bigint`.
- **RLS & Privileges:** Owner-only (`USING (auth.uid() = user_id)`), `GRANT SELECT` to `authenticated` only. Writes/deletes require `upsert_study_session_if_newer` / `delete_study_session_if_owned`.

### Table: `public.library_desks` (`29` columns)
- **Keys & Realtime:** `desk_index integer PRIMARY KEY CHECK (desk_index >= 0 AND desk_index < 160)`, `user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE`, `REPLICA IDENTITY FULL`, added to `supabase_realtime` publication.
- **Columns:** Mirror sanitized/privacy-masked profile fields (`display_name`, `avatar_color`, `avatar_appearance`, academic strings, all privacy booleans) + seat/study runtime state (`study_mode IN ('book', 'lecture')`, redacted `subject`, `topic`, `is_studying`, `is_paused`, `accumulated_ms >= 0`, `last_resume_at`, `joined_at`, `expires_at`, `updated_at`).
- **RLS & Privileges:** `GRANT SELECT` to `authenticated` where `expires_at > now()`. All writes go through `SECURITY DEFINER` RPCs using ordered advisory locks (`pg_advisory_xact_lock('studyhub-room:desks')`, then `'studyhub-user:' || v_uid`).

### Core `public` RPCs (`SECURITY DEFINER`, `search_path = public, pg_temp`, `GRANT EXECUTE TO authenticated`)
1. `upsert_profile_if_newer(25 args)`: Validates user identity (`p_expected_user_id = auth.uid()`), string bounds, hex color regex `^#[0-9A-Fa-f]{6}$`, stat hierarchy, and CAS (`profiles.updated_at < excluded.updated_at`).
2. `upsert_study_session_if_newer(13 args)`: Validates user ownership, non-negative lengths, strict monotonic/chronological `resume_timestamps` vs `pause_timestamps`, and CAS (`updated_at < excluded.updated_at`).
3. `delete_study_session_if_owned(p_expected_user_id, p_id)`: Deletes only where `user_id = auth.uid()`.
4. `reserve_library_desk(p_expected_user_id, p_desk_index, p_study_mode, p_subject, p_topic, p_is_studying, p_is_paused, p_accumulated_ms, p_last_resume_at)`: Acquires room lock + user lock in fixed order, purges expired desks, checks `leaderboard_opt_in`, rejects occupied seats, upserts privacy-filtered row with `45s` (`schema.sql` / `fix-reserve-library-desk.sql`) or `5 minutes` (`extend-library-desk-lease.sql`) TTL.
5. `renew_library_desk(9 args)`: Refreshes active seat TTL + current study/privacy snapshot.
6. `redact_library_desk_subject(p_expected_user_id)`: Immediately blanks `subject` and `topic` on the user's seat row.
7. `release_library_desk(p_expected_user_id, p_desk_index)`: Deletes own desk row.
8. `get_public_study_analytics(p_target_user_id, p_timezone)`: Returns period aggregates (`today`, `week`, `month`, `previous_month`, `total`) plus optional top-40 subjects & top-80 topics **only if** target user currently holds an active `library_desks` row (`expires_at > now()`) and consented (`share_weekly_stats` / `share_monthly_stats`). Never exposes raw session rows.

---

## 3. Schema 2: `studyhub_campus` & Realtime RLS (Virtual Campus)

Defined in [`202612160001_virtual_campus.sql`](../supabase/migrations/202612160001_virtual_campus.sql) and repaired in [`202612160002_campus_repairs.sql`](../supabase/migrations/202612160002_campus_repairs.sql).

### Security Lockdown
- `REVOKE ALL ON SCHEMA studyhub_campus FROM public, anon, authenticated`.
- `RLS ENABLED` on all 5 tables with **zero permissive policies** + `REVOKE ALL ON ALL TABLES IN SCHEMA studyhub_campus`. Clients can **never** query `studyhub_campus.*` via PostgREST directly; only `public.campus_*` RPCs (`SECURITY DEFINER`, `set search_path = ''`, granted strictly to `authenticated`) access them.

### Tables (`5`)
1. `studyhub_campus.rooms`: `id uuid PK`, `name` (`1..50` chars trimmed), `kind IN ('study','relax','plaza')`, `visibility IN ('public','private')`, `owner_id uuid REFERENCES auth.users`, `capacity integer DEFAULT 100 CHECK (1..100)`, `width integer DEFAULT 14 CHECK (10..32)`, `length integer DEFAULT 12 CHECK (10..32)`, `version integer DEFAULT 1`, `created_at`, `updated_at`, CHECK `(visibility = 'public') = (owner_id IS NULL)`, index `rooms_by_owner`.
   - Seeded public spaces: `Central Plaza` (`...0001`, `plaza`), `Willow Reading Room` (`...0002`, `study`), `Sunset Lounge` (`...0003`, `relax`).
2. `studyhub_campus.furniture`: `room_id uuid PK -> rooms (cascade)`, `items jsonb` (`array`, `<= 100` objects). Seeded presets (`16` study items, `15` relax items, `[]` plaza).
3. `studyhub_campus.invitations`: `room_id uuid PK -> rooms (cascade)`, `code text UNIQUE` (32-char UUID without hyphens), `expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')` *(added in `0002`)*.
4. `studyhub_campus.members`: `room_id uuid -> rooms`, `user_id uuid -> auth.users`, `lease uuid`, `expires timestamptz`, `signing_key text` (`^[A-Za-z0-9+/]{87}=$`), `seat text`, `PRIMARY KEY (room_id, user_id)`, `UNIQUE (room_id, seat)`, indexes `live_members(room_id, expires)`, `member_rooms(user_id)`.
5. `studyhub_campus.interactions`: `room_id uuid PK -> rooms (cascade)`, `tv jsonb` (`{"at":0,"playing":false,"time":0}`), `game jsonb` (`{}`).

### `studyhub_campus` Internal Helpers & `public.campus_*` RPCs
- `studyhub_campus.summary(r)` (`0002`): Computes `owner` (`'StudyHub'`, `'You'`, privacy-filtered `display_name` or `'Student'`), live `occupancy`, plus owner-only `code` & `code_expires_at`.
- `studyhub_campus.snapshot(rid)` (`0002`): Full room summary + `items`, `tv`, active `game` (auto-resets if a player's lease expired), `server_time` (ms), and privacy-respecting `roster` (`id`, `key`, `seat`, `is_owner`, `name` returning `'Anonymous Student'` unless `share_display_name = true` or self).
- `studyhub_campus.may_connect(topic)`: Returns `TRUE` iff `auth.uid()` holds an active (`expires > now()`) `members` row matching `topic = 'studyhub-campus:' || room_id`. **`0002` revoked `anon` execute privilege**, restricting to `authenticated` only.
- **Public RPCs (`11`, granted to `authenticated` only):**
  - `campus_directory()`: Returns visible public/owned study & relax rooms (excludes `'plaza'`).
  - `campus_create(p_name, p_kind)`: Creates private room cloning default public template items, 7-day invite, and empty interactions.
  - `campus_join(p_room, p_code, p_lease, p_key, p_renew)`: Serializes on `rooms WHERE id = p_room FOR UPDATE`, validates ECDSA key format, enforces non-expired invitation codes (`expires_at > now()`) for non-owner private access, purges expired members, enforces `capacity <= 100` (`'Room is full'`), sets 3-minute lease (`now() + 3 minutes`), clears `seat` unless renewing the exact `lease`.
  - `campus_leave(p_room, p_lease)` & `campus_leave_all()` *(added in `0002`)*: Removes member(s) matching `auth.uid()` (and `lease` for single-room leave so stale tabs never evict newer tabs) and resets any active Star Pile `game` they participated in.
  - `campus_save(p_room, p_version, p_width, p_length, p_items)`: Owner-only (`r.owner_id = auth.uid()`), optimistic lock on `version`, server-side validation of room size (`10..32`), item fields/IDs/rotations, 0.1m precision, per-kind quantity limits (`table:24`, `chair:48`, `bed:12`, `sofa:12`, `dining:8`, `plant:24`, `shelf:12`, `tv:1`, `console:1`, `lamp:12`), room bounds, `2.5 × 3m` south entrance clearance, and geometric `box` non-overlap. Clears active seats and TV/game on save.
  - `campus_act(p_room, p_lease, p_version, p_item, p_action, p_value, p_x, p_z)`: Validates active lease & layout version, enforces proximity (`<= 2.5m`, `d² <= 6.25`) for non-`'stand'` actions, handles exclusive `sit` (`chair`/`bed`/`sofa`), TV `play`/`pause` (`0..60000ms`), and 13-star Nim `console` (`ready`/`take 1..3`/`quit`).
  - `campus_read(p_room, p_lease)`: Returns `snapshot()` for an active lease holder.
  - *(Added in `0002`)* `campus_rotate_invite(p_room, p_ttl_hours)` (0..720h; `0` revokes immediately), `campus_kick(p_room, p_target)`, `campus_delete(p_room)`: All owner-only (`FOR UPDATE`, `auth.uid() = owner_id`).

### `realtime.messages` RLS Policies (`202612160001_virtual_campus.sql`)
- `campus_guard` (**`AS RESTRICTIVE`** `FOR ALL TO public`): Ensures any topic matching `studyhub-campus:%` requires `auth.uid() IS NOT NULL AND studyhub_campus.may_connect(topic)` — **even if permissive policies exist elsewhere in the project**, while leaving non-campus channels (like `studyhub-library-room-v1`) untouched.
- `campus_receive` (`FOR SELECT TO authenticated`) & `campus_send` (`FOR INSERT TO authenticated`): Allow `'broadcast'` and `'presence'` when `may_connect(topic)` is true.

---

## 4. Migration History & Production Application Status

| Migration / SQL File | Order / Dependency | Additive vs Destructive | PGlite / Test Status | Hosted Production DB Status |
| --- | --- | --- | --- | --- |
| [`supabase/schema.sql`](../supabase/schema.sql) | **1st (Base schema)** | Additive idempotent setup + one-time `profiles` privacy normalization DO-block | Verified statically (`privacy.test.ts`, `characterAppearance.test.ts`) | **In-use base schema** (older deploys must re-run to get `share_study_timer = true`, `avatar_appearance`, and `replica identity full`!) |
| [`supabase/fix-reserve-library-desk.sql`](../supabase/fix-reserve-library-desk.sql) | Optional patch on older base schemas | Additive (`CREATE OR REPLACE` `reserve_library_desk` with `on conflict on constraint library_desks_pkey`, 45s lease) | Not separately run in PGlite | **Optional / unknown** (already integrated into current `schema.sql` lines 695 & `share_study_timer`) |
| [`supabase/extend-library-desk-lease.sql`](../supabase/extend-library-desk-lease.sql) | **After** `schema.sql` (optional) | Replaces `reserve_library_desk` & `renew_library_desk` to **extend desk lease from `45s` to `5 minutes`** | Not separately run in PGlite | **Unknown** (must be checked by owner; note file comment in `DEPLOYMENT.md` describes it as optional) |
| [`supabase/migrations/202612160001_virtual_campus.sql`](../supabase/migrations/202612160001_virtual_campus.sql) | **After** `schema.sql` | Purely additive (creates `studyhub_campus` schema, 5 tables, 7 public RPCs, 3 `realtime.messages` policies; single transaction) | **Passed locally on PGlite** (`scripts/check-campus.mjs`, `room-smoke.mjs`) | **NOT APPLIED / UNCONFIRMED ON HOSTED SUPABASE** (confirmed not executed by agents; must be run by DB owner in SQL Editor) |
| [`supabase/migrations/202612160002_campus_repairs.sql`](../supabase/migrations/202612160002_campus_repairs.sql) | **After** `202612160001` | Additive repair migration (`invitations.expires_at`, privacy `snapshot`, `campus_leave_all`, `campus_rotate_invite`, `campus_kick`, `campus_delete`, `may_connect` grant tightening) | **Passed locally on PGlite** (`scripts/check-campus.mjs`) | **NOT APPLIED / UNCONFIRMED ON HOSTED SUPABASE** (must be run sequentially after `0001`) |

> [!IMPORTANT]
> Never expose `studyhub_campus` in Supabase Dashboard **Settings → API → Exposed schemas**. Only `public` RPCs (`campus_*`) should be callable via PostgREST.

---

## 5. Known Security Boundaries & Limitations
- **Realtime Authorization Connection Cache:** As documented in [`CAMPUS.md`](../CAMPUS.md), Supabase Realtime evaluates `realtime.messages` policies on subscription/join and caches authorization on the open WebSocket; kicking a user immediately removes their `members` row (blocking `campus_read`/`campus_act`/re-join) and detaches honest UI, though an already-open malicious WebSocket is not forcefully terminated by Postgres until reconnect/token expiry.
- **Self-Reported Avatar Coordinates:** Peer positions `(x, z, yaw)` are client-authored (verified only for bounds `|x,z,yaw| <= 96` and ECDSA signature against the sender's DB `signing_key`); no server physics simulation exists. `campus_act`, however, checks Euclidean proximity `<= 2.5m` against server `furniture` coordinates.
- **Offline Sign-Out Lease Residual:** If a user clicks Sign Out while completely offline, `release_library_desk` and `campus_leave_all` cannot run before clearing local session state, leaving the seat/room entry active until TTL expiry (`45s`/`5m` for Library, `3m` for Campus).
- **Client UI Flag Fragility (`studentAnalytics.ts`):** Lines 103–104 compute `result.weekly_allowed === true || result.allowed === true`, which evaluates `true` whenever overall analytics is allowed; Postgres `get_public_study_analytics` itself still enforces per-period privacy strictly by returning `0` ms / `0` sessions / `[]` for non-permitted periods.
