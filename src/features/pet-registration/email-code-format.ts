/** What the server and the form agree on about a confirmation code (client-safe). */

export const CODE_LENGTH = 6;
export const CODE_TTL_MINUTES = 10;
/** Pause between two codes sent to the same address. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Form field the code travels in. */
export const CODE_FIELD = "email_code";

/** Form field that accepts updating the other pets; its value is the e-mail the warning was about. */
export const CONFIRM_SHARED_FIELD = "confirm_shared_update";

/** Keeps the digits of what was typed or pasted ("123 456"). */
export function cleanCode(value: string): string {
  return value.replace(/\D/g, "").slice(0, CODE_LENGTH);
}
