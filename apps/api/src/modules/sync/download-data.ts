import { and, eq, sql } from 'drizzle-orm';
import { businessCatalogs, downloadEntrySchema, staffDayRecordId, financialIssueSchema, financialSeriesSchema, isFinancialCommand, type DownloadDataset, type DownloadEntry } from '@pos/contracts';
import type { Tx } from '../../db/client.ts';
import type { RequestContext } from '../../http/context.ts';
import { parties, partyDefinitions, partyOpeningEntries } from '../../db/schema/parties.ts';
import { items, itemCategories } from '../../db/schema/items.ts';
import { itemPricing } from '../../db/schema/item-pricing.ts';
import { listBankAccounts } from '../bank-accounts/bank-accounts.service.ts';
import { getInvoiceSettings } from '../invoice-settings/invoice-settings.service.ts';
import { workspaceCommands } from '../../db/schema/workspace-commands.ts';
import { syncCounters } from '../../db/schema/sync.ts';
import { financialYearTag, formatInvoiceNumber } from '@pos/domain';
import { businesses,devices } from '../../db/schema/businesses.ts';
import { godowns } from '../../db/schema/godowns.ts';
import { stockMovements } from '../../db/schema/ledger.ts';
import { postedTransactions, transactionCancellations, paymentAllocations } from '../../db/schema/transactions.ts';
import { invoiceRevisions } from '../../db/schema/invoice-revisions.ts';
import { invoices, invoiceLines } from '../../db/schema/invoices.ts';
import { readPartyFacts } from '../../db/queries/party-balance.ts';
import { profileColumns, serializeParty } from '../parties/parties.service.ts';
import { definitionFor } from '../parties/party-definitions.service.ts';
import { serializeItem } from '../items/items.service.ts';
import { serializeCategory } from '../items/item-categories.service.ts';
import { serializeItemPricing } from '../items/item-pricing.service.ts';
import { readSettings } from '../items/item-settings.service.ts';
import { businessProfile } from '../businesses/businesses.profile.ts';
import { main, movementDate, serializeMovement, serializeGodown } from '../inventory/inventory.service.ts';
import { readStaffDownload } from '../staff/staff.service.ts';
import { readQuotationDownload } from '../quotations/quotations.service.ts';
import { readCashBankEntries } from '../cash-bank/cash-bank.service.ts';

