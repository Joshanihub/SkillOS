import Redis from "ioredis";

/**
 * SkillOS Labs Inc Platform — Multi-Backend Redis Abstraction
 *
 * Supports:
 * 1. Standard Redis via IORedis (REDIS_URL or REDIS_HOST/REDIS_PORT/REDIS_PASSWORD)
 * 2. Upstash Redis REST (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
 * 3. Graceful Null/Fallback: Returns null if no Redis service is configured or if unreachable.
 *
 * 3AM Operational Test:
 * If Redis disconnects, timeouts or errors are logged and handled without crashing the server process.
 */

let redisInstance: Redis | null = null;
let redisInitialized = false;

function getIoRedisClient(): Redis | null {
  if (redisInitialized) return redisInstance;
  redisInitialized = true;

  const url = process.env.REDIS_URL;
  if (!url) return null;

  try {
    const client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
      commandTimeout: 1500,
      enableOfflineQueue: false,
      retryStrategy(times) {
        if (times > 3) return null; // Stop retrying quickly to avoid blocking
        return Math.min(times * 100, 1000);
      },
    });

    client.on("error", (err) => {
      // Log once, suppress process termination
      console.warn("[redis-client] Redis connection error (falling back to memory):", err.message);
    });

    redisInstance = client;
    return client;
  } catch (error) {
    console.warn("[redis-client] Failed to create IORedis instance:", error);
    return null;
  }
}

/**
 * Get a value from Redis or Upstash REST
 */
export async function redisGet(key: string): Promise<string | null> {
  // 1. Try IORedis if configured
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        return await ioClient.get(key);
      }
    } catch {
      // Fall through to REST or null
    }
  }

  // 2. Try Upstash REST if configured
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      const res = await fetch(`${upstashUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${upstashToken}` },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const json = await res.json();
        return typeof json.result === "string" ? json.result : null;
      }
    } catch {
      // Fall through
    }
  }

  return null;
}

/**
 * Set a key with optional TTL (in seconds)
 */
export async function redisSet(
  key: string,
  value: string,
  ttlSeconds?: number
): Promise<boolean> {
  let saved = false;

  // 1. Try IORedis
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        if (ttlSeconds && ttlSeconds > 0) {
          await ioClient.set(key, value, "EX", ttlSeconds);
        } else {
          await ioClient.set(key, value);
        }
        saved = true;
      }
    } catch {
      // Fall through
    }
  }

  // 2. Try Upstash REST
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      const endpoint = ttlSeconds && ttlSeconds > 0
        ? `${upstashUrl}/set/${encodeURIComponent(key)}/${encodeURIComponent(value)}?ex=${ttlSeconds}`
        : `${upstashUrl}/set/${encodeURIComponent(key)}/${encodeURIComponent(value)}`;
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${upstashToken}` },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) saved = true;
    } catch {
      // Fall through
    }
  }

  return saved;
}

/**
 * Invalidate key(s)
 */
export async function redisDel(keys: string | string[]): Promise<boolean> {
  const keyList = Array.isArray(keys) ? keys : [keys];
  if (keyList.length === 0) return true;

  let deleted = false;

  // 1. Try IORedis
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        await ioClient.del(...keyList);
        deleted = true;
      }
    } catch {
      // Fall through
    }
  }

  // 2. Try Upstash REST
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      await Promise.all(
        keyList.map((k) =>
          fetch(`${upstashUrl}/del/${encodeURIComponent(k)}`, {
            headers: { Authorization: `Bearer ${upstashToken}` },
            signal: AbortSignal.timeout(1500),
          }).catch(() => null)
        )
      );
      deleted = true;
    } catch {
      // Fall through
    }
  }

  return deleted;
}

/**
 * Atomically set a key only if it does not already exist (SET NX EX).
 * Returns true if the key was newly set (first caller wins).
 * Returns false if the key already existed (duplicate / replay).
 *
 * Used for webhook idempotency guards. Falls back gracefully to `true`
 * (allow through) when no Redis backend is configured so that missing
 * Redis never hard-blocks webhook processing.
 */
export async function redisSetNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  // 1. Try IORedis SET NX EX
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        const result = await ioClient.set(key, value, "EX", ttlSeconds, "NX");
        // ioredis returns "OK" if set, null if key already existed
        return result === "OK";
      }
    } catch {
      // Fall through to Upstash
    }
  }

  // 2. Try Upstash REST (SET key value EX ttl NX)
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      const endpoint = `${upstashUrl}/set/${encodeURIComponent(key)}/${encodeURIComponent(value)}?ex=${ttlSeconds}&nx=true`;
      const res = await fetch(endpoint, {
        method: "GET",
        headers: { Authorization: `Bearer ${upstashToken}` },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        // Upstash returns {"result":"OK"} if set, {"result":null} if key existed
        return json?.result === "OK";
      }
    } catch {
      // Fall through
    }
  }

  // No Redis configured — allow through (fail open for availability)
  // This is the correct trade-off: missing Redis must not block payments.
  return true;
}

/**
 * Atomically increment a counter by specified amount (INCRBY).
 * Returns the new integer value, or null if Redis is not configured / unavailable.
 */
export async function redisIncrBy(key: string, amount: number = 1): Promise<number | null> {
  // 1. Try IORedis
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        return await ioClient.incrby(key, amount);
      }
    } catch {
      // Fall through
    }
  }

  // 2. Try Upstash REST
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      const endpoint = `${upstashUrl}/incrby/${encodeURIComponent(key)}/${amount}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${upstashToken}` },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (typeof json?.result === "number") return json.result;
      }
    } catch {
      // Fall through
    }
  }

  return null;
}

/**
 * Multi-get multiple keys in a single round-trip.
 * Returns array of values (or null for missing / error keys).
 */
export async function redisMGet(keys: string[]): Promise<(string | null)[]> {
  if (keys.length === 0) return [];

  // 1. Try IORedis
  const ioClient = getIoRedisClient();
  if (ioClient) {
    try {
      if (ioClient.status === "wait") {
        await ioClient.connect().catch(() => null);
      }
      if (ioClient.status === "ready") {
        return await ioClient.mget(...keys);
      }
    } catch {
      // Fall through
    }
  }

  // 2. Try Upstash REST (mget)
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    try {
      const res = await fetch(`${upstashUrl}/mget`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(keys),
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (Array.isArray(json?.result)) {
          return json.result.map((v: unknown) => (typeof v === "string" ? v : null));
        }
      }
    } catch {
      // Fall through
    }
  }

  return keys.map(() => null);
}

