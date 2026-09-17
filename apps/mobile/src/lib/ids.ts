import { uuidv7 } from "uuidv7";

/**
 * Every id is generated here, on the device.
 *
 * Offline creation makes server-assigned ids impossible — there is no server
 * to ask. v7 sorts by time, so these stay index-friendly in Postgres instead
 * of scattering writes across the B-tree the way v4 does.
 */
export const newId = (): string => uuidv7();
