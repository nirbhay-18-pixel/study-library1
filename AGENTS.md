# StudyHub — AI Coding Instructions

These instructions apply to the entire repository. They are intended for any coding agent working in this project.

## 1. Project context

StudyHub is an existing offline-first study application. It is not a new project and must never be rebuilt from scratch.

The repository currently documents and uses:
- React 18 and TypeScript.
- Vite 6 for development and production builds.
- Three.js and React Three Fiber for 3D experiences.
- Supabase for authentication, cloud synchronization, shared-library data and Realtime features.
- Dexie / IndexedDB for local-first study data.
- Zustand for application state.
- Vite PWA / Workbox for installability and offline asset caching.
- Vitest for automated tests.

The primary product includes a local study timer, dashboard, history, backup/restore, student profiles, privacy controls and a shared 3D Study Library. Some branches may also contain the Virtual Campus, rooms, furniture placement, activities and related multiplayer systems. Do not assume those features exist on the checked-out branch: inspect the actual files and Git state first.

The project declares Node.js 22.x in `package.json`.

## 2. Highest-priority rule: preserve existing work

- Preserve all existing application behavior unless the user explicitly asks to change it.
- Never rewrite the app, replace a major component, or simplify an existing system just to make a task easier.
- Never remove, reset, clear, reseed or overwrite user data.
- Never clear IndexedDB, browser storage, Supabase tables, profiles, study sessions, room data or user accounts as a debugging shortcut.
- Never replace a working implementation with mock data or a placeholder implementation unless explicitly requested.
- Before editing, inspect the current implementation, its callers, related state/store/service code, tests and relevant documentation.
- Prefer the smallest targeted change that satisfies the requested behavior.
- Avoid unrelated formatting, renaming, dependency upgrades and broad refactors.

## 3. One task at a time — mandatory workflow

For each user request:

1. Restate the single requested outcome in concrete terms.
2. Inspect the current Git branch and working tree. Do not assume they are clean.
3. Read the relevant source files, imports, callers, tests and project documentation.
4. Identify the exact files likely to change and explain any risks or dependencies.
5. Propose a minimal implementation plan. Do not edit files while the task is still in planning/review.
6. Wait for the user's explicit approval before implementation when the task is being planned interactively.
7. Implement only the approved task. If additional work appears necessary, stop and explain why before expanding scope.
8. Run the narrowest relevant tests first, then the required project checks below when practical.
9. Review the final diff and report exactly what changed, what was tested and what remains uncertain.

Do not combine several unrelated feature requests into one implementation. Do not start a second feature until the first is verified and the user asks to continue.

## 4. Scope control and file safety

- Before editing, list the exact files you intend to modify.
- Modify only files required for the approved task. Do not touch adjacent files merely because they are nearby.
- Do not change public component props, exported types, database contracts, RPC signatures, event names, storage keys or persisted data formats without explicit approval and a compatibility plan.
- Before changing a shared utility, inspect every important caller and test its existing behavior.
- Before changing a 3D transform, animation, avatar pose, camera or movement system, inspect coordinate conventions, parent transforms, animation ownership and all related consumers. Avoid changing camera, movement and character pose systems together unless specifically requested.
- Preserve desktop, mobile, keyboard, pointer, touch and accessibility behavior that already exists.
- Do not introduce new controls that conflict with existing joystick, pointer-drag, camera-orbit or keyboard input handling.
- Keep performance in mind for Three.js scenes: avoid unnecessary per-frame React state updates, repeated allocations, unbounded event listeners or unnecessary geometry/material creation.

## 5. Data, offline behavior and privacy

