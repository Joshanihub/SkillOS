// SkillOS Labs Inc — Response Caching Layer
// In-memory LRU cache for frequently accessed data (skills, connectors, routing)
// Production: consider Redis for distributed caching

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

export class ResponseCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private accessOrder: string[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  /**
   * Get cached value if present and not expired
   */
  get<T>(key: string): T | null {
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    
    if (!entry) return null;
    
    // Check expiration
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.removeFromAccessOrder(key);
      return null;
    }

    // Update access order (LRU)
    this.updateAccessOrder(key);
    
    return entry.data;
  }

  /**
   * Set cache value with TTL in seconds
   */
  set<T>(key: string, data: T, ttlSeconds: number): void {
    const expiresAt = Date.now() + ttlSeconds * 1000;
    
    // Evict oldest if at capacity
    if (this.cache.size >= this.maxSize && !this.cache.has(key)) {
      const oldestKey = this.accessOrder[0];
      if (oldestKey) {
        this.cache.delete(oldestKey);
        this.removeFromAccessOrder(oldestKey);
      }
    }

    this.cache.set(key, { data, expiresAt });
    this.updateAccessOrder(key);
  }

  /**
   * Invalidate specific key
   */
  invalidate(key: string): void {
    this.cache.delete(key);
    this.removeFromAccessOrder(key);
  }

  /**
   * Invalidate all keys matching a pattern
   */
  invalidatePattern(pattern: RegExp): void {
    const keysToDelete: string[] = [];
    
    for (const key of this.cache.keys()) {
      if (pattern.test(key)) {
        keysToDelete.push(key);
      }
    }

    for (const key of keysToDelete) {
      this.cache.delete(key);
      this.removeFromAccessOrder(key);
    }
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    this.cache.clear();
    this.accessOrder = [];
  }

  /**
   * Get cache statistics
   */
  stats(): { size: number; maxSize: number; hitRate?: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
    };
  }

  private updateAccessOrder(key: string): void {
    this.removeFromAccessOrder(key);
    this.accessOrder.push(key);
  }

  private removeFromAccessOrder(key: string): void {
    const index = this.accessOrder.indexOf(key);
    if (index > -1) {
      this.accessOrder.splice(index, 1);
    }
  }
}

// Singleton cache instances
export const skillCache = new ResponseCache(200); // Skills catalog
export const connectorCache = new ResponseCache(100); // Connector listings
export const routingCache = new ResponseCache(300); // Skill routing results
export const healthCache = new ResponseCache(10); // Health check status

// Cache key generators
export const cacheKeys = {
  skillList: (filters: { tier?: string; domain?: string; search?: string }) =>
    `skills:list:${filters.tier || 'all'}:${filters.domain || 'all'}:${filters.search || ''}`,
  
  skillDetail: (skillName: string) =>
    `skill:detail:${skillName}`,
  
  connectorList: (category?: string) =>
    `connectors:list:${category || 'all'}`,
  
  routing: (query: string) =>
    `routing:${query.toLowerCase().trim()}`,
  
  health: () => 'health:status',
  
  userQuota: (userId: string, date: string) =>
    `quota:${userId}:${date}`,
};

/**
 * Wrapper for cacheable async operations
 */
export async function withCache<T>(
  cache: ResponseCache,
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  // Try cache first
  const cached = cache.get<T>(key);
  if (cached !== null) {
    return cached;
  }

  // Fetch and cache
  const data = await fetcher();
  cache.set(key, data, ttlSeconds);
  
  return data;
}
