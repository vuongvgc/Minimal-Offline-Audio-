import Dexie, { type EntityTable } from "dexie";
import type { Track, AudioFile, Playlist, Bookmark, Settings } from "../types";
import { defaults } from "../types";
export const db = new Dexie("simple-player") as Dexie & {
  tracks: EntityTable<Track, "id">;
  files: EntityTable<AudioFile, "id">;
  playlists: EntityTable<Playlist, "id">;
  bookmarks: EntityTable<Bookmark, "id">;
  settings: EntityTable<{ id: string; value: Settings }, "id">;
};
// Version 1 is intentionally stable; add version(n).upgrade(...) for future migrations.
db.version(1).stores({
  tracks: "id, &fingerprint, addedAt, lastPlayed",
  files: "id",
  playlists: "id, createdAt",
  bookmarks: "id, trackId",
  settings: "id",
});
export async function loadSettings(): Promise<Settings> {
  return { ...defaults, ...(await db.settings.get("main"))?.value };
}
let settingsWrites = Promise.resolve();
export function saveSettings(patch: Partial<Settings>) {
  const write = settingsWrites.then(() =>
    db.transaction("rw", db.settings, async () => {
      const value = { ...(await loadSettings()), ...patch };
      await db.settings.put({ id: "main", value });
    }),
  );
  settingsWrites = write.catch(() => {});
  return write;
}
export async function deleteTracks(ids: string[]) {
  await db.transaction(
    "rw",
    [db.tracks, db.files, db.bookmarks, db.playlists, db.settings],
    async () => {
      await db.tracks.bulkDelete(ids);
      await db.files.bulkDelete(ids);
      await db.bookmarks.where("trackId").anyOf(ids).delete();
      for (const p of await db.playlists.toArray())
        await db.playlists.update(p.id, {
          trackIds: p.trackIds.filter((id) => !ids.includes(id)),
        });
      const settings = await loadSettings();
      await db.settings.put({
        id: "main",
        value: {
          ...settings,
          queue: settings.queue.filter((id) => !ids.includes(id)),
          currentId: ids.includes(settings.currentId ?? "")
            ? null
            : settings.currentId,
        },
      });
    },
  );
}
export async function createPlaylist(name: string, trackIds: string[] = []) {
  const p: Playlist = {
    id: crypto.randomUUID(),
    name: name.trim(),
    trackIds: [...new Set(trackIds)],
    createdAt: Date.now(),
  };
  if (!p.name) throw new Error("Please enter a playlist name.");
  await db.playlists.add(p);
  return p;
}
export async function addBookmark(trackId: string, time: number, note = "") {
  if (!(await db.tracks.get(trackId)))
    throw new Error("This track is no longer in your library.");
  const bookmark: Bookmark = {
    id: crypto.randomUUID(),
    trackId,
    time: Math.max(0, time),
    note: note.trim(),
    createdAt: Date.now(),
  };
  await db.bookmarks.add(bookmark);
  return bookmark;
}
