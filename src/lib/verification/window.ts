import type { SendRule } from "./interface";

/** The longest window among the rules: sends older than this no longer matter. */
export function longestWindow(rules: readonly SendRule[]): number {
  return Math.max(...rules.map((rule) => rule.windowMs));
}

/**
 * How long until every rule has room for one more send, given when the earlier
 * ones happened; `0` when they all have room now.
 */
export function retryAfter(sentAt: readonly number[], rules: readonly SendRule[], now: number): number {
  let wait = 0;
  for (const { limit, windowMs } of rules) {
    const inWindow = sentAt.filter((at) => at > now - windowMs).sort((a, b) => a - b);
    if (inWindow.length < limit) continue;
    // A place frees up when the oldest of the last `limit` sends leaves the window.
    wait = Math.max(wait, inWindow[inWindow.length - limit] + windowMs - now);
  }
  return wait;
}
