export interface CacheEntry<T> {
  value: T;
  cachedAt: number;
  expiresAt: number;
}

export interface StabilityLayerOptions {
  maxEntries?: number;
  ttlMs?: number;
  debounceMs?: number;
  rateWindowMs?: number;
  maxRequestsPerWindow?: number;
  nowFn?: () => number;
}

export type ExecutionOutcome<T> =
  | {
      ok: true;
      value: T;
      source: 'cache' | 'coalesced' | 'fresh';
    }
  | {
      ok: false;
      status: 429;
      reason: 'debounced' | 'rate_limited';
      retryAfterMs: number;
      message: string;
    };

/**
 * In-memory stability layer for APTUM Fit Scan APIs.
 * - Bounded LRU cache keyed strictly by one-way SHA-256 payload digest (never stores raw photos).
 * - In-flight request coalescing deduplicates identical concurrent bursts into a single upstream API call.
 * - Per-client debounce + sliding-window burst limiter smooths traffic spikes and protects API quota.
 */
export class FitScanStabilityLayer<T> {
  private readonly cache = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private readonly clientLastRequestAt = new Map<string, number>();
  private readonly clientWindowHits = new Map<string, number[]>();

  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly debounceMs: number;
  private readonly rateWindowMs: number;
  private readonly maxRequestsPerWindow: number;
  private readonly nowFn: () => number;

  private hits = 0;
  private coalescedHits = 0;
  private misses = 0;
  private debouncedCount = 0;

  constructor(options: StabilityLayerOptions = {}) {
    this.maxEntries = options.maxEntries ?? 128;
    this.ttlMs = options.ttlMs ?? 20 * 60 * 1000;
    this.debounceMs = options.debounceMs ?? 1_200;
    this.rateWindowMs = options.rateWindowMs ?? 60 * 1000;
    this.maxRequestsPerWindow = options.maxRequestsPerWindow ?? 12;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
    if (this.clientWindowHits.size > 500) {
      for (const [clientKey, timestamps] of this.clientWindowHits.entries()) {
        const recent = timestamps.filter((t) => now - t < this.rateWindowMs);
        if (recent.length === 0) {
          this.clientWindowHits.delete(clientKey);
          this.clientLastRequestAt.delete(clientKey);
        } else {
          this.clientWindowHits.set(clientKey, recent);
        }
      }
    }
  }

  getCached(digest: string): T | null {
    const now = this.nowFn();
    const entry = this.cache.get(digest);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.cache.delete(digest);
      return null;
    }
    // Refresh LRU order
    this.cache.delete(digest);
    this.cache.set(digest, entry);
    return entry.value;
  }

  setCached(digest: string, value: T): void {
    const now = this.nowFn();
    this.pruneExpired(now);
    if (this.cache.has(digest)) {
      this.cache.delete(digest);
    } else if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(digest, {
      value,
      cachedAt: now,
      expiresAt: now + this.ttlMs,
    });
  }

  async execute(
    digest: string,
    clientKey: string,
    producer: () => Promise<T>
  ): Promise<ExecutionOutcome<T>> {
    const now = this.nowFn();

    // 1. Instant LRU cache hit (zero upstream API quota used, bypasses debounce)
    const cached = this.getCached(digest);
    if (cached !== null) {
      this.hits += 1;
      return { ok: true, value: cached, source: 'cache' };
    }

    // 2. Coalesce identical concurrent in-flight requests during traffic spikes
    const existingPromise = this.inFlight.get(digest);
    if (existingPromise) {
      this.coalescedHits += 1;
      const value = await existingPromise;
      return { ok: true, value, source: 'coalesced' };
    }

    // 3. Per-client debounce window for distinct uncached requests
    const lastAt = this.clientLastRequestAt.get(clientKey);
    if (lastAt !== undefined && now - lastAt < this.debounceMs) {
      this.debouncedCount += 1;
      const retryAfterMs = Math.max(200, this.debounceMs - (now - lastAt));
      return {
        ok: false,
        status: 429,
        reason: 'debounced',
        retryAfterMs,
        message: 'Scan request debounced—please pause a moment before starting another scan.',
      };
    }

    // 4. Sliding-window burst protection per client
    const recentHits = (this.clientWindowHits.get(clientKey) ?? []).filter(
      (t) => now - t < this.rateWindowMs
    );
    if (recentHits.length >= this.maxRequestsPerWindow) {
      const oldest = recentHits[0] ?? now;
      const retryAfterMs = Math.max(1_000, this.rateWindowMs - (now - oldest));
      return {
        ok: false,
        status: 429,
        reason: 'rate_limited',
        retryAfterMs,
        message: 'High scan activity detected. Please wait a few seconds and try again.',
      };
    }

    recentHits.push(now);
    this.clientWindowHits.set(clientKey, recentHits);
    this.clientLastRequestAt.set(clientKey, now);
    this.misses += 1;

    const promise = producer()
      .then((value) => {
        this.setCached(digest, value);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(digest);
      });

    this.inFlight.set(digest, promise);
    const value = await promise;
    return { ok: true, value, source: 'fresh' };
  }

  getStats() {
    return {
      size: this.cache.size,
      inFlight: this.inFlight.size,
      hits: this.hits,
      coalescedHits: this.coalescedHits,
      misses: this.misses,
      debouncedCount: this.debouncedCount,
    };
  }
}
