/**
 * The hosts Next's image optimizer may fetch from (`images.remotePatterns`).
 * Anything else is refused, so `/_next/image` can't be used on other sites'
 * images. Imported by `next.config.ts`, so it is evaluated at build time and
 * must not use path aliases.
 */

/** Hosts of the sample pets in `src/data/pets.json`. */
const SEED_IMAGE_HOSTS = ["bestforpet.com.au", "images.unsplash.com"];

type RemotePattern = { protocol: "http" | "https"; hostname: string; port?: string };

/** A pattern for a base URL (`https://cdn.example.com`) or a bare host name. */
function toPattern(value: string): RemotePattern | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return {
      protocol: url.protocol === "http:" ? "http" : "https",
      hostname: url.hostname,
      ...(url.port ? { port: url.port } : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * Derived from the same variables the storage providers build photo URLs from,
 * plus `IMAGE_HOSTS` (comma-separated) for photos saved under another host.
 */
export function imageRemotePatterns(env: Record<string, string | undefined>): RemotePattern[] {
  const bucket = env.AWS_S3_BUCKET;
  const candidates = [
    env.R2_ACCESS_SUBDOMAIN,
    env.AWS_CLOUDFRONT_DOMAIN,
    env.AWS_S3_PUBLIC_URL,
    bucket ? `${bucket}.s3.${env.AWS_REGION || "us-east-1"}.amazonaws.com` : undefined,
    ...(env.IMAGE_HOSTS?.split(",") ?? []),
    ...SEED_IMAGE_HOSTS,
  ];
  const patterns = new Map<string, RemotePattern>();
  for (const candidate of candidates) {
    const pattern = candidate ? toPattern(candidate) : undefined;
    if (pattern) patterns.set(`${pattern.protocol}://${pattern.hostname}:${pattern.port ?? ""}`, pattern);
  }
  return [...patterns.values()];
}
