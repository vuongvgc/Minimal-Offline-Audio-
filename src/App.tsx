import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { registerSW } from "virtual:pwa-register";
import { db, loadSettings } from "./services/db";
import { player } from "./services/player";
import { defaults, type Settings as Preferences } from "./types";
import { Icon } from "./components/Icon";
import { Library } from "./components/Library";
import { MiniPlayer, NowPlaying, PlaybackError } from "./components/Player";
import { Settings } from "./components/Settings";
import { message } from "./utils";
let applyUpdate: ((reload?: boolean) => Promise<void>) | undefined;
export function App() {
  const [page, setPage] = useState<"library" | "player" | "settings">(
    "library",
  );
  const [driving, setDriving] = useState(false);
  const [isDark, setIsDark] = useState(
    matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [settings, setSettings] = useState<Preferences>(defaults);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState("");
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [update, setUpdate] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const saved = useLiveQuery(() => db.settings.get("main"), []);
  useEffect(() => {
    if (saved) {
      setSettings({ ...defaults, ...saved.value });
    }
  }, [saved]);
  useEffect(() => {
    void (async () => {
      try {
        await db.open();
        setSettings(await loadSettings());
        await player.init();
        setReady(true);
      } catch (e) {
        setFatal(
          `Local storage could not open. ${message(e)} Allow site storage and reload to try again.`,
        );
      }
    })();
    const refreshOnline = () => setOnline(navigator.onLine);
    window.addEventListener("online", refreshOnline);
    window.addEventListener("offline", refreshOnline);
    applyUpdate = registerSW({
      immediate: true,
      onNeedRefresh: () => setUpdate(true),
      onOfflineReady: () => setOfflineReady(true),
      onRegisterError: () =>
        setToast("Offline setup failed. Reconnect and reload to try again."),
    });
    return () => {
      window.removeEventListener("online", refreshOnline);
      window.removeEventListener("offline", refreshOnline);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 12000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark =
        settings.theme === "dark" ||
        (settings.theme === "auto" && system.matches);
      setIsDark(dark);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#171717" : "#F7F7F7");
    };
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [settings.theme]);
  const changeSettings = async (patch: Partial<Preferences>) => {
    await player.configure(patch);
    setSettings((v) => ({ ...v, ...patch }));
  };
  async function updateApp() {
    if (player.snapshot().playing) {
      setToast("Pause playback before applying the update.");
      return;
    }
    await player.persist();
    await applyUpdate?.(true);
  }
  return (
    <div className={`app-shell ${driving ? "drive-shell" : ""}`}>
      {!driving && (
        <aside className="sidebar">
          <a
            className="brand"
            href="#library"
            onClick={(e) => {
              e.preventDefault();
              setPage("library");
            }}
          >
            <span className="brand-icon">
              <Icon name="music" size={24} />
            </span>
            <span>
              simple<span className="brand-light">player</span>
              <small>LESS NOISE. MORE LISTENING.</small>
            </span>
          </a>
          <span className="sidebar-caption">YOUR EVERYDAY LISTENING</span>
          <nav aria-label="Main navigation">
            <button
              aria-current={page === "library" ? "page" : undefined}
              className={page === "library" ? "selected" : ""}
              onClick={() => setPage("library")}
            >
              <Icon name="library" />
              <span>Library</span>
            </button>
            <button
              aria-current={page === "player" ? "page" : undefined}
              className={page === "player" ? "selected" : ""}
              onClick={() => setPage("player")}
            >
              <Icon name="headphones" />
              <span>Now playing</span>
            </button>
            <button
              aria-current={page === "settings" ? "page" : undefined}
              className={page === "settings" ? "selected" : ""}
              onClick={() => setPage("settings")}
            >
              <Icon name="settings" />
              <span>Settings</span>
            </button>
          </nav>
          <div className="sidebar-bottom">
            <div className="local-badge">
              <span className="status-dot" />
              {online ? "Made for offline" : "You’re offline"}
            </div>
            <p>
              Your audio stays with you.
              <br />
              On your device. On your terms.
            </p>
            <span className="sidebar-version">SIMPLE PLAYER / 1.0</span>
          </div>
        </aside>
      )}
      <div className="main-shell">
        <header className="topbar">
          <span>YOUR AUDIO. YOUR PACE.</span>
          <div>
            <span className="topbar-status">
              <span className="status-dot" />
              {offlineReady
                ? "Offline ready"
                : online
                  ? "Local & private"
                  : "Offline"}
            </span>
            <button
              className="icon-button"
              aria-label={
                isDark ? "Switch to light theme" : "Switch to dark theme"
              }
              onClick={() =>
                changeSettings({
                  theme: isDark ? "light" : "dark",
                })
              }
            >
              <Icon name={isDark ? "sun" : "moon"} size={19} />
            </button>
          </div>
        </header>
        {update && (
          <div className="update-banner" role="status">
            <span>A fresh version is ready. Your library stays here.</span>
            <button
              onClick={() =>
                void updateApp().catch((e) => setToast(message(e)))
              }
            >
              Apply update
            </button>
            <button
              className="icon-button"
              aria-label="Update later"
              onClick={() => setUpdate(false)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        {offlineReady && (
          <div className="offline-banner" role="status">
            <Icon name="check" size={18} />
            <span>
              Ready to go offline. Imported audio stays on this device.
            </span>
            <button
              className="icon-button"
              aria-label="Dismiss offline notice"
              onClick={() => setOfflineReady(false)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        <main id="main-content">
          {fatal ? (
            <div className="empty-state" role="alert">
              <h1>Storage is unavailable.</h1>
              <p>{fatal}</p>
              <button onClick={() => location.reload()}>Reload app</button>
            </div>
          ) : !ready ? (
            <p role="status">Opening your library…</p>
          ) : driving || page === "player" ? (
            <NowPlaying
              key={driving ? "drive" : "player"}
              driving={driving}
              onExitDriving={() => setDriving(false)}
              onLibrary={() => setPage("library")}
            />
          ) : page === "library" ? (
            <Library notify={setToast} />
          ) : (
            <Settings
              settings={settings}
              onChange={changeSettings}
              notify={setToast}
              onDrive={() => {
                setDriving(true);
                setPage("player");
              }}
            />
          )}
        </main>
        {!driving && <MiniPlayer onOpen={() => setPage("player")} />}
        <PlaybackError />
      </div>
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
