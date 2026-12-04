import { ConsentRecord, Guardian, PetGender, PetSpecies, PetStatus } from "@/types/pet";
import { ObjectId } from "mongodb";


export type PetDoc = {
  _id: string;
  status: PetStatus;
  name?: string;
  pictureUrl?: string;
  birthdate?: string;
  birthdateApproximate?: boolean;
  gender?: PetGender;
  species?: PetSpecies;
  weightKg?: number;
  neutered?: boolean;
  breed?: string;
  allergies?: string[];
  about?: string;
  consent?: ConsentRecord;
  guardianIds?: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
};

export type GuardianDoc = {
  _id: ObjectId;
  name: string;
  /** Shared key: one document per e-mail. Written only by `setPet` (seed/admin). */
  email?: string;
  /**
   * E-mail of a guardian created by a public registration. Such a document
   * belongs to that one pet: it is outside the unique index on `email`, so an
   * anonymous visitor can never match, and rewrite, someone else's contact.
   */
  contactEmail?: string;
  phones: Guardian["phones"];
  social: Guardian["social"];
  createdAt: Date;
  updatedAt: Date;
};

export type LostEventDoc = {
  _id: ObjectId;
  petId: string;
  startedAt: string;
  endedAt: string | null;
  lastSeenLocation?: string;
  lastSeenAt?: string;
  alerts?: string[];
  createdAt: Date;
  updatedAt: Date;
};
