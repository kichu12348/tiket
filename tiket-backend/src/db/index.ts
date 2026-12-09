import { drizzle } from "drizzle-orm/bun-sql";
import { SQL } from "bun";
import * as schema from "./schema";

const client = new SQL(process.env.DATABASE_URL!);

/** Raw Bun SQL client, used for LISTEN/NOTIFY. Queries should go through `db`. */
export const sqlClient = client;

export const db = drizzle({ client, schema });

export default db;
