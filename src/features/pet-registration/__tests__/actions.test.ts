import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EmailProviderFactory } from "@/lib/email";
import { LocalEmailProvider } from "@/lib/email/local";
import { PetRepositoryFactory } from "@/lib/repository";
import { LocalPetRepository } from "@/lib/repository/local";
import { StorageProviderFactory } from "@/lib/storage/factory";
import { LocalStorageProvider } from "@/lib/storage/local";
import { VerificationStoreFactory } from "@/lib/verification";
import { LocalVerificationStore } from "@/lib/verification/local";

import { requestEmailCode, submitPet } from "../actions";

// Outside a Next request there is no cache to revalidate.
mock.module("next/cache", () => ({ revalidatePath: () => {} }));

const TAG = "38q9uymz5c43";

// Every test gets a throwaway database and upload folder, with `TAG` reserved.
let dir: string;
let repository: LocalPetRepository;
let mail: LocalEmailProvider;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "viewpet-actions-"));
  repository = new LocalPetRepository(join(dir, "db.json"));
  await repository.reservePetId(TAG);
  spyOn(PetRepositoryFactory, "getInstance").mockReturnValue(repository);
  spyOn(StorageProviderFactory, "getInstance").mockReturnValue(
    new LocalStorageProvider(join(dir, "uploads"), "/uploads"),
  );
  mail = new LocalEmailProvider(() => {});
  spyOn(EmailProviderFactory, "getInstance").mockReturnValue(mail);
  spyOn(VerificationStoreFactory, "getInstance").mockReturnValue(
    new LocalVerificationStore(join(dir, "verification.json")),
  );
});

afterEach(() => {
  mock.restore();
  rmSync(dir, { recursive: true, force: true });
});

/**
 * A picture the storage layer rejects (wrong type) before it writes anything.
 * It stands in for "the picture step": `invalid_picture_type` means validation
 * passed and the action went on to save the picture; any other error means it
 * stopped earlier, with nothing saved.
 */
const UNSAVEABLE_PICTURE = new File(["not an image"], "note.txt", { type: "text/plain" });

const VALID_FIELDS: Record<string, string> = {
  name: "Thor",
  gender: "male",
  species: "dog",
  birthdate: "2020-01-15",
  breed: "SRD",
  g0_name: "Maria",
  g0_email: "maria@example.com",
  g0_p0_phone: "(48) 98111-1111",
  g0_p0_call: "on",
  accept_terms: "on",
  accept_public: "on",
};

/** The valid form with `overrides` applied; a `null` value removes the field. */
function formWith(overrides: Record<string, string | null> = {}): FormData {
  const fields = { ...VALID_FIELDS, ...overrides };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== null) form.append(key, value);
  }
  form.append("picture", UNSAVEABLE_PICTURE);
  return form;
}

const submit = (form: FormData, id: string = TAG) => submitPet(id, { status: "idle" }, form);

/** The valid form with a picture the storage layer accepts. */
function saveableForm(overrides: Record<string, string> = {}): FormData {
  const form = formWith(overrides);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  form.set("picture", new File([png], "pet.png", { type: "image/png" }));
  return form;
}

/** The same, with the primary guardian's e-mail confirmed. */
async function confirmedForm(overrides: Record<string, string> = {}): Promise<FormData> {
  const form = saveableForm(overrides);
  await requestEmailCode(TAG, form.get("g0_email") as string, "pt-BR");
  form.set("email_code", mail.sent.at(-1)!.text.match(/\b\d{6}\b/)![0]);
  return form;
}

describe("submitPet tag availability", () => {
  const unavailable = { status: "error" as const, message: "tag_unavailable" };

  test("a reserved tag is registered", async () => {
    expect(await submit(await confirmedForm())).toEqual({ status: "success" });
    expect((await repository.getPetEntry(TAG)).status).toBe("active");
  });

  test("a registered tag cannot be registered again: data and picture stay", async () => {
    await submit(await confirmedForm());
    const before = await repository.getPetEntry(TAG);
    const uploads = readdirSync(join(dir, "uploads"));
    const again = saveableForm({ name: "Outro", g0_email: "outro@example.com" });
    again.set("picture", new File(["x"], "pet.gif", { type: "image/gif" }));

    expect(await submit(again)).toEqual(unavailable);
    expect(await repository.getPetEntry(TAG)).toEqual(before);
    expect(readdirSync(join(dir, "uploads"))).toEqual(uploads);
  });

  test("a tag that was never reserved is not created", async () => {
    expect(await submit(saveableForm(), "zzzzzzzzzz")).toEqual(unavailable);
    expect((await repository.getPetEntry("zzzzzzzzzz")).status).toBe("missing");
  });

  test("an id that is not a string of the right shape is refused", async () => {
    for (const id of ["../etc/passwd", [TAG], { $ne: null }]) {
      expect(await submit(saveableForm(), id as unknown as string)).toEqual(unavailable);
    }
  });
});

describe("submitPet consent", () => {
  test("a form with either box unticked is refused before anything else is processed", async () => {
    for (const field of ["accept_terms", "accept_public"]) {
      expect(await submit(formWith({ [field]: null }))).toEqual({
        status: "error",
        message: "consent_required",
      });
    }
  });

  test("it is refused even when the rest of the form is just as wrong: consent comes first", async () => {
    const result = await submit(formWith({ accept_terms: null, name: "", birthdate: "" }));
    expect(result).toEqual({ status: "error", message: "consent_required" });
  });

  test("anything but a ticked box does not count", async () => {
    for (const value of ["", "off", "false", "yes"]) {
      const result = await submit(formWith({ accept_public: value }));
      expect(result).toEqual({ status: "error", message: "consent_required" });
    }
  });
});

