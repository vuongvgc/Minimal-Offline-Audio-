import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, createPlaylist, deleteTracks } from "../services/db";
import { importAudio } from "../services/import";
import {
  SyncAuthError,
  getDailySyncUsage,
  saveSyncKey,
  syncCronCast,
} from "../services/croncast";
import { player } from "../services/player";
import { bytes, time, percent, move, message } from "../utils";
import type { Track, Playlist } from "../types";
import { Icon } from "./Icon";
import { Dialog } from "./Dialog";
type Filter =
  | "all"
  | "progress"
  | "unplayed"
  | "completed"
  | "recent"
  | "added";
export function Library({ notify }: { notify: (text: string) => void }) {
  const tracks = useLiveQuery(() => db.tracks.toArray(), []) ?? [];
  const playlists =
    useLiveQuery(() => db.playlists.orderBy("createdAt").toArray(), []) ?? [];
  const files =
    useLiveQuery(() => db.files.toCollection().primaryKeys(), []) ?? [];
  const fileSet = new Set(files);
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("added");
  const [filter, setFilter] = useState<Filter>("all");
  const [importing, setImporting] = useState("");
  const [syncing, setSyncing] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [menu, setMenu] = useState<Track | null>(null);
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [showPlaylists, setShowPlaylists] = useState(false);
  const playlist = playlists.find((p) => p.id === playlistId);
  const [newName, setNewName] = useState("");
  let visible = tracks.filter(
    (t) =>
      t.title.toLowerCase().includes(search.toLowerCase()) &&
      (!playlist || playlist.trackIds.includes(t.id)),
  );
  if (!playlist)
    visible = visible.filter((t) =>
      filter === "progress"
        ? t.position > 0 && !t.completed
        : filter === "unplayed"
          ? !t.completed && t.position === 0
          : filter === "completed"
            ? t.completed
            : filter === "recent"
              ? t.lastPlayed > 0
              : true,
    );
  visible.sort((a, b) =>
    playlist
      ? playlist.trackIds.indexOf(a.id) - playlist.trackIds.indexOf(b.id)
      : sort === "name"
        ? a.title.localeCompare(b.title)
        : sort === "duration"
          ? b.duration - a.duration
          : sort === "recent"
            ? b.lastPlayed - a.lastPlayed
            : b.addedAt - a.addedAt,
  );
  const toggleSelection = (id: string) =>
    setSelected((v) =>
      v.includes(id) ? v.filter((x) => x !== id) : [...v, id],
    );
  async function remove(ids: string[]) {
    if (
      !confirm(
        `Delete ${ids.length === 1 ? "this audio file" : `${ids.length} audio files`}? This also removes their bookmarks and playlist entries. Make a backup first if needed.`,
      )
    )
      return;
    try {
      await player.remove(ids);
      await deleteTracks(ids);
      setSelected([]);
      setMenu(null);
      notify("Removed from this device.");
    } catch (e) {
      notify(message(e));
    }
  }
  async function markTrack(track: Track) {
    try {
      const completed = !track.completed;
      if (player.snapshot().track?.id === track.id) {
        player.pause();
        player.seek(completed ? player.snapshot().duration : 0);
        await player.persist();
      }
      await db.tracks.update(track.id, {
        completed,
        position: completed ? track.duration : 0,
      });
      setMenu(null);
    } catch (e) {
      notify(message(e));
    }
  }
  async function importFiles(files: File[]) {
    if (!files.length) return;
    setImporting(`0 / ${files.length}`);
    try {
      const result = await importAudio(files, (done, total) =>
        setImporting(`${done} / ${total}`),
      );
      notify(
        `${result.imported} imported${result.duplicates ? ` · ${result.duplicates} already in library` : ""}${result.errors.length ? ` · ${result.errors.join(" ")}` : ""}`,
      );
    } catch (e) {
      notify(message(e));
    } finally {
      setImporting("");
      if (input.current) input.current.value = "";
    }
  }
  async function handleSyncCronCast() {
    setSyncing("Checking…");
    try {
      const res = await syncCronCast((status) => setSyncing(status));
      const quotaSuffix = ` (${res.syncsUsed}/${res.syncsLimit} today)`;
      if (res.imported > 0) {
        notify(
          `Synced ${res.imported} new Cron-Cast ${res.imported === 1 ? "episode" : "episodes"}${res.skipped ? ` · ${res.skipped} already on device` : ""}${quotaSuffix}`,
        );
      } else if (res.totalRemote === 0) {
        notify(`No Cron-Cast episodes found on Drive yet.${quotaSuffix}`);
      } else {
        notify(
          `All ${res.skipped} recent Cron-Cast episodes are already on this device.${quotaSuffix}`,
        );
      }
    } catch (e) {
      if (e instanceof SyncAuthError) {
        const entered = prompt("Enter Cron-Cast Sync Key (SYNC_KEY):");
        if (entered) {
          saveSyncKey(entered);
          setSyncing("");
          await handleSyncCronCast();
          return;
        }
      } else {
        notify(message(e));
      }
    } finally {
      setSyncing("");
    }
  }
  const play = (ids: string[], first?: string) =>
    void player.playList(ids, first).catch((e) => notify(message(e)));
  const updatePlaylist = (p: Playlist, ids: string[]) =>
    void db.playlists
      .update(p.id, { trackIds: ids })
      .catch((e) => notify(message(e)));
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR SPACE TO LISTEN</span>
          <h1>
            {playlist ? playlist.name : "Library"}
            <span className="heading-dot">.</span>
          </h1>
          <p>
            {tracks.length
              ? `${tracks.length} ${tracks.length === 1 ? "track" : "tracks"} · ${bytes(tracks.reduce((n, t) => n + (fileSet.has(t.id) ? t.size : 0), 0))} on this device`
              : "Good things are worth listening to."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            className="import-button"
            onClick={() => void handleSyncCronCast()}
            disabled={!!importing || !!syncing || getDailySyncUsage().remaining <= 0}
            title={`Daily syncs remaining: ${getDailySyncUsage().remaining}/${getDailySyncUsage().limit}`}
          >
            <Icon name="download" size={19} />
            {syncing ||
              (getDailySyncUsage().remaining <= 0
                ? "Synced 5/5 today"
                : "Sync Cron-Cast")}
          </button>
          <button
            className="primary import-button"
            onClick={() => input.current?.click()}
            disabled={!!importing || !!syncing}
          >
            <Icon name="plus" size={20} />
            {importing ? `Importing ${importing}` : "Import audio"}
          </button>
        </div>
      </div>
      <input
        ref={input}
        className="sr-only"
        type="file"
        multiple
        accept="audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg,.oga"
        aria-label="Import audio files"
        onChange={(e) => void importFiles(Array.from(e.target.files ?? []))}
      />
      <div className="library-tabs">
        <button
          className={!playlistId && !showPlaylists ? "selected" : ""}
          onClick={() => {
            setPlaylistId(null);
            setShowPlaylists(false);
          }}
        >
          All audio <span>{tracks.length}</span>
        </button>
        <button
          className={showPlaylists || playlistId ? "selected" : ""}
          onClick={() => {
            setShowPlaylists(true);
            setPlaylistId(null);
          }}
        >
          Playlists <span>{playlists.length}</span>
        </button>
        <span className="local-note">
          <span className="status-dot" /> Stored locally. Always yours.
        </span>
      </div>
      {showPlaylists ? (
        <>
          <form
            className="playlist-create"
            onSubmit={(e) => {
              e.preventDefault();
              void createPlaylist(newName)
                .then(() => setNewName(""))
                .catch((e) => notify(message(e)));
            }}
          >
            <label className="sr-only" htmlFor="playlist-name">
              Playlist name
            </label>
            <input
              id="playlist-name"
              placeholder="Name your new playlist"
              maxLength={100}
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button className="primary" type="submit">
              <Icon name="plus" size={18} />
              Create playlist
            </button>
          </form>
          <div className="playlist-grid">
            {playlists.map((p) => (
              <button
                className="playlist-card"
                key={p.id}
                onClick={() => {
                  setPlaylistId(p.id);
                  setShowPlaylists(false);
                }}
              >
                <Icon name="folder" size={32} />
                <h3>{p.name}</h3>
                <span>{p.trackIds.length} tracks</span>
                <Icon name="chevron" />
              </button>
            ))}
          </div>
          {!playlists.length && (
            <div className="empty-small">
              <Icon name="folder" size={36} />
              <h2>Make room for a collection.</h2>
              <p>Create a playlist, then add audio from its track menu.</p>
            </div>
          )}
        </>
      ) : (
        <>
          {playlist && (
            <div className="playlist-toolbar">
              <button
                onClick={() => {
                  setPlaylistId(null);
                  setShowPlaylists(true);
                }}
              >
                <Icon name="back" size={18} />
                Playlists
              </button>
              <button
                onClick={() => {
                  const name = prompt("Rename playlist", playlist.name);
                  if (name?.trim())
                    void db.playlists
                      .update(playlist.id, { name: name.trim() })
                      .catch((e) => notify(message(e)));
                }}
              >
                Rename
              </button>
              <button
                className="danger-text"
                onClick={() => {
                  if (
                    confirm(
                      `Delete playlist “${playlist.name}”? Audio files will be kept.`,
                    )
                  )
                    void db.playlists
                      .delete(playlist.id)
                      .then(() => {
                        setPlaylistId(null);
                        setShowPlaylists(true);
                      })
                      .catch((e) => notify(message(e)));
                }}
              >
                Delete playlist
              </button>
            </div>
          )}
          {tracks.length > 0 && (
            <>
              <div className="library-toolbar">
                <div className="search-field">
                  <Icon name="search" size={19} />
                  <input
                    aria-label="Search audio"
                    placeholder="Search your audio"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      className="icon-button"
                      aria-label="Clear search"
                      onClick={() => setSearch("")}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  )}
                </div>
                {!playlist && (
                  <label className="sort-label">
                    Sort by{" "}
                    <select
                      aria-label="Sort audio"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="added">Recently added</option>
                      <option value="name">Title</option>
                      <option value="duration">Duration</option>
                      <option value="recent">Recently played</option>
                    </select>
                  </label>
                )}
                <button
                  className="select-button"
                  onClick={() => {
                    setSelecting(!selecting);
                    setSelected([]);
                  }}
                >
                  {selecting ? "Done" : "Select"}
                </button>
              </div>
              {!playlist && (
                <div className="filter-chips">
                  {(
                    [
                      ["all", "All tracks"],
                      ["progress", "Continue listening"],
                      ["unplayed", "Unplayed"],
                      ["completed", "Completed"],
                      ["recent", "Recently played"],
                      ["added", "Recently added"],
                    ] as [Filter, string][]
                  ).map(([key, label]) => (
                    <button
                      className={filter === key ? "selected" : ""}
                      key={key}
                      onClick={() => {
                        setFilter(key);
                        if (key === "recent") setSort("recent");
                        if (key === "added") setSort("added");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {selecting && (
            <div className="selection-bar">
              <label>
                <input
                  type="checkbox"
                  checked={
                    !!visible.length &&
                    visible.every((t) => selected.includes(t.id))
                  }
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? visible.map((t) => t.id) : [],
                    )
                  }
                />
                Select all
              </label>
              <span>{selected.length} selected</span>
              <button
                className="danger-text"
                disabled={!selected.length}
                onClick={() => void remove(selected)}
              >
                Delete selected
              </button>
            </div>
          )}
          {!!visible.length && (
            <>
              <div className="track-list-heading">
                <span>{playlist ? "IN THIS PLAYLIST" : "YOUR AUDIO"}</span>
                <div>
                  <button onClick={() => play(visible.map((t) => t.id))}>
                    <Icon name="play" size={14} />
                    Play all
                  </button>
                  {playlist && (
                    <button
                      onClick={() => {
                        const ids = visible.map((t) => t.id);
                        player.configure({ shuffle: true });
                        play(ids, ids[Math.floor(Math.random() * ids.length)]);
                      }}
                    >
                      <Icon name="shuffle" size={16} />
                      Shuffle
                    </button>
                  )}
                </div>
              </div>
              <div className="track-list">
                {visible.map((t, i) => (
                  <div className="track-row" key={t.id}>
                    {selecting ? (
                      <label className="track-select">
                        <input
                          className="track-checkbox"
                          type="checkbox"
                          aria-label={`Select ${t.title}`}
                          checked={selected.includes(t.id)}
                          onChange={() => toggleSelection(t.id)}
                        />
                      </label>
                    ) : (
                      <span className="row-index">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                    )}
                    <button
                      className="track-play"
                      aria-label={`Play ${t.title}`}
                      onClick={() =>
                        play(
                          visible.map((t) => t.id),
                          t.id,
                        )
                      }
                    >
                      <Icon name="play" size={17} />
                    </button>
                    <button
                      className="track-info"
                      onClick={() =>
                        selecting
                          ? toggleSelection(t.id)
                          : play(
                              visible.map((t) => t.id),
                              t.id,
                            )
                      }
                    >
                      <strong>{t.title}</strong>
                      <span>
                        {!fileSet.has(t.id)
                          ? "Audio missing · re-import original file"
                          : t.completed
                            ? "Completed"
                            : t.position > 0
                              ? `${percent(t.position, t.duration)}% listened · ${time(t.position)}`
                              : "Not played yet"}
                        <span className="meta-separator">·</span>
                        {bytes(t.size)}
                      </span>
                      {t.position > 0 && !t.completed && (
                        <span className="track-progress">
                          <span
                            style={{
                              width: `${percent(t.position, t.duration)}%`,
                            }}
                          />
                        </span>
                      )}
                    </button>
                    <span className="track-duration">
                      {t.duration ? time(t.duration) : "—"}
                    </span>
                    {playlist && (
                      <div className="reorder">
                        <button
                          disabled={i === 0}
                          aria-label={`Move ${t.title} up`}
                          onClick={() =>
                            updatePlaylist(
                              playlist,
                              move(
                                playlist.trackIds,
                                playlist.trackIds.indexOf(t.id),
                                -1,
                              ),
                            )
                          }
                        >
                          ↑
                        </button>
                        <button
                          disabled={i === visible.length - 1}
                          aria-label={`Move ${t.title} down`}
                          onClick={() =>
                            updatePlaylist(
                              playlist,
                              move(
                                playlist.trackIds,
                                playlist.trackIds.indexOf(t.id),
                                1,
                              ),
                            )
                          }
                        >
                          ↓
                        </button>
                      </div>
                    )}
                    <button
                      className="icon-button"
                      aria-label={`Options for ${t.title}`}
                      onClick={() => setMenu(t)}
                    >
                      <Icon name="more" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          {!visible.length &&
            (tracks.length === 0 ? (
              <div className="empty-state library-empty">
                <div className="empty-illustration" aria-hidden="true">
                  <div className="audio-sheet">
                    <Icon name="music" size={28} />
                    <div className="waveform">
                      {[12, 26, 18, 40, 30, 52, 36, 22, 42, 28, 16, 32, 12].map(
                        (h, i) => (
                          <i key={i} style={{ height: h }} />
                        ),
                      )}
                    </div>
                    <span>YOUR NEXT GOOD LISTEN</span>
                  </div>
                  <span className="illustration-tag">
                    <Icon name="check" size={14} />
                    Offline by design
                  </span>
                </div>
                <h2>Your library starts here.</h2>
                <p>
                  Bring your podcasts, voice notes, and favorite audio.
                  <br />
                  Import once. Listen anywhere, even offline.
                </p>
                <button
                  className="primary"
                  onClick={() => input.current?.click()}
                  disabled={!!importing}
                >
                  <Icon name="plus" size={19} />
                  Import your first audio
                </button>
                <span className="supported-formats">
                  MP3 · M4A · AAC · WAV · OGG
                </span>
              </div>
            ) : (
              <div className="empty-small">
                <Icon name="search" size={32} />
                <h2>
                  {playlist
                    ? "A collection in the making."
                    : "Nothing here just yet."}
                </h2>
                <p>
                  {playlist
                    ? "Add tracks using “Add to playlist” in the library track menu."
                    : "Try another search or listening filter."}
                </p>
              </div>
            ))}
          <div className="library-footer">
            <span>
              <Icon name="headphones" size={16} />A little less noise. A little
              more listening.
            </span>
            <span>No accounts. No uploads.</span>
          </div>
        </>
      )}
      {menu && (
        <Dialog title={menu.title} onClose={() => setMenu(null)}>
          <div className="track-details">
            <span>{menu.filename}</span>
            <span>
              {bytes(menu.size)} ·{" "}
              {menu.duration
                ? time(menu.duration)
                : "Duration available after loading"}
            </span>
          </div>
          {menu.summary && menu.summary.length > 0 && (
            <div
              style={{
                margin: "0 0 0.85rem",
                padding: "0.75rem 0.9rem",
                borderRadius: "12px",
                background: "var(--surface-2, rgba(128,128,128,0.08))",
                fontSize: "0.86rem",
                lineHeight: 1.5,
              }}
            >
              <strong style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.8rem", opacity: 0.75 }}>
                Tóm tắt nội dung
              </strong>
              <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.3rem" }}>
                {menu.summary.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="menu-actions">
            <button
              onClick={() => {
                player.enqueue(menu.id, true);
                setMenu(null);
                notify("Added to play next.");
              }}
            >
              Play next
            </button>
            <button
              onClick={() => {
                player.enqueue(menu.id);
                setMenu(null);
                notify("Added to queue.");
              }}
            >
              Add to queue
            </button>
            <button
              onClick={() => {
                const title = prompt("Rename audio", menu.title);
                if (title?.trim())
                  void db.tracks
                    .update(menu.id, { title: title.trim() })
                    .then(() => {
                      player.refreshTitle(menu.id, title.trim());
                      setMenu(null);
                    })
                    .catch((e) => notify(message(e)));
              }}
            >
              Rename
            </button>
            <button onClick={() => void markTrack(menu)}>
              Mark as {menu.completed ? "unplayed" : "played"}
            </button>
            <label>
              Add to playlist
              <select
                aria-label="Add to playlist"
                value=""
                onChange={(e) => {
                  const p = playlists.find((p) => p.id === e.target.value);
                  if (p) {
                    updatePlaylist(p, [...new Set([...p.trackIds, menu.id])]);
                    notify("Added to playlist.");
                    setMenu(null);
                  }
                }}
              >
                <option value="" disabled>
                  Choose a playlist
                </option>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {!playlists.length && (
              <button
                onClick={() => {
                  const name = prompt("New playlist name");
                  if (name?.trim())
                    void createPlaylist(name, [menu.id])
                      .then(() => setMenu(null))
                      .catch((e) => notify(message(e)));
                }}
              >
                Create playlist with this track
              </button>
            )}
            {playlist && (
              <button
                onClick={() => {
                  updatePlaylist(
                    playlist,
                    playlist.trackIds.filter((id) => id !== menu.id),
                  );
                  setMenu(null);
                }}
              >
                Remove from this playlist
              </button>
            )}
            <button
              className="danger-text"
              onClick={() => void remove([menu.id])}
            >
              Delete audio
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
