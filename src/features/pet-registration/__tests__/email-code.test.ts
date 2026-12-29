import { afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EmailProviderFactory } from "@/lib/email";
import { LocalEmailProvider } from "@/lib/email/local";
import { getDictionary } from "@/lib/i18n";
import { PetRepositoryFactory } from "@/lib/repository";
import { LocalPetRepository } from "@/lib/repository/local";
import { StorageProviderFactory } from "@/lib/storage/factory";
import { LocalStorageProvider } from "@/lib/storage/local";
import { VerificationStoreFactory } from "@/lib/verification";
import { LocalVerificationStore } from "@/lib/verification/local";

import { requestEmailCode, submitPet } from "../actions";
import { checkEmailCode } from "../email-code";

// Outside a Next request there is no cache to revalidate.
mock.module("next/cache", () => ({ revalidatePath: () => {} }));

const TAG = "38q9uymz5c43";
const OTHER_TAG = "mvtkp7hs2xqe";
const EMAIL = "maria@example.com";
const START = new Date("2026-12-04T12:00:00Z").getTime();
const SECOND = 1000;
const MINUTE = 60 * SECOND;

let dir: string;
let repository: LocalPetRepository;
let storage: LocalStorageProvider;
let mail: LocalEmailProvider;
let clock: number;

/** Moves the clock forward. */
function later(ms: number) {
  clock += ms;
  setSystemTime(new Date(clock));
}

beforeEach(async () => {
  clock = START;
  later(0);
  dir = mkdtempSync(join(tmpdir(), "viewpet-email-"));
  repository = new LocalPetRepository(join(dir, "db.json"));
  await repository.reservePetId(TAG);
  await repository.reservePetId(OTHER_TAG);
  storage = new LocalStorageProvider(join(dir, "uploads"), "/uploads");
  mail = new LocalEmailProvider(() => {});
  spyOn(PetRepositoryFactory, "getInstance").mockReturnValue(repository);
  spyOn(StorageProviderFactory, "getInstance").mockReturnValue(storage);
  spyOn(EmailProviderFactory, "getInstance").mockReturnValue(mail);
  spyOn(VerificationStoreFactory, "getInstance").mockReturnValue(
    new LocalVerificationStore(join(dir, "verification.json")),
  );
});

afterEach(() => {
  setSystemTime();
  mock.restore();
  rmSync(dir, { recursive: true, force: true });
});

const lastCode = () => mail.sent.at(-1)!.text.match(/\b\d{6}\b/)![0];

/** Asks for a code the way the form does and reads it from the message. */
async function sendCode(email: string = EMAIL, tag: string = TAG): Promise<string> {
  expect(await requestEmailCode(tag, email, "pt-BR")).toEqual({ ok: true });
  return lastCode();
}