describe("submitPet validation", () => {
  test("a valid form gets as far as saving the picture", async () => {
    expect(await submit(formWith())).toEqual({ status: "error", message: "invalid_picture_type" });
  });

  test("the birthdate is optional: left out or blank, the form still gets as far as the picture", async () => {
    for (const birthdate of [null, "", "   "]) {
      expect(await submit(formWith({ birthdate }))).toEqual({
        status: "error",
        message: "invalid_picture_type",
      });
    }
  });

  test("one that was given is still checked, before the picture is saved", async () => {
    // A date derived from an age goes through the same check as a typed one.
    for (const bad of ["2020-02-31", "20/01/2020", "2999-01-01", "1800-01-01", "yesterday"]) {
      expect(await submit(formWith({ birthdate: bad }))).toEqual({
        status: "error",
        message: "invalid_birthdate",
      });
    }
  });

  test("name and gender stay required with no birthdate", async () => {
    const missing: Record<string, string | null>[] = [{ name: "" }, { gender: null }];
    for (const overrides of missing) {
      expect(await submit(formWith({ birthdate: null, ...overrides }))).toEqual({
        status: "error",
        message: "missing_fields",
      });
    }
  });

  test("a secondary guardian left completely empty is simply skipped", async () => {
    const result = await submit(formWith({ g1_name: "", g1_p0_phone: "" }));
    expect(result).toEqual({ status: "error", message: "invalid_picture_type" });
  });

  test("a secondary guardian with a phone but no name is an error, not silently dropped", async () => {
    const result = await submit(
      formWith({ g1_name: "", g1_p0_phone: "(11) 97777-7777", g1_p0_whatsapp: "on" }),
    );
    expect(result).toEqual({ status: "error", message: "missing_fields" });
  });

  test("a secondary guardian with a name but no phone is an error", async () => {
    const result = await submit(formWith({ g1_name: "João" }));
    expect(result).toEqual({ status: "error", message: "missing_fields" });
  });

  test("the primary guardian's e-mail is required, before the picture is saved", async () => {
    for (const email of [null, "", "   "]) {
      expect(await submit(formWith({ g0_email: email }))).toEqual({
        status: "error",
        message: "missing_fields",
      });
    }
  });

  test("an e-mail that isn't an address is rejected, whoever it belongs to", async () => {
    for (const bad of ["maria", "maria@", "maria@example", "ma ria@example.com", "@example.com"]) {
      expect(await submit(formWith({ g0_email: bad }))).toEqual({
        status: "error",
        message: "invalid_email",
      });
    }
    const secondary = await submit(
      formWith({ g1_name: "João", g1_p0_phone: "(11) 97777-7777", g1_p0_whatsapp: "on", g1_email: "joao" }),
    );
    expect(secondary).toEqual({ status: "error", message: "invalid_email" });
  });

  test("the secondary guardian's e-mail stays optional", async () => {
    const result = await submit(
      formWith({ g1_name: "João", g1_p0_phone: "(11) 97777-7777", g1_p0_whatsapp: "on", g1_email: "" }),
    );
    expect(result).toEqual({ status: "error", message: "invalid_picture_type" });
  });

  test("a number that can't be a Brazilian phone is rejected before the picture is saved", async () => {
    const result = await submit(formWith({ g0_p0_phone: "(48) 9811" }));
    expect(result).toEqual({ status: "error", message: "invalid_phone" });
  });

  test("a number with no way to reach it is rejected before the picture is saved", async () => {
    const result = await submit(formWith({ g0_p0_call: null }));
    expect(result).toEqual({ status: "error", message: "invalid_phone_channels" });
  });

  test("a missing species is rejected before the picture is saved", async () => {
    expect(await submit(formWith({ species: null }))).toEqual({
      status: "error",
      message: "missing_fields",
    });
  });

  test("an invalid weight is rejected before the picture is saved", async () => {
    expect(await submit(formWith({ weight: "-2" }))).toEqual({
      status: "error",
      message: "invalid_details",
    });
  });

  test("weight and neutered left empty are fine", async () => {
    expect(await submit(formWith({ weight: "", neutered: "" }))).toEqual({
      status: "error",
      message: "invalid_picture_type",
    });
  });

  test("breed is optional: a form without one gets as far as saving the picture", async () => {
    expect(await submit(formWith({ breed: null }))).toEqual({
      status: "error",
      message: "invalid_picture_type",
    });
    expect(await submit(formWith({ breed: "" }))).toEqual({
      status: "error",
      message: "invalid_picture_type",
    });
  });

  test("an over-long breed is rejected before the picture is saved", async () => {
    expect(await submit(formWith({ breed: "x".repeat(61) }))).toEqual({
      status: "error",
      message: "invalid_details",
    });
  });

  test("an over-long about text is rejected before the picture is saved", async () => {
    const result = await submit(formWith({ about: "x".repeat(501) }));
    expect(result).toEqual({ status: "error", message: "invalid_details" });
  });
});
