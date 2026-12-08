import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultBarcodePrintSettings } from "@pos/contracts";
import { readBarcodePreferences, saveBarcodePreferences } from "./barcode-preferences.ts";

test("device barcode preferences isolate accounts/businesses and preserve existing Web storage", () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
  const defaults = defaultBarcodePrintSettings();
  const saved = {
    ...defaults,
    fields: {
      ...defaults.fields,
      businessName: { ...defaults.fields.businessName, visible: false },
    },
  };
  saveBarcodePreferences(storage, "business-a", saved, "account-a");
  assert.deepEqual(readBarcodePreferences(storage, "business-a", "account-a"), saved);
  assert.deepEqual(readBarcodePreferences(storage, "business-a", "account-b"), defaults);
  assert.deepEqual(readBarcodePreferences(storage, "business-b", "account-a"), defaults);
  assert.deepEqual(readBarcodePreferences(storage, "business-a"), defaults);
  saveBarcodePreferences(storage, "business-a", saved);
  assert.deepEqual(readBarcodePreferences(storage, "business-a"), saved);
  assert.deepEqual(readBarcodePreferences(storage, "business-a", "account-b"), defaults);
  const invalid = "pos:barcode-print:v3:account-a:business-a";
  entries.set(invalid, "{broken");
  assert.deepEqual(readBarcodePreferences(storage, "business-a", "account-a"), defaults);
});
