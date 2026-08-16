/** Deduplicates concurrent work for the same key while allowing unrelated keys to run in parallel. */
export class SingleFlight<T> {
  private readonly pending = new Map<string, Promise<T>>();

  run(key: string, operation: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key);
    if (existing) return existing;

    const task = operation();
    this.pending.set(key, task);
    void task.finally(() => {
      if (this.pending.get(key) === task) this.pending.delete(key);
    }).catch(() => undefined);
    return task;
  }
}
