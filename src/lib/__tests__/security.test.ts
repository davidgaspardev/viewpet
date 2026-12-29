import { describe, expect, test } from "bun:test";

import { imageRemotePatterns } from "../utils/image-hosts";
import { detectImageMime } from "../utils/image-type";
import { clientIp, createRateLimiter, ipBucket } from "../utils/rate-limit";

describe("detectImageMime", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  test("recognises each accepted format by its signature", () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectImageMime(bytes("GIF87a"))).toBe("image/gif");
    expect(detectImageMime(bytes("GIF89a"))).toBe("image/gif");
    expect(detectImageMime(bytes("RIFF0000WEBP"))).toBe("image/webp");
  });

  test("rejects anything else, truncated signatures included", () => {
    for (const other of ["", "<html>", "<svg xmlns=", "RIFF0000WAVE", "GIF8"]) {
      expect(detectImageMime(bytes(other))).toBeUndefined();
    }
  });
});

describe("createRateLimiter", () => {
  test("blocks a key at the limit and frees it when the window ends", () => {
    let time = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 100, now: () => time });
    limiter.hit("a");
    expect(limiter.isBlocked("a")).toBe(false);
    limiter.hit("a");
    expect(limiter.isBlocked("a")).toBe(true);
    expect(limiter.isBlocked("b")).toBe(false);
    time = 100;
    expect(limiter.isBlocked("a")).toBe(false);
  });

  test("forgets the oldest key rather than growing past its cap", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 100, maxKeys: 2, now: () => 0 });
    ["a", "b", "c"].forEach((key) => limiter.hit(key));
    expect(["a", "b", "c"].map((key) => limiter.isBlocked(key))).toEqual([false, true, true]);
  });
});

describe("clientIp", () => {
  test("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 10.0.0.1" }))).toBe("2.2.2.2");
    expect(clientIp(new Headers())).toBeNull();
  });
});

describe("imageRemotePatterns", () => {
  const hosts = (env: Record<string, string>) => imageRemotePatterns(env).map((p) => p.hostname);

  test("without storage configured, only the sample data hosts", () => {
    expect(hosts({})).toEqual(["bestforpet.com.au", "images.unsplash.com"]);
  });

  test("follows the storage variables and IMAGE_HOSTS, never a wildcard", () => {
    const list = hosts({
      R2_ACCESS_SUBDOMAIN: "https://img.example.com/",
      AWS_S3_BUCKET: "pets",
      AWS_REGION: "sa-east-1",
      AWS_CLOUDFRONT_DOMAIN: "https://d1.cloudfront.net",
      IMAGE_HOSTS: "old.example.com, https://other.example.com ,",
    });
    expect(list).toEqual([
      "img.example.com",
      "d1.cloudfront.net",
      "pets.s3.sa-east-1.amazonaws.com",
      "old.example.com",
      "other.example.com",
      "bestforpet.com.au",
      "images.unsplash.com",
    ]);
  });

  test("ignores values that are not hosts or http(s) URLs", () => {
    expect(hosts({ IMAGE_HOSTS: "ftp://x.example.com,http://" })).toEqual(hosts({}));
  });
});

describe("ipBucket", () => {
  test("counts an IPv4 address by itself, mapped or not", () => {
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  test("counts an IPv6 address by its /64", () => {
    const block = ipBucket("2001:db8:1:2::1");
    expect(block).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff")).toBe(block);
    expect(ipBucket("2001:db8:1:3::1")).not.toBe(block);
    expect(ipBucket("::1")).toBe("0:0:0:0::/64");
  });

  test("leaves anything else alone", () => {
    expect(ipBucket("unknown")).toBe("unknown");
  });
});
