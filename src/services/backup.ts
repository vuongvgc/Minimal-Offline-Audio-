import { db, loadSettings } from "./db";
import {
  defaults,
  type Settings,
  type Track,
  type Playlist,
  type Bookmark,
} from "../types";
const MAGIC = "SPLAYER1";
const HEADER_LIMIT = 8 * 1024 * 1024;
interface Backup {
  format: "simple-player";
  version: 1;
  createdAt: number;
  kind: "metadata" | "full";
  tracks: Track[];
  playlists: Playlist[];
  bookmarks: Bookmark[];
  settings: Settings;
  files: { id: string; offset: number; size: number }[];
}
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const str = (v: unknown) => typeof v === "string" && v.length <= 10000;
const id = (v: unknown) =>
  typeof v === "string" && v.length > 0 && v.length < 256;
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
function uniqueIds(rows: { id: string }[]) {
  return new Set(rows.map((row) => row.id)).size === rows.length;
}
export function validateBackup(value: unknown): asserts value is Backup {
  const invalid = () => {
    throw new Error("Invalid or unsupported backup. Nothing was changed.");
  };
  if (
    !object(value) ||
    value.format !== "simple-player" ||
    value.version !== 1 ||
    !["metadata", "full"].includes(value.kind as string) ||
    !num(value.createdAt)
  )
    return invalid();
  for (const field of ["tracks", "playlists", "bookmarks", "files"])
    if (!Array.isArray(value[field]) || value[field].length > 100000)
      return invalid();
  const b = value as unknown as Backup;
  if (
    !b.tracks.every(
      (t) =>
        object(t) &&
        id(t.id) &&
        str(t.title) &&
        !!t.title.trim() &&
        str(t.filename) &&
        str(t.mime) &&
        str(t.fingerprint) &&
        !!t.fingerprint &&
        ["size", "addedAt", "duration", "position", "lastPlayed"].every((k) =>
          num(t[k as keyof Track]),
        ) &&
        typeof t.completed === "boolean",
    )
  )
    return invalid();
  if (
    !uniqueIds(b.tracks) ||
    new Set(b.tracks.map((t) => t.fingerprint)).size !== b.tracks.length
  )
    return invalid();
  const tracks = new Set(b.tracks.map((t) => t.id));
  if (
    !b.playlists.every(
      (p) =>
        object(p) &&
        id(p.id) &&
        str(p.name) &&
        !!p.name.trim() &&
        num(p.createdAt) &&
        Array.isArray(p.trackIds) &&
        p.trackIds.every((t) => tracks.has(t)) &&
        new Set(p.trackIds).size === p.trackIds.length,
    ) ||
    !uniqueIds(b.playlists)
  )
    return invalid();
  if (
    !b.bookmarks.every(
      (m) =>
        object(m) &&
        id(m.id) &&
        tracks.has(m.trackId) &&
        num(m.time) &&
        str(m.note) &&
        num(m.createdAt),
    ) ||
    !uniqueIds(b.bookmarks)
  )
    return invalid();
  const s = b.settings;
  if (
    !object(s) ||
    !["auto", "light", "dark"].includes(s.theme) ||
    ![5, 10, 15, 30].includes(s.skip) ||
    !num(s.speed) ||
    s.speed < 0.5 ||
    s.speed > 3 ||
    !["off", "one", "all"].includes(s.repeat) ||
    !["smartResume", "autoNext", "shuffle"].every(
      (k) => typeof s[k as keyof Settings] === "boolean",
    ) ||
    !Array.isArray(s.queue) ||
    !s.queue.every((t) => tracks.has(t)) ||
    new Set(s.queue).size !== s.queue.length ||
    !(s.currentId === null || tracks.has(s.currentId))
  )
    return invalid();
  let offset = 0;
  if (
    !b.files.every((f) => {
      if (
        !object(f) ||
        !tracks.has(f.id) ||
        !Number.isSafeInteger(f.size) ||
        f.size <= 0 ||
        f.offset !== offset ||
        b.tracks.find((t) => t.id === f.id)?.size !== f.size
      )
        return false;
      offset += f.size;
      return Number.isSafeInteger(offset);
    }) ||
    !uniqueIds(b.files)
  )
    return invalid();
  if (b.kind === "metadata" && b.files.length) return invalid();
}
export async function exportBackup(full: boolean): Promise<Blob> {
  // Only metadata is serialized. Blob composition avoids JS copies of audio payloads.
  const tracks = await db.tracks.toArray();
  const payloads: Blob[] = [];
  const files: Backup["files"] = [];
  let offset = 0;
  if (full)
    for (const track of tracks) {
      const file = await db.files.get(track.id);
      if (!file) continue;
      files.push({ id: track.id, offset, size: file.blob.size });
      payloads.push(file.blob);
      offset += file.blob.size;
    }
  const backup: Backup = {
    format: "simple-player",
    version: 1,
    createdAt: Date.now(),
    kind: full ? "full" : "metadata",
    tracks,
    playlists: await db.playlists.toArray(),
    bookmarks: await db.bookmarks.toArray(),
    settings: await loadSettings(),
    files,
  };
  // A deleted track may have left transient in-memory state; database settings are authoritative.
  const valid = new Set(tracks.map((t) => t.id));
  backup.settings.queue = backup.settings.queue.filter((id) => valid.has(id));
  if (backup.settings.currentId && !valid.has(backup.settings.currentId))
    backup.settings.currentId = null;
  validateBackup(backup);
  const header = new TextEncoder().encode(JSON.stringify(backup));
  if (header.length > HEADER_LIMIT)
    throw new Error("Library metadata is too large for this backup format.");
  const prefix = new Uint8Array(12);
  prefix.set(new TextEncoder().encode(MAGIC));
  new DataView(prefix.buffer).setUint32(8, header.length);
  return new Blob([prefix, header, ...payloads], {
    type: "application/octet-stream",
  });
}
export async function restoreBackup(file: File) {
  if (file.size < 12) throw new Error("Invalid backup. Nothing was changed.");
  const prefix = await file.slice(0, 12).arrayBuffer();
  const magic = new TextDecoder().decode(prefix.slice(0, 8));
  const length = new DataView(prefix).getUint32(8);
  if (magic !== MAGIC || length > HEADER_LIMIT || length + 12 > file.size)
    throw new Error("Invalid backup. Nothing was changed.");
  let raw: unknown;
  try {
    raw = JSON.parse(await file.slice(12, 12 + length).text());
  } catch {
    throw new Error("Invalid backup metadata. Nothing was changed.");
  }
  validateBackup(raw);
  const backup = raw;
  const start = 12 + length;
  if (start + backup.files.reduce((sum, f) => sum + f.size, 0) !== file.size)
    throw new Error("Backup is incomplete. Nothing was changed.");
  const mapping = new Map<string, string>();
  await db.transaction(
    "rw",
    [db.tracks, db.files, db.playlists, db.bookmarks, db.settings],
    async () => {
      for (const t of backup.tracks) {
        const match = await db.tracks
          .where("fingerprint")
          .equals(t.fingerprint)
          .first();
        const targetId = match?.id ?? crypto.randomUUID();
        mapping.set(t.id, targetId);
        // Existing records win when merging duplicates; missing payloads can be restored.
        if (!match) await db.tracks.add({ ...t, id: targetId });
        const entry = backup.files.find((f) => f.id === t.id);
        if (entry && !(await db.files.get(targetId)))
          await db.files.put({
            id: targetId,
            blob: file.slice(
              start + entry.offset,
              start + entry.offset + entry.size,
              t.mime,
            ),
          });
      }
      const playlistSignatures = new Set(
        (await db.playlists.toArray()).map((p) =>
          JSON.stringify([p.name, p.trackIds]),
        ),
      );
      for (const p of backup.playlists) {
        const trackIds = p.trackIds.map((id) => mapping.get(id)!);
        const signature = JSON.stringify([p.name, trackIds]);
        if (playlistSignatures.has(signature)) continue;
        playlistSignatures.add(signature);
        const same = await db.playlists.get(p.id);
        await db.playlists.add({
          ...p,
          id: same ? crypto.randomUUID() : p.id,
          trackIds,
        });
      }
      for (const m of backup.bookmarks) {
        const trackId = mapping.get(m.trackId)!;
        const duplicate = (
          await db.bookmarks.where("trackId").equals(trackId).toArray()
        ).some((b) => b.time === m.time && b.note === m.note);
        if (!duplicate)
          await db.bookmarks.add({ ...m, id: crypto.randomUUID(), trackId });
      }
      // Restore preferences only into an empty library. Never overwrite a live queue on merge.
      if (
        (await db.tracks.count()) === backup.tracks.length &&
        !(await db.settings.get("main"))
      ) {
        await db.settings.put({
          id: "main",
          value: {
            ...defaults,
            ...backup.settings,
            queue: backup.settings.queue.map((id) => mapping.get(id)!),
            currentId: backup.settings.currentId
              ? mapping.get(backup.settings.currentId)!
              : null,
          },
        });
      }
    },
  );
  return backup.tracks.length;
}
export function downloadBackup(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `simple-player-${new Date().toISOString().slice(0, 10)}.simpleplayer`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
