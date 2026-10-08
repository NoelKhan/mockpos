/** In-memory change counter that lets clients long-poll for "something changed". */
export class ChangeBus {
  private seq = 0;
  private waiters = new Set<() => void>();

  get current(): number {
    return this.seq;
  }

  bump(): void {
    this.seq += 1;
    this.release();
  }

  /** Wakes every waiter without changing the sequence (used on shutdown). */
  release(): void {
    for (const wake of [...this.waiters]) wake();
  }

  /** Resolves with the current sequence as soon as it differs from `since`, or after `timeoutMs`. */
  wait(since: number, timeoutMs: number, aborted?: AbortSignal): Promise<number> {
    if (this.seq !== since || aborted?.aborted) return Promise.resolve(this.seq);
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(finish);
        aborted?.removeEventListener('abort', finish);
        resolve(this.seq);
      };
      const timer = setTimeout(finish, timeoutMs);
      this.waiters.add(finish);
      aborted?.addEventListener('abort', finish, { once: true });
    });
  }
}
