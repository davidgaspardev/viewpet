/**
 * Integration tests for MongoPetRepository using an in-memory MongoDB instance.
 * Run with: bun test src/lib/__tests__/mongodb.test.ts
 */

import { describe, expect, test, beforeAll, afterAll, afterEach, beforeEach } from "bun:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";
import { MongoPetRepository, resetMongoClient } from "../repository/mongodb/mongodb";
import type { Pet, Phone } from "@/types/pet";

let mongod: MongoMemoryServer;
let cleanupClient: MongoClient;

const COLLECTIONS = ["pets", "guardians", "lost_events"] as const;

function makePet(overrides: Partial<Pet> = {}): Pet {
  return {
    name: "Test Pet",
    pictureUrl: "https://example.com/pet.jpg",
    birthdate: "2020-01-01T00:00:00.000Z",
    status: "active",
    guardians: [
      {
        name: "Test Guardian",
        email: "guardian@example.com",
        phones: [
          {
            e164: "5511999999999",
            display: "(11) 99999-9999",
            channels: ["call", "whatsapp"],
          },
        ],
        social: {},
      },
    ],
    ...overrides,
  };
}

/** Writes a pets document straight to the collection, bypassing the repository (and its types). */
async function insertRawPet(doc: Record<string, unknown>): Promise<void> {
  const now = new Date();
  await cleanupClient
    .db("viewpet")
    .collection("pets")
    .insertOne({ createdAt: now, updatedAt: now, ...doc } as never);
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri() + "viewpet";
  cleanupClient = new MongoClient(mongod.getUri() + "viewpet");
  await cleanupClient.connect();
});

afterAll(async () => {
  await cleanupClient.close();
  await mongod.stop();
  delete process.env.MONGODB_URI;
});

beforeEach(async () => {
  // Drop collections and reset singleton so each test starts fresh
  const db = cleanupClient.db("viewpet");
  for (const name of COLLECTIONS) {
    await db.collection(name).drop().catch(() => {});
  }
  resetMongoClient();
});

