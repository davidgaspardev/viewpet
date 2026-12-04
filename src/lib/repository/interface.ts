import type { Guardian, Pet, PetEntry, PetStatus } from "@/types/pet";

type PetEntrySummaryItem = {
  id: string;
  status: PetStatus;
  /** Only present once a pet has been registered. */
  name?: string;
};

type PetEntrySummary = PetEntrySummaryItem[];

export type RegisterOptions = {
  /**
   * The primary guardian's e-mail, passed only once the visitor proved they
   * read it. It lets the registration reuse and update that person's shared
   * guardian, which other pets of theirs publish too.
   */
  verifiedEmail?: string;
};

/** Production interface — the operations the request path actually needs. */
export interface PetRepository {
  getPetEntry(hashId: string): Promise<PetEntry>;
  /**
   * Publishes a pet into a `reserved` slot — the only write an anonymous
   * visitor may trigger. Resolves `false`, changing nothing, when the id is
   * unknown or already registered. The one thing it may change beyond this pet
   * is the shared guardian of `verifiedEmail`, and only when that is the
   * primary guardian's address.
   */
  registerPet(hashId: string, pet: Pet, options?: RegisterOptions): Promise<boolean>;
  /**
   * How many published pets would change if `guardian` were registered with its
   * e-mail verified: those sharing that guardian, when what they publish
   * differs from `guardian`; otherwise `0`.
   */
  countPetsAffectedBy(guardian: Guardian): Promise<number>;
  /** Unconditional write, for seed scripts and admin tooling. Never expose it to a public request. */
  setPet(hashId: string, pet: Pet): Promise<void>;
  /** Every id with its status, newest first. Ids stored with an unrecognised status are left out. */
  listPetEntries(): Promise<PetEntrySummary>;
}

/** Extends PetRepository with operations only needed by seed scripts and admin tooling. */
export interface Seedable extends PetRepository {
  /** Reserves an empty slot. Resolves `true` when newly reserved, `false` if the id already existed (left untouched). */
  reservePetId(hashId: string): Promise<boolean>;
  listPetIds(): Promise<string[]>;
}

export type { Pet, PetEntry, PetEntrySummary, PetEntrySummaryItem };
