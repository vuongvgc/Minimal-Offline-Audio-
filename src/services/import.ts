import { db } from "./db";
import { player } from "./player";
import { message } from "../utils";
import type { Track } from "../types";
const mimeByExtension: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
};
export const fingerprint = (file: File) =>
  `${file.name}:${file.size}:${file.lastModified}`;
export async function importAudio(
  files: File[],
  onProgress: (done: number, total: number) => void,
) {
  let imported = 0;
  let duplicates = 0;
  const errors: string[] = [];
  const probe = player.audio;
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    try {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      const mime = mimeByExtension[extension];
      if (!file.size || !mime || !probe.canPlayType(mime))
        throw new Error("This audio format is not supported by this browser.");
      const key = fingerprint(file);
      const existing = await db.tracks.where("fingerprint").equals(key).first();
      if (existing && (await db.files.get(existing.id))) {
        duplicates++;
        continue;
      }
      const track: Track = existing ?? {
        id: crypto.randomUUID(),
        title: file.name.replace(/\.[^.]+$/, ""),
        filename: file.name,
        mime,
        size: file.size,
        fingerprint: key,
        addedAt: Date.now(),
        duration: 0,
        position: 0,
        completed: false,
        lastPlayed: 0,
      };
      // Store the File directly; do not read or decode the entire audio into memory.
      await db.transaction("rw", db.tracks, db.files, async () => {
        await db.tracks.put(track);
        await db.files.put({
          id: track.id,
          blob: file.slice(0, file.size, mime),
        });
      });
      imported++;
    } catch (e) {
      errors.push(`${file.name}: ${message(e)}`);
    } finally {
      onProgress(index + 1, files.length);
    }
  }
  return { imported, duplicates, errors };
}