/** Some other six digits. */
const not = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function form(code: string | null, overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const fields: Record<string, string> = {
    name: "Thor",
    gender: "male",
    species: "dog",
    g0_name: "Maria",
    g0_email: EMAIL,
    g0_p0_phone: "(48) 98111-1111",
    g0_p0_call: "on",
    accept_terms: "on",
    accept_public: "on",
    ...(code === null ? {} : { email_code: code }),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  data.append("picture", new File([PNG], "pet.png", { type: "image/png" }));
  return data;
}

const submit = (data: FormData, tag: string = TAG) => submitPet(tag, { status: "idle" }, data);
const error = (message: string) => ({ status: "error" as const, message });
const statusOf = async (tag: string) => (await repository.getPetEntry(tag)).status;

async function guardiansOf(tag: string) {
  const entry = await repository.getPetEntry(tag);
  if (entry.status !== "active") throw new Error(`${tag} is ${entry.status}`);
  return entry.pet.guardians;
}

describe("requestEmailCode", () => {
  test("e-mails a six-digit code, in the form's language", async () => {
    await sendCode();
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe(EMAIL);
    expect(mail.sent[0].subject).toBe(getDictionary("pt-BR").codeMailSubject);

    later(MINUTE + SECOND);
    await requestEmailCode(TAG, EMAIL, "en-US");
    expect(mail.sent[1].subject).toBe(getDictionary("en-US").codeMailSubject);
  });

  test("stores neither the code nor the address", async () => {
    const code = await sendCode();
    const stored = readFileSync(join(dir, "verification.json"), "utf8");
    expect(stored).not.toContain(EMAIL);
    expect(stored).not.toContain(`"${code}"`);
    expect(stored).toContain("codeHash");
  });

  test("sends nothing for a bad address or a tag that isn't waiting for its pet", async () => {
    expect(await requestEmailCode(TAG, "maria@", "pt-BR")).toEqual({ ok: false, error: "invalid_email" });
    expect(await requestEmailCode(TAG, { $ne: null } as unknown as string, "pt-BR")).toEqual({
      ok: false,
      error: "invalid_email",
    });
    for (const tag of ["zzzzzzzzzz", "../etc/passwd"]) {
      expect(await requestEmailCode(tag, EMAIL, "pt-BR")).toEqual({ ok: false, error: "tag_unavailable" });
    }
    await repository.setPet(OTHER_TAG, {
      name: "Mel",
      pictureUrl: "/x.png",
      status: "active",
      guardians: [],
    });
    expect(await requestEmailCode(OTHER_TAG, EMAIL, "pt-BR")).toEqual({ ok: false, error: "tag_unavailable" });
    expect(mail.sent).toHaveLength(0);
  });

  test("a message the provider refuses leaves no code behind", async () => {
    spyOn(console, "error").mockImplementation(() => {});
    let attempted = "";
    spyOn(mail, "send").mockImplementation(async (message) => {
      attempted = message.text.match(/\b\d{6}\b/)![0];
      throw new Error("provider down");
    });
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual({ ok: false, error: "verification_unavailable" });
    expect(await submit(form(attempted))).toEqual(error("code_expired"));
    // Trying again at once is not "we have just sent a code": nothing was sent.
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual({ ok: false, error: "verification_unavailable" });
  });

  test("an address wrapped so as to pass for another one is refused", async () => {
    for (const disguised of [`a<${EMAIL}>`, `<${EMAIL}>`, `x,${EMAIL}`, `${EMAIL}.`]) {
      expect(await requestEmailCode(TAG, disguised, "pt-BR")).toEqual({ ok: false, error: "invalid_email" });
    }
    expect(mail.sent).toHaveLength(0);
  });
});

describe("send limits", () => {
  const cooldown = { ok: false as const, error: "code_cooldown" as const };
  const tooMany = { ok: false as const, error: "too_many_codes" as const };

  test("one code a minute per address, whatever its capitals or the tag", async () => {
    await sendCode();
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual(cooldown);
    expect(await requestEmailCode(OTHER_TAG, "MARIA@example.com", "pt-BR")).toEqual(cooldown);
    expect(mail.sent).toHaveLength(1);

    later(MINUTE + SECOND);
    await sendCode();
  });

  test("five an hour per address", async () => {
    for (let i = 0; i < 5; i++) {
      await sendCode();
      later(MINUTE + SECOND);
    }
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual(tooMany);
    expect(mail.sent).toHaveLength(5);

    later(60 * MINUTE);
    await sendCode();
  });

  test("ten a day per address", async () => {
    for (let hour = 0; hour < 2; hour++) {
      for (let i = 0; i < 5; i++) {
        await sendCode();
        later(MINUTE + SECOND);
      }
      later(60 * MINUTE);
    }
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual(tooMany);
    expect(mail.sent).toHaveLength(10);
  });

  test("ten an hour per caller, across addresses", async () => {
    for (let i = 0; i < 10; i++) await sendCode(`pessoa${i}@example.com`);
    expect(await requestEmailCode(TAG, "mais@example.com", "pt-BR")).toEqual(tooMany);
    expect(mail.sent).toHaveLength(10);
  });

  test("a send refused for the address doesn't use up the caller's allowance", async () => {
    await sendCode();
    for (let i = 0; i < 20; i++) await requestEmailCode(TAG, EMAIL, "pt-BR");
    for (let i = 0; i < 9; i++) await sendCode(`pessoa${i}@example.com`);
    expect(mail.sent).toHaveLength(10);
  });

  test("the count survives a new store over the same data, as after a restart", async () => {
    await sendCode();
    spyOn(VerificationStoreFactory, "getInstance").mockReturnValue(
      new LocalVerificationStore(join(dir, "verification.json")),
    );
    expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual(cooldown);
  });
});

describe("submitPet e-mail confirmation", () => {
  test("without a code nothing is published", async () => {
    await sendCode();
    expect(await submit(form(null))).toEqual(error("code_required"));
    expect(await statusOf(TAG)).toBe("reserved");
  });

  test("the right code publishes the pet", async () => {
    expect(await submit(form(await sendCode()))).toEqual({ status: "success" });
    expect(await statusOf(TAG)).toBe("active");
    expect((await guardiansOf(TAG))[0].email).toBe(EMAIL);
  });

  test("a wrong code is refused before the picture is saved; the right one still works", async () => {
    const code = await sendCode();
    for (const wrong of [not(code), "12", "abcdef"]) {
      expect(await submit(form(wrong))).toEqual(error("code_wrong"));
    }
    expect(await statusOf(TAG)).toBe("reserved");
    expect(() => readdirSync(join(dir, "uploads"))).toThrow();
    expect(await submit(form(code))).toEqual({ status: "success" });
  });

  test("five wrong guesses lock the code, the right one included", async () => {
    const code = await sendCode();
    for (let i = 0; i < 4; i++) expect(await submit(form(not(code)))).toEqual(error("code_wrong"));
    expect(await submit(form(not(code)))).toEqual(error("code_locked"));
    expect(await submit(form(code))).toEqual(error("code_locked"));
    expect(await statusOf(TAG)).toBe("reserved");

    later(MINUTE + SECOND);
    expect(await submit(form(await sendCode()))).toEqual({ status: "success" });
  });

  test("parallel guesses can't outrun the limit", async () => {
    const code = await sendCode();
    const guesses = await Promise.all(
      Array.from({ length: 12 }, () => checkEmailCode({ tagId: TAG, email: EMAIL, code: not(code) })),
    );
    expect(guesses.filter((g) => !g.ok && g.error === "code_wrong")).toHaveLength(4);
    expect(await checkEmailCode({ tagId: TAG, email: EMAIL, code })).toEqual({ ok: false, error: "code_locked" });
  });

  test("a code expires after ten minutes", async () => {
    const code = await sendCode();
    later(10 * MINUTE);
    expect(await submit(form(code))).toEqual(error("code_expired"));
    expect(await statusOf(TAG)).toBe("reserved");
  });

  test("just before that it still works", async () => {
    const code = await sendCode();
    later(10 * MINUTE - SECOND);
    expect(await submit(form(code))).toEqual({ status: "success" });
  });

  test("a code works only once", async () => {
    const code = await sendCode();
    const first = await checkEmailCode({ tagId: TAG, email: EMAIL, code });
    const second = await checkEmailCode({ tagId: TAG, email: EMAIL, code });
    if (!first.ok || !second.ok) throw new Error("both checks should pass before the code is spent");
    expect(await first.consume()).toBe(true);
    expect(await second.consume()).toBe(false);
    expect(await submit(form(code))).toEqual(error("code_expired"));
  });

  test("of two submissions with the same code only one publishes", async () => {
    const code = await sendCode();
    const results = await Promise.all([submit(form(code)), submit(form(code))]);
    expect(results.filter((r) => r.status === "success")).toHaveLength(1);
  });

  test("a code is bound to the tag it was sent for", async () => {
    const code = await sendCode(EMAIL, TAG);
    expect(await submit(form(code), OTHER_TAG)).toEqual(error("code_expired"));
    expect(await statusOf(OTHER_TAG)).toBe("reserved");
  });

  test("and to the address", async () => {
    const code = await sendCode();
    expect(await submit(form(code, { g0_email: "outra@example.com" }))).toEqual(error("code_expired"));
    expect(await statusOf(TAG)).toBe("reserved");
  });

  test("asking again replaces the earlier code", async () => {
    const first = await sendCode();
    later(MINUTE + SECOND);
    let second = await sendCode();
    while (second === first) {
      later(60 * MINUTE);
      second = await sendCode();
    }
    expect(await submit(form(first))).toEqual(error("code_wrong"));
    expect(await submit(form(second))).toEqual({ status: "success" });
  });

  test("a picture that fails to upload doesn't spend the code", async () => {
    const code = await sendCode();
    spyOn(storage, "saveImage").mockRejectedValueOnce(new Error("storage down"));
    await expect(submit(form(code))).rejects.toThrow("storage down");
    expect(await submit(form(code))).toEqual({ status: "success" });
  });
});

describe("production without its configuration", () => {
  test("sends nothing without a secret, and counts nothing", async () => {
    spyOn(console, "error").mockImplementation(() => {});
    const env = process.env as Record<string, string | undefined>;
    const before = { NODE_ENV: env.NODE_ENV, EMAIL_CODE_SECRET: env.EMAIL_CODE_SECRET };
    try {
      env.NODE_ENV = "production";
      for (const secret of [undefined, "short"]) {
        if (secret) env.EMAIL_CODE_SECRET = secret;
        else delete env.EMAIL_CODE_SECRET;
        expect(await requestEmailCode(TAG, EMAIL, "pt-BR")).toEqual({ ok: false, error: "verification_unavailable" });
        expect(await submit(form("123456"))).toEqual(error("verification_unavailable"));
      }
      expect(mail.sent).toHaveLength(0);
      env.EMAIL_CODE_SECRET = "x".repeat(32);
      await sendCode();
    } finally {
      for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete env[name];
        else env[name] = value;
      }
    }
  });
});

