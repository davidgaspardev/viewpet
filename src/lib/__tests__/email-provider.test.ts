import { describe, expect, test } from "bun:test";

import { createEmailProvider } from "../email/factory";
import { LocalEmailProvider } from "../email/local";
import { ResendEmailProvider } from "../email/resend";

const MESSAGE = { to: "maria@example.com", subject: "Assunto", text: "123456" };
const RESEND = { EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test", EMAIL_FROM: "ViewPet <no-reply@example.com>" };

describe("createEmailProvider", () => {
  test("outside production, nothing configured means the local adapter", () => {
    expect(createEmailProvider({})).toBeInstanceOf(LocalEmailProvider);
  });

  test("production never falls back to it", () => {
    expect(() => createEmailProvider({ NODE_ENV: "production" })).toThrow("EMAIL_PROVIDER");
    expect(() => createEmailProvider({ NODE_ENV: "production", EMAIL_PROVIDER: "resnd" })).toThrow("resnd");
    expect(createEmailProvider({ NODE_ENV: "production", EMAIL_PROVIDER: "local" })).toBeInstanceOf(LocalEmailProvider);
  });

  test("resend needs its key and a sender", () => {
    expect(createEmailProvider(RESEND)).toBeInstanceOf(ResendEmailProvider);
    for (const name of ["RESEND_API_KEY", "EMAIL_FROM"]) {
      expect(() => createEmailProvider({ ...RESEND, [name]: " " })).toThrow(name);
    }
  });
});

describe("ResendEmailProvider", () => {
  function provider(response: Response) {
    const calls: [string, RequestInit][] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return response;
    }) as unknown as typeof fetch;
    return { calls, resend: new ResendEmailProvider({ apiKey: "re_test", from: "no-reply@example.com", fetch: fake }) };
  }

  test("posts the message to Resend with the key", async () => {
    const { calls, resend } = provider(new Response('{"id":"1"}', { status: 200 }));
    await resend.send(MESSAGE);
    const [url, init] = calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_test");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "no-reply@example.com",
      to: ["maria@example.com"],
      subject: "Assunto",
      text: "123456",
    });
  });

  test("a refusal throws with the status and error name, not the address", async () => {
    const { resend } = provider(
      Response.json({ name: "validation_error", message: "bad maria@example.com" }, { status: 422 }),
    );
    const failure = (await resend.send(MESSAGE).catch((e: Error) => e)) as Error;
    expect(failure.message).toBe("Resend refused the message: 422 validation_error");
  });
});
