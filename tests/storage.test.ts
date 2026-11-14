import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  db,
  createPlaylist,
  addBookmark,
  deleteTracks,
  loadSettings,
  saveSettings,
} from "../src/services/db";
import { defaults, type Track } from "../src/types";
import {
  exportBackup,
  restoreBackup,
  validateBackup,
} from "../src/services/backup";
const track = (id = "a"): Track => ({
  id,
  title: `Audio ${id}`,
  filename: `${id}.mp3`,
  mime: "audio/mpeg",
  size: 4,
  fingerprint: `${id}:4:1`,
  addedAt: 1,
  duration: 100,
  position: 25,
  completed: false,
  lastPlayed: 1,
});
beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});
describe("library integrity", () => {
  it("persists progress and settings without resetting other preferences", async () => {
    await db.tracks.add(track());
    await db.tracks.update("a", { position: 42 });
    await saveSettings({ speed: 1.5 });
    await Promise.all([
      saveSettings({ theme: "dark" }),
      saveSettings({ autoNext: false }),
    ]);
    expect((await db.tracks.get("a"))?.position).toBe(42);
    expect(await loadSettings()).toMatchObject({
      speed: 1.5,
      theme: "dark",
      autoNext: false,
      skip: 15,
    });
  });
  it("creates playlists with unique references and edits bookmarks", async () => {
    await db.tracks.add(track());
    const p = await createPlaylist(" Study ", ["a", "a"]);
    expect(p.trackIds).toEqual(["a"]);
    expect(p.name).toBe("Study");
    const b = await addBookmark("a", 15, " First idea ");
    await db.bookmarks.update(b.id, { note: "Updated" });
    expect((await db.bookmarks.get(b.id))?.note).toBe("Updated");
    await db.bookmarks.delete(b.id);
    expect(await db.bookmarks.count()).toBe(0);
  });
  it("deleting a track cleans file, bookmarks, playlist and queue", async () => {
    await db.tracks.add(track());
    await db.files.add({ id: "a", blob: new Blob(["abcd"]) });
    await createPlaylist("Study", ["a"]);
    await addBookmark("a", 12);
    await saveSettings({ currentId: "a", queue: ["a"] });
    await deleteTracks(["a"]);
    expect(await db.tracks.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(await db.bookmarks.count()).toBe(0);
    expect((await db.playlists.toArray())[0].trackIds).toEqual([]);
    expect(await loadSettings()).toMatchObject({ currentId: null, queue: [] });
  });
});
describe("backup safety", () => {
  it("rejects bad versions, dangling references and invalid settings", () => {
    const b = {
      format: "simple-player",
      version: 1,
      createdAt: 1,
      kind: "metadata",
      tracks: [track()],
      playlists: [],
      bookmarks: [],
      settings: { ...defaults },
      files: [],
    };
    expect(() => validateBackup(b)).not.toThrow();
    for (const patch of [
      { version: 2 },
      { tracks: [{ ...track(), position: -1 }] },
      {
        playlists: [
          { id: "p", name: "test", createdAt: 1, trackIds: ["missing"] },
        ],
      },
      { settings: { ...defaults, speed: 30 } },
    ])
      expect(() => validateBackup({ ...b, ...patch })).toThrow();
  });
  it("full backup round trips binary payload and deduplicates restores", async () => {
    await db.tracks.add(track());
    await db.files.add({
      id: "a",
      blob: new Blob(["abcd"], { type: "audio/mpeg" }),
    });
    await createPlaylist("Study", ["a"]);
    await addBookmark("a", 15, "idea");
    const blob = await exportBackup(true);
    const backup = new File([blob], "backup.simpleplayer");
    await Promise.all(db.tables.map((t) => t.clear()));
    await restoreBackup(backup);
    const t = (await db.tracks.toArray())[0];
    expect(t.position).toBe(25);
    expect(await (await db.files.get(t.id))!.blob.text()).toBe("abcd");
    expect((await db.playlists.toArray())[0].trackIds).toEqual([t.id]);
    await restoreBackup(backup);
    expect(await db.tracks.count()).toBe(1);
    expect(await db.playlists.count()).toBe(1);
    expect(await db.bookmarks.count()).toBe(1);
  });
  it("metadata backup excludes audio and leaves reconnectable tracks", async () => {
    await db.tracks.add(track());
    await db.files.add({ id: "a", blob: new Blob(["abcd"]) });
    const b = await exportBackup(false);
    await Promise.all(db.tables.map((t) => t.clear()));
    await restoreBackup(new File([b], "metadata.simpleplayer"));
    expect(await db.tracks.count()).toBe(1);
    expect(await db.files.count()).toBe(0);
  });
  it("truncated backup does not change current data", async () => {
    await db.tracks.add(track());
    await db.files.add({ id: "a", blob: new Blob(["abcd"]) });
    const b = await exportBackup(true);
    await expect(
      restoreBackup(new File([b.slice(0, b.size - 1)], "broken.simpleplayer")),
    ).rejects.toThrow();
    expect(await db.tracks.count()).toBe(1);
    expect(await (await db.files.get("a"))!.blob.text()).toBe("abcd");
  });
  it("rolls back all inserted rows when an audio write fails during restore", async () => {
    await db.tracks.add(track());
    await db.files.add({ id: "a", blob: new Blob(["abcd"]) });
    const backup = await exportBackup(true);
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.tracks.add(track("existing"));
    const failure = vi
      .spyOn(db.files, "put")
      .mockRejectedValueOnce(new Error("QuotaExceededError"));
    await expect(
      restoreBackup(new File([backup], "full.simpleplayer")),
    ).rejects.toThrow();
    failure.mockRestore();
    expect((await db.tracks.toArray()).map((t) => t.id)).toEqual(["existing"]);
    expect(await db.files.count()).toBe(0);
  });
});
