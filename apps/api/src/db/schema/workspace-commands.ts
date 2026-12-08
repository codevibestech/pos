import { index, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import type { LocalCommand, CommandReceipt } from "@pos/contracts";
import { businesses } from "./businesses.ts";

export const workspaceCommands = pgTable(
  "workspace_commands",
  {
    mutationId: uuid("mutation_id").primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id),
    userId: uuid("user_id").notNull(),
    deviceId: uuid("device_id").notNull(),
    command: jsonb("command").$type<LocalCommand>().notNull(),
    receipt: jsonb("receipt").$type<CommandReceipt>().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("workspace_commands_scope").on(table.businessId, table.userId, table.deviceId)],
);