- Study records are local-first and use IndexedDB/Dexie. Preserve existing records and IndexedDB migration compatibility.
- Do not clear site data, reset the database, change database names, or alter persisted object shapes without explicit approval.
- Supabase provides cloud-related capabilities. Preserve existing authentication, profile, synchronization and Realtime contracts.
- Never expose private study-session rows or weaken existing consent/privacy behavior.
- Do not change Row Level Security (RLS), grants, policies, RPC permissions, authentication flows or authorization checks without explicit approval and a clear security review.
- Never disable RLS as a workaround.
- Never run SQL, Supabase CLI migrations, schema resets, seed scripts or destructive database commands unless the user explicitly authorizes that exact operation.
- Do not create a new Supabase project or silently change the configured Supabase project.
- Never put a Supabase service-role key or other secret in frontend code, a `VITE_` variable, logs, documentation, tests or committed files. Frontend variables must remain public/publishable keys only.
- Never read, print, copy, modify or commit `.env`, `.env.local`, `.env.*` secrets or local credential files. Do not ask the user to paste secret values.

## 6. Git and deployment safety

- At the start of every task, inspect `git status --short`, `git branch --show-current` and the relevant diff.
- Treat every pre-existing modification and untracked file as user work. Never overwrite, discard, stage or reformat it without permission.
- Never run destructive or history-rewriting commands such as `git reset --hard`, `git clean -fd`, forced checkout, force push or destructive rebase.
- Never switch branches, stash changes, cherry-pick, merge, commit, push, create/delete branches, open/merge pull requests or deploy unless the user explicitly asks for that exact action.
- Do not stage everything blindly. Prefer explicitly staging the files approved for the task.
- Before a commit, inspect `git diff`, `git diff --cached`, `git status` and verify no secrets or generated build output are staged.
- Do not assume the current branch is `main`, a feature branch, or the branch deployed to Vercel. Verify branch and remote tracking information before any Git recommendation or action.
- Do not assume a GitHub pull request has been merged. Verify its current state before describing deployment status.
- Never trigger a production deployment as a side effect of a coding task. Ask for explicit approval.

## 7. Dependencies and configuration

- Do not add, remove or upgrade packages unless the approved task requires it.
- Do not regenerate or broadly rewrite `package-lock.json` without a clear reason.
- Do not change Vite, TypeScript, PWA, Tailwind, Vitest, React, Three.js, React Three Fiber or Supabase configuration as unrelated cleanup.
- Preserve existing SPA routing and PWA/service-worker behavior.
- If changing caching, manifests, service workers or offline startup, explain the impact and test a production preview; a development server alone is not sufficient to verify PWA behavior.

## 8. Project commands

Use the package scripts that exist in this repository:

```bash
npm test
npm run typecheck
npm run build
npm run dev
npm run preview
```

Expected meanings:
- `npm test` — runs Vitest.
- `npm run typecheck` — runs `tsc --noEmit`.
- `npm run build` — runs TypeScript checking and the Vite production build.
- `npm run dev` — starts the Vite development server.
- `npm run preview` — serves the production build for preview/testing.

After a code change:
1. Run focused tests related to the changed behavior.
2. Run `npm test` when practical and relevant.
3. Run `npm run typecheck`.
4. Run `npm run build`.
5. Report every failed, skipped or unrun check honestly. Do not claim that a check passed unless it was actually run and passed.

For changes to PWA/offline behavior, also verify the built app using `npm run preview` and an appropriate browser offline test when possible.

## 9. Testing expectations

- Add or update focused tests for bug fixes and new behavior.
- Preserve existing tests; do not delete or weaken assertions merely to make a suite pass.
- Do not modify tests to hide a real regression.
- For 3D behavior that cannot be fully covered by unit tests, clearly state what still requires browser/manual verification.
- For multiplayer or Supabase behavior, distinguish local/unit test results from real hosted multi-user verification. Never claim a live multiplayer test was performed unless it actually was.

## 10. Final response after each task

Provide a concise but complete report with:
- The exact behavior implemented or bug fixed.
- The exact files changed.
- Any public API, data, persistence, privacy or compatibility impact.
- Tests and commands actually run, with results.
- Any manual/browser/hosted verification still needed.
- Any remaining risks or follow-up work.

Do not say the work is production-ready merely because the TypeScript check or build passed.

## 11. Default decision rule

When uncertain, do not guess and do not make a broad change. Inspect more code, explain the uncertainty, and ask the user one focused question before changing anything that could affect data, security, production, existing functionality or unrelated features.
