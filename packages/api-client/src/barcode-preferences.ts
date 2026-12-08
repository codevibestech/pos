type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
import {
  barcodePrintSettingsSchema,
  defaultBarcodePrintSettings,
  migrateBarcodePrintSettings,
  type BarcodePrintSettings,
} from "@pos/contracts";

const storageKey = (businessId: string) => "pos:barcode-print:v2:" + businessId;

export function readBarcodePreferences(storage: Pick<StorageLike, "getItem">, businessId: string) {
  try {
    const saved = barcodePrintSettingsSchema.safeParse(
      JSON.parse(storage.getItem(storageKey(businessId)) ?? "null"),
    );
    if (saved.success) return saved.data;
    const previous = migrateBarcodePrintSettings(
      JSON.parse(storage.getItem("pos:barcode-print:v1:" + businessId) ?? "null"),
    );
    if (previous) return previous;
  } catch {
    // Keep printing available when site storage is blocked or unreadable.
  }
  return defaultBarcodePrintSettings();
}

export function saveBarcodePreferences(
  storage: Pick<StorageLike, "setItem">,
  businessId: string,
  settings: BarcodePrintSettings,
) {
  const validated = barcodePrintSettingsSchema.parse(settings);
  try {
    storage.setItem(storageKey(businessId), JSON.stringify(validated));
  } catch {
    throw new Error("Allow site storage in this browser to save barcode settings.");
  }
}