/** All reads use the caller's repeatable-read tenant transaction, including archived data and old facts. */
export async function readDownloadEntries(tx: Tx, ctx: RequestContext, datasets: DownloadDataset[], includeItemProvenance = false) {
  const entries: DownloadEntry[] = [];
  const has = (dataset: DownloadDataset) => datasets.includes(dataset);
  const record = (entity: DownloadDataset, recordId: string, version: number, value: unknown) => {
    entries.push(downloadEntrySchema.parse({ kind: 'record', record: { entity, recordId, version, value } }));
  };
  if (has("bank-account"))
    for (const bank of (await listBankAccounts(ctx, true)).bankAccounts)
      record("bank-account", bank.id, bank.version, bank);
  if (has("invoice-settings")) {
    const value = (await getInvoiceSettings(ctx)).invoiceSettings;
    record("invoice-settings", ctx.businessId, value.version, value);
  }
  if (has("financial-issue"))
    for (const row of await tx.select().from(workspaceCommands)) {
      if (row.receipt.status === "accepted" && isFinancialCommand(row.command.operation)) {
        const value = financialIssueSchema.parse(
          (row.command.payload as { issued: unknown }).issued,
        );
        record("financial-issue", value.id, 1, value);
      }
    }
  if (has("device-series")) {
    const [device] = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.businessId, ctx.businessId), eq(devices.id, ctx.deviceId!)));
    const [counter] = await tx
      .select()
      .from(syncCounters)
      .where(eq(syncCounters.businessId, ctx.businessId));
    const nextByYear: Record<string, number> = {};
    const rows = await tx
      .select({ number: postedTransactions.number, date: postedTransactions.date })
      .from(postedTransactions)
      .where(sql`${postedTransactions.document}->>'deviceId' = ${ctx.deviceId!}`);
    const old = await tx
      .select({ number: invoices.number, finYear: invoices.finYear })
      .from(invoices)
      .where(eq(invoices.deviceId, ctx.deviceId!));
    for (const row of [
      ...rows.map((row) => {
        const [y, m] = row.date.split("-").map(Number);
        return { number: row.number, finYear: financialYearTag(y!, m!) };
      }),
      ...old,
    ]) {
      const prefix = formatInvoiceNumber(device!.counterCode, row.finYear, 1).slice(0, -4),
        suffix = row.number.slice(prefix.length);
      if (row.number.startsWith(prefix) && /^\d{4,}$/.test(suffix)) {
        const next = Number(BigInt(suffix) + 1n);
        if (!Number.isSafeInteger(next))
          throw new Error("Invoice series exceeds safe sequence range");
        nextByYear[row.finYear] = Math.max(nextByYear[row.finYear] ?? 1, next);
      }
    }
    record(
      "device-series",
      device!.id,
      counter!.seq,
      financialSeriesSchema.parse({
        id: device!.id,
        counterCode: device!.counterCode,
        financialVersion: 1,
        nextByYear,
      }),
    );
  }
  if (has('party')) {
    const rows = await tx.select({ party: profileColumns, opening: partyOpeningEntries }).from(parties).leftJoin(partyOpeningEntries,
      and(eq(parties.businessId, partyOpeningEntries.businessId), eq(parties.id, partyOpeningEntries.partyId)));
    for (const row of rows) record('party', row.party.id, row.party.version, serializeParty(row.party, row.opening));
  }
  if (has('party-bank') && ctx.role === 'owner') {
    for (const row of await tx.select({ partyId: parties.id, version: parties.version, details: parties.bankDetails }).from(parties))
      record('party-bank', row.partyId, row.version, row);
  }
  if (has('party-category') || has('party-custom-field')) {
    for (const row of await tx.select().from(partyDefinitions)) {
      const entity = row.kind === 'category' ? 'party-category' : 'party-custom-field';
      if (has(entity)) record(entity, row.id, row.version, definitionFor(row));
    }
  }
  if (has('item') || has('item-pricing')) {
    const rows = await tx.select().from(items);
    const prices = has('item-pricing') ? new Map((await tx.select().from(itemPricing)).map(row => [row.itemId, row])) : new Map();
    for (const row of rows) {
      if (has('item')) record('item', row.id, row.version, serializeItem(row));
      if (has('item-pricing')) { const price = serializeItemPricing(ctx.businessId, row.id, prices.get(row.id)); record('item-pricing', row.id, price.version, price); }
    }
  }
  if (has('item-category')) for (const row of await tx.select().from(itemCategories)) record('item-category', row.id, row.version, serializeCategory(row));
  if (has('godown')) {
    record('godown', main.id, main.version, main);
    for (const row of await tx.select().from(godowns)) record('godown', row.id, row.version, serializeGodown(row));
  }
  if (has('business')) {
    const [row] = await tx.select().from(businesses).where(eq(businesses.id, ctx.businessId));
    record('business', row!.id, row!.version, businessProfile(row!));
  }
  if (has('business-catalogs')) record('business-catalogs', ctx.businessId, 1, businessCatalogs);
  if (has('item-settings')) { const settings = await readSettings(tx, ctx.businessId); record('item-settings', ctx.businessId, settings.version, settings); }
  if (has('transaction')) for (const row of await tx.select().from(postedTransactions)) record('transaction', row.id, row.document.version ?? 1, row.document);
  if (has('transaction-revision')) for (const row of await tx.select().from(invoiceRevisions)) record('transaction-revision', row.id, row.version, {
    id: row.id, transactionId: row.transactionId, version: row.version, effectiveDate: row.effectiveDate, reason: row.reason,
    actorId: row.actorId, createdAt: row.createdAt.toISOString(), transaction: row.document,
  });
  if (has('transaction-cancellation')) for (const row of await tx.select().from(transactionCancellations)) record('transaction-cancellation', row.id, 1, {
    id: row.id, transactionId: row.transactionId, date: row.date, reason: row.reason, createdAt: row.createdAt.toISOString(),
  });
  if (has('payment-allocation')) for (const row of await tx.select().from(paymentAllocations)) record('payment-allocation', row.id, 1, {
    id: row.id, paymentId: row.paymentId, transactionId: row.transactionId, amountPaise: row.amountPaise, date: row.date, createdAt: row.createdAt.toISOString(),
  });
  const legacyLines = has('legacy-invoice') && includeItemProvenance ? await tx.select({ invoiceId: invoiceLines.invoiceId, itemId: invoiceLines.itemId }).from(invoiceLines) : [];
  if (has('legacy-invoice')) for (const row of await tx.select().from(invoices)) record('legacy-invoice', row.id, 1, {
    id: row.id, partyId: row.partyId, number: row.number, reversesId: row.reversesId,
    issuedAt: row.issuedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
    ...(includeItemProvenance ? {itemIds: [...new Set(legacyLines.filter(line => line.invoiceId === row.id).flatMap(line => line.itemId ? [line.itemId] : []))].sort()} : {}),
  });
  // Payroll directory, marks and settings are owner-only, like the Staff API itself.
  if (ctx.role === 'owner' && (has('staff') || has('staff-attendance') || has('staff-settings'))) {
    const staff = await readStaffDownload(tx, ctx);
    if (has('staff')) for (const row of staff.members) record('staff', row.id, row.version, row);
    if (has('staff-attendance')) for (const row of staff.days) record('staff-attendance', staffDayRecordId(row.staffId, row.date), row.version, row);
    if (has('staff-settings')) record('staff-settings', ctx.businessId, staff.settings.version, staff.settings);
  }
  // Quotations are business documents every member can read, like invoices.
  if (has('quotation')) for (const row of await readQuotationDownload(tx, ctx)) record('quotation', row.id, row.version, row);
  // Cash & Bank entries are owner-only, like the Cash & Bank API.
  if (ctx.role === 'owner' && has('cash-bank-entry')) for (const row of await readCashBankEntries(tx, ctx.businessId)) record('cash-bank-entry', row.id, 1, row);
  if (has('stock')) for (const { row, date } of await tx.select({ row: stockMovements, date: movementDate }).from(stockMovements))
    entries.push(downloadEntrySchema.parse({ kind: 'stock', value: serializeMovement(row, date) }));
  if (has('ledger')) for (const value of await readPartyFacts(tx, ctx.businessId)) entries.push({ kind: 'ledger', value });
  return entries;
}
