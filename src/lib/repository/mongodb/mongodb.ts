/**
 * MongoDB implementation of the repository interface.
 *
 * Three collections
 * ─────────────────
 *   pets:
 *     {
 *       _id: hashId,                 // the opaque QR id, used as primary key
 *       status: "reserved" | "active" | "lost",
 *       // when status !== "reserved":
 *       name, pictureUrl, birthdate?, gender?,
 *       birthdateApproximate?,       // true when the birthdate was derived from an age; absent otherwise
 *       species?,                    // "dog" | "cat" | … — the key only; absent on legacy pets
 *       weightKg?, neutered?,        // number (kg) / boolean; absent = not informed (`false` is stored)
 *       breed?, allergies?, about?,  // optional details; absent when not provided
 *       consent?,                    // { acceptedAt, termsVersion, privacyVersion }; absent on
 *                                    // pets registered before the terms existed
 *       guardianIds: ObjectId[],     // ordered; [0] = primary
 *       createdAt, updatedAt,
 *     }
 *
 *   guardians:
 *     {
 *       _id: ObjectId,
 *       name, email?, phones, social,
 *       createdAt, updatedAt,
 *     }
 *
 *   lost_events:
 *     {
 *       _id: ObjectId,
 *       petId: hashId,               // FK to pets._id
 *       startedAt: ISO-8601,         // when the pet went missing
 *       endedAt: ISO-8601 | null,    // when found; null while still open
 *       lastSeenLocation?, lastSeenAt?, alerts?,
 *       createdAt, updatedAt,
 *     }
 *
 * Reads of `/tag/<hashId>` use $lookup to assemble the full Pet in a single
 * round-trip. `setPet` (seed/admin) dedups guardians by `email`, so a couple
 * with two pets shares one Guardian document. `registerPet` (public form) does
 * so only for the primary guardian whose e-mail was confirmed; every other
 * guardian gets a new document owned by that pet alone, with `contactEmail`.
 * The current open lost event (if any) is
 * looked up by `(petId, endedAt: null)` and exposed as `pet.lostEvent`. Past
 * resolved events stay in the collection as history.
 *
 * The connection comes from `lib/mongo-client` (`MONGODB_URI`).
 */

import { ObjectId, type Collection, type Db } from "mongodb";
import { mongoDatabase, resetMongoConnection } from "../../mongo-client";
import { sameContact } from "../../utils/same-contact";
import type { Seedable, Pet, PetEntry, PetEntrySummary, RegisterOptions } from "../interface";
import {
  isPetSpecies,
  isPetStatus,
  isRegisteredStatus,
  type Guardian,
  type LostEvent,
} from "@/types/pet";
import { PetDoc, GuardianDoc, LostEventDoc } from "./dto";

type Collections = {
  pets: Collection<PetDoc>;
  guardians: Collection<GuardianDoc>;
  lostEvents: Collection<LostEventDoc>;
};

declare global {
  // eslint-disable-next-line no-var
  var _mongoIndexesPromise: Promise<void> | undefined;
}

/** Exposed for testing — resets the singleton so tests can inject a fresh URI. */
export function resetMongoClient(): void {
  resetMongoConnection();
  globalThis._mongoIndexesPromise = undefined;
}

export class MongoPetRepository implements Seedable {
  private static readonly PETS = "pets";
  private static readonly GUARDIANS = "guardians";
  private static readonly LOST_EVENTS = "lost_events";
  /** Former name of `LOST_EVENTS`; see `migrateLegacyLostEvents`. */
  private static readonly LEGACY_LOST_EVENTS = "lostEvents";

  // ── Private infrastructure ────────────────────────────────────────────────

  private async db(): Promise<Collections> {
    const database = await mongoDatabase();

    // Cache the promise so concurrent first-calls share one ensureIndexes run.
    // On rejection the cache is cleared so the next call retries rather than
    // re-throwing the same failed promise for the lifetime of the process.
    if (!globalThis._mongoIndexesPromise) {
      globalThis._mongoIndexesPromise = this.ensureIndexes(database).catch((err) => {
        globalThis._mongoIndexesPromise = undefined;
        throw err;
      });
    }
    await globalThis._mongoIndexesPromise;

    return {
      pets: database.collection<PetDoc>(MongoPetRepository.PETS),
      guardians: database.collection<GuardianDoc>(MongoPetRepository.GUARDIANS),
      lostEvents: database.collection<LostEventDoc>(MongoPetRepository.LOST_EVENTS),
    };
  }

