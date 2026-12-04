/**
 * The same contract for both VerificationStore adapters, MongoDB in memory.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

import { mongoDatabase, resetMongoConnection } from "../mongo-client";
import type { VerificationStore } from "../verification";
import { LocalVerificationStore } from "../verification/local";
import { MongoVerificationStore } from "../verification/mongodb";
import { retryAfter } from "../verification/window";

describe("retryAfter", () => {
  const rules = [
    { limit: 1, windowMs: 10 },
    { limit: 3, windowMs: 100 },
  ];

  test("is zero while every rule has room", () => {
    expect(retryAfter([], rules, 1000)).toBe(0);
    expect(retryAfter([950, 980], rules, 1000)).toBe(0);
  });

  test("waits for the strictest rule that is full", () => {
    expect(retryAfter([995], rules, 1000)).toBe(5);
    expect(retryAfter([950, 960, 995], rules, 1000)).toBe(50);
  });
});

function contract(create: () => VerificationStore) {
  const NOW = Date.now();
  const rules = [{ limit: 3, windowMs: 60_000 }];
  const record = { codeHash: "abc", expiresAt: NOW + 60_000, attempts: 0 };

  test("counts sends up to the limit, then says how long to wait", async () => {
    const store = create();
    for (let i = 0; i < 3; i++) expect(await store.reserveSend("k", rules, NOW + i)).toEqual({ ok: true });
    expect(await store.reserveSend("k", rules, NOW + 1000)).toEqual({ ok: false, retryAfterMs: 59_000 });
    expect(await store.reserveSend("other", rules, NOW)).toEqual({ ok: true });
    // The first one has left the window.
    expect(await store.reserveSend("k", rules, NOW + 60_000)).toEqual({ ok: true });
  });

  test("a refused send is not counted, and a released one is given back", async () => {
    const store = create();
    const one = [{ limit: 1, windowMs: 60_000 }];
    await store.reserveSend("k", one, NOW);
    await store.reserveSend("k", one, NOW + 30_000);
    expect((await store.reserveSend("k", one, NOW + 60_000)).ok).toBe(true);
    await store.releaseSend("k", NOW + 60_000);
    expect((await store.reserveSend("k", one, NOW + 60_001)).ok).toBe(true);
  });

  test("concurrent sends can't pass the limit", async () => {
    const store = create();
    await store.reserveSend("k", rules, NOW);
    const results = await Promise.all(Array.from({ length: 10 }, () => store.reserveSend("k", rules, NOW + 1)));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
  });

  test("keeps one code per key: a new one replaces the old", async () => {
    const store = create();
    expect(await store.getCode("k")).toBeNull();
    await store.saveCode("k", record);
    await store.saveCode("k", { ...record, codeHash: "def" });
    expect(await store.getCode("k")).toEqual({ ...record, codeHash: "def" });
  });

  test("concurrent guesses can't pass the attempt limit", async () => {
    const store = create();
    await store.saveCode("k", record);
    const claims = await Promise.all(Array.from({ length: 12 }, () => store.claimAttempt("k", 5, NOW)));
    expect(claims.filter(Boolean)).toHaveLength(5);
    expect((await store.getCode("k"))?.attempts).toBe(5);
    await store.refundAttempt("k", "abc");
    expect((await store.claimAttempt("k", 5, NOW))?.attempts).toBe(5);
  });

  test("no attempt on a missing or expired code", async () => {
    const store = create();
    expect(await store.claimAttempt("k", 5, NOW)).toBeNull();
    await store.saveCode("k", record);
    expect(await store.claimAttempt("k", 5, record.expiresAt)).toBeNull();
  });

  test("a code is consumed once, and only if it is still the pending one", async () => {
    const store = create();
    await store.saveCode("k", record);
    expect(await store.consumeCode("k", "stale")).toBe(false);
    const results = await Promise.all([store.consumeCode("k", "abc"), store.consumeCode("k", "abc")]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await store.getCode("k")).toBeNull();
  });
}

describe("LocalVerificationStore", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "viewpet-verification-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  contract(() => new LocalVerificationStore(join(dir, "verification.json")));
});

describe("MongoVerificationStore", () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri() + "viewpet";
    resetMongoConnection();
  });
  beforeEach(async () => {
    await (await mongoDatabase()).dropDatabase();
  });
  afterAll(async () => {
    const database = await mongoDatabase();
    await database.client.close();
    resetMongoConnection();
    await mongod.stop();
    delete process.env.MONGODB_URI;
  });

  contract(() => new MongoVerificationStore());

  test("lets the database delete what expired", async () => {
    const store = new MongoVerificationStore();
    await store.saveCode("k", { codeHash: "abc", expiresAt: Date.now() + 1000, attempts: 0 });
    for (const name of ["email_codes", "email_sends"]) {
      const indexes = await (await mongoDatabase()).collection(name).indexes();
      expect(indexes.find((i) => i.key.expiresAt)?.expireAfterSeconds).toBe(0);
    }
  });
});
