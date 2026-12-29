/**
 * Composition root for e-mail confirmation storage. It follows
 * `DATABASE_PROVIDER`: the codes live wherever the pets do.
 */

import type { VerificationStore } from "./interface";
import { LocalVerificationStore } from "./local";
import { MongoVerificationStore } from "./mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _verificationStoreFactory: VerificationStoreFactory | undefined;
}

export class VerificationStoreFactory {
  private readonly store: VerificationStore;

  private constructor() {
    this.store =
      process.env.DATABASE_PROVIDER === "mongodb"
        ? new MongoVerificationStore()
        : new LocalVerificationStore();
  }

  /** Returns the active store, creating the singleton on first call. */
  static getInstance(): VerificationStore {
    globalThis._verificationStoreFactory ??= new VerificationStoreFactory();
    return globalThis._verificationStoreFactory.store;
  }

  /** Clears the singleton — used by tests between cases. */
  static reset(): void {
    globalThis._verificationStoreFactory = undefined;
  }
}
