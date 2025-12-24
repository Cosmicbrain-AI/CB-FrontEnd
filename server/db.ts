import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "@shared/schema";

let pool: Pool | undefined;
let db: ReturnType<typeof drizzle<typeof schema>> | undefined;

/**
 * Lazily create a Postgres connection pool and Drizzle DB handle.
 *
 * We keep this lazy so local dev (memory storage) and unit tests do not
 * require `DATABASE_URL`.
 */
export function getDb() {
  if (db) return db;

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set (required for DB storage backend)");
  }

  pool = new Pool({ connectionString: databaseUrl });
  db = drizzle(pool, { schema });
  return db;
}

/**
 * Close the DB pool (useful for tests).
 */
export async function closeDb() {
  if (pool) {
    await pool.end();
  }
  pool = undefined;
  db = undefined;
}

