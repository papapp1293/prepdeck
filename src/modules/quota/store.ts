/**
 * Shared counter store for quota enforcement. Two implementations:
 *
 * - Upstash Redis (via its REST API) — durable across serverless cold starts,
 *   selected automatically when UPSTASH_REDIS_REST_URL/TOKEN are set. Required
 *   for the global spend cap to be reliable on a real deployment.
 * - In-memory — a per-process Map, used for local dev and tests. Resets on
 *   restart, so it cannot enforce a durable cap; the route warns when this is
 *   the active store while a server key is in use.
 */

export interface QuotaStore {
  readonly durable: boolean;
  /** Increment an integer counter, setting a TTL on first creation. Returns the new value. */
  incrCount(key: string, ttlSeconds: number): Promise<number>;
  getCount(key: string): Promise<number>;
  /** Increment a float accumulator, setting a TTL on first creation. Returns the new value. */
  incrFloat(key: string, amount: number, ttlSeconds: number): Promise<number>;
  getFloat(key: string): Promise<number>;
}

// ---------- in-memory ----------

interface Entry {
  value: number;
  expiresAt: number;
}

export class MemoryQuotaStore implements QuotaStore {
  readonly durable = false;
  private readonly map = new Map<string, Entry>();

  private read(key: string): number {
    const entry = this.map.get(key);
    if (!entry) return 0;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return 0;
    }
    return entry.value;
  }

  private write(key: string, value: number, ttlSeconds: number): void {
    const existing = this.map.get(key);
    const expiresAt =
      existing && Date.now() <= existing.expiresAt
        ? existing.expiresAt
        : Date.now() + ttlSeconds * 1000;
    this.map.set(key, { value, expiresAt });
  }

  async incrCount(key: string, ttlSeconds: number): Promise<number> {
    const next = this.read(key) + 1;
    this.write(key, next, ttlSeconds);
    return next;
  }

  async getCount(key: string): Promise<number> {
    return this.read(key);
  }

  async incrFloat(key: string, amount: number, ttlSeconds: number): Promise<number> {
    const next = this.read(key) + amount;
    this.write(key, next, ttlSeconds);
    return next;
  }

  async getFloat(key: string): Promise<number> {
    return this.read(key);
  }
}

// ---------- Upstash Redis (REST) ----------

class UpstashQuotaStore implements QuotaStore {
  readonly durable = true;
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async pipeline(commands: (string | number)[][]): Promise<unknown[]> {
    const res = await fetch(`${this.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(commands),
    });
    if (!res.ok) {
      throw new Error(`Upstash error ${res.status}`);
    }
    const data = (await res.json()) as { result?: unknown; error?: string }[];
    return data.map((entry) => {
      if (entry.error) throw new Error(`Upstash command error: ${entry.error}`);
      return entry.result;
    });
  }

  async incrCount(key: string, ttlSeconds: number): Promise<number> {
    // EXPIRE ... NX only sets a TTL when none exists, so the window is anchored
    // to the first request in it rather than sliding on every increment.
    const [value] = await this.pipeline([
      ["INCR", key],
      ["EXPIRE", key, ttlSeconds, "NX"],
    ]);
    return Number(value);
  }

  async getCount(key: string): Promise<number> {
    const [value] = await this.pipeline([["GET", key]]);
    return value == null ? 0 : Number(value);
  }

  async incrFloat(key: string, amount: number, ttlSeconds: number): Promise<number> {
    const [value] = await this.pipeline([
      ["INCRBYFLOAT", key, amount],
      ["EXPIRE", key, ttlSeconds, "NX"],
    ]);
    return Number(value);
  }

  async getFloat(key: string): Promise<number> {
    const [value] = await this.pipeline([["GET", key]]);
    return value == null ? 0 : Number(value);
  }
}

let cached: QuotaStore | null = null;

export function getQuotaStore(): QuotaStore {
  if (cached) return cached;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  cached =
    url && token ? new UpstashQuotaStore(url, token) : new MemoryQuotaStore();
  return cached;
}
