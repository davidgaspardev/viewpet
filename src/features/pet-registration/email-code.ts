/**
 * Confirmation of the primary guardian's e-mail by a one-time code. Server
 * only. A code is bound to the tag and the address it was sent for; what is
 * stored is an HMAC of it, so a copy of the database yields neither codes nor
 * addresses.
 */

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { EmailProviderFactory } from "@/lib/email";
import { getDictionary, type Locale } from "@/lib/i18n";
import { ipBucket } from "@/lib/utils/rate-limit";
import { VerificationStoreFactory, type SendRule } from "@/lib/verification";

import { CODE_LENGTH, CODE_TTL_MINUTES, RESEND_COOLDOWN_SECONDS } from "./email-code-format";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const CODE_TTL_MS = CODE_TTL_MINUTES * MINUTE;
export const MAX_CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = RESEND_COOLDOWN_SECONDS * 1000;

export const EMAIL_SEND_RULES: readonly SendRule[] = [
  { limit: 1, windowMs: RESEND_COOLDOWN_MS },
  { limit: 5, windowMs: HOUR },
  { limit: 10, windowMs: DAY },
];

export const IP_SEND_RULES: readonly SendRule[] = [
  { limit: 10, windowMs: HOUR },
  { limit: 30, windowMs: DAY },
];

const MIN_SECRET_LENGTH = 32;
const DEVELOPMENT_SECRET = "viewpet-development-only-code-secret";

/** `EMAIL_CODE_SECRET`; outside production a fixed value stands in for it. Throws without one. */
function codeSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = env.EMAIL_CODE_SECRET?.trim();
  if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
  if (!secret && env.NODE_ENV !== "production") return DEVELOPMENT_SECRET;
  throw new Error(`Set EMAIL_CODE_SECRET to at least ${MIN_SECRET_LENGTH} random characters`);
}

/** JSON keeps the parts apart: no two different lists produce the same input. */
const digest = (secret: string, ...parts: string[]) =>
  createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");

const codeKey = (secret: string, tagId: string, email: string) => digest(secret, "code-key", tagId, email);

const codeDigest = (secret: string, tagId: string, email: string, code: string) =>
  digest(secret, "code", tagId, email, code);

/** The reason only: errors from a provider must not carry an address into the log. */
const logFailure = (what: string, err: unknown) =>
  console.error(`[EmailCode] ${what}: ${err instanceof Error ? err.message : String(err)}`);

export type SendCodeError = "code_cooldown" | "too_many_codes" | "verification_unavailable";

type SendRequest = { tagId: string; email: string; ip: string; locale: Locale };

/**
 * Sends a fresh code, replacing any pending one for this tag and address,
 * unless the address or the caller has used up its sends.
 */
export async function sendEmailCode({
  tagId,
  email,
  ip,
  locale,
}: SendRequest): Promise<{ ok: true } | { ok: false; error: SendCodeError }> {
  // Configuration first: a broken one must not spend anyone's quota.
  let secret: string;
  let provider;
  try {
    secret = codeSecret();
    provider = EmailProviderFactory.getInstance();
  } catch (err) {
    logFailure("not configured", err);
    return { ok: false, error: "verification_unavailable" };
  }

  const store = VerificationStoreFactory.getInstance();
  const now = Date.now();

  const ipKey = `ip:${digest(secret, "ip", ipBucket(ip))}`;
  const byIp = await store.reserveSend(ipKey, IP_SEND_RULES, now);
  if (!byIp.ok) return { ok: false, error: "too_many_codes" };

  // Counted in lower case, or changing the capitals would reset the count.
  const emailKey = `email:${digest(secret, "email", email.toLowerCase())}`;
  const byEmail = await store.reserveSend(emailKey, EMAIL_SEND_RULES, now);
  if (!byEmail.ok) {
    await store.releaseSend(ipKey, now);
    const soon = byEmail.retryAfterMs <= RESEND_COOLDOWN_MS;
    return { ok: false, error: soon ? "code_cooldown" : "too_many_codes" };
  }

  const code = String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
  const key = codeKey(secret, tagId, email);
  const codeHash = codeDigest(secret, tagId, email, code);
  await store.saveCode(key, { codeHash, expiresAt: now + CODE_TTL_MS, attempts: 0 });

  const dict = getDictionary(locale);
  try {
    await provider.send({
      to: email,
      subject: dict.codeMailSubject,
      text: dict.codeMailBody(code, CODE_TTL_MINUTES),
    });
  } catch (err) {
    logFailure("send failed", err);
    await store.consumeCode(key, codeHash);
    // Nothing was sent: the address gets its send back, so trying again doesn't
    // answer "we have just sent a code". The caller's stays counted.
    await store.releaseSend(emailKey, now);
    return { ok: false, error: "verification_unavailable" };
  }
  return { ok: true };
}

export type CheckCodeError = "code_wrong" | "code_expired" | "code_locked" | "verification_unavailable";

export type CodeCheck =
  /** `consume` spends the code; `false` means another request spent it first. */
  | { ok: true; consume: () => Promise<boolean> }
  | { ok: false; error: CheckCodeError };

/**
 * Checks a code against the pending one for this tag and address. A wrong guess
 * costs one of `MAX_CODE_ATTEMPTS`; a right one costs nothing until consumed,
 * so a submission that fails for another reason can be sent again.
 */
export async function checkEmailCode({
  tagId,
  email,
  code,
}: {
  tagId: string;
  email: string;
  code: string;
}): Promise<CodeCheck> {
  let secret: string;
  try {
    secret = codeSecret();
  } catch (err) {
    logFailure("not configured", err);
    return { ok: false, error: "verification_unavailable" };
  }

  const store = VerificationStoreFactory.getInstance();
  const key = codeKey(secret, tagId, email);
  const now = Date.now();

  // The attempt is spent before comparing: parallel guesses can't outrun the limit.
  const record = await store.claimAttempt(key, MAX_CODE_ATTEMPTS, now);
  if (!record) {
    const pending = await store.getCode(key);
    const locked = pending && pending.expiresAt > now && pending.attempts >= MAX_CODE_ATTEMPTS;
    // Never sent, used, replaced or too old: all of them end in asking for another.
    return { ok: false, error: locked ? "code_locked" : "code_expired" };
  }

  const guess = codeDigest(secret, tagId, email, code);
  if (!timingSafeEqual(Buffer.from(guess), Buffer.from(record.codeHash))) {
    return { ok: false, error: record.attempts >= MAX_CODE_ATTEMPTS ? "code_locked" : "code_wrong" };
  }

  await store.refundAttempt(key, record.codeHash);
  return { ok: true, consume: () => store.consumeCode(key, record.codeHash) };
}
