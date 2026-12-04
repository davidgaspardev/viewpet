/**
 * Persistence port for e-mail confirmation: the pending codes and the record
 * of sends the limits are counted from. It lives in the database, not in
 * memory, so every server instance counts the same and a restart forgets
 * nothing. Keys are opaque strings; callers pass them already hashed.
 */

export type CodeRecord = {
  codeHash: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** Guesses spent on this code. */
  attempts: number;
};

/** At most `limit` sends in any `windowMs`. */
export type SendRule = { limit: number; windowMs: number };

export type SendReservation =
  | { ok: true }
  /** Refused; `retryAfterMs` is when the rule that refused frees a place. */
  | { ok: false; retryAfterMs: number };

export interface VerificationStore {
  /**
   * Counts one send for `key` if every rule still has room, in a single atomic
   * step: concurrent callers can't both take the last place. A refused send is
   * not counted.
   */
  reserveSend(key: string, rules: readonly SendRule[], now: number): Promise<SendReservation>;
  /** Gives back the send counted for `key` at `now`, when it ends up not happening. */
  releaseSend(key: string, now: number): Promise<void>;

  /** Stores the only pending code for `key`, replacing any earlier one. */
  saveCode(key: string, record: CodeRecord): Promise<void>;
  getCode(key: string): Promise<CodeRecord | null>;
  /**
   * Spends one attempt on the pending code, atomically, and returns it. `null`
   * when there is none, it expired, or `maxAttempts` were already spent.
   */
  claimAttempt(key: string, maxAttempts: number, now: number): Promise<CodeRecord | null>;
  /** Gives an attempt back, for a guess that turned out to be right. */
  refundAttempt(key: string, codeHash: string): Promise<void>;
  /** Deletes the code if it is still the pending one. Of concurrent calls only one gets `true`. */
  consumeCode(key: string, codeHash: string): Promise<boolean>;
}
