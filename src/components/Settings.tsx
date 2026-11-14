import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, loadSettings } from "../services/db";
import { player } from "../services/player";
import {
  exportBackup,
  restoreBackup,
  downloadBackup,
} from "../services/backup";
import type { Settings as Preferences } from "../types";
import { bytes, message } from "../utils";
import { Icon } from "./Icon";
export function Settings({
  settings,
  onChange,
  notify,
  onDrive,
}: {
  settings: Preferences;
  onChange: (patch: Partial<Preferences>) => void;
  notify: (text: string) => void;
  onDrive: () => void;
}) {
  const tracks = useLiveQuery(() => db.tracks.toArray(), []) ?? [];
  const fileIds =
    useLiveQuery(() => db.files.toCollection().primaryKeys(), []) ?? [];
  const restoreInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<StorageEstimate>();
  const [persistent, setPersistent] = useState<boolean>();
  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then(setStorage)
      .catch(() => {});
    void navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => {});
  }, [busy]);
  const size = tracks.reduce(
    (n, t) => n + (fileIds.includes(t.id) ? t.size : 0),
    0,
  );
  async function backup(full: boolean) {
    if (
      full &&
      size > 256 * 1024 ** 2 &&
      !confirm(
        `Full backup contains ${bytes(size)} of audio. Keep this tab open and allow enough free disk space. Continue?`,
      )
    )
      return;
    setBusy(true);
    try {
      await player.persist();
      downloadBackup(await exportBackup(full));
      notify("Backup created. Keep it somewhere safe outside this browser.");
    } catch (e) {
      notify(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function restore(file: File) {
    if (
      !confirm(
        "Merge this backup into your library? Existing tracks and preferences are kept. Metadata-only backups need the original audio files re-imported.",
      )
    )
      return;
    setBusy(true);
    try {
      const count = await restoreBackup(file);
      player.configure(await loadSettings(), false);
      notify(`Backup restored: ${count} tracks checked. Existing data kept.`);
    } catch (e) {
      notify(message(e));
    } finally {
      setBusy(false);
      if (restoreInput.current) restoreInput.current.value = "";
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE YOURSELF AT HOME</span>
          <h1>
            Settings<span className="heading-dot">.</span>
          </h1>
          <p>Small adjustments. A better listen.</p>
        </div>
      </div>
      <div className="settings-content">
        <section className="settings-section">
          <div className="settings-section-title">
            <Icon name="sun" />
            <h2>Appearance</h2>
          </div>
          <div className="setting-row">
            <div>
              <strong>Theme</strong>
              <p>Follow your system, or set your own.</p>
            </div>
            <div className="segmented" aria-label="Appearance">
              {(["auto", "light", "dark"] as const).map((theme) => (
                <button
                  key={theme}
                  aria-pressed={settings.theme === theme}
                  className={settings.theme === theme ? "selected" : ""}
                  onClick={() => onChange({ theme })}
                >
                  {theme.charAt(0).toUpperCase() + theme.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </section>
        <section className="settings-section">
          <div className="settings-section-title">
            <Icon name="headphones" />
            <h2>Playback</h2>
          </div>
          <label className="setting-row">
            <div>
              <strong>Skip interval</strong>
              <p>Jump backward and forward.</p>
            </div>
            <select
              aria-label="Skip interval"
              value={settings.skip}
              onChange={(e) =>
                onChange({
                  skip: Number(e.target.value) as Preferences["skip"],
                })
              }
            >
              {[5, 10, 15, 30].map((n) => (
                <option key={n} value={n}>
                  {n} seconds
                </option>
              ))}
            </select>
          </label>
          <label className="setting-row">
            <div>
              <strong>Default playback speed</strong>
              <p>Remembered across your library.</p>
            </div>
            <select
              aria-label="Default playback speed"
              value={settings.speed}
              onChange={(e) => onChange({ speed: Number(e.target.value) })}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <label className="setting-row">
            <div>
              <strong>Smart resume</strong>
              <p>Rewind 5 seconds when you press Play.</p>
            </div>
            <input
              className="switch"
              type="checkbox"
              checked={settings.smartResume}
              onChange={(e) => onChange({ smartResume: e.target.checked })}
            />
          </label>
          <label className="setting-row">
            <div>
              <strong>Auto next</strong>
              <p>Keep listening when a track ends.</p>
            </div>
            <input
              className="switch"
              type="checkbox"
              checked={settings.autoNext}
              onChange={(e) => onChange({ autoNext: e.target.checked })}
            />
          </label>
          <div className="setting-row">
            <div>
              <strong>Driving mode</strong>
              <p>Fewer controls, bigger buttons. Set up before driving.</p>
            </div>
            <button onClick={onDrive}>
              <Icon name="car" size={20} />
              Open
            </button>
          </div>
        </section>
        <section className="settings-section">
          <div className="settings-section-title">
            <Icon name="folder" />
            <h2>On this device</h2>
          </div>
          <div className="storage-summary">
            <strong>{bytes(size)}</strong>
            <span>{fileIds.length} audio files on this device</span>
            {storage?.quota && (
              <>
                <div className="storage-meter">
                  <span
                    style={{
                      width: `${Math.min(100, ((storage.usage ?? 0) / storage.quota) * 100)}%`,
                    }}
                  />
                </div>
                <p>
                  {bytes(storage.usage ?? 0)} used by this app ·{" "}
                  {bytes(storage.quota)} browser allowance
                </p>
              </>
            )}
          </div>
          <div className="setting-row">
            <div>
              <strong>Protect local storage</strong>
              <p>
                {persistent
                  ? "Persistent storage granted by your browser."
                  : "Ask your browser to keep audio when space runs low."}
              </p>
            </div>
            <button
              disabled={persistent || !navigator.storage?.persist}
              onClick={() =>
                void navigator.storage
                  .persist()
                  .then((granted) => {
                    setPersistent(granted);
                    notify(
                      granted
                        ? "Persistent storage granted."
                        : "Your browser did not grant persistent storage. Keep a backup.",
                    );
                  })
                  .catch((e) => notify(message(e)))
              }
            >
              {persistent ? "Protected" : "Request"}
            </button>
          </div>
          <p className="notice">
            Your library lives in this browser. Clearing site data,
            uninstalling, or browser storage cleanup may remove it permanently.
            Keep a backup of anything you want to save.
          </p>
        </section>
        <section className="settings-section">
          <div className="settings-section-title">
            <Icon name="download" />
            <h2>Backup & restore</h2>
          </div>
          <div className="setting-row">
            <div>
              <strong>Metadata backup</strong>
              <p>
                Titles, playlists, bookmarks, progress, and settings. Audio not
                included.
              </p>
            </div>
            <button disabled={busy} onClick={() => void backup(false)}>
              Export metadata
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Full backup</strong>
              <p>Everything, including your audio files ({bytes(size)}).</p>
            </div>
            <button disabled={busy} onClick={() => void backup(true)}>
              Export full backup
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Restore a backup</strong>
              <p>Safely merge without replacing existing audio.</p>
            </div>
            <button
              disabled={busy}
              onClick={() => restoreInput.current?.click()}
            >
              Choose backup
            </button>
          </div>
          <input
            className="sr-only"
            aria-label="Restore backup file"
            ref={restoreInput}
            type="file"
            accept=".simpleplayer"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void restore(file);
            }}
          />
          {busy && (
            <p role="status">Working on your backup… keep this tab open.</p>
          )}
        </section>
        <section className="settings-section about">
          <div className="settings-section-title">
            <Icon name="music" />
            <h2>
              Simple Player <span>1.0.0</span>
            </h2>
          </div>
          <p>
            A quiet place for your audio. Built for listening, learning, and
            going offline.
          </p>
          <p>
            No accounts. No tracking. No audio leaves this device unless you
            export it.
          </p>
          <details>
            <summary>Installing & background playback</summary>
            <p>
              On Android Chrome, open this app over HTTPS and choose “Install
              app” or “Add to Home screen” from the browser menu. Wait for the
              offline-ready notice before going offline.
            </p>
            <p>
              Lock screen and Bluetooth controls use your browser’s Media
              Session support. Android may stop background playback to save
              resources. Phone calls and headset changes are handled by the
              browser; press Play to resume when needed. Driving mode does not
              integrate with Android Auto.
            </p>
            <p>
              MP3, M4A/AAC, WAV, and OGG depend on browser codec support. Sleep
              timers may be delayed while Android suspends the app.
            </p>
          </details>
        </section>
      </div>
    </>
  );
}
