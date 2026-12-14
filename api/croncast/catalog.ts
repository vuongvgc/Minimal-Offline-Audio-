import { timingSafeEqual } from "node:crypto";

// Vercel Serverless Function: GET /api/croncast/catalog
// Exchanges GDRIVE_REFRESH_TOKEN for a short-lived drive.file access token
// and returns catalog.json from Google Drive so the PWA can download MP3s directly.

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const FAILED_ATTEMPT_DELAY_MS = 600;

interface FailureRecord {
  count: number;
  resetAt: number;
}

const failedByIp = new Map<string, FailureRecord>();

function getClientIp(headers: Record<string, string | string[] | undefined>): string {
  const fwd = headers["x-forwarded-for"] ?? headers["x-real-ip"];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (!raw) return "unknown";
  return raw.split(",")[0].trim() || "unknown";
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function checkLockout(ip: string, now: number): number {
  const rec = failedByIp.get(ip);
  if (!rec) return 0;
  if (now >= rec.resetAt) {
    failedByIp.delete(ip);
    return 0;
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    return Math.ceil((rec.resetAt - now) / 1000);
  }
  return 0;
}

function recordFailure(ip: string, now: number): void {
  if (failedByIp.size > 1000) {
    for (const [k, v] of failedByIp) {
      if (now >= v.resetAt) failedByIp.delete(k);
    }
  }
  const rec = failedByIp.get(ip);
  if (!rec || now >= rec.resetAt) {
    failedByIp.set(ip, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    rec.count += 1;
    rec.resetAt = now + LOCKOUT_WINDOW_MS;
  }
}

interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface Res {
  status: (code: number) => Res;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

async function getAccessToken(): Promise<string> {
  const clientId = process.env.GDRIVE_CLIENT_ID;
  const clientSecret = process.env.GDRIVE_CLIENT_SECRET;
  const refreshToken = process.env.GDRIVE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, or GDRIVE_REFRESH_TOKEN in Vercel env.",
    );
  }

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Google OAuth token refresh failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Google OAuth response did not include access_token.");
  }
  return data.access_token;
}

async function findCatalogFileId(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent("name = 'catalog.json' and trashed = false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime)`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error(`Drive search failed (${resp.status}): ${await resp.text()}`);
  }
  const data = (await resp.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

async function listRecentMp3Fallback(accessToken: string) {
  const q = encodeURIComponent("mimeType = 'audio/mpeg' and trashed = false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime%20desc&pageSize=15&fields=files(id,name,size,createdTime)`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    files?: Array<{ id: string; name: string; size?: string; createdTime?: string }>;
  };
  return (data.files ?? []).map((f, idx) => ({
    id: `drive-${f.id}`,
    date: (f.createdTime ?? "").slice(0, 10),
    episode_num: (idx % 3) + 1,
    title: f.name.replace(/\.mp3$/i, ""),
    mp3_file_id: f.id,
    mp3_filename: f.name,
    duration_seconds: 0,
    file_size_mb: f.size ? Math.round((Number(f.size) / (1024 * 1024)) * 100) / 100 : 0,
  }));
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const requiredKey = process.env.SYNC_KEY?.trim();
  if (!requiredKey) {
    return res
      .status(503)
      .json({ error: "SYNC_KEY is not configured on the server." });
  }

  const clientIp = getClientIp(req.headers);
  const now = Date.now();
  const retryAfterSec = checkLockout(clientIp, now);
  if (retryAfterSec > 0) {
    res.setHeader("Retry-After", String(retryAfterSec));
    return res.status(429).json({
      error: `Too many failed attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minutes.`,
    });
  }

  const provided = Array.isArray(req.headers["x-sync-key"])
    ? req.headers["x-sync-key"][0]
    : req.headers["x-sync-key"];
  if (!provided || !safeEqual(provided, requiredKey)) {
    recordFailure(clientIp, now);
    await new Promise((r) => setTimeout(r, FAILED_ATTEMPT_DELAY_MS));
    return res.status(401).json({ error: "Invalid or missing sync key" });
  }
  failedByIp.delete(clientIp);

  try {
    const accessToken = await getAccessToken();
    const catalogId = await findCatalogFileId(accessToken);

    let catalog: { updated_at?: string; episodes: unknown[] };
    if (catalogId) {
      const dl = await fetch(
        `https://www.googleapis.com/drive/v3/files/${catalogId}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!dl.ok) {
        throw new Error(`Failed to download catalog.json (${dl.status})`);
      }
      catalog = (await dl.json()) as { updated_at?: string; episodes: unknown[] };
    } else {
      catalog = {
        updated_at: new Date().toISOString(),
        episodes: await listRecentMp3Fallback(accessToken),
      };
    }

    return res.status(200).json({
      access_token: accessToken,
      catalog,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ error: msg });
  }
}
