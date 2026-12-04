/**
 * Fixed-window counter kept in memory.
 *
 * Best effort by design: each server instance counts on its own, and a restart
 * forgets everything. It slows a single noisy client down; a hard limit has to
 * be enforced in front of the app (see "Limites de tentativas" in the README).
 */

export type RateLimiter = {
  isBlocked(key: string): boolean;
  hit(key: string): void;
  /** Takes one hit back, for an attempt that turned out to be legitimate. */
  refund(key: string): void;
  clear(): void;
};

type Options = {
  /** Hits allowed per key in one window. */
  limit: number;
  windowMs: number;
  /** Cap on tracked keys, so a flood of addresses can't grow memory forever. */
  maxKeys?: number;
  now?: () => number;
};

export function createRateLimiter({ limit, windowMs, maxKeys = 10_000, now = Date.now }: Options): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  const current = (key: string) => {
    const window = windows.get(key);
    return window && window.resetAt > now() ? window : undefined;
  };

  return {
    isBlocked: (key) => (current(key)?.count ?? 0) >= limit,
    hit(key) {
      const window = current(key);
      if (window) {
        window.count += 1;
        return;
      }
      windows.delete(key);
      // A Map iterates in insertion order, so the first key is the oldest window.
      if (windows.size >= maxKeys) windows.delete(windows.keys().next().value as string);
      windows.set(key, { count: 1, resetAt: now() + windowMs });
    },
    refund(key) {
      const window = current(key);
      if (window && window.count > 0) window.count -= 1;
    },
    clear: () => windows.clear(),
  };
}

/**
 * The caller's address as reported by the proxy in front of the app, or `null`
 * when there is none to go by. On Vercel these headers are set by the platform;
 * elsewhere they are only as trustworthy as the proxy that writes them.
 */
export function clientIp(headers: Pick<Headers, "get">): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return headers.get("x-real-ip")?.trim() || forwarded || null;
}

/**
 * What one caller is counted as: an IPv4 address as it is, an IPv6 one by its
 * /64, the block a single connection is usually handed (counting each address
 * would let one machine rotate through them).
 */
export function ipBucket(ip: string): string {
  const address = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return mapped[1];
  if (!address.includes(":")) return address;

  const [head, tail] = address.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(":") : [];
    while (groups.length + rest.length < 8) groups.push("0");
    groups.push(...rest);
  }
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