  /**
   * The lost-events collection used to be called `lostEvents`. Rename it in
   * place (its documents and indexes go with it) so open events and history
   * written before the rename are still found. A no-op once renamed, or on a
   * database that never had the old name. A failure is logged, not thrown:
   * the app keeps working, just without the old events.
   */
  private async migrateLegacyLostEvents(database: Db): Promise<void> {
    try {
      const names = new Set(
        (await database.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name),
      );
      if (names.has(MongoPetRepository.LEGACY_LOST_EVENTS) && !names.has(MongoPetRepository.LOST_EVENTS)) {
        await database.renameCollection(
          MongoPetRepository.LEGACY_LOST_EVENTS,
          MongoPetRepository.LOST_EVENTS,
        );
      }
    } catch (err) {
      console.warn(
        `[Repository] Could not rename "${MongoPetRepository.LEGACY_LOST_EVENTS}" to "${MongoPetRepository.LOST_EVENTS}":`,
        err,
      );
    }
  }

  private async ensureIndexes(database: Db): Promise<void> {
    await this.migrateLegacyLostEvents(database);
    await database
      .collection<GuardianDoc>(MongoPetRepository.GUARDIANS)
      .createIndex(
        { email: 1 },
        { unique: true, partialFilterExpression: { email: { $type: "string" } } },
      );
    await database
      .collection<PetDoc>(MongoPetRepository.PETS)
      .createIndex({ guardianIds: 1 });
    await database
      .collection<PetDoc>(MongoPetRepository.PETS)
      .createIndex({ status: 1 });
    // Compound index for the "open event for this pet" lookup. The query
    // shape is `{ petId, endedAt: null }`, so petId leads and endedAt
    // follows — that order makes the index usable both for the open-event
    // probe and for "all events for this pet" history queries.
    await database
      .collection<LostEventDoc>(MongoPetRepository.LOST_EVENTS)
      .createIndex({ petId: 1, endedAt: 1 });
    // Enforce at most one open event per pet at the DB level. The partial
    // filter restricts uniqueness to documents where endedAt is null (open),
    // so closed events (endedAt: string) are not subject to the constraint.
    await database
      .collection<LostEventDoc>(MongoPetRepository.LOST_EVENTS)
      .createIndex(
        { petId: 1 },
        { unique: true, partialFilterExpression: { endedAt: null } },
      );
  }