describe("submitPet and a guardian shared between pets", () => {
  const NEW_PHONE = { g0_p0_phone: "(48) 98222-2222" };

  async function registerFirstPet() {
    expect(await submit(form(await sendCode()))).toEqual({ status: "success" });
    later(MINUTE + SECOND);
  }

  const phoneOf = async (tag: string, guardian = 0) => (await guardiansOf(tag))[guardian].phones[0].display;

  test("changing it asks first: nothing is saved and the code stays good", async () => {
    await registerFirstPet();
    const code = await sendCode(EMAIL, OTHER_TAG);

    expect(await submit(form(code, NEW_PHONE), OTHER_TAG)).toEqual({
      status: "confirm_shared",
      email: EMAIL,
      otherPets: 1,
    });
    expect(await statusOf(OTHER_TAG)).toBe("reserved");
    expect(await phoneOf(TAG)).toBe("(48) 98111-1111");

    const agreed = { ...NEW_PHONE, confirm_shared_update: EMAIL };
    expect(await submit(form(code, agreed), OTHER_TAG)).toEqual({ status: "success" });
    expect(await phoneOf(TAG)).toBe("(48) 98222-2222");
    expect(await phoneOf(OTHER_TAG)).toBe("(48) 98222-2222");
  });

  test("agreeing for another address doesn't count", async () => {
    await registerFirstPet();
    const code = await sendCode(EMAIL, OTHER_TAG);
    const result = await submit(form(code, { ...NEW_PHONE, confirm_shared_update: "outra@example.com" }), OTHER_TAG);
    expect(result.status).toBe("confirm_shared");
    expect(await statusOf(OTHER_TAG)).toBe("reserved");
  });

  test("the same contact changes nothing, so nothing is asked", async () => {
    await registerFirstPet();
    expect(await submit(form(await sendCode(EMAIL, OTHER_TAG)), OTHER_TAG)).toEqual({ status: "success" });
  });

  test("a wrong code learns nothing about the address", async () => {
    await registerFirstPet();
    const code = await sendCode(EMAIL, OTHER_TAG);
    expect(await submit(form(not(code), NEW_PHONE), OTHER_TAG)).toEqual(error("code_wrong"));
  });

  test("typing someone's address as a second guardian never touches their pets", async () => {
    await registerFirstPet();
    const intruder = "intruso@example.com";
    const data = form(await sendCode(intruder, OTHER_TAG), {
      g0_email: intruder,
      g0_name: "Intruso",
      g1_name: "Falso",
      g1_email: EMAIL,
      g1_p0_phone: "(11) 97777-7777",
      g1_p0_call: "on",
    });
    expect(await submit(data, OTHER_TAG)).toEqual({ status: "success" });
    expect(await phoneOf(TAG)).toBe("(48) 98111-1111");
    expect((await guardiansOf(TAG))[0].name).toBe("Maria");
  });
});
