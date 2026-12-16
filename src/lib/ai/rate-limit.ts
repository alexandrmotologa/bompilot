import { hashClientIp } from "@/lib/utils/security";

interface RateEntry {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateEntry>();

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  retryAfterSeconds: number;
  source: "supabase" | "memory";
}

const BURST_LIMIT = 5;
const BURST_WINDOW_SEC = 120; // 5 per 2 minutes
const DAILY_IP_LIMIT = 25;
const DAILY_GLOBAL_LIMIT = 120;
const DAY_SEC = 86400;

function checkMemoryBucket(
  bucketKey: string,
  limit: number,
  windowSec: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const existing = memoryStore.get(bucketKey);

  if (!existing || existing.resetAt <= now) {
    memoryStore.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: windowSec };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  memoryStore.set(bucketKey, existing);

  if (memoryStore.size > 3000) {
    for (const [k, v] of memoryStore.entries()) {
      if (v.resetAt <= now) memoryStore.delete(k);
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

async function incrementSupabaseBucket(
  bucketKey: string,
  windowSec: number
): Promise<number | null> {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const secret = process.env.BOMPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !secret) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(nowSec / windowSec) * windowSec;
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    "x-bompilot-server-secret": secret,
  };

  try {
    const getRes = await fetch(
      `${url}/rest/v1/bompilot_rate_limits?bucket_key=eq.${encodeURIComponent(bucketKey)}&window_start=eq.${windowStart}&limit=1`,
      { headers, cache: "no-store" }
    );
    if (!getRes.ok) return null;
    const rows = (await getRes.json()) as Array<{ count: number }>;
    const nextCount = (rows[0]?.count ?? 0) + 1;

    const upsertRes = await fetch(`${url}/rest/v1/bompilot_rate_limits`, {
      method: "POST",
      headers: {
        ...headers,
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({
        bucket_key: bucketKey,
        window_start: windowStart,
        count: nextCount,
      }),
    });
    if (!upsertRes.ok) return null;
    return nextCount;
  } catch {
    return null;
  }
}

/**
 * Enforces 5 AI extractions / 2 min, 25 / day per hashed IP, and 120 / day global.
 * Uses Supabase bompilot_rate_limits when configured, with automatic in-memory fallback.
 */
export async function checkAiExtractionRateLimit(
  rawIp: string
): Promise<RateLimitCheckResult> {
  const ipHash = hashClientIp(rawIp);
  const burstKey = `burst:${ipHash}`;
  const dailyIpKey = `daily:${ipHash}`;
  const dailyGlobalKey = "global:daily";

  const [sbBurst, sbDailyIp, sbGlobal] = await Promise.all([
    incrementSupabaseBucket(burstKey, BURST_WINDOW_SEC),
    incrementSupabaseBucket(dailyIpKey, DAY_SEC),
    incrementSupabaseBucket(dailyGlobalKey, DAY_SEC),
  ]);

  if (sbBurst !== null && sbDailyIp !== null && sbGlobal !== null) {
    if (sbBurst > BURST_LIMIT) {
      return {
        allowed: false,
        reason: "Burst limit reached (5 AI quote extractions per 2 minutes). Using deterministic parser.",
        retryAfterSeconds: BURST_WINDOW_SEC,
        source: "supabase",
      };
    }
    if (sbDailyIp > DAILY_IP_LIMIT) {
      return {
        allowed: false,
        reason: "Daily per-IP AI quota reached (25/day). Using deterministic parser.",
        retryAfterSeconds: 3600,
        source: "supabase",
      };
    }
    if (sbGlobal > DAILY_GLOBAL_LIMIT) {
      return {
        allowed: false,
        reason: "Global daily AI quota reached (120/day). Using deterministic parser.",
        retryAfterSeconds: 3600,
        source: "supabase",
      };
    }
    return { allowed: true, retryAfterSeconds: 0, source: "supabase" };
  }

  const memBurst = checkMemoryBucket(burstKey, BURST_LIMIT, BURST_WINDOW_SEC);
  if (!memBurst.allowed) {
    return {
      allowed: false,
      reason: "Burst limit reached (5 AI quote extractions per 2 minutes). Using deterministic parser.",
      retryAfterSeconds: memBurst.retryAfterSeconds,
      source: "memory",
    };
  }
  const memDaily = checkMemoryBucket(dailyIpKey, DAILY_IP_LIMIT, DAY_SEC);
  if (!memDaily.allowed) {
    return {
      allowed: false,
      reason: "Daily per-IP AI quota reached (25/day). Using deterministic parser.",
      retryAfterSeconds: memDaily.retryAfterSeconds,
      source: "memory",
    };
  }
  const memGlobal = checkMemoryBucket(dailyGlobalKey, DAILY_GLOBAL_LIMIT, DAY_SEC);
  if (!memGlobal.allowed) {
    return {
      allowed: false,
      reason: "Global daily AI quota reached (120/day). Using deterministic parser.",
      retryAfterSeconds: memGlobal.retryAfterSeconds,
      source: "memory",
    };
  }

  return { allowed: true, retryAfterSeconds: 0, source: "memory" };
}
