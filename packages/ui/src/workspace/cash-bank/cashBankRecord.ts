import { CASH_IN_HAND, type BankAccountPreviewDraft, type CashBankRow, type CashMovementPreview, type CreateBankAccountInput, type CreateCashBankEntryInput } from "@pos/contracts";
import { formatScaledInteger, parseExactScaledDecimal } from "@pos/domain";

export const cashBankTypeLabel: Record<CashBankRow["type"], string> = {
  opening: "Opening Balance", "opening-correction": "Opening Correction", add: "Add Money", reduce: "Reduce Money",
  "transfer-in": "Transfer In", "transfer-out": "Transfer Out", sale: "Sale", purchase: "Purchase",
  "payment-in": "Payment In", "payment-out": "Payment Out", cancelled: "Cancelled",
};
const modeLabel = { cash: "Cash", bank: "Bank", upi: "UPI", cheque: "Cheque" } as const;
export const cashBankModeText = (row: Pick<CashBankRow, "mode">) => (row.mode ? modeLabel[row.mode] : "—");

/** Signed rupees with up to two decimals ("-1500.50") as paise; null when not a valid amount. */
export function signedPaise(value: string): number | null {
  const text = value.trim();
  const negative = text.startsWith("-");
  const amount = parseExactScaledDecimal(negative ? text.slice(1) : text, 2);
  return amount === null ? null : negative ? -amount : amount;
}

export function cashBankMovementEntry(draft: CashMovementPreview, ids: { id: string; mutationId: string }): CreateCashBankEntryInput {
  const amountPaise = parseExactScaledDecimal(draft.amount, 2);
  if (amountPaise === null || amountPaise <= 0) throw new Error("Enter an amount greater than zero.");
  return {
    ...ids, kind: draft.kind, account: draft.sourceId, toAccount: draft.kind === "transfer" ? draft.destinationId : null,
    amountPaise, date: draft.date, remarks: draft.remarks.trim(),
  };
}

/** Bank Account dialog draft as a create request; the opening is an immutable entry. */
export function bankAccountRequest(draft: BankAccountPreviewDraft, ids: { id: string; mutationId: string; openingId: string }): CreateBankAccountInput {
  const opening = draft.openingBalance.trim() ? signedPaise(draft.openingBalance) : null;
  if (draft.openingBalance.trim() && opening === null) throw new Error("Enter a valid opening balance with up to two decimal places.");
  return {
    id: ids.id, mutationId: ids.mutationId, name: draft.name.trim(), upiId: draft.addBankDetails && draft.upi.trim() ? draft.upi.trim() : null,
    details: draft.addBankDetails ? {
      accountNumber: draft.number.trim(), accountHolderName: draft.holder.trim(), ifsc: draft.ifsc.trim(),
      bankName: draft.bank.trim(), branchName: draft.branch.trim(),
    } : null,
    ...(opening !== null ? { openingEntry: { id: ids.openingId, amountPaise: opening, asOfDate: draft.asOfDate } } : {}),
  };
}

export function cashBankCsv(name: string, statement: { from: string | null; to: string | null; openingBalancePaise: number; rows: CashBankRow[]; paidPaise: number; receivedPaise: number; closingBalancePaise: number }) {
  // Prefix formula-like cells so spreadsheets show them as text.
  const cell = (value: string) => `"${(/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`;
  const money = (paise: number) => formatScaledInteger(paise, 2);
  const data = [
    ["Statement", name === CASH_IN_HAND ? "Cash in hand" : name],
    ["From", statement.from ?? "Beginning", "To", statement.to ?? "Today"],
    ["DATE", "TYPE", "TXN NO", "PARTY", "MODE", "PAID (INR)", "RECEIVED (INR)", "BALANCE (INR)", "REMARKS"],
    ["", "Opening balance", "", "", "", "", "", money(statement.openingBalancePaise), ""],
    ...statement.rows.map((row) => [row.date, cashBankTypeLabel[row.type], row.number ?? "", row.partyName ?? "", cashBankModeText(row),
      money(row.paidPaise), money(row.receivedPaise), money(row.balancePaise), row.remarks]),
    ["", "", "", "", "Total", money(statement.paidPaise), money(statement.receivedPaise), money(statement.closingBalancePaise), ""],
  ];
  return "﻿" + data.map((row) => row.map(cell).join(",")).join("\r\n");
}
