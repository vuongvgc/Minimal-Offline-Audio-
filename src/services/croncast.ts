import { db } from "./db";
import type { Playlist, Track } from "../types";

export interface CronCastEpisode {
  id: string;
  date: string;
  day_vn?: string;
  episode_num: number;
  title: string;
  raw_title?: string;
  summary_bullets?: string[];
  duration_seconds?: number;
  file_size_mb?: number;
  mp3_file_id: string;
  mp3_filename: string;
}

interface CatalogApiResponse {
  access_token: string;
  catalog: {
    updated_at?: string;
    episodes: CronCastEpisode[];
  };
}

const SYNC_KEY_STORAGE = "croncast_sync_key";
const SYNC_QUOTA_STORAGE = "croncast_sync_quota";
export const MAX_DAILY_SYNCS = 5;

function localDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getDailySyncUsage(): { used: number; limit: number; remaining: number } {
  const today = localDateKey();
  try {
    const raw = localStorage.getItem(SYNC_QUOTA_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; count?: number };
      if (parsed.date === today && typeof parsed.count === "number") {
        const used = Math.max(0, parsed.count);
        return { used, limit: MAX_DAILY_SYNCS, remaining: Math.max(0, MAX_DAILY_SYNCS - used) };
      }
    }
  } catch {
    // ignore malformed localStorage
  }
  return { used: 0, limit: MAX_DAILY_SYNCS, remaining: MAX_DAILY_SYNCS };
}

function recordDailySync(): { used: number; limit: number; remaining: number } {
  const current = getDailySyncUsage();
  const used = current.used + 1;
  localStorage.setItem(
    SYNC_QUOTA_STORAGE,
    JSON.stringify({ date: localDateKey(), count: used }),
  );
  return { used, limit: MAX_DAILY_SYNCS, remaining: Math.max(0, MAX_DAILY_SYNCS - used) };
}

export function getSavedSyncKey(): string {
  return localStorage.getItem(SYNC_KEY_STORAGE) ?? "";
}

