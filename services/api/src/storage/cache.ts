import { EventEmitter } from 'node:events';

interface CacheEntry<T> {
  value: T;
  expiresAt: number | null;
}

/**
 * Redis-compatible In-Memory Tier-2 Cache implementing the exact key namespaces
 * and TTL policies defined in the Technical Architecture Specification:
 * - quote:{symbol}        (TTL: None; updated directly on tick ingestion)
 * - consensus:{symbol}    (TTL: 15 minutes)
 * - fundamentals:{symbol} (TTL: 24 hours)
 * - synthesis:{symbol}    (TTL: Dynamic; invalidated on hash / >2.5% variance)
 * - pubsub:ticks:{symbol} (Pub/Sub event fan-out)
 */
export class MeridianCache extends EventEmitter {
  private store = new Map<string, CacheEntry<unknown>>();
  private hits = 0;
  private misses = 0;

  set<T>(key: string, value: T, ttlSeconds?: number | null): void {
    const expiresAt =
      ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return null;
    }
    this.hits++;
    return entry.value as T;
  }

  publish(channel: string, payload: unknown): void {
    this.emit(channel, payload);
  }

  subscribe(channel: string, listener: (payload: unknown) => void): () => void {
    this.on(channel, listener);
    return () => this.off(channel, listener);
  }

  getStats() {
    let quotesCached = 0;
    let consensusCached = 0;
    let fundamentalsCached = 0;
    let synthesisCached = 0;

    for (const key of this.store.keys()) {
      if (key.startsWith('quote:')) quotesCached++;
      else if (key.startsWith('consensus:')) consensusCached++;
      else if (key.startsWith('fundamentals:')) fundamentalsCached++;
      else if (key.startsWith('synthesis:')) synthesisCached++;
    }

    const total = this.hits + this.misses;
    const hitRatePct = total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 100;

    return {
      quotesCached,
      consensusCached,
      fundamentalsCached,
      synthesisCached,
      hitRatePct,
    };
  }
}
