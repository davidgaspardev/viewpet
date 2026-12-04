import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";

import { MAX_FAILED_ATTEMPTS, resetFailedAttempts } from "../auth";
import { guardAdmin } from "../guard";

const request = (ip: string, password?: string) =>
  new NextRequest("https://viewpet.info/admin", {
    headers: {
      "x-real-ip": ip,
      ...(password ? { authorization: `Basic ${btoa(`admin:${password}`)}` } : {}),
    },
  });

describe("failed admin attempts", () => {
  const original = process.env.ADMIN_PASSWORD;
  beforeEach(() => {
    process.env.ADMIN_PASSWORD = "s3cret";
    resetFailedAttempts();
  });
  afterEach(() => {
    resetFailedAttempts();
    if (original === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = original;
  });

  test("after too many wrong passwords the address waits, even with the right one", async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      expect((await guardAdmin(request("1.1.1.1", "nope"))).status).toBe(401);
    }
    const blocked = await guardAdmin(request("1.1.1.1", "s3cret"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect((await guardAdmin(request("2.2.2.2", "s3cret"))).headers.get("x-middleware-next")).toBe("1");
  });

  test("guesses sent in parallel are limited too", async () => {
    const responses = await Promise.all(
      Array.from({ length: MAX_FAILED_ATTEMPTS * 3 }, () => guardAdmin(request("4.4.4.4", "nope"))),
    );
    expect(responses.filter((r) => r.status === 401)).toHaveLength(MAX_FAILED_ATTEMPTS);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(MAX_FAILED_ATTEMPTS * 2);
  });

  test("the right password never uses up attempts", async () => {
    for (let i = 0; i <= MAX_FAILED_ATTEMPTS; i++) {
      expect((await guardAdmin(request("5.5.5.5", "s3cret"))).status).toBe(200);
    }
  });

  test("asking for the prompt (no credentials) is not counted", async () => {
    for (let i = 0; i <= MAX_FAILED_ATTEMPTS; i++) await guardAdmin(request("3.3.3.3"));
    expect((await guardAdmin(request("3.3.3.3", "s3cret"))).headers.get("x-middleware-next")).toBe("1");
  });
});
