import "server-only";

/**
 * In-process guard that keeps this server well inside the Gemini free tier,
 * whose real limits apply per Google Cloud project. It counts requests this
 * process sends; it is not shared across instances (this integration is for
 * local development).
 */
export const AI_RATE_LIMITS = {
  perMinute: 5,
  perDay: 100,
  concurrent: 2,
} as const;

export class RequestBudget {
  private readonly starts: number[] = [];
  private inFlight = 0;

  constructor(
    private readonly limits: { perMinute: number; perDay: number; concurrent: number } = AI_RATE_LIMITS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Reserves a slot, or returns null when a limit would be exceeded. Call the returned release when done. */
  acquire(): (() => void) | null {
    const now = this.now();
    while (this.starts.length > 0 && now - this.starts[0]! >= 86_400_000) this.starts.shift();
    const lastMinute = this.starts.filter((start) => now - start < 60_000).length;
    if (this.inFlight >= this.limits.concurrent || lastMinute >= this.limits.perMinute || this.starts.length >= this.limits.perDay) {
      return null;
    }
    this.starts.push(now);
    this.inFlight += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.inFlight -= 1;
    };
  }
}

/** Shared by the route handler for the life of the server process. */
export const requestBudget = new RequestBudget();
