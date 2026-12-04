/**
 * The one MongoDB connection of the process, shared by every adapter that uses
 * the database (pets and e-mail confirmation).
 *
 * `MONGODB_URI` — connection string (default: mongodb://localhost:27017/viewpet).
 */

import { MongoClient, type Db } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  // eslint-disable-next-line no-var
  var _mongoDbName: string | undefined;
}

export async function mongoDatabase(): Promise<Db> {
  if (!globalThis._mongoClientPromise) {
    const uri = process.env.MONGODB_URI ?? "mongodb://localhost:27017/viewpet";
    globalThis._mongoDbName = new URL(uri).pathname.slice(1) || "viewpet";
    globalThis._mongoClientPromise = new MongoClient(uri).connect();
  }

  const client = await globalThis._mongoClientPromise;
  return client.db(globalThis._mongoDbName ?? "viewpet");
}

/** Forgets the connection, so tests can point at a fresh URI. */
export function resetMongoConnection(): void {
  globalThis._mongoClientPromise = undefined;
  globalThis._mongoDbName = undefined;
}