describe("MongoPetRepository", () => {
  describe("getPetEntry", () => {
    test("returns missing for unknown hashId", async () => {
      const provider = new MongoPetRepository();
      const entry = await provider.getPetEntry("nonexistent");
      expect(entry.status).toBe("missing");
    });

    test("returns reserved for a reserved hashId", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("reserved1");
      const entry = await provider.getPetEntry("reserved1");
      expect(entry.status).toBe("reserved");
    });

    test("returns the pet status with pet data for a set pet", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({ name: "Lupe" });
      await provider.setPet("abc123", pet);
      const entry = await provider.getPetEntry("abc123");
      expect(entry.status).toBe("active");
      if ("pet" in entry) {
        expect(entry.pet.name).toBe("Lupe");
        expect(entry.pet.status).toBe("active");
        expect(entry.pet.guardians[0]?.name).toBe("Test Guardian");
      }
    });
  });

  describe("phone numbers", () => {
    test("several numbers keep their order and their own channels, Telegram included", async () => {
      const provider = new MongoPetRepository();
      const phones: Phone[] = [
        { e164: "5548981111111", display: "(48) 98111-1111", channels: ["call", "whatsapp"] },
        { e164: "5548982222222", display: "(48) 98222-2222", channels: ["telegram"] },
        { e164: "554833334444", channels: ["call", "whatsapp", "telegram"] },
      ];
      const pet = makePet({
        guardians: [{ name: "Test Guardian", email: "multi@example.com", phones, social: {} }],
      });
      await provider.setPet("phones1", pet);
      const entry = await provider.getPetEntry("phones1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.guardians[0].phones).toEqual(phones);
    });
  });

  describe("setPet", () => {
    test("stores and retrieves full pet profile", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({ name: "Mel" });
      await provider.setPet("mel123", pet);
      const entry = await provider.getPetEntry("mel123");
      expect(entry.status).toBe("active");
      if ("pet" in entry) expect(entry.pet).toEqual(pet);
    });

    test("overwrites existing pet data", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("dup1", makePet({ name: "Old" }));
      await provider.setPet("dup1", makePet({ name: "New" }));
      const entry = await provider.getPetEntry("dup1");
      if ("pet" in entry) expect(entry.pet.name).toBe("New");
    });

    test("upgrades a reserved slot to a registered pet", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot1");
      await provider.setPet("slot1", makePet({ name: "Upgraded" }));
      const entry = await provider.getPetEntry("slot1");
      expect(entry.status).toBe("active");
    });

    test("stores 'reserved' status as document field, not as pet status", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("check1");
      const raw = await cleanupClient
        .db("viewpet")
        .collection<{ _id: string; status: string }>("pets")
        .findOne({ _id: "check1" } as never);
      expect(raw?.status).toBe("reserved");
    });

    test("stored document has status from pet (active/lost), not 'reserved'", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("filled1", makePet({ status: "active" }));
      const raw = await cleanupClient
        .db("viewpet")
        .collection<{ _id: string; status: string }>("pets")
        .findOne({ _id: "filled1" } as never);
      expect(raw?.status).toBe("active");
    });
  });

  describe("registerPet", () => {
    const guardian = (display: string, e164: string) => ({
      name: "Tutor",
      email: "tutor@example.com",
      phones: [{ e164, display, channels: ["call" as const] }],
      social: {},
    });
    const owner = guardian("(11) 91111-1111", "5511911111111");
    const stranger = guardian("(11) 92222-2222", "5511922222222");
    const guardianDocs = () => cleanupClient.db("viewpet").collection("guardians").countDocuments();

    test("publishes a pet into a reserved slot, e-mail included", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot1");
      expect(await provider.registerPet("slot1", makePet({ guardians: [owner] }))).toBe(true);
      const entry = await provider.getPetEntry("slot1");
      expect(entry.status).toBe("active");
      if (entry.status === "active") expect(entry.pet.guardians).toEqual([owner]);
    });

    test("refuses an id that is already registered and changes nothing", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot1");
      await provider.registerPet("slot1", makePet({ name: "Original", guardians: [owner] }));
      expect(await provider.registerPet("slot1", makePet({ name: "Outro", guardians: [stranger] }))).toBe(false);
      const entry = await provider.getPetEntry("slot1");
      if (entry.status !== "active") throw new Error(entry.status);
      expect(entry.pet.name).toBe("Original");
      expect(entry.pet.guardians).toEqual([owner]);
      expect(await guardianDocs()).toBe(1);
    });

    test("refuses an id that was never reserved and creates nothing", async () => {
      const provider = new MongoPetRepository();
      expect(await provider.registerPet("ghost", makePet())).toBe(false);
      expect((await provider.getPetEntry("ghost")).status).toBe("missing");
      expect(await guardianDocs()).toBe(0);
    });

    test("another registration with the same e-mail leaves the first pet's contact alone", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("mine");
      await provider.reservePetId("theirs");
      await provider.registerPet("mine", makePet({ guardians: [owner] }));
      await provider.registerPet("theirs", makePet({ guardians: [stranger] }));
      const mine = await provider.getPetEntry("mine");
      if (mine.status !== "active") throw new Error(mine.status);
      expect(mine.pet.guardians).toEqual([owner]);
    });

    test("does not touch a shared (seeded) guardian with the same e-mail", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("seeded", makePet({ guardians: [owner] }));
      await provider.reservePetId("slot1");
      expect(await provider.registerPet("slot1", makePet({ guardians: [stranger] }))).toBe(true);
      const seeded = await provider.getPetEntry("seeded");
      if (seeded.status !== "active") throw new Error(seeded.status);
      expect(seeded.pet.guardians).toEqual([owner]);
    });

    test("two guardians typing the same e-mail are both kept", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot1");
      await provider.registerPet("slot1", makePet({ guardians: [owner, { ...stranger, name: "Outra" }] }));
      const entry = await provider.getPetEntry("slot1");
      if (entry.status !== "active") throw new Error(entry.status);
      expect(entry.pet.guardians.map((g) => g.name)).toEqual(["Tutor", "Outra"]);
    });

    test("of two concurrent registrations only one wins, with no leftover guardian", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot1");
      const results = await Promise.all([
        provider.registerPet("slot1", makePet({ guardians: [owner] })),
        provider.registerPet("slot1", makePet({ guardians: [stranger] })),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await guardianDocs()).toBe(1);
    });

    describe("with the primary guardian's e-mail confirmed", () => {
      const verified = { verifiedEmail: owner.email };
      const rawGuardians = () => cleanupClient.db("viewpet").collection("guardians").find().toArray();
      const guardiansOf = async (provider: MongoPetRepository, id: string) => {
        const entry = await provider.getPetEntry(id);
        if (entry.status !== "active") throw new Error(entry.status);
        return entry.pet.guardians;
      };

      async function reserved(...ids: string[]) {
        const provider = new MongoPetRepository();
        for (const id of ids) await provider.reservePetId(id);
        return provider;
      }

      test("writes the shared `email` key, and `contactEmail` for everyone else", async () => {
        const provider = await reserved("slot1");
        const second = { ...stranger, name: "Outra", email: "outra@example.com" };
        await provider.registerPet("slot1", makePet({ guardians: [owner, second] }), verified);
        const [first, other] = await rawGuardians().then((docs) =>
          docs.sort((a, b) => String(a.name).localeCompare(String(b.name))).reverse(),
        );
        expect(first).toMatchObject({ email: owner.email });
        expect(first).not.toHaveProperty("contactEmail");
        expect(other).toMatchObject({ contactEmail: "outra@example.com" });
        expect(other).not.toHaveProperty("email");
        expect(await guardiansOf(provider, "slot1")).toEqual([owner, second]);
      });

      test("two pets share one document, and the newer contact shows on both", async () => {
        const provider = await reserved("first", "second");
        await provider.registerPet("first", makePet({ guardians: [owner] }), verified);
        expect(await provider.countPetsAffectedBy(owner)).toBe(0);
        expect(await provider.countPetsAffectedBy(stranger)).toBe(1);

        await provider.registerPet("second", makePet({ guardians: [stranger] }), verified);
        expect(await guardianDocs()).toBe(1);
        expect(await guardiansOf(provider, "first")).toEqual([stranger]);
        expect(await guardiansOf(provider, "second")).toEqual([stranger]);
        expect(await provider.countPetsAffectedBy(owner)).toBe(2);
      });

      test("reuses a seeded guardian with that e-mail", async () => {
        const provider = await reserved("slot1");
        await provider.setPet("seeded", makePet({ guardians: [owner] }));
        await provider.registerPet("slot1", makePet({ guardians: [stranger] }), verified);
        expect(await guardianDocs()).toBe(1);
        expect(await guardiansOf(provider, "seeded")).toEqual([stranger]);
      });

      test("only the primary guardian: a confirmed address elsewhere changes nothing", async () => {
        const provider = await reserved("slot1");
        await provider.setPet("seeded", makePet({ guardians: [owner] }));
        const primary = { ...stranger, email: "intruso@example.com" };
        await provider.registerPet("slot1", makePet({ guardians: [primary, stranger] }), verified);
        expect(await guardiansOf(provider, "seeded")).toEqual([owner]);
        expect(await guardianDocs()).toBe(3);
      });

      test("a registration that loses the tag leaves the shared guardian alone", async () => {
        const provider = await reserved("slot1");
        await provider.setPet("seeded", makePet({ guardians: [owner] }));
        await provider.registerPet("slot1", makePet());
        const before = await guardianDocs();
        expect(await provider.registerPet("slot1", makePet({ guardians: [stranger] }), verified)).toBe(false);
        expect(await guardiansOf(provider, "seeded")).toEqual([owner]);
        expect(await guardianDocs()).toBe(before);
      });

      test("and one it had just created doesn't stay behind", async () => {
        const provider = new MongoPetRepository();
        expect(await provider.registerPet("ghost", makePet({ guardians: [owner] }), verified)).toBe(false);
        expect(await guardianDocs()).toBe(0);
      });
    });
  });

  describe("consent record", () => {
    const rawPet = (id: string) =>
      cleanupClient.db("viewpet").collection("pets").findOne({ _id: id } as never);
    const consent = {
      acceptedAt: "2026-11-13T15:30:00.000Z",
      termsVersion: "2026-11-13",
      privacyVersion: "2026-11-13",
    };

    test("is stored with the pet and loads back unchanged", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({ consent });
      await provider.setPet("consent1", pet);
      expect(await rawPet("consent1")).toMatchObject({ consent });
      const entry = await provider.getPetEntry("consent1");
      expect("pet" in entry && entry.pet).toEqual(pet);
    });

    test("a pet without one (registered before the terms) loads without one", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("noconsent1", makePet());
      expect(await rawPet("noconsent1")).not.toHaveProperty("consent");
      const entry = await provider.getPetEntry("noconsent1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.consent).toBeUndefined();
    });

    test("saving the pet again without one does not erase the proof", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("keep1", makePet({ consent }));
      await provider.setPet("keep1", makePet({ name: "Renamed" }));
      expect(await rawPet("keep1")).toMatchObject({ name: "Renamed", consent });
    });

    test("a new acceptance replaces the old one", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("renew1", makePet({ consent }));
      const newer = { ...consent, acceptedAt: "2027-01-02T10:00:00.000Z", termsVersion: "2027-01-01" };
      await provider.setPet("renew1", makePet({ consent: newer }));
      expect(await rawPet("renew1")).toMatchObject({ consent: newer });
    });
  });

  describe("breed, allergies and about", () => {
    const rawPet = (id: string) =>
      cleanupClient.db("viewpet").collection("pets").findOne({ _id: id } as never);

    test("round-trip through the provider", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({
        breed: "Shih Tzu",
        allergies: ["Frango", "Pólen"],
        about: "Calmo.\n\nAdora passear.",
      });
      await provider.setPet("details1", pet);
      const entry = await provider.getPetEntry("details1");
      expect("pet" in entry && entry.pet).toEqual(pet);
    });

    test("a pet saved without them stores none and loads without them", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("legacy1", makePet());
      const raw = await rawPet("legacy1");
      expect(raw).not.toHaveProperty("breed");
      expect(raw).not.toHaveProperty("allergies");
      expect(raw).not.toHaveProperty("about");
      const entry = await provider.getPetEntry("legacy1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.breed).toBeUndefined();
      expect(entry.pet.allergies).toBeUndefined();
      expect(entry.pet.about).toBeUndefined();
    });

    test("an empty allergies list is not stored", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("empty1", makePet({ breed: "SRD", allergies: [] }));
      expect(await rawPet("empty1")).not.toHaveProperty("allergies");
    });

    test("saving again without a field clears what was stored, instead of leaving it stale", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet(
        "clear1",
        makePet({ breed: "Beagle", allergies: ["Soja"], about: "Antigo." }),
      );
      await provider.setPet("clear1", makePet({ breed: "Beagle" }));
      const raw = await rawPet("clear1");
      expect(raw).toHaveProperty("breed", "Beagle");
      expect(raw).not.toHaveProperty("allergies");
      expect(raw).not.toHaveProperty("about");
    });

    test("saving again without a gender clears it too", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("gender1", makePet({ gender: "male" }));
      expect(await rawPet("gender1")).toHaveProperty("gender", "male");
      await provider.setPet("gender1", makePet());
      expect(await rawPet("gender1")).not.toHaveProperty("gender");
    });

    test("saving again with new values replaces the old ones", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("swap1", makePet({ breed: "Beagle", allergies: ["Soja"] }));
      await provider.setPet("swap1", makePet({ breed: "Poodle", allergies: ["Ovo", "Milho"] }));
      const entry = await provider.getPetEntry("swap1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.breed).toBe("Poodle");
      expect(entry.pet.allergies).toEqual(["Ovo", "Milho"]);
    });
  });

  describe("species, weight and neutered", () => {
    const rawPet = (id: string) =>
      cleanupClient.db("viewpet").collection("pets").findOne({ _id: id } as never);

    test("round-trip through the provider", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({ species: "dog", weightKg: 24.5, neutered: true });
      await provider.setPet("kind1", pet);
      const entry = await provider.getPetEntry("kind1");
      expect("pet" in entry && entry.pet).toEqual(pet);
    });

    test("`neutered: false` is stored and read back — not confused with not informed", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("kind2", makePet({ neutered: false }));
      expect(await rawPet("kind2")).toHaveProperty("neutered", false);
      const entry = await provider.getPetEntry("kind2");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.neutered).toBe(false);
    });

    test("a pet saved without them stores none and loads without them", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("kind3", makePet());
      const raw = await rawPet("kind3");
      for (const field of ["species", "weightKg", "neutered"]) {
        expect(raw).not.toHaveProperty(field);
      }
      const entry = await provider.getPetEntry("kind3");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.species).toBeUndefined();
      expect(entry.pet.weightKg).toBeUndefined();
      expect(entry.pet.neutered).toBeUndefined();
    });

    test("saving again without them clears what was stored, `false` included", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("kind4", makePet({ species: "cat", weightKg: 4, neutered: false }));
      await provider.setPet("kind4", makePet());
      const raw = await rawPet("kind4");
      for (const field of ["species", "weightKg", "neutered"]) {
        expect(raw).not.toHaveProperty(field);
      }
    });

    test("the birthdate is optional: none stored, none on read, and it loads", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("born1", makePet({ name: "Sem data", birthdate: undefined }));
      expect(await rawPet("born1")).not.toHaveProperty("birthdate");
      const entry = await provider.getPetEntry("born1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.name).toBe("Sem data");
      expect(entry.pet).not.toHaveProperty("birthdate");
    });

    test("saving again without a birthdate clears the one stored; with one, stores it", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("born2", makePet({ birthdate: "2024-01-08T00:00:00.000Z" }));
      expect((await rawPet("born2"))?.birthdate).toBe("2024-01-08T00:00:00.000Z");
      await provider.setPet("born2", makePet({ birthdate: undefined }));
      expect(await rawPet("born2")).not.toHaveProperty("birthdate");
    });

    test("an age-derived birthdate keeps its 'approximate' flag; saving again without it clears it", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("born3", makePet({ birthdateApproximate: true }));
      expect((await rawPet("born3"))?.birthdateApproximate).toBe(true);
      const entry = await provider.getPetEntry("born3");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.birthdateApproximate).toBe(true);

      await provider.setPet("born3", makePet());
      expect(await rawPet("born3")).not.toHaveProperty("birthdateApproximate");
      const again = await provider.getPetEntry("born3");
      if (!("pet" in again)) throw new Error("expected a pet");
      expect(again.pet).not.toHaveProperty("birthdateApproximate");
    });

    test("the flag is never stored, or loaded, without a birthdate", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("born4", makePet({ birthdate: undefined, birthdateApproximate: true }));
      expect(await rawPet("born4")).not.toHaveProperty("birthdateApproximate");
      await insertRawPet({
        _id: "born5",
        status: "active",
        name: "Odd",
        pictureUrl: "https://example.com/odd.jpg",
        birthdateApproximate: true,
        guardianIds: [],
      });
      const entry = await provider.getPetEntry("born5");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet).not.toHaveProperty("birthdateApproximate");
    });

    test("a species this build does not know is dropped on read, not shown", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("kind5", makePet({ species: "dog", weightKg: 5 }));
      await cleanupClient
        .db("viewpet")
        .collection("pets")
        .updateOne({ _id: "kind5" } as never, { $set: { species: "dragon" } });
      const entry = await provider.getPetEntry("kind5");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.species).toBeUndefined();
      expect(entry.pet.weightKg).toBe(5);
    });
  });

  describe("legacy `lostEvents` collection", () => {
    const legacyEvent = (petId: string) => ({
      _id: new ObjectId(),
      petId,
      startedAt: "2026-05-22T18:00:00.000Z",
      endedAt: null,
      lastSeenLocation: "Praça central",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    afterEach(async () => {
      await cleanupClient.db("viewpet").collection("lostEvents").drop().catch(() => {});
    });

    test("is renamed to lost_events on first connection, open events included", async () => {
      const db = cleanupClient.db("viewpet");
      await db.collection("lostEvents").insertOne(legacyEvent("old1") as never);
      await insertRawPet({
        _id: "old1",
        status: "lost",
        name: "Rex",
        pictureUrl: "/uploads/rex.jpg",
        birthdate: "2020-01-01T00:00:00.000Z",
        guardianIds: [],
      });

      const entry = await new MongoPetRepository().getPetEntry("old1");
      if (!("pet" in entry)) throw new Error("expected a pet");
      expect(entry.pet.lostEvent?.lastSeenLocation).toBe("Praça central");

      const names = (await db.listCollections().toArray()).map((c) => c.name);
      expect(names).toContain("lost_events");
      expect(names).not.toContain("lostEvents");
    });

    test("leaves an existing lost_events collection alone", async () => {
      const db = cleanupClient.db("viewpet");
      await db.collection("lost_events").insertOne(legacyEvent("new1") as never);
      await db.collection("lostEvents").insertOne(legacyEvent("old2") as never);

      await new MongoPetRepository().getPetEntry("anything");

      expect(await db.collection("lost_events").countDocuments({ petId: "new1" })).toBe(1);
      expect(await db.collection("lost_events").countDocuments({ petId: "old2" })).toBe(0);
      expect(await db.collection("lostEvents").countDocuments({ petId: "old2" })).toBe(1);
    });
  });

  describe("reservePetId", () => {
    test("reserves a new ID", async () => {
      const provider = new MongoPetRepository();
      expect(await provider.reservePetId("new1")).toBe(true);
      const entry = await provider.getPetEntry("new1");
      expect(entry.status).toBe("reserved");
    });

    test("reports false when the ID is already taken", async () => {
      const provider = new MongoPetRepository();
      expect(await provider.reservePetId("dup1")).toBe(true);
      expect(await provider.reservePetId("dup1")).toBe(false);
      await provider.setPet("dup2", makePet());
      expect(await provider.reservePetId("dup2")).toBe(false);
    });

    test("does not overwrite an existing registered pet", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet("existing1", makePet({ name: "Keep me" }));
      await provider.reservePetId("existing1");
      const entry = await provider.getPetEntry("existing1");
      expect(entry.status).toBe("active");
      if ("pet" in entry) expect(entry.pet.name).toBe("Keep me");
    });

    test("does not overwrite an existing reserved slot", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("slot2");
      await provider.reservePetId("slot2"); // second call is a no-op
      const ids = await provider.listPetIds();
      expect(ids.filter((id) => id === "slot2")).toHaveLength(1);
    });
  });

  describe("listPetIds", () => {
    test("returns empty array when collection is empty", async () => {
      const provider = new MongoPetRepository();
      expect(await provider.listPetIds()).toEqual([]);
    });

    test("returns all IDs regardless of status", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("id1");
      await provider.setPet("id2", makePet());
      const ids = await provider.listPetIds();
      expect(ids).toHaveLength(2);
      expect(ids).toContain("id1");
      expect(ids).toContain("id2");
    });
  });

  describe("unrecognised stored status", () => {
    const registered = {
      name: "Odd",
      pictureUrl: "https://example.com/odd.jpg",
      birthdate: "2020-01-01T00:00:00.000Z",
      guardianIds: [],
    };

    test("getPetEntry reports a doc with an unknown status as missing instead of publishing it", async () => {
      await insertRawPet({ _id: "odd1", status: "archived", ...registered });
      const provider = new MongoPetRepository();
      expect(await provider.getPetEntry("odd1")).toEqual({ status: "missing" });
    });

    test("getPetEntry reports a doc without a status as missing", async () => {
      await insertRawPet({ _id: "odd2", ...registered });
      const provider = new MongoPetRepository();
      expect(await provider.getPetEntry("odd2")).toEqual({ status: "missing" });
    });

    test("listPetEntries skips docs with an unknown status and keeps the rest", async () => {
      await insertRawPet({ _id: "odd3", status: "archived", ...registered });
      const provider = new MongoPetRepository();
      await provider.reservePetId("fine1");
      expect((await provider.listPetEntries()).map((e) => e.id)).toEqual(["fine1"]);
    });
  });

  describe("listPetEntries", () => {
    test("returns empty array when collection is empty", async () => {
      const provider = new MongoPetRepository();
      expect(await provider.listPetEntries()).toEqual([]);
    });

    test("returns correct status and name for each entry", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("reserved1");
      await provider.setPet("active1", makePet({ name: "Buddy" }));
      await provider.setPet(
        "lost1",
        makePet({
          name: "Rex",
          status: "lost",
          lostEvent: { startedAt: "2026-01-01T00:00:00.000Z", endedAt: null },
        }),
      );

      const entries = await provider.listPetEntries();
      expect(entries).toHaveLength(3);

      const reserved = entries.find((e) => e.id === "reserved1");
      expect(reserved?.status).toBe("reserved");
      expect(reserved?.name).toBeUndefined();

      const active = entries.find((e) => e.id === "active1");
      expect(active?.status).toBe("active");
      expect(active?.name).toBe("Buddy");

      const lost = entries.find((e) => e.id === "lost1");
      expect(lost?.status).toBe("lost");
      expect(lost?.name).toBe("Rex");
    });

    test("lists the newest entries first", async () => {
      const provider = new MongoPetRepository();
      await provider.reservePetId("older");
      await new Promise((resolve) => setTimeout(resolve, 5));
      await provider.reservePetId("newer");

      expect((await provider.listPetEntries()).map((e) => e.id)).toEqual(["newer", "older"]);
    });

    test("orders entries created in the same millisecond deterministically (by id, descending)", async () => {
      const at = new Date("2026-01-01T00:00:00.000Z");
      for (const id of ["b", "c", "a"]) {
        await insertRawPet({ _id: id, status: "reserved", createdAt: at, updatedAt: at });
      }
      const provider = new MongoPetRepository();
      expect((await provider.listPetEntries()).map((e) => e.id)).toEqual(["c", "b", "a"]);
    });

    test("does not break on docs that have no timestamps", async () => {
      await cleanupClient.db("viewpet").collection("pets").insertOne({ _id: "legacy", status: "reserved" } as never);
      const provider = new MongoPetRepository();
      expect((await provider.listPetEntries()).map((e) => e.id)).toEqual(["legacy"]);
    });
  });

  describe("multi-guardian behavior", () => {
    test("preserves guardian order on round-trip", async () => {
      const provider = new MongoPetRepository();
      const pet = makePet({
        guardians: [
          { name: "Primary", email: "primary@example.com", phones: [], social: {} },
          { name: "Secondary", email: "secondary@example.com", phones: [], social: {} },
        ],
      });
      await provider.setPet("ordered1", pet);
      const entry = await provider.getPetEntry("ordered1");
      expect(entry.status).toBe("active");
      if ("pet" in entry) {
        expect(entry.pet.guardians[0]?.name).toBe("Primary");
        expect(entry.pet.guardians[1]?.name).toBe("Secondary");
      }
    });

    test("dedup by email: two pets sharing a guardian share one guardian doc", async () => {
      const provider = new MongoPetRepository();
      const sharedGuardian = { name: "Shared", email: "shared@example.com", phones: [], social: {} };
      await provider.setPet("pet1", makePet({ name: "Pet One", guardians: [sharedGuardian] }));
      await provider.setPet("pet2", makePet({ name: "Pet Two", guardians: [sharedGuardian] }));

      const guardianCount = await cleanupClient
        .db("viewpet")
        .collection("guardians")
        .countDocuments({ email: "shared@example.com" });
      expect(guardianCount).toBe(1);
    });

    test("no-email guardian is cleaned up when pet is updated", async () => {
      const provider = new MongoPetRepository();
      const noEmail = { name: "No Email", phones: [], social: {} };
      await provider.setPet("pet-update", makePet({ guardians: [noEmail] }));

      const newGuardian = { name: "Replacement", email: "replacement@example.com", phones: [], social: {} };
      await provider.setPet("pet-update", makePet({ guardians: [newGuardian] }));

      const orphanCount = await cleanupClient
        .db("viewpet")
        .collection("guardians")
        .countDocuments({ email: { $exists: false } });
      expect(orphanCount).toBe(0);
    });

  });

  describe("lost event lifecycle", () => {
    test("opens an event when a pet transitions to lost and exposes it via pet.lostEvent", async () => {
      const provider = new MongoPetRepository();
      const startedAt = "2026-01-01T00:00:00.000Z";
      await provider.setPet(
        "lost1",
        makePet({
          status: "lost",
          lostEvent: { startedAt, endedAt: null, lastSeenLocation: "Parque" },
        }),
      );

      const entry = await provider.getPetEntry("lost1");
      expect(entry.status).toBe("lost");
      if ("pet" in entry) {
        expect(entry.pet.status).toBe("lost");
        expect(entry.pet.lostEvent?.startedAt).toBe(startedAt);
        expect(entry.pet.lostEvent?.endedAt).toBeNull();
        expect(entry.pet.lostEvent?.lastSeenLocation).toBe("Parque");
      }
    });

    test("closes the open event when the pet returns to active, preserving the doc as history", async () => {
      const provider = new MongoPetRepository();
      const startedAt = "2026-01-01T00:00:00.000Z";
      await provider.setPet(
        "lost2",
        makePet({
          status: "lost",
          lostEvent: { startedAt, endedAt: null, lastSeenLocation: "Parque" },
        }),
      );

      await provider.setPet("lost2", makePet({ status: "active" }));

      // pet.lostEvent is gone because there's no longer an OPEN event...
      const entry = await provider.getPetEntry("lost2");
      expect(entry.status).toBe("active");
      if ("pet" in entry) {
        expect(entry.pet.status).toBe("active");
        expect(entry.pet.lostEvent).toBeUndefined();
      }

      // ...but the doc survives in lostEvents with endedAt stamped.
      const events = await cleanupClient
        .db("viewpet")
        .collection<{ petId: string; startedAt: string; endedAt: string | null }>("lost_events")
        .find({ petId: "lost2" })
        .toArray();
      expect(events).toHaveLength(1);
      expect(events[0]?.startedAt).toBe(startedAt);
      expect(events[0]?.endedAt).not.toBeNull();
    });

    test("updating an open event preserves startedAt and updates mutable fields", async () => {
      const provider = new MongoPetRepository();
      const originalStart = "2026-01-01T00:00:00.000Z";
      await provider.setPet(
        "lost3",
        makePet({
          status: "lost",
          lostEvent: { startedAt: originalStart, endedAt: null, lastSeenLocation: "A" },
        }),
      );

      // Re-set with a different startedAt and a new location.
      await provider.setPet(
        "lost3",
        makePet({
          status: "lost",
          lostEvent: {
            startedAt: "2099-12-31T00:00:00.000Z",
            endedAt: null,
            lastSeenLocation: "B",
          },
        }),
      );

      const entry = await provider.getPetEntry("lost3");
      if ("pet" in entry) {
        // startedAt of an open event is never overwritten
        expect(entry.pet.lostEvent?.startedAt).toBe(originalStart);
        expect(entry.pet.lostEvent?.lastSeenLocation).toBe("B");
      }

      // Still exactly one event for this pet — no duplicate insert
      const count = await cleanupClient
        .db("viewpet")
        .collection("lost_events")
        .countDocuments({ petId: "lost3" });
      expect(count).toBe(1);
    });

    test("a pet that goes missing twice has two events, the older one resolved", async () => {
      const provider = new MongoPetRepository();
      await provider.setPet(
        "lost4",
        makePet({
          status: "lost",
          lostEvent: { startedAt: "2025-01-01T00:00:00.000Z", endedAt: null },
        }),
      );
      await provider.setPet("lost4", makePet({ status: "active" }));
      await provider.setPet(
        "lost4",
        makePet({
          status: "lost",
          lostEvent: { startedAt: "2026-06-01T00:00:00.000Z", endedAt: null },
        }),
      );

      const events = await cleanupClient
        .db("viewpet")
        .collection<{ petId: string; startedAt: string; endedAt: string | null }>("lost_events")
        .find({ petId: "lost4" })
        .sort({ startedAt: 1 })
        .toArray();
      expect(events).toHaveLength(2);
      expect(events[0]?.endedAt).not.toBeNull(); // first one resolved
      expect(events[1]?.endedAt).toBeNull(); // current one still open
    });
  });
});
