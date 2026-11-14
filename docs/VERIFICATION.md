# Verification record

Local verification, 2026-11-14 (Asia/Ho_Chi_Minh), Node 22.23.1 / npm 10.9.8, macOS arm64.

- `npm install`: succeeded, lockfile included; subsequent install from local cache also succeeded.
- `npm run dev`: started successfully; localhost returned HTTP 200. Verification server stopped after checks.
- `npm run build`: TypeScript and Vite production build; Workbox emits the manifest, service worker and precache.
- `npm test`: 22 passing tests in 3 suites (queue/repeat/shuffle; engine/state/import; storage/backup).
- `npm run test:e2e`: 6 Chromium tests. Mobile browser emulation, not physical Android hardware. Covers import/play/seek/bookmark/playlist/resume/theme, offline reload and playback, duplicate/deletion behavior, responsive layout, full-backup restore into an empty browser context, queue/timer/driving UI.
- Mobile and desktop screenshots inspected. Test screenshots and failure traces are local artifacts under ignored `test-results/`.
- Generated WAV fixture contains real playable audio; no fixture audio or fake library is included in the application.
- Runtime dependency audit: `npm audit --omit=dev` reported **0 vulnerabilities**. A full online audit reported **5 build-tool-only findings** (2 low, 3 moderate) through Workbox's `glob`/`minimatch` and Rollup resolver's `deepmerge`. Compatible `npm audit fix` did not remove them; no forced major-version overrides were applied. Audit again when updating build dependencies. These packages are not shipped in the browser app.

No HTTPS deployment or real Android installation was performed in this workspace. Long-running locked-screen audio, Bluetooth, calls, battery behavior, physical accessibility and multi-GB backup reliability are **not verified**. Follow [the Android checklist](ANDROID_TESTS.md) and record actual results before a production rollout.
