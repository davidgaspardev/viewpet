/**
 * Local filesystem adapter (`data/verification.db.json`), for development and
 * tests. Each operation reads, decides and writes with no `await` in between,
 * which makes it atomic within this process.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { CodeRecord, SendReservation, SendRule, VerificationStore } from "./interface";
import { longestWindow, retryAfter } from "./window";

const DEFAULT_PATH = join(process.cwd(), "data", "verification.db.json");

type Data = {
  codes: Record<string, CodeRecord>;
  sends: Record<string, { sentAt: number[]; expiresAt: number }>;
};

export class LocalVerificationStore implements VerificationStore {
  constructor(private readonly path = DEFAULT_PATH) {}

  /** The file's contents without what has expired, so it doesn't grow forever. */
  private read(now = Date.now()): Data {
    let data: Data;
    try {
      data = JSON.parse(readFileSync(this.path, "utf8")) as Data;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      return { codes: {}, sends: {} };
    }
    for (const entries of [data.codes, data.sends]) {
      for (const [key, entry] of Object.entries(entries)) {
        if (entry.expiresAt <= now) delete entries[key];
      }
    }
    return data;
  }

  private write(data: Data): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(data, null, 2), "utf8");
  }

  async reserveSend(key: string, rules: readonly SendRule[], now: number): Promise<SendReservation> {
    const data = this.read(now);
    const window = longestWindow(rules);
    const sentAt = (data.sends[key]?.sentAt ?? []).filter((at) => at > now - window);
    const wait = retryAfter(sentAt, rules, now);
    if (wait > 0) return { ok: false, retryAfterMs: wait };
    data.sends[key] = { sentAt: [...sentAt, now], expiresAt: now + window };
    this.write(data);
    return { ok: true };
  }

  async releaseSend(key: string, now: number): Promise<void> {
    const data = this.read(now);
    const entry = data.sends[key];
    const index = entry?.sentAt.lastIndexOf(now) ?? -1;
    if (!entry || index < 0) return;
    entry.sentAt.splice(index, 1);
    this.write(data);
  }

  async saveCode(key: string, record: CodeRecord): Promise<void> {
    const data = this.read();
    data.codes[key] = record;
    this.write(data);
  }

  async getCode(key: string): Promise<CodeRecord | null> {
    // Expired ones included: the caller tells "expired" apart from "never sent".
    return this.read(0).codes[key] ?? null;
  }

  async claimAttempt(key: string, maxAttempts: number, now: number): Promise<CodeRecord | null> {
    const data = this.read(now);
    const record = data.codes[key];
    if (!record || record.attempts >= maxAttempts) return null;
    record.attempts += 1;
    this.write(data);
    return { ...record };
  }

  async refundAttempt(key: string, codeHash: string): Promise<void> {
    const data = this.read();
    const record = data.codes[key];
    if (record?.codeHash !== codeHash || record.attempts === 0) return;
    record.attempts -= 1;
    this.write(data);
  }

  async consumeCode(key: string, codeHash: string): Promise<boolean> {
    const data = this.read();
    if (data.codes[key]?.codeHash !== codeHash) return false;
    delete data.codes[key];
    this.write(data);
    return true;
  }
}
