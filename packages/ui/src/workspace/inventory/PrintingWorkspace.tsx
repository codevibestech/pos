import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { BARCODE_PRINT_JOB_LIMIT, uuidSchema, type BarcodePrintSettings } from '@pos/contracts';
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx';
import { BarcodePrintingView } from './BarcodePrinting.tsx';
import { PrintSettingsView } from '../settings/PrintSettings.tsx';
import { inventoryQueryKeys, itemSettingsQueryKey } from './InventoryIntegration.ts';
import { printBarcodes } from './printBarcodes.ts';

import type { createApiClient } from '@pos/api-client';
type Client = ReturnType<typeof createApiClient>;
type InventoryItem = Awaited<ReturnType<Client['inventory']['listItems']>>['items'][number];
type ItemSettings = Awaited<ReturnType<Client['itemSettings']['current']>>['itemSettings'];

export function ConnectedBarcodePrinting({ userId, businessId, businessName, loadItems, settings, itemsPath }: {
  userId: string; businessId: string; businessName: string; loadItems(): Promise<InventoryItem[]>;
  settings: BarcodePrintSettings; itemsPath: string;
}) {
  const [params] = useSearchParams(), printItems = params.get('printItems') ?? '';
  const ids = [...new Set(printItems.split(',').filter(id => uuidSchema.safeParse(id).success))].slice(0, BARCODE_PRINT_JOB_LIMIT);
  const items = useQuery({ queryKey: [...inventoryQueryKeys(userId, businessId).catalog, 'barcode-items'], queryFn: loadItems, retry: false });
  if (!items.data) return items.isError || items.isPaused ? <AsyncError title="Could not load items for barcode printing." onRetry={() => { void items.refetch(); }} /> : <ContentSkeleton label="Loading items for barcode printing" />;
  const initialItem = ids.find(id => items.data.some(item => item.id === id));
  return <BarcodePrintingView key={userId + ':' + businessId + ':' + printItems} items={items.data} initialIds={ids} businessName={businessName} settings={settings} onPrint={printBarcodes}
    backPath={itemsPath + (initialItem ? '?' + new URLSearchParams({ item: initialItem }) : '')} />;
}
export function ConnectedPrintSettings({ userId, businessId, businessName, initial, loadSettings, save }: {
  userId: string; businessId: string; businessName: string; initial: BarcodePrintSettings;
  loadSettings(): Promise<ItemSettings>; save(value: BarcodePrintSettings): void;
}) {
  const [settings] = useState(initial);
  const itemSettings = useQuery({ queryKey: itemSettingsQueryKey(userId + ':' + businessId), queryFn: loadSettings, retry: false });
  return <PrintSettingsView businessName={businessName} initial={settings}
    customFields={itemSettings.data?.values.customFields.filter(field => !field.archived) ?? []}
    customFieldsPending={itemSettings.isPending && !itemSettings.isPaused}
    customFieldsStatus={itemSettings.isError || itemSettings.isPaused ? 'Could not load custom item fields.' : undefined}
    onSave={save} />;
}