  /**
   * Upsert a guardian — by email when present (dedup) or by inserting a fresh
   * document when not. Returns the resulting _id.
   */
  private static async upsertGuardian(
    guardians: Collection<GuardianDoc>,
    guardian: Guardian,
    now: Date,
  ): Promise<ObjectId> {
    if (guardian.email) {
      const result = await guardians.findOneAndUpdate(
        { email: guardian.email },
        {
          $set: {
            name: guardian.name,
            email: guardian.email,
            phones: guardian.phones,
            social: guardian.social,
            updatedAt: now,
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true, returnDocument: "after" },
      );
      if (!result) throw new Error("Failed to upsert guardian");
      return result._id;
    }

    // No email → can't dedup. Always insert.
    const insert = await guardians.insertOne({
      _id: new ObjectId(),
      name: guardian.name,
      phones: guardian.phones,
      social: guardian.social,
      createdAt: now,
      updatedAt: now,
    });
    return insert.insertedId;
  }

  /**
   * Reconcile the lost-event lifecycle for a pet against the new desired state.
   *
   * - status === "lost": ensure there's exactly one open event for this pet.
   *   Updates the existing open event's mutable fields if one is already there;
   *   otherwise inserts a new one. `startedAt` of an open event is never
   *   overwritten — it preserves the original moment the pet went missing.
   * - status === "active": close any open events for this pet by stamping
   *   `endedAt = now`. The documents stay in the collection as history.
   */
  private static async reconcileLostEvent(
    lostEvents: Collection<LostEventDoc>,
    hashId: string,
    pet: Pet,
    now: Date,
  ): Promise<void> {
    if (pet.status === "lost") {
      const input: LostEvent = pet.lostEvent ?? {
        startedAt: now.toISOString(),
        endedAt: null,
      };

      const mutableFields = {
        ...(input.lastSeenLocation !== undefined
          ? { lastSeenLocation: input.lastSeenLocation }
          : {}),
        ...(input.lastSeenAt !== undefined ? { lastSeenAt: input.lastSeenAt } : {}),
        ...(input.alerts !== undefined ? { alerts: input.alerts } : {}),
      };

      // Atomic upsert: if an open event already exists update its mutable
      // fields; otherwise create a new one. Combined with the partial unique
      // index on { petId } where endedAt: null this guarantees at most one
      // open event per pet even under concurrent writes.
      await lostEvents.updateOne(
        { petId: hashId, endedAt: null },
        {
          $set: { ...mutableFields, updatedAt: now },
          $setOnInsert: {
            _id: new ObjectId(),
            petId: hashId,
            startedAt: input.startedAt,
            endedAt: null,
            createdAt: now,
          },
        },
        { upsert: true },
      );
      return;
    }

    // status === "active" → close any open event (preserve history).
    await lostEvents.updateMany(
      { petId: hashId, endedAt: null },
      { $set: { endedAt: now.toISOString(), updatedAt: now } },
    );
  }

  /** The `$set` / `$unset` that replaces a pet's profile — shared by `registerPet` and `setPet`. */
  private static petUpdate(pet: Pet, guardianIds: ObjectId[], now: Date) {
    return {
      $set: {
        status: pet.status,
        name: pet.name,
        pictureUrl: pet.pictureUrl,
        ...(pet.birthdate ? { birthdate: pet.birthdate } : {}),
        ...(pet.birthdate && pet.birthdateApproximate ? { birthdateApproximate: true } : {}),
        ...(pet.gender ? { gender: pet.gender } : {}),
        ...(pet.species ? { species: pet.species } : {}),
        ...(pet.weightKg !== undefined ? { weightKg: pet.weightKg } : {}),
        ...(pet.neutered !== undefined ? { neutered: pet.neutered } : {}),
        ...(pet.breed ? { breed: pet.breed } : {}),
        ...(pet.allergies?.length ? { allergies: pet.allergies } : {}),
        ...(pet.about ? { about: pet.about } : {}),
        // Proof of consent is only ever written, never cleared: saving a pet
        // that carries none (a script, a seed) must not erase it.
        ...(pet.consent ? { consent: pet.consent } : {}),
        guardianIds,
        updatedAt: now,
      },
      $unset: {
        // Legacy: clear any embedded `lostInfo` field from the pre-collection
        // schema. Safe to run unconditionally — it's a no-op when the field
        // isn't there. Can be removed once all production docs are migrated.
        lostInfo: "",
        // The optional fields are replaced wholesale: saving a pet without
        // one clears what an earlier save stored, instead of leaving it stale.
        ...(pet.birthdate ? {} : { birthdate: "" }),
        ...(pet.birthdate && pet.birthdateApproximate ? {} : { birthdateApproximate: "" }),
        ...(pet.gender ? {} : { gender: "" }),
        ...(pet.species ? {} : { species: "" }),
        ...(pet.weightKg !== undefined ? {} : { weightKg: "" }),
        ...(pet.neutered !== undefined ? {} : { neutered: "" }),
        ...(pet.breed ? {} : { breed: "" }),
        ...(pet.allergies?.length ? {} : { allergies: "" }),
        ...(pet.about ? {} : { about: "" }),
      } as Record<string, "">,
    };
  }

  // ── IPetRepository ────────────────────────────────────────────────────────

  async getPetEntry(hashId: string): Promise<PetEntry> {
    const { pets } = await this.db();

    const docs = await pets
      .aggregate<
        PetDoc & {
          guardians?: GuardianDoc[];
          openLostEvents?: LostEventDoc[];
        }
      >([
        { $match: { _id: hashId } },
        {
          $lookup: {
            from: MongoPetRepository.GUARDIANS,
            localField: "guardianIds",
            foreignField: "_id",
            as: "guardians",
          },
        },
        {
          $lookup: {
            from: MongoPetRepository.LOST_EVENTS,
            let: { pid: "$_id" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$petId", "$$pid"] },
                      { $eq: ["$endedAt", null] },
                    ],
                  },
                },
              },
              { $sort: { startedAt: -1 } },
              { $limit: 1 },
            ],
            as: "openLostEvents",
          },
        },
      ])
      .toArray();

    const doc = docs[0];
    if (!doc) return { status: "missing" };
    if (doc.status === "reserved") return { status: "reserved" };
    // The collection is untyped at runtime: never publish a doc whose status
    // we don't recognise (hand-edited, or written by a newer version).
    if (!isRegisteredStatus(doc.status)) return { status: "missing" };

    // Preserve the original order encoded in guardianIds (lookup result is unordered)
    const byId = new Map(
      (doc.guardians ?? []).map((g) => [g._id.toString(), guardianDocToProfile(g)]),
    );
    const guardians = (doc.guardianIds ?? [])
      .map((id) => byId.get(id.toString()))
      .filter((g): g is Guardian => Boolean(g));

    if (!doc.name || !doc.pictureUrl) {
      throw new Error(
        `Pet "${hashId}" has status "${doc.status}" but is missing required fields (name/pictureUrl).`,
      );
    }

    const openEvent = doc.openLostEvents?.[0];

    const pet: Pet = {
      name: doc.name,
      pictureUrl: doc.pictureUrl,
      ...(doc.birthdate ? { birthdate: doc.birthdate } : {}),
      ...(doc.birthdate && doc.birthdateApproximate === true ? { birthdateApproximate: true as const } : {}),
      status: doc.status,
      ...(doc.gender ? { gender: doc.gender } : {}),
      // A species this build doesn't know (written by a newer deploy) is dropped, not shown.
      ...(isPetSpecies(doc.species) ? { species: doc.species } : {}),
      ...(typeof doc.weightKg === "number" && doc.weightKg > 0 ? { weightKg: doc.weightKg } : {}),
      // Tri-state: `false` must survive the round-trip, so test the type, not truthiness.
      ...(typeof doc.neutered === "boolean" ? { neutered: doc.neutered } : {}),
      ...(doc.breed ? { breed: doc.breed } : {}),
      ...(doc.allergies?.length ? { allergies: doc.allergies } : {}),
      ...(doc.about ? { about: doc.about } : {}),
      ...(doc.consent ? { consent: doc.consent } : {}),
      ...(openEvent ? { lostEvent: lostEventDocToEntity(openEvent) } : {}),
      guardians,
    };
    return { status: pet.status, pet };
  }

  /**
   * The id of the shared guardian of a confirmed e-mail, creating it when there
   * is none. An existing one is left as it is: the caller updates it only after
   * the registration went through.
   */
  private static async ensureSharedGuardian(
    guardians: Collection<GuardianDoc>,
    guardian: Guardian & { email: string },
    now: Date,
  ): Promise<{ id: ObjectId; created: boolean }> {
    const candidate = new ObjectId();
    const doc = await guardians.findOneAndUpdate(
      { email: guardian.email },
      {
        $setOnInsert: {
          _id: candidate,
          name: guardian.name,
          email: guardian.email,
          phones: guardian.phones,
          social: guardian.social,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!doc) throw new Error("Failed to upsert guardian");
    return { id: doc._id, created: doc._id.equals(candidate) };
  }

  async registerPet(hashId: string, pet: Pet, { verifiedEmail }: RegisterOptions = {}): Promise<boolean> {
    const { pets, guardians, lostEvents } = await this.db();
    const now = new Date();

    const [primary] = pet.guardians;
    const confirmed =
      verifiedEmail && primary?.email === verifiedEmail ? { ...primary, email: verifiedEmail } : undefined;
    const shared = confirmed
      ? await MongoPetRepository.ensureSharedGuardian(guardians, confirmed, now)
      : undefined;

    // Everyone else is unproven: always this pet's own documents, never looked
    // up by e-mail (see `GuardianDoc.contactEmail`).
    const docs = pet.guardians.slice(confirmed ? 1 : 0).map((g) => ({
      _id: new ObjectId(),
      name: g.name,
      ...(g.email ? { contactEmail: g.email } : {}),
      phones: g.phones,
      social: g.social,
      createdAt: now,
      updatedAt: now,
    }));
    const ownIds = docs.map((doc) => doc._id);
    if (docs.length > 0) await guardians.insertMany(docs);

    // The status filter makes check-and-write one atomic step: of two
    // concurrent registrations only one matches. No upsert, so an id that was
    // never reserved stays unknown.
    const result = await pets.updateOne(
      { _id: hashId, status: "reserved" },
      MongoPetRepository.petUpdate(pet, shared ? [shared.id, ...ownIds] : ownIds, now),
    );
    if (result.matchedCount === 0) {
      await guardians.deleteMany({ _id: { $in: ownIds } });
      if (shared?.created && (await pets.countDocuments({ guardianIds: shared.id })) === 0) {
        await guardians.deleteOne({ _id: shared.id });
      }
      return false;
    }

    if (confirmed && shared) {
      await guardians.updateOne(
        { _id: shared.id },
        { $set: { name: confirmed.name, phones: confirmed.phones, social: confirmed.social, updatedAt: now } },
      );
    }

    await MongoPetRepository.reconcileLostEvent(lostEvents, hashId, pet, now);
    return true;
  }

  async countPetsAffectedBy(guardian: Guardian): Promise<number> {
    if (!guardian.email) return 0;
    const { pets, guardians } = await this.db();
    const doc = await guardians.findOne({ email: guardian.email });
    if (!doc || sameContact(guardianDocToProfile(doc), guardian)) return 0;
    return pets.countDocuments({ guardianIds: doc._id, status: { $in: ["active", "lost"] } });
  }

  async setPet(hashId: string, pet: Pet): Promise<void> {
    const { pets, guardians, lostEvents } = await this.db();
    const now = new Date();

    // Read old guardianIds before writing so we can clean up replaced no-email
    // guardians. Email-keyed guardians are shared across pets — never delete them.
    // NOTE: guardian upserts and the pet write are not wrapped in a transaction.
    // If the process dies between steps, email-keyed guardians are idempotent on
    // retry; no-email ones may accumulate until the next successful setPet cleans
    // them up. Wrap in a session/transaction when a replica set is available.
    const oldPetDoc = await pets.findOne({ _id: hashId }, { projection: { guardianIds: 1 } });
    const oldGuardianIds: ObjectId[] = oldPetDoc?.guardianIds ?? [];

    // Deduplicate by email so two guardians with the same email in the input
    // don't produce duplicate _ids in guardianIds (which would cause $lookup
    // to return fewer docs than expected on read).
    const seen = new Set<string>();
    const uniqueGuardians = pet.guardians.filter((g) => {
      if (!g.email) return true;
      if (seen.has(g.email)) return false;
      seen.add(g.email);
      return true;
    });

    const guardianIds: ObjectId[] = [];
    for (const guardian of uniqueGuardians) {
      const id = await MongoPetRepository.upsertGuardian(guardians, guardian, now);
      guardianIds.push(id);
    }

    // Delete no-email guardian docs that are no longer referenced by this pet.
    const newIdSet = new Set(guardianIds.map((id) => id.toString()));
    const orphanIds = oldGuardianIds.filter((id) => !newIdSet.has(id.toString()));
    if (orphanIds.length > 0) {
      await guardians.deleteMany({ _id: { $in: orphanIds }, email: { $exists: false } });
    }

    await pets.updateOne(
      { _id: hashId },
      { ...MongoPetRepository.petUpdate(pet, guardianIds, now), $setOnInsert: { createdAt: now } },
      { upsert: true },
    );

    await MongoPetRepository.reconcileLostEvent(lostEvents, hashId, pet, now);
  }

  // ── ISeedable ─────────────────────────────────────────────────────────────

  async reservePetId(hashId: string): Promise<boolean> {
    const { pets } = await this.db();
    const now = new Date();
    const result = await pets.updateOne(
      { _id: hashId },
      {
        $setOnInsert: {
          _id: hashId,
          status: "reserved" as const,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    // $setOnInsert makes the upsert atomic: only the caller that actually
    // inserted the document sees upsertedCount === 1.
    return result.upsertedCount === 1;
  }

  async listPetIds(): Promise<string[]> {
    const { pets } = await this.db();
    const docs = await pets.find({}, { projection: { _id: 1 } }).toArray();
    return docs.map((d) => d._id);
  }

  async listPetEntries(): Promise<PetEntrySummary> {
    const { pets } = await this.db();
    const docs = await pets
      .find({}, { projection: { _id: 1, status: 1, name: 1 } })
      // Millisecond timestamps collide when a batch is reserved in a burst;
      // the id tie-break keeps the order stable between requests.
      .sort({ createdAt: -1, _id: -1 })
      .toArray();

    const entries: PetEntrySummary = [];
    for (const doc of docs) {
      if (isPetStatus(doc.status)) {
        entries.push({ id: doc._id, status: doc.status, ...(doc.name ? { name: doc.name } : {}) });
      } else {
        console.warn(`[Repository] Skipping "${doc._id}": unrecognised status ${JSON.stringify(doc.status)}`);
      }
    }
    return entries;
  }
}

function guardianDocToProfile(doc: GuardianDoc): Guardian {
  const email = doc.email ?? doc.contactEmail;
  return {
    name: doc.name,
    ...(email ? { email } : {}),
    phones: doc.phones,
    social: doc.social,
  };
}

function lostEventDocToEntity(doc: LostEventDoc): LostEvent {
  return {
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    ...(doc.lastSeenLocation !== undefined ? { lastSeenLocation: doc.lastSeenLocation } : {}),
    ...(doc.lastSeenAt !== undefined ? { lastSeenAt: doc.lastSeenAt } : {}),
    ...(doc.alerts !== undefined ? { alerts: doc.alerts } : {}),
  };
}
