/**
 * Postgres type parsers. MUST be imported before the connection pool is created.
 *
 * pg returns int8 (bigint) as a STRING, because JavaScript numbers cannot hold
 * the full int64 range. For us that is a money bug, not a typing inconvenience:
 *
 *     "100" + "50"   === "10050"      // not 150
 *
 * Every bigint in this schema — paise, qtyMilli, sync_log.seq — stays far
 * inside Number.MAX_SAFE_INTEGER (9.007e15 paise is about ₹90 trillion), so
 * parsing them as numbers is correct. If a column is ever added that can exceed
 * that, give it its own parser rather than widening this one.
 *
 * Drizzle converts bigint columns it knows about, but raw SQL through
 * db.execute() goes straight to pg — and most of our reports are raw SQL.
 */
import pg from "pg";

const INT8 = 20;
pg.types.setTypeParser(INT8, (value) => Number.parseInt(value, 10));
