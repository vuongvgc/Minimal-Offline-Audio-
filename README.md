# Simple Player

A minimal, Android-first offline audio PWA. React + TypeScript + Vite, plain CSS, Dexie/IndexedDB, one persistent HTMLAudioElement, and the Media Session API. No backend, authentication, analytics, external fonts, or cloud audio storage.

## Run

Use Node **22.12+** (Node 22 LTS recommended).

```sh
npm install
npm run dev
```

Open the localhost address printed by Vite. Desktop localhost is a secure context; an Android phone accessing a plain HTTP LAN address is **not**. Use an HTTPS deployment to install or test the PWA on your phone.

```sh
npm run build
npm run preview
npm test
npx playwright install chromium
npm run test:e2e
```

E2E tests use the production build on port 4173. Run `npm run build` before them. The development server intentionally does not register a service worker. For an interactive unit-test session, use `npm run test:watch`.

## Use

1. Import one or more MP3, M4A/AAC, WAV, or OGG files from Files/Downloads. Codec availability depends on the browser. File names become editable titles; duration is read by the browser when loaded. The app does not parse embedded artwork or ID3 tags.
2. Play a track, or use Play all. The player continues across Library, Now Playing, and Settings.
3. Open Now Playing from the mini player. Seek, change speed, bookmark a moment, edit the queue, or set a sleep timer.
4. Use a track's menu to rename, mark played, add to playlists, play next, enqueue, or delete. Use Select for confirmed bulk deletion.
5. Settings provides theme, playback preferences, storage information, persistent-storage requests, driving mode, and backups.

A file fingerprint combines name, size, and last-modified time. It prevents common accidental duplicate imports without reading a large file into memory. Renamed files or changed timestamps may be imported separately; this is not content hashing.

## Implemented

- Installable manifest, 192/512 PNG icons and maskable icon, Workbox shell precache, offline-ready notice, and user-controlled updates.
- Auto/light/dark theme, system font, responsive phone/tablet/desktop layouts, safe-area spacing, visible keyboard focus, semantic controls, native modal focus management, and reduced-motion support.
- Multi-file imports, per-file errors, progress, duplicate detection, quota errors, persistent IndexedDB audio Blobs, missing-file recovery by re-importing the original file.
- Single audio element independent of React/navigation; centralized state, rejected-play handling, stale-load tokens, Blob URL cleanup, native codec error reporting.
- Play/pause, previous/next, configurable 5/10/15/30-second skips, range seeking, 0.5–3× speed, repeat off/one/all, shuffle, auto-next, persisted queue, play next, reorder, remove, and clear queue.
- Per-track progress, last-played date, restored last track without autoplay, optional five-second smart resume, completed at 98% of duration.
- Search, title/date/duration/recent sort, continue listening, unplayed/completed/recent filters, rename, mark played/unplayed, confirmed individual/bulk delete with reference cleanup, file/library sizes.
- ID-based playlists: create, rename, delete, add/remove, move up/down, play all, shuffle.
- Timestamp bookmarks with optional notes, seek, edit, and delete.
- Sleep presets 5/10/15/30/45/60 minutes, custom 1–1440 minutes, end-of-track, cancellation, and actual-clock expiry checks.
- Simplified driving mode. Configure before driving; prefer headset or system controls.
- Versioned full and metadata backups, strict structural validation, duplicate-aware merging, atomic restore, no overwriting existing audio/progress/preferences during merge.
- Media Session metadata, playback state and position (when available), play/pause/stop/seek/previous/next handlers registered once per engine.

## Data and backups

IndexedDB `simple-player` version 1 separates metadata (`tracks`) from audio (`files`), with `playlists`, `bookmarks`, and `settings` tables. Future schema changes must add a Dexie version with an explicit migration. Application updates must never delete this database. Service Worker Cache Storage contains only the application shell, never a second copy of imported audio.

Progress writes are throttled to once per ten seconds and also happen on pause, seek, track switch, visibility change, and pagehide. A force-killed browser can lose the last few seconds; pagehide writes are best effort. Only player subscribers render on time updates, not the entire Library.

`.simpleplayer` backup format v1:

- 8 ASCII bytes `SPLAYER1`.
- 4-byte unsigned big-endian UTF-8 JSON header length (maximum 8 MiB).
- JSON with format/version, kind, settings, metadata, and payload offsets/sizes.
- Raw audio payloads appended consecutively for full backups.

Export composes existing Blobs; restore reads only the bounded JSON header, then uses `File.slice()` references for payloads. Audio is never converted to base64 or decoded into JavaScript arrays. Browsers may still need disk space and internal resources to assemble/download large Blobs; large exports show a size confirmation. This format is intentionally uncompressed and can exceed several GB depending on device/browser limits. Export smaller libraries if your browser cannot complete a large download.

