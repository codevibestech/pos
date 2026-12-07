import { bigint, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { DownloadEntry, DownloadManifest } from '@pos/contracts';
import { businesses } from './businesses.ts';

export const workspaceDownloads = pgTable('workspace_downloads', {
  id: uuid('id').primaryKey(), businessId: uuid('business_id').notNull().references(() => businesses.id),
  userId: uuid('user_id').notNull(), deviceId: uuid('device_id').notNull(), role: text('role').notNull(),
  membershipSessionVersion: integer('membership_session_version').notNull(),
  baseCursor: uuid('base_cursor'), headSeq: bigint('head_seq', { mode: 'number' }).notNull(),
  manifest: jsonb('manifest').$type<DownloadManifest>().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  cursorExpiresAt: timestamp('cursor_expires_at', { withTimezone: true }).notNull(),
}, t => [unique('workspace_downloads_tenant_id').on(t.businessId, t.id), index('workspace_downloads_expiry').on(t.businessId, t.expiresAt)]);
export const workspaceDownloadRows = pgTable('workspace_download_rows', {
  businessId: uuid('business_id').notNull(), downloadId: uuid('download_id').notNull(),
  ordinal: integer('ordinal').notNull(), payload: jsonb('payload').$type<DownloadEntry>().notNull(),
}, t => [primaryKey({ columns: [t.businessId, t.downloadId, t.ordinal] }), foreignKey({
  columns: [t.businessId, t.downloadId], foreignColumns: [workspaceDownloads.businessId, workspaceDownloads.id],
}).onDelete('cascade')]);