export function saveSyncKey(key: string): void {
  if (key.trim()) {
    localStorage.setItem(SYNC_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(SYNC_KEY_STORAGE);
  }
}

export class SyncAuthError extends Error {
  constructor() {
    super("Sync key required");
    this.name = "SyncAuthError";
  }
}

async function ensureDailyPlaylists(episodes: CronCastEpisode[]): Promise<void> {
  const byDate = new Map<string, { dayVn: string; eps: CronCastEpisode[] }>();
  for (const ep of episodes) {
    const date = (ep.date || "").trim();
    if (!date) continue;
    const entry = byDate.get(date) ?? { dayVn: ep.day_vn?.trim() || "", eps: [] };
    if (!entry.dayVn && ep.day_vn?.trim()) entry.dayVn = ep.day_vn.trim();
    entry.eps.push(ep);
    byDate.set(date, entry);
  }

  if (!byDate.size) return;

  const existingPlaylists = await db.playlists.toArray();
  const sortedDates = [...byDate.keys()].sort(); // oldest -> newest

  for (let idx = 0; idx < sortedDates.length; idx++) {
    const date = sortedDates[idx];
    const { dayVn, eps } = byDate.get(date)!;
    // Order Tập 1 -> Tập 2 -> Tập 3 inside the day's playlist
    const orderedEps = [...eps].sort(
      (a, b) => (a.episode_num || 0) - (b.episode_num || 0),
    );

    const trackIds: string[] = [];
    for (const ep of orderedEps) {
      const track = await db.tracks
        .where("fingerprint")
        .equals(`croncast:${ep.id}`)
        .first();
      if (track && !trackIds.includes(track.id)) {
        trackIds.push(track.id);
      }
    }
    if (!trackIds.length) continue;

    const prefix = `Cron-Cast ${date}`;
    const playlistName = dayVn ? `${prefix} (${dayVn})` : prefix;
    const existing = existingPlaylists.find((p) => p.name.startsWith(prefix));

    if (existing) {
      const merged = [...existing.trackIds];
      for (const tid of trackIds) {
        if (!merged.includes(tid)) merged.push(tid);
      }
      if (merged.length !== existing.trackIds.length) {
        await db.playlists.update(existing.id, { trackIds: merged });
      }
    } else {
      const playlist: Playlist = {
        id: crypto.randomUUID(),
        name: playlistName,
        trackIds,
        createdAt: Date.now() + idx,
      };
      await db.playlists.add(playlist);
      existingPlaylists.push(playlist);
    }
  }
}

export async function syncCronCast(
  onProgress: (status: string) => void,
  maxRecentEpisodes = 9,
): Promise<{
  imported: number;
  skipped: number;
  totalRemote: number;
  syncsUsed: number;
  syncsLimit: number;
}> {
  const quota = getDailySyncUsage();
  if (quota.remaining <= 0) {
    throw new Error(
      `Daily sync limit reached (${quota.used}/${quota.limit}). Try again tomorrow.`,
    );
  }

  onProgress("Checking Drive…");

  const headers: Record<string, string> = {};
  const syncKey = getSavedSyncKey();
  if (syncKey) {
    headers["x-sync-key"] = syncKey;
  }

  const resp = await fetch("/api/croncast/catalog", { headers });
  if (resp.status === 401) {
    throw new SyncAuthError();
  }
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Sync failed (${resp.status}): ${body.slice(0, 180)}`);
  }

  const contentType = resp.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      "Cron-Cast API unavailable on this host. Open the Vercel deployment URL to sync.",
    );
  }

  const data = (await resp.json()) as CatalogApiResponse;
  const updatedQuota = recordDailySync();
  const remoteEpisodes = (data.catalog?.episodes ?? []).slice(0, maxRecentEpisodes);
  if (!remoteEpisodes.length) {
    return {
      imported: 0,
      skipped: 0,
      totalRemote: 0,
      syncsUsed: updatedQuota.used,
      syncsLimit: updatedQuota.limit,
    };
  }

  const pending: CronCastEpisode[] = [];
  let skipped = 0;

  for (const ep of remoteEpisodes) {
    const fp = `croncast:${ep.id}`;
    const existing = await db.tracks.where("fingerprint").equals(fp).first();
    if (existing && (await db.files.get(existing.id))) {
      const bullets = ep.summary_bullets?.filter((b) => b.trim()) ?? [];
      if (bullets.length && (!existing.summary || !existing.summary.length)) {
        await db.tracks.update(existing.id, { summary: bullets });
      }
      skipped++;
      continue;
    }
    pending.push(ep);
  }

  if (!pending.length) {
    await ensureDailyPlaylists(remoteEpisodes);
    return {
      imported: 0,
      skipped,
      totalRemote: remoteEpisodes.length,
      syncsUsed: updatedQuota.used,
      syncsLimit: updatedQuota.limit,
    };
  }

  // Download oldest-of-pending first so newest episodes end up at the top of Added sort
  const toDownload = [...pending].reverse();
  let imported = 0;

  for (let i = 0; i < toDownload.length; i++) {
    const ep = toDownload[i];
    onProgress(`Downloading ${i + 1}/${toDownload.length}…`);

    const dlResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ep.mp3_file_id)}?alt=media`,
      {
        headers: {
          Authorization: `Bearer ${data.access_token}`,
        },
      },
    );
    if (!dlResp.ok) {
      throw new Error(`Failed to download ${ep.mp3_filename} (${dlResp.status})`);
    }

    const blob = await dlResp.blob();
    const audioBlob = blob.slice(0, blob.size, "audio/mpeg");
    const fp = `croncast:${ep.id}`;
    const existing = await db.tracks.where("fingerprint").equals(fp).first();

    const bullets = ep.summary_bullets?.filter((b) => b.trim()) ?? [];
    const track: Track = existing
      ? {
          ...existing,
          size: audioBlob.size,
          duration: ep.duration_seconds || existing.duration,
          summary: bullets.length ? bullets : existing.summary,
        }
      : {
          id: crypto.randomUUID(),
          title: ep.title || ep.mp3_filename.replace(/\.mp3$/i, ""),
          filename: ep.mp3_filename,
          mime: "audio/mpeg",
          size: audioBlob.size,
          fingerprint: fp,
          addedAt: Date.now() + i,
          duration: ep.duration_seconds ?? 0,
          position: 0,
          completed: false,
          lastPlayed: 0,
          ...(bullets.length ? { summary: bullets } : {}),
        };

    await db.transaction("rw", db.tracks, db.files, async () => {
      await db.tracks.put(track);
      await db.files.put({ id: track.id, blob: audioBlob });
    });
    imported++;
  }

  await ensureDailyPlaylists(remoteEpisodes);

  return {
    imported,
    skipped,
    totalRemote: remoteEpisodes.length,
    syncsUsed: updatedQuota.used,
    syncsLimit: updatedQuota.limit,
  };
}