Restore validates the entire manifest and payload bounds before one Dexie transaction. Transaction failure (including quota errors) rolls back all changes. Existing matching fingerprints retain their IDs and metadata, while missing audio can be filled. Playlists/bookmarks are remapped and deduplicated. Preferences/queue are restored only into an unconfigured empty library; an existing library keeps its settings and queue. Metadata-only backups create visible missing-audio entries; import the exact original files to reconnect them. Backups are not encrypted or cryptographically authenticated; keep trusted copies in a safe location.

Clearing browser storage, uninstalling, changing browser/profile, or storage eviction can remove all local audio. Persistent storage is a browser decision, not a guarantee. No server copy exists to recover it.

## Deploy

### Vercel

Import this Git repository in Vercel. Use Vite preset, install `npm ci`, build `npm run build`, output `dist`. Keep `BASE_PATH` unset for a root deployment. The included `vercel.json` prevents caching service-worker and HTML updates. Vercel provides HTTPS. Never deploy the Vite development server.

### GitHub Pages

The included `.github/workflows/pages.yml` builds and deploys `dist` with an appropriate repository base path. In GitHub Settings → Pages, select **GitHub Actions**. Push to `main`, or run the workflow manually. The workflow needs Pages write access and the `github-pages` environment. For a user/organization root repository (`owner.github.io`), it automatically uses `/`; otherwise `/<repository>/`.

For a manual project-site build:

```sh
BASE_PATH=/your-repository/ npm run build
```

Serve all of `dist`, including `sw.js`, the generated Workbox script, manifest and icons. Keep the same origin and base path for updates: moving either creates a different local storage context and needs a backup first. This app uses internal views rather than URL routes, so Pages does not need a history fallback configuration.

## Install on Android

1. Open the HTTPS URL in Android Chrome.
2. Wait for “Ready to go offline.”
3. Open Chrome's menu → Install app / Add to Home screen. The menu wording depends on Chrome/device.
4. Launch Simple Player from the home screen, import audio, then test in airplane mode.
5. When an update is available, apply it after pausing. The app never applies an update automatically during playback. “Update later” leaves the worker waiting until a future visit.

The install menu is supplied by Chrome, so there is no fake install button in this app.

## Technical limits

PWA background audio depends on Android, Chrome, device memory/battery policy, and the user keeping the installed app available. Web APIs cannot promise a native foreground service. No Wake Lock, silent audio, or polling workaround is used. See [Media Session documentation](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/mediaSession) and [position state](https://developer.mozilla.org/en-US/docs/Web/API/MediaSession/setPositionState).

Calls, Bluetooth changes, and audio focus are managed by the browser/OS. Native pause events update the app. Reconnection, visibility changes, and focus changes do **not** automatically resume audio; use Play. The web does not expose reliable universal phone-call/Bluetooth-disconnect events for local playback. Devices may differ in whether an interruption pauses or later resumes the native audio element.

Sleep expiry uses a deadline, a timeout, timeupdate, and foreground/page events. It pauses when JavaScript can run; it cannot stop exactly on time if Android suspends the process while audio continues. The timer is a current-session convenience and is not restored after closing the app. Driving mode is a simplified interface, not Android Auto integration.

The offline shell is available only after a successful service-worker install over HTTPS (or localhost). An interrupted first visit cannot guarantee offline startup. Importing audio requires browser storage permission and enough free disk space. Formats/extensions are checked with `canPlayType`; codec/corruption problems can still be discovered only when playback starts.

Updates use the [Vite PWA prompt strategy](https://vite-pwa-org.netlify.app/guide/service-worker-strategies-and-behaviors). Only application assets are cached. Browser cache, IndexedDB durability, install UI, Bluetooth, and long-running background playback must be checked on a real device.

## Verification

Automated tests cover queue/repeat/shuffle, state and progress, rapid loads, errors, sleep deadlines, playlist/bookmark mutations, reference cleanup, backup validation/round-trip/rollback, and production-browser import/play/seek/resume/theme/playlist/offline flows. The E2E audio fixture is a small valid generated WAV; the app ships no fake tracks or demo library.

See [Android manual checklist](docs/ANDROID_TESTS.md). Browser automation does **not** establish real Android background playback, Bluetooth reliability, install behavior, physical contrast, or battery performance. Those checks remain **not run** until recorded on real hardware.

The dated automated results and remaining build dependency audit findings are recorded in [verification notes](docs/VERIFICATION.md).
