import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { player, usePlayer } from "../services/player";
import { db, addBookmark, loadSettings } from "../services/db";
import { time, move } from "../utils";
import { Icon } from "./Icon";
import { Dialog } from "./Dialog";
import type { Bookmark, Settings } from "../types";
export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const s = usePlayer();
  if (!s.track)
    return (
      <div className="mini-player idle">
        <Icon name="headphones" />
        <div>
          <strong>Ready when you are</strong>
          <span>Choose something from your library</span>
        </div>
      </div>
    );
  return (
    <div className="mini-player">
      <div
        className="mini-progress"
        style={{
          width: `${s.duration ? (s.position / s.duration) * 100 : 0}%`,
        }}
      />
      <button className="mini-info" onClick={onOpen}>
        <span className="track-art small">
          <Icon name="music" size={20} />
        </span>
        <span>
          <strong>{s.track.title}</strong>
          <span>
            {s.loading
              ? "Loading…"
              : `${time(s.position)} / ${time(s.duration)}`}
          </span>
        </span>
      </button>
      <button
        className="icon-button"
        aria-label="Skip backward"
        onClick={() => player.skip(-1)}
      >
        <Icon name="rewind" />
      </button>
      <button
        className="play-button small"
        aria-label={s.playing ? "Pause" : "Play"}
        onClick={() => player.toggle()}
      >
        <Icon name={s.playing ? "pause" : "play"} />
      </button>
      <button
        className="icon-button mini-next"
        aria-label="Next track"
        onClick={() => void player.next().catch((e) => player.fail(e))}
      >
        <Icon name="next" />
      </button>
      <button
        className="icon-button"
        aria-label="Open now playing"
        onClick={onOpen}
      >
        <Icon name="chevron" />
      </button>
    </div>
  );
}
export function PlaybackError() {
  const error = usePlayer().error;
  return error ? (
    <div className="player-error" role="alert">
      <span>{error}</span>
      <button
        className="icon-button"
        aria-label="Dismiss playback error"
        onClick={() => player.clearError()}
      >
        <Icon name="close" />
      </button>
    </div>
  ) : null;
}
export function NowPlaying({
  driving = false,
  onExitDriving,
  onLibrary,
}: {
  driving?: boolean;
  onExitDriving: () => void;
  onLibrary: () => void;
}) {
  const s = usePlayer();
  const [sheet, setSheet] = useState<"queue" | "bookmarks" | "sleep" | null>(
    null,
  );
  const [settings, setSettings] = useState<Settings>();
  const [note, setNote] = useState("");
  const [custom, setCustom] = useState("20");
  const [now, setNow] = useState(Date.now());
  const tracks = useLiveQuery(() => db.tracks.toArray(), []) ?? [];
  const bookmarks =
    useLiveQuery<Bookmark[]>(
      () =>
        s.track
          ? db.bookmarks.where("trackId").equals(s.track.id).sortBy("time")
          : Promise.resolve([]),
      [s.track?.id],
    ) ?? [];
  useEffect(() => {
    void loadSettings()
      .then(setSettings)
      .catch((e) => player.fail(e));
  }, []);
  useEffect(() => {
    if (!s.sleepUntil) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [s.sleepUntil]);
  const configure = (patch: Partial<Settings>) => {
    player.configure(patch);
    setSettings((v) => (v ? { ...v, ...patch } : v));
  };
  if (!s.track)
    return (
      <div className="empty-state">
        <Icon name="headphones" size={48} />
        <h2>A little space to listen.</h2>
        <p>Pick an audio file from your library to get started.</p>
        <button className="primary" onClick={onLibrary}>
          Go to library
        </button>
      </div>
    );
  return (
    <section className={`now-playing ${driving ? "driving" : ""}`}>
      <div className="player-topline">
        <span className="eyebrow">
          {driving ? "DRIVING MODE" : "FROM YOUR LIBRARY"}
        </span>
        {driving && <button onClick={onExitDriving}>Exit driving mode</button>}
      </div>
      {!driving && (
        <div className="player-art" aria-hidden="true">
          <div className="record">
            <div className="record-center">
              <Icon name="music" size={34} />
            </div>
          </div>
          <span>JUST PRESS PLAY.</span>
        </div>
      )}
      <div className="playing-title">
        <h2>{s.track.title}</h2>
        {!driving && <p>Personal audio · Saved on this device</p>}
      </div>
      <div className="seek-control">
        <label className="sr-only" htmlFor="seek">
          Playback position
        </label>
        <input
          id="seek"
          type="range"
          min="0"
          max={s.duration || 1}
          step="0.1"
          value={Math.min(s.position, s.duration || 1)}
          onChange={(e) => player.seek(Number(e.target.value))}
        />
        <div className="time-labels">
          <span>{time(s.position)}</span>
          <span>−{time(Math.max(0, s.duration - s.position))}</span>
        </div>
      </div>
      <div className="main-controls">
        <button
          className="icon-button"
          aria-label="Previous track"
          onClick={() => void player.previous().catch((e) => player.fail(e))}
        >
          <Icon name="previous" size={26} />
        </button>
        <button
          className="seek-button"
          aria-label={`Back ${settings?.skip ?? 15} seconds`}
          onClick={() => player.skip(-1)}
        >
          <Icon name="rewind" size={29} />
          <span>{settings?.skip ?? 15}</span>
        </button>
        <button
          className="play-button"
          aria-label={s.playing ? "Pause" : "Play"}
          onClick={() => player.toggle()}
        >
          <Icon name={s.playing ? "pause" : "play"} size={34} />
        </button>
        <button
          className="seek-button"
          aria-label={`Forward ${settings?.skip ?? 15} seconds`}
          onClick={() => player.skip(1)}
        >
          <Icon name="forward" size={29} />
          <span>{settings?.skip ?? 15}</span>
        </button>
        <button
          className="icon-button"
          aria-label="Next track"
          onClick={() => void player.next().catch((e) => player.fail(e))}
        >
          <Icon name="next" size={26} />
        </button>
      </div>
      {!driving && (
        <>
          <div className="player-options">
            <label className="speed-select">
              <span className="sr-only">Playback speed</span>
              <select
                value={s.speed}
                onChange={(e) => configure({ speed: Number(e.target.value) })}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
            <button
              aria-pressed={settings?.shuffle ?? false}
              className={settings?.shuffle ? "active" : ""}
              onClick={() => configure({ shuffle: !settings?.shuffle })}
            >
              <Icon name="shuffle" />
              <span>Shuffle</span>
            </button>
            <button
              className={settings?.repeat !== "off" ? "active" : ""}
              onClick={() =>
                configure({
                  repeat:
                    settings?.repeat === "off"
                      ? "one"
                      : settings?.repeat === "one"
                        ? "all"
                        : "off",
                })
              }
            >
              <Icon name="repeat" />
              <span>Repeat {settings?.repeat ?? "off"}</span>
            </button>
          </div>
          <div className="player-tools">
            <button onClick={() => setSheet("bookmarks")}>
              <Icon name="bookmark" />
              <span>Bookmarks</span>
            </button>
            <button
              onClick={() => setSheet("sleep")}
              className={s.sleepUntil || s.sleepAtEnd ? "active" : ""}
            >
              <Icon name="clock" />
              <span>
                {s.sleepAtEnd
                  ? "End of track"
                  : s.sleepUntil
                    ? time(Math.max(0, (s.sleepUntil - now) / 1000))
                    : "Sleep timer"}
              </span>
            </button>
            <button onClick={() => setSheet("queue")}>
              <Icon name="queue" />
              <span>
                Queue <small>{s.queue.length}</small>
              </span>
            </button>
          </div>
        </>
      )}
      {sheet && (
        <Dialog
          title={
            sheet === "bookmarks"
              ? "Bookmarks"
              : sheet === "sleep"
                ? "Sleep timer"
                : "Up next"
          }
          onClose={() => setSheet(null)}
        >
          {sheet === "bookmarks" && (
            <>
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addBookmark(s.track!.id, s.position, note)
                    .then(() => setNote(""))
                    .catch((e) => player.fail(e));
                }}
              >
                <label className="sr-only" htmlFor="bookmark-note">
                  Bookmark note
                </label>
                <input
                  id="bookmark-note"
                  placeholder="Add a note (optional)"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                />
                <button className="primary" type="submit">
                  Save at {time(s.position)}
                </button>
              </form>
              {!bookmarks.length && (
                <p className="muted">Keep a thought. Come back to it later.</p>
              )}
              {bookmarks.map((b) => (
                <div className="list-line" key={b.id}>
                  <button
                    className="grow align-left"
                    onClick={() => {
                      player.seek(b.time);
                      setSheet(null);
                    }}
                  >
                    <strong>{time(b.time)}</strong>
                    <span>{b.note || "Bookmark"}</span>
                  </button>
                  <button
                    onClick={() => {
                      const note = prompt("Edit bookmark note", b.note);
                      if (note !== null)
                        void db.bookmarks
                          .update(b.id, { note: note.slice(0, 500) })
                          .catch((e) => player.fail(e));
                    }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() =>
                      void db.bookmarks
                        .delete(b.id)
                        .catch((e) => player.fail(e))
                    }
                  >
                    Delete
                  </button>
                </div>
              ))}
            </>
          )}
          {sheet === "sleep" && (
            <>
              <p className="muted">A little listening before you switch off.</p>
              <div className="timer-grid">
                {[5, 10, 15, 30, 45, 60].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      player.setSleep(n);
                      setSheet(null);
                    }}
                  >
                    {n} min
                  </button>
                ))}
              </div>
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  player.setSleep(Number(custom));
                  setSheet(null);
                }}
              >
                <label htmlFor="sleep-minutes">Custom minutes</label>
                <input
                  id="sleep-minutes"
                  type="number"
                  min="1"
                  max="1440"
                  required
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
                <button type="submit">Set timer</button>
              </form>
              <button
                className="wide"
                onClick={() => {
                  player.setSleep("end");
                  setSheet(null);
                }}
              >
                Stop at end of this track
              </button>
              <button
                className="wide"
                onClick={() => {
                  player.setSleep(null);
                  setSheet(null);
                }}
              >
                Cancel timer
              </button>
              <p className="fine-print">
                Android may delay the timer when the app is suspended. It checks
                the actual time when execution resumes.
              </p>
            </>
          )}
          {sheet === "queue" && (
            <>
              <div className="section-heading">
                <p>{s.queue.length} tracks</p>
                <button onClick={() => player.configure({ queue: [] })}>
                  Clear queue
                </button>
              </div>
              {!s.queue.length && (
                <p className="muted">Add tracks from the library menu.</p>
              )}
              {s.queue.map((id, i) => (
                <div className="list-line" key={id}>
                  <span className="row-index">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <button
                    className="grow align-left"
                    onClick={() =>
                      void player.load(id).catch((e) => player.fail(e))
                    }
                  >
                    {tracks.find((t) => t.id === id)?.title ??
                      "Unavailable track"}
                    {s.track?.id === id && <small>Current track</small>}
                  </button>
                  <button
                    aria-label={`Move queue item ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() =>
                      player.configure({ queue: move(s.queue, i, -1) })
                    }
                  >
                    ↑
                  </button>
                  <button
                    aria-label={`Move queue item ${i + 1} down`}
                    disabled={i === s.queue.length - 1}
                    onClick={() =>
                      player.configure({ queue: move(s.queue, i, 1) })
                    }
                  >
                    ↓
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Remove queue item ${i + 1}`}
                    onClick={() =>
                      player.configure({
                        queue: s.queue.filter((t) => t !== id),
                      })
                    }
                  >
                    <Icon name="close" size={18} />
                  </button>
                </div>
              ))}
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}
