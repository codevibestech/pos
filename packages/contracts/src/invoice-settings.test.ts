import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultInvoiceSettingsValues, INVOICE_DOCUMENT_TYPES, invoiceSettingsCatalogs, invoiceSettingsCatalogsSchema, invoiceSettingsValuesSchema, mergeInvoiceSettings, patchInvoiceSettingsSchema, resolveInvoiceTerms } from "./invoice-settings.ts";

const id = "019a3f35-622e-7d72-bc65-716e54ed16f6";
const parse = (changes: unknown, baseVersion = 0) => patchInvoiceSettingsSchema.parse({ mutationId: id, baseVersion, changes });
test("complete shared defaults and catalogs validate and have no mutable aliases", () => {
  const values = defaultInvoiceSettingsValues();
  assert.deepEqual(invoiceSettingsValuesSchema.parse(values), values);
  assert.equal(INVOICE_DOCUMENT_TYPES.length, 10);
  assert.equal(invoiceSettingsCatalogs.themes.length, 9);
  invoiceSettingsCatalogsSchema.parse(invoiceSettingsCatalogs);
  values.itemTable.columns.reverse(); values.terms.documents["sales-invoice"] = "local";
  const next = defaultInvoiceSettingsValues();
  assert.equal(next.itemTable.columns[0]?.key, "quantity");
  assert.equal(next.terms.documents["sales-invoice"], null);
  assert.equal(next.general.showPurchasePrice, false);
});
test("partial groups preserve siblings; arrays replace; explicit false, empty and null survive", () => {
  const original = defaultInvoiceSettingsValues();
  const patch = parse({ general: { showPhoneNumber: false }, terms: { defaultText: "Default", documents: { "sales-invoice": "", "purchase-invoice": "Purchases" } }, invoiceDetails: { customFields: [{ id, label: "  Order label  ", defaultValue: "  retained whitespace\n" }] } });
  const next = mergeInvoiceSettings(original, patch.changes);
  assert.equal(next.general.showPhoneNumber, false);
  assert.equal(next.general.showItemDescription, true);
  assert.deepEqual(next.invoiceDetails.customFields, [{ id, label: "Order label", defaultValue: "  retained whitespace\n", visible: true }]);
  assert.equal(resolveInvoiceTerms(next, "sales-invoice"), "");
  assert.equal(resolveInvoiceTerms(next, "credit-note"), "Default");
  const cleared = mergeInvoiceSettings(next, parse({ terms: { documents: { "sales-invoice": null } }, invoiceDetails: { customFields: [] } }).changes);
  assert.equal(resolveInvoiceTerms(cleared, "sales-invoice"), "Default");
  assert.equal(resolveInvoiceTerms(cleared, "purchase-invoice"), "Purchases");
  assert.deepEqual(cleared.invoiceDetails.customFields, []);
  assert.deepEqual(original, defaultInvoiceSettingsValues());
});
test("strict input rejects unsupported controls, empty groups, malformed/duplicate columns and bounds", () => {
  for (const changes of [{}, { general: {} }, { terms: {} }, { terms: { documents: {} } },
    { general: { showTimestamp: true, foreignCurrency: true } }, { bankAccountId: "invalid" }, { signatureAsset: "https://example.test/x" },
    { general: { showTimestamp: "false" } }, { terms: { defaultText: "a".repeat(501) } }, { terms: { documents: { typo: "a" } } },
    { invoiceDetails: { customFields: [{ id, label: "x", defaultValue: "" }, { id, label: "y", defaultValue: "" }] } },
    { partyDetails: { customFields: [{ id, label: "x", defaultValue: "" }, { id: id.toUpperCase(), label: "y", defaultValue: "" }] } },
    { itemTable: { columns: [] } }, { itemTable: { columns: Array(5).fill({ key: "quantity", label: "Q", visible: true }) } },
    { appearance: { colorDark: "red" } }]) {
    assert.equal(patchInvoiceSettingsSchema.safeParse({ mutationId: id, baseVersion: 0, changes }).success, false, JSON.stringify(changes));
  }
  assert.equal(patchInvoiceSettingsSchema.safeParse({ mutationId: id, baseVersion: -1, changes: { general: { showTimestamp: false } } }).success, false);
  assert.equal(parse({ appearance: { colorLight: "#ab01cd" } }).changes.appearance?.colorLight, "#AB01CD");
  assert.equal(parse({ terms: { defaultText: "a".repeat(500) } }).changes.terms?.defaultText?.length, 500);
});
