/**
 * MongoDB adapter for e-mail confirmation.
 *
 *   email_codes: { _id: key, codeHash, attempts, expiresAt }
 *   email_sends: { _id: key, sentAt: number[], accepted, expiresAt }
 *
 * Keys and hashes arrive already HMAC'ed: no address, IP or code is stored.
 * TTL indexes remove both once they expire. The TTL monitor runs about once a
 * minute, so every query that cares checks `expiresAt` itself.
 */

import type { Collection } from "mongodb";

import { mongoDatabase } from "../mongo-client";
import type { CodeRecord, SendReservation, SendRule, VerificationStore } from "./interface";
import { longestWindow, retryAfter } from "./window";

type CodeDoc = { _id: string; codeHash: string; attempts: number; expiresAt: Date };
type SendDoc = { _id: string; sentAt: number[]; accepted: boolean; expiresAt: Date };

const toRecord = ({ codeHash, attempts, expiresAt }: CodeDoc): CodeRecord => ({
  codeHash,
  attempts,
  expiresAt: expiresAt.getTime(),
});

export class MongoVerificationStore implements VerificationStore {
  private indexes: Promise<unknown> | undefined;

  private async db(): Promise<{ codes: Collection<CodeDoc>; sends: Collection<SendDoc> }> {
    const database = await mongoDatabase();
    const codes = database.collection<CodeDoc>("email_codes");
    const sends = database.collection<SendDoc>("email_sends");

    // Shared by concurrent first calls; cleared on failure so the next one retries.
    this.indexes ??= Promise.all(
      [codes, sends].map((c) => c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })),
    ).catch((err) => {
      this.indexes = undefined;
      throw err;
    });
    await this.indexes;

    return { codes, sends };
  }

  async reserveSend(key: string, rules: readonly SendRule[], now: number): Promise<SendReservation> {
    const { sends } = await this.db();
    const window = longestWindow(rules);
    const since = (ms: number) => ({ $filter: { input: "$sentAt", cond: { $gt: ["$$this", now - ms] } } });

    // One pipeline update: count and append happen on the same version of the document.
    const doc = await sends.findOneAndUpdate(
      { _id: key },
      [
        { $set: { sentAt: { $ifNull: ["$sentAt", []] } } },
        { $set: { sentAt: since(window) } },
        {
          $set: {
            accepted: { $and: rules.map((r) => ({ $lt: [{ $size: since(r.windowMs) }, r.limit] })) },
          },
        },
        {
          $set: {
            sentAt: { $cond: ["$accepted", { $concatArrays: ["$sentAt", [now]] }, "$sentAt"] },
            expiresAt: new Date(now + window),
          },
        },
      ],
      { upsert: true, returnDocument: "after" },
    );
    if (!doc) throw new Error("Failed to count an e-mail send");
    return doc.accepted ? { ok: true } : { ok: false, retryAfterMs: retryAfter(doc.sentAt, rules, now) };
  }

  async releaseSend(key: string, now: number): Promise<void> {
    const { sends } = await this.db();
    await sends.updateOne({ _id: key }, { $pull: { sentAt: now } });
  }

  async saveCode(key: string, record: CodeRecord): Promise<void> {
    const { codes } = await this.db();
    await codes.replaceOne(
      { _id: key },
      { codeHash: record.codeHash, attempts: record.attempts, expiresAt: new Date(record.expiresAt) },
      { upsert: true },
    );
  }

  async getCode(key: string): Promise<CodeRecord | null> {
    const { codes } = await this.db();
    const doc = await codes.findOne({ _id: key });
    return doc ? toRecord(doc) : null;
  }

  async claimAttempt(key: string, maxAttempts: number, now: number): Promise<CodeRecord | null> {
    const { codes } = await this.db();
    const doc = await codes.findOneAndUpdate(
      { _id: key, expiresAt: { $gt: new Date(now) }, attempts: { $lt: maxAttempts } },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" },
    );
    return doc ? toRecord(doc) : null;
  }

  async refundAttempt(key: string, codeHash: string): Promise<void> {
    const { codes } = await this.db();
    await codes.updateOne({ _id: key, codeHash, attempts: { $gt: 0 } }, { $inc: { attempts: -1 } });
  }

  async consumeCode(key: string, codeHash: string): Promise<boolean> {
    const { codes } = await this.db();
    return (await codes.deleteOne({ _id: key, codeHash })).deletedCount === 1;
  }
}
