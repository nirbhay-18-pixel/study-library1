# StudyHub Local Development, Git & Deployment Guide

---

## 1. Prerequisites & Environment

- **Node.js:** [`package.json`](../package.json) declares `"engines": { "node": "22.x" }` (tested cleanly locally on `Node v24.22.1`).
- **Package Manager:** `npm` (on Windows PowerShell, invoke `npm.cmd` so `.ps1` execution policies do not interfere).
- **Optional Browsers / SQL Tools:** Microsoft Edge (`msedge`) or Chrome (`$env:CAMPUS_BROWSER = 'chrome'`) for Playwright smoke scripts; `@electric-sql/pglite@0.6.3` installed in an external temp folder for local SQL/RLS tests.

### Installing Dependencies & Configuring `.env.local`
```powershell
cd studyhub
npm.cmd ci
Copy-Item .env.example .env.local
```
Edit `.env.local` with your Supabase Project URL and public Publishable/Anon key (see variable names below). **Never commit `.env.local` or paste `service_role` (`sb_secret_*`) keys into client code.**

Supported public variable names (from [`.env.example`](../.env.example), [`vite.config.js`](../vite.config.js), and [`src/lib/supabase.ts`](../src/lib/supabase.ts)):
- Primary: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`)
- Vercel Integration / Next prefixes (auto-detected at build time): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY`

---

## 2. Core Development, Build & Test Commands

```powershell
# Start local dev server (binds 0.0.0.0:3000)
npm.cmd run dev

# TypeScript check
npm.cmd run typecheck

# Unit & integration test suite (Vitest)
npm.cmd test

# Production build + Workbox PWA generation (dist/)
npm.cmd run build

# Serve production build locally
npm.cmd run preview
```
*Note: Mobile hardware testing on LAN HTTP (`http://192.168.x.x:3000`) lacks Web Crypto (`crypto.subtle` requires HTTPS or `localhost`). Since Campus ECDSA packet signing (`rooms.ts` / `protocol.ts`) requires `crypto.subtle`, test Campus multiplayer signing over `https://` or `localhost`.*

### Running Optional Local PGlite SQL & Playwright Harness Checks
```powershell
# 1. Build first if testing preview smoke
npm.cmd run build

# 2. Install PGlite outside the app tree
$tools = Join-Path $env:TEMP 'studyhub-campus-check'
npm.cmd install --prefix $tools --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
$env:PGLITE_PATH = Join-Path $tools 'node_modules/@electric-sql/pglite'

# 3. Run SQL & RLS security verification against 202612160001 + 202612160002
node scripts/check-campus.mjs

# 4. Run browser smoke tests (outside restricted sandboxes)
node scripts/campus-smoke.mjs
node scripts/room-smoke.mjs
```

---

## 3. Git Architecture & Branch / Remote Workflow

### Repository State Observed on `2026-12-16`
- **Active branch:** `codex/virtual-campus` (based at `6a65c35`)
- **Other local branches:** `main` (`6a65c35`, tracking `vercel/main`), `backup-before-vercel-sync` (`2154a51`)
- **Configured Git Remotes (`git remote -v`):**
  - `origin` -> `https://github.com/nirbhay-18-pixel/study-library.git`
  - `vercel` -> `https://github.com/nirbhay-18-pixel/study-library1.git` *(correct production repo driving `https://study-library1.vercel.app`)*

### Rules Before Touching Git
1. Check `git status --short` first — the current Virtual Campus, QA repair pass, and Phase 5 polish all live in **uncommitted changes** on `codex/virtual-campus`.
2. **Never commit `.env*` files, logs, or temporary `.zip` archives** (`.gitignore` already guards `.env*`).
3. **Always push approved production releases to the `vercel` remote** (`study-library1`), or merge `codex/virtual-campus` -> `main` -> push `vercel main`, **only when explicitly instructed by the user**. *(Historical note: commit `f3657c0` synced `study-library` into `study-library1`.)*

---

## 4. Vercel Deployment & Supabase Setup

[`vercel.json`](../vercel.json) pre-configures Vite framework presets, SPA rewrites (exempting `/assets/`, `/sw.js`, `/workbox-*`, `/manifest.webmanifest`, `/icon.svg`), security headers, immutable caching for hashed bundles, and `max-age=0, must-revalidate` for the Workbox service worker.

### Deploying Cleanly
1. Push updated branch/main to GitHub `vercel` remote (`study-library1.git`), OR run `npx vercel --prod` from `studyhub/`.
2. In **Vercel → Project Settings → Environment Variables**, confirm Supabase env vars exist for Production (**redeploy** afterwards because Vite bakes public env values into `dist/` at build time).
3. In **Supabase → Authentication → URL Configuration**:
   - Set **Site URL** and **Redirect URLs** to include `https://study-library1.vercel.app/**` (plus `https://studylibrary-one.vercel.app/**` if still in use, and `http://localhost:3000/**` for local development — note `studylibrary-one.vercel.app` was also observed in earlier Dec 14 screenshots).

### Applying Supabase SQL Migrations (Hosted Project)
In **Supabase Dashboard → SQL Editor** (as project owner):
1. Ensure [`supabase/schema.sql`](../supabase/schema.sql) is up to date (gives `share_study_timer = true`, `avatar_appearance`, `replica identity full`). *(Optional: apply [`supabase/extend-library-desk-lease.sql`](../supabase/extend-library-desk-lease.sql) for 5-minute Library desk TTLs.)*
2. Run [`supabase/migrations/202612160001_virtual_campus.sql`](../supabase/migrations/202612160001_virtual_campus.sql) once as a single transaction.
3. Run [`supabase/migrations/202612160002_campus_repairs.sql`](../supabase/migrations/202612160002_campus_repairs.sql) once afterwards.
4. Keep `studyhub_campus` **excluded** from PostgREST **Exposed schemas**.
5. Verify in SQL Editor:
   - `studyhub_campus.rooms` has `3` public seeded rows (`Central Plaza`, `Willow Reading Room`, `Sunset Lounge`).
   - All `5` tables in `studyhub_campus` have `relrowsecurity = true`.
   - `pg_policies` on `realtime.messages` lists `campus_guard`, `campus_receive`, `campus_send`.

---

## 5. Common Troubleshooting

| Symptom | Cause & Resolution |
| --- | --- |
| Vercel shows *"Supabase not configured"* | Env vars were added after last build, or missing `https://`. Trigger a fresh Vercel **Redeploy** without build cache and verify `VITE_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` in Production scope. |
| Browser still runs old UI after deploy | Workbox PWA caches aggressively (`skipWaiting: true`). Hard-refresh (`Ctrl+Shift+R`) or unregister stale SW once in DevTools → Application → Service Workers. |
| `Campus` private room join fails with 404 / RPC error | `202612160001` and `202612160002` have not been run in hosted Supabase SQL Editor yet. |
| Room Multiplayer packets fail on mobile HTTP LAN IP | `crypto.subtle` is undefined in insecure HTTP origins (`http://172.20.x.x:3000`). Use `https://` deployment or `http://localhost:3000`. |
| Playwright Edge launch fails with named pipe error inside automated sandboxes | Restricted Windows sandboxes block Chromium Crashpad IPC pipes; run `campus-smoke.mjs` / `room-smoke.mjs` in an unrestricted host terminal or inspect manually in browser. |
