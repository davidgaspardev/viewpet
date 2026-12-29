/** Longest address SMTP allows (RFC 5321). */
export const MAX_EMAIL_LENGTH = 254;

/**
 * Whitespace, `@` and the characters that give a mail header another meaning:
 * `name<someone@x.com>` delivers to `someone@x.com`, so accepting it would let
 * one mailbox pass as any number of addresses and slip past the send limits.
 */
const PART = String.raw`[^\s@<>()\[\]\\,;:"]`;
const LABEL = String.raw`[^\s@<>()\[\]\\,;:".]`;
const SHAPE = new RegExp(`^${PART}+@(?:${LABEL}+\\.)+${LABEL}+$`);

/**
 * A deliberately loose shape check — one `@`, something on both sides, a dot
 * in the domain, no spaces — not a deliverability test. It stops typos and
 * junk (the form's `type="email"` does the same client-side) without rejecting
 * unusual addresses people really have; the only real proof an address works is
 * mail reaching it.
 */
export function isValidEmail(value: string): boolean {
  return value.length <= MAX_EMAIL_LENGTH && SHAPE.test(value);
}
