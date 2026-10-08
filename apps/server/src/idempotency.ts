interface Entry<T> {
  value: Promise<T>;
  at: number;
}

/**
 * Remembers the outcome of mutating requests by Idempotency-Key so a client retrying after a
 * network blip gets the original result instead of creating a duplicate order or payment.
 */
export class IdempotencyCache<T> {
  private entries = new Map<string, Entry<T>>();

  constructor(
    private ttlMs = 24 * 60 * 60 * 1000,
    private maxEntries = 5000,
  ) {}

  get(key: string): Promise<T> | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  /** Stores the in-flight promise; failures are forgotten so the client can retry for real. */
  set(key: string, value: Promise<T>): void {
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, at: Date.now() });
    value.catch(() => this.entries.delete(key));
  }
}
