import { useQuery } from "@tanstack/react-query";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { useDebouncedItemSearch } from "./useItemSearch.ts";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  CloudUpload,
  EllipsisVertical,
  FileSpreadsheet,
  FileUp,
  Info,
  Layers,
  Package,
  PackageOpen,
  Percent,
  Plus,
  Printer,
  RotateCw,
  ScanBarcode,
  Search,
  Settings,
  SquarePen,
  Trash2,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { AsyncError, ContentSkeleton, RefreshIndicator, TableSkeletonRows } from "../../components/AsyncState.tsx";
import { PagePagination } from "../../components/Pagination.tsx";
import { IconButton } from "../../components/Button.tsx";
import { BatchConversionEditor, InventoryForm, StockEditor, type StockAction } from "./InventoryEditors.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useBarcodeScanner } from "../../hooks/useBarcodeScanner.ts";
import type {
  InventoryCategory,
  InventoryIntegration,
  InventoryItem,
} from "./InventoryIntegration.ts";
import { Link } from "react-router-dom";
import { CreateItemPreview, type ItemBatchPreview } from "./CreateItemPreview.tsx";
import { CategorySelect } from "../parties/PartyCategorySelect.tsx";
import { InventoryCategoryDialog } from "./InventoryCategoryDialog.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import type { StockMovementPreview } from "./StockDetailsPreview.tsx";
import type { BatchRowPreview } from "./BatchDialogPreview.tsx";
import type { SerialPreview } from "./ItemTrackingPreview.tsx";
import { ItemDetailsPreview } from "./ItemDetailsPreview.tsx";
import { inventorySearchQuerySchema, type BarcodePrintSettings } from "@pos/contracts";
import { ViewBarcodePreview } from "./ViewBarcodePreview.tsx";
import { AdjustStockPreview } from "./AdjustStockPreview.tsx";
import { StockAdjustmentAction, stockAdjustmentBlockReason } from "./StockAdjustmentAction.tsx";
import { formatINR, formatQty } from "@pos/domain";
import { ItemSettingsPreview } from "./ItemSettingsPreview.tsx";
import "../parties.css";
import "./inventory.css";
import { FormInput } from "../../components/FormControls.tsx";

const reports = [
  ["Rate List", "/app/reports/show?report_type=rate%20list"],
  ["Stock Summary", "/app/reports/stock-summary"],
  ["Low Stock Summary", "/app/reports/show?report_type=low%20stock%20summary"],
  ["Item Sales Summary", "/app/reports/show?report_type=item%20sales%20summary"],
  ["IMEI/Serial No Report", "/app/reports/show?report_type=imei%2Fserial%20no%20report"],
  ["Item Batch Report", "/app/reports/show?report_type=item%20batch%20report"],
] as const;

const previewLowStockAtMilli = 5_000;

const previewItems = [
  {
    code: "120001",
    name: "Barcode Labels 50 × 50",
    category: "Supplies",
    quantity: 5000,
    unit: "PCS",
    sale: 2500,
    purchase: 2000,
  },
  {
    code: "120002",
    name: "Thermal Paper Roll",
    category: "Supplies",
    quantity: 167000,
    unit: "PCS",
    sale: 8500,
    purchase: 5500,
  },
  {
    code: "120003",
    name: "Cotton Tote Bag",
    category: "Accessories",
    quantity: 22000,
    unit: "PCS",
    sale: 24900,
    purchase: 11000,
  },
  {
    code: "120004",
    name: "Canvas Apron",
    category: "Accessories",
    quantity: 48000,
    unit: "PCS",
    sale: 39900,
    purchase: 18000,
  },
  {
    code: "120005",
    name: "Packing Tape",
    category: "Supplies",
    quantity: 0,
    unit: "PCS",
    sale: 6500,
    purchase: 4000,
  },
  {
    code: "120006",
    name: "Reusable Bottle",
    category: "Accessories",
    quantity: 1000,
    unit: "PCS",
    sale: 29900,
    purchase: 12500,
  },
  {
    code: "120007",
    name: "Receipt Book",
    category: "Supplies",
    quantity: 32000,
    unit: "PCS",
    sale: 7500,
    purchase: 4500,
  },
];

export default function InventoryView({
  businessName = "My Business",
  inventory,
  onPrintBarcode,
  barcodePrintHref,
  barcodePrintSettings,
  showListRefreshIndicator = true,
}: {
  businessName?: string;
  inventory?: InventoryIntegration;
  onPrintBarcode?: (itemId: string) => void;
  barcodePrintSettings?: BarcodePrintSettings | undefined;
  barcodePrintHref?: (itemId: string) => string;
  showListRefreshIndicator?: boolean | undefined;
}) {
  const createButton = useRef<HTMLButtonElement>(null);
  const [previewDetail, setPreviewDetail] = useState<string>();
  const detailCode = inventory ? inventory.itemId : previewDetail;
  const setDetailCode = inventory ? inventory.selectItem : setPreviewDetail;
  const deleteAction = useUIAction();
  const [barcodeCode, setBarcodeCode] = useState<string>();
  const openBarcode = onPrintBarcode ?? setBarcodeCode;
  const [deleteCode, setDeleteCode] = useState<string>();
  const deleteIntent = useMemo(() => ({}), [deleteCode]);
  const [stockAction, setStockAction] = useState<StockAction>();
  const [adjustCode, setAdjustCode] = useState<string>();
  const selectAdjustment = (code: string | undefined) => {
    setAdjustCode(code);
    inventory?.selectBalanceItem?.(code);
  };
  const [editCode, setEditCode] = useState<string>();
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"basic" | "custom">();
  const actionId = useId();
  const openSettings = () => setSettingsSection("basic");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sort, setSort] = useState({ field: "name", direction: 1 });
  const [page, setPage] = useState(1);
  const [showArchived, setShowArchived] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const [scannedSku, setScannedSku] = useState<string>();
  const inlineScanner = Boolean(inventory?.pagedCatalog && inventory.itemManagement);
  useBarcodeScanner((input) => {
    const result = inventorySearchQuerySchema.safeParse({ sku: input });
    if (!result.success || !result.data.sku) return;
    setSearch(result.data.sku);
    setScannedSku(result.data.sku);
    setPage(1);
  }, inlineScanner && !detailCode, searchInput);
  const [restoreItem, setRestoreItem] = useState<InventoryItem>();
  const [batchConversion, setBatchConversion] = useState<InventoryItem>();
  const searchTerm = useDebouncedItemSearch(search);
  const pageQuery = {
    page,
    status: showArchived ? "archived" : undefined,
    search: scannedSku ? undefined : searchTerm,
    sku: scannedSku,
    categoryId: category || undefined,
    lowStock: lowOnly ? "true" : undefined,
    sortBy: sort.field === "quantity" ? "stock" : "name",
    sortOrder: sort.direction === 1 ? "asc" : "desc",
    includeSummary: "true",
  } as const;
  const paged = inventory?.pagedCatalog;
  const inventoryPage = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...(paged?.key ?? ["preview-inventory"]), "page", pageQuery],
    enabled: !!paged && !detailCode,
    queryFn: () => paged!.load(pageQuery),
  });
  const pageData = inventoryPage.data;
  useEffect(() => {
    if (pageData && page > 1 && (page - 1) * pageData.perPage >= pageData.totalCount)
      setPage(Math.max(1, Math.ceil(pageData.totalCount / pageData.perPage)));
  }, [page, pageData]);
  const inventoryPending = paged
    ? inventoryPage.isPending && !inventoryPage.isPaused
    : inventory?.catalog.pending;
  const inventoryRefreshing = paged
    ? !!pageData && inventoryPage.isFetching
    : inventory?.catalog.refreshing;
  const inventoryError = paged
    ? inventoryPage.isError || inventoryPage.isPaused
    : inventory?.catalog.error;
  const retryInventory = paged
    ? () => {
        void inventoryPage.refetch();
      }
    : inventory?.catalog.retry;
  const selectedLiveItem = inventory?.selectedItem?.data;
  const liveRows = paged
    ? detailCode
      ? selectedLiveItem
        ? [selectedLiveItem]
        : []
      : (pageData?.items ?? [])
    : (inventory?.catalog.data?.items ?? []);

  const [previewRows, setItems] = useState(() =>
    previewItems.map((item) => ({
      ...item,
      movements: [] as StockMovementPreview[],
      extraBatches: [] as BatchRowPreview[],
      batch: (item.code === "120001"
        ? {
            number: "BATCH-001",
            expiryDate: "",
            manufacturingDate: "",
            created: "2026-11-08",
            date: "2026-11-08",
            openingQuantity: item.quantity,
          }
        : null) as ItemBatchPreview | null,
      serials: (item.code === "120006"
        ? [
            { number: "DEMO-SN-002", created: "2026-11-08", reduced: false },
            { number: "DEMO-SN-001", created: "2026-11-08", reduced: true },
          ]
        : undefined) as SerialPreview[] | undefined,
    })),
  );
  const items: ((typeof previewRows)[number] & { live?: InventoryItem })[] = inventory
    ? liveRows.map((row) => ({
        code: row.id,
        name: row.name,
        category:
          inventory.categories?.data?.find((entry) => entry.id === row.categoryId)?.name ?? "",
        quantity: row.stockQtyMilli,
        unit: row.unit,
        sale: row.salePricePaise,
        purchase: row.purchasePricePaise,
        batch: null,
        serials: undefined,
        extraBatches: [],
        movements: [],
        live: row,
      }))
    : previewRows;
  const [categories, setCategories] = useState(() => [
    ...new Set(previewItems.map((item) => item.category)),
  ]);
  const [itemCategory, setItemCategory] = useState("");
  const [categoryEditor, setCategoryEditor] = useState<{
    initial: string | null;
    fromItem: boolean;
    live?: InventoryCategory;
  }>();
  const categoryDraft = categoryEditor?.initial;
  const liveCategories = inventory?.categories?.data?.filter((row) => !row.archived) ?? [];
  const categoryNames = inventory ? liveCategories.map((row) => row.name) : categories;
  const canManageCategories =
    !inventory ||
    Boolean(inventory.canWrite && inventory.createCategory && inventory.updateCategory);
  const openCategoryEditor = (initial: string | null, fromItem: boolean) => {
    const live = liveCategories.find((row) => row.name === initial);
    setCategoryEditor({ initial, fromItem, ...(live ? { live } : {}) });
  };
  const categoryCounts = new Map(
    pageData?.summary?.categoryCounts.map(({ categoryId, itemCount }) => [categoryId, itemCount]),
  );
  const counts = new Map(
    paged
      ? liveCategories.map(({ id, name }) => [name, categoryCounts.get(id) ?? 0])
      : categoryNames.map((name) => [name, items.filter((item) => item.category === name).length]),
  );
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    function handleCreateShortcut(event: KeyboardEvent) {
      const editing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select"));
      if (
        !createButton.current ||
        event.defaultPrevented ||
        event.repeat ||
        editing ||
        document.querySelector("dialog[open]") ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.code !== "KeyM"
      )
        return;
      event.preventDefault();
      createButton.current.click();
    }

    window.addEventListener("keydown", handleCreateShortcut);
    return () => window.removeEventListener("keydown", handleCreateShortcut);
  }, []);

  const detailItem = items.find((item) => item.code === detailCode);
  const barcodeItem = items.find((item) => item.code === barcodeCode);
  const deletedItem = items.find((item) => item.code === deleteCode);
  const adjustmentBlockReason = (item: (typeof items)[number]) => stockAdjustmentBlockReason(
    item.live?.type,
    item.live?.tracking.mode ?? (item.serials ? "serial" : undefined),
    inventory?.canWrite,
  );
  const adjustedItem = items.find((item) => item.code === adjustCode && !adjustmentBlockReason(item));
  const editedItem = items.find((item) => item.code === editCode);
  const query = search.trim().toLowerCase();
  const visible = paged
    ? items
    : items
        .filter(
          (item) =>
            (!category ||
              (item.live ? item.live.categoryId === category : item.category === category)) &&
            (!lowOnly ||
              (item.live ? item.live.lowStock : item.quantity <= previewLowStockAtMilli)) &&
            (item.name.toLowerCase().includes(query) ||
              (item.live
                ? [item.live.hsn, item.live.sku].some((code) => code?.toLowerCase().includes(query))
                : item.code.includes(query))),
        )
        .sort(
          (a, b) =>
            sort.direction *
            (sort.field === "name" ? a.name.localeCompare(b.name) : a.quantity - b.quantity),
        );
  const allSelected = visible.length > 0 && visible.every((item) => selected.includes(item.code));

  function changeSort(field: string) {
    setPage(1);
    setSort((current) => ({ field, direction: current.field === field ? -current.direction : 1 }));
  }

  return (
    <>
      {paged && detailCode && !detailItem ? (
        <section className="inventory-page">
          <button type="button" onClick={() => setDetailCode(undefined)}>
            Back to Inventory
          </button>
          {inventory?.selectedItem?.pending ? (
            <ContentSkeleton label="Loading item details" cards={2} />
          ) : inventory?.selectedItem?.error ? (
            <AsyncError title="Could not load item." onRetry={inventory.selectedItem.retry} />
          ) : (
            <p role="status">Item not found.</p>
          )}
        </section>
      ) : detailItem ? (
        <ItemDetailsPreview
          key={detailItem.code}
          item={detailItem}
          items={items}
          inventory={inventory}
          onStockAction={setStockAction}
          lowStockAt={previewLowStockAtMilli}
          onBack={() => setDetailCode(undefined)}
          onSelect={setDetailCode}
          onCreate={() => {
            setItemCategory("");
            setCreateOpen(true);
          }}
          onBarcode={() => openBarcode(detailItem.code)}
          onAdjust={() => selectAdjustment(detailItem.code)}
          adjustmentBlockReason={adjustmentBlockReason(detailItem)}
          onEdit={() => {
            setItemCategory(inventory ? (detailItem.live?.categoryId ?? "") : detailItem.category);
            setEditCode(detailItem.code);
          }}
          onDelete={() => setDeleteCode(detailItem.code)}
          extraBatches={detailItem.extraBatches}
          movements={detailItem.movements}
          onSaveBatch={(previous, row) =>
            setItems((current) =>
              current.map((item) =>
                item.code !== detailItem.code
                  ? item
                  : {
                      ...item,
                      quantity: previous === null ? item.quantity + row.quantity : item.quantity,
                      movements:
                        previous === null && row.quantity > 0
                          ? [
                              {
                                date: row.date,
                                type: "Opening Stock",
                                quantity: row.quantity,
                                closing: item.quantity + row.quantity,
                                batch: row.number,
                              },
                              ...item.movements,
                            ]
                          : item.movements,
                      batch:
                        previous !== null && item.batch?.number === previous
                          ? {
                              ...item.batch,
                              number: row.number,
                              expiryDate: row.expiryDate,
                              manufacturingDate: row.manufacturingDate,
                              sale: row.sale,
                              purchase: row.purchase,
                            }
                          : item.batch,
                      extraBatches:
                        previous === null
                          ? [...item.extraBatches, row]
                          : item.extraBatches.map((batch) =>
                              batch.number === previous ? row : batch,
                            ),
                    },
              ),
            )
          }
          onDeleteBatch={(row) =>
            setItems((current) =>
              current.map((item) =>
                item.code === detailItem.code
                  ? {
                      ...item,
                      extraBatches: item.extraBatches.filter(
                        (batch) => batch.number !== row.number,
                      ),
                    }
                  : item,
              ),
            )
          }
          onRenameSerial={(previous, next) =>
            setItems((current) =>
              current.map((item) =>
                item.code === detailItem.code
                  ? {
                      ...item,
                      serials: item.serials?.map((serial) =>
                        serial.number === previous ? { ...serial, number: next } : serial,
                      ),
                    }
                  : item,
              ),
            )
          }
        />
      ) : (
        <section className="inventory-page" aria-labelledby="inventory-title">
          <header className="inventory-header">
            <div>
              <h1 id="inventory-title">Items</h1>
              {inventory ? (
                showListRefreshIndicator && inventoryRefreshing && <RefreshIndicator />
              ) : (
                <span className="inventory-preview">Preview</span>
              )}
            </div>
            <div>
              {inventoryError && (
                <button
                  type="button"
                  aria-label="Retry loading items"
                  title="Retry loading items"
                  onClick={retryInventory}
                >
                  <RotateCw size={16} />
                </button>
              )}
              <button disabled>Manage Offer</button>
              <button
                type="button"
                popoverTarget={actionId + "-reports"}
                title="Open inventory reports"
              >
                <BarChart3 size={16} /> Reports <ChevronDown size={14} />
              </button>
              <nav
                id={actionId + "-reports"}
                popover="auto"
                className="inventory-popover inventory-reports-menu"
                aria-label="Inventory reports"
              >
                {reports.map(([label, href]) => (
                  <Link
                    key={href}
                    to={href}
                    onClick={(event) => {
                      event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                    }}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
              <button
                type="button"
                onClick={openSettings}
                aria-label="Item settings"
                title="Item settings"
              >
                <Settings size={17} />
              </button>
            </div>
          </header>
          <div className="inventory-metrics">
            <div>
              <Link className="inventory-metric-link" to="/app/reports/stock-summary">
                <span>
                  <TrendingUp size={16} /> Stock Value
                </span>
                <strong>—</strong>
              </Link>
              <button
                type="button"
                className="inventory-icon"
                popoverTarget={actionId + "-value"}
                aria-label="How stock value is calculated"
                title="How stock value is calculated"
              >
                <Info size={14} />
              </button>

              <div
                id={actionId + "-value"}
                popover="auto"
                className="inventory-popover inventory-value-info"
              >
                <p>Stock value calculation preview</p>
                <strong>Current stock × Purchase Price Without Tax</strong>
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                    openSettings();
                  }}
                >
                  Change Settings
                </button>
              </div>
            </div>
            <div>
              <Link
                className="inventory-metric-link"
                to="/app/reports/show?report_type=low%20stock%20summary&source=dashboard_low_stock_card"
              >
                <span>
                  <Package size={16} /> Low Stock
                </span>
                <strong>
                  {inventory
                    ? ((paged
                        ? pageData?.summary?.lowStockCount
                        : inventory.catalog.data?.lowStockCount) ?? "—")
                    : items.filter((item) => item.quantity <= previewLowStockAtMilli).length}
                </strong>
              </Link>
            </div>
            <div>
              <Link
                className="inventory-metric-link"
                to="/app/reports/show?report_type=item%20batch%20report&source=dashboard_expiry_card&expiry_days=30"
              >
                <span>
                  <TriangleAlert size={16} /> Items Expiring (30 days)
                </span>
                <strong>—</strong>
              </Link>
            </div>
          </div>
          <div className="inventory-toolbar">
            <div className="inventory-search">
              <Search size={17} aria-hidden="true" />
              <FormInput
                ref={searchInput}
                aria-label="Search items"
                title={
                  inventory
                    ? "Search by name, SKU, HSN, category, batch, serial or custom field value"
                    : undefined
                }
                placeholder="Search name, HSN, SKU or serial"
                maxLength={200}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setScannedSku(undefined);
                  setPage(1);
                }}
              />
              {inlineScanner && <IconButton type="button" aria-label="Scan Barcode" title="Focus item search for a barcode scanner" onClick={() => {
                searchInput.current?.focus();
                searchInput.current?.select();
              }}><ScanBarcode size={17} aria-hidden="true" /></IconButton>}
            </div>
            {paged && !inventory?.itemManagement && <button type="button" aria-pressed={showArchived} onClick={() => {
              setShowArchived(value => !value);
              setSelected([]);
              setLowOnly(false);
              setPage(1);
            }}>{showArchived ? 'Show Active Items' : 'Show Archived Items'}</button>}
            <CategorySelect
              label="Item category"
              itemCategories
              hideLabel
              disabled={Boolean(inventory && !inventory.categories?.data)}
              categories={categoryNames}
              counts={counts}
              value={
                inventory
                  ? (liveCategories.find((row) => row.id === category)?.name ?? "")
                  : category
              }
              onChange={(name) => {
                setCategory(
                  inventory ? (liveCategories.find((row) => row.name === name)?.id ?? "") : name,
                );
                setPage(1);
              }}
              onEditCategory={
                canManageCategories ? (initial) => openCategoryEditor(initial, false) : undefined
              }
            />
            {inventory?.categories?.error && (
              <button type="button" onClick={inventory.categories.retry}>
                Retry categories
              </button>
            )}
            <button
              type="button"
              aria-pressed={lowOnly}
              title="Filter the table by low stock"
              onClick={() => {
                setLowOnly((value) => !value);
                setPage(1);
              }}
            >
              <Package size={17} /> {lowOnly ? "Show all Items" : "Low Stock"}
            </button>
            <div className="inventory-actions">
              <span className="sr-only" role="status">
                {selected.length} items selected
              </span>
              {selected.length > 0 ? (
                <>
                  <button type="button" disabled>
                    <Printer size={15} /> Print ({selected.length})
                  </button>
                  <details className="inventory-edit-actions">
                    <summary>
                      <SquarePen size={15} /> Edit ({selected.length}) <ChevronDown size={14} />
                    </summary>
                    <div className="inventory-edit-options">
                      <button type="button" disabled>
                        Edit Items
                      </button>
                      <button type="button" disabled>
                        Assign Category
                      </button>
                    </div>
                  </details>
                  <button
                    type="button"
                    className="inventory-delete"
                    aria-label="Delete selected items"
                    disabled
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    popoverTarget={actionId + "-bulk"}
                    title="Actions for the full inventory list"
                  >
                    <Layers size={15} /> Bulk Actions <ChevronDown size={14} />
                  </button>
                  <div
                    id={actionId + "-bulk"}
                    popover="auto"
                    className="inventory-popover inventory-bulk-menu"
                    aria-label="Bulk actions"
                  >
                    <p className="text-ink-muted">
                      Bulk workflows are unavailable in this preview.
                    </p>
                    <details name={actionId + "-bulk-section"}>
                      <summary>
                        <span className="inventory-bulk-icon">
                          <Plus size={17} />
                        </span>
                        <span>
                          <strong>Add Items</strong>
                          <small>Quickly add multiple items at once</small>
                        </span>
                        <ChevronDown size={14} />
                      </summary>
                      <button type="button" disabled>
                        <FileSpreadsheet size={15} />
                        Bulk Add Items
                      </button>
                      <button type="button" disabled>
                        <FileUp size={15} />
                        Purchase Bill Upload
                      </button>
                      <button type="button" disabled>
                        <Package size={15} />
                        Product Library
                      </button>
                      <button type="button" disabled>
                        <CloudUpload size={15} />
                        Bulk Add Items from Other Software
                      </button>
                    </details>
                    <details name={actionId + "-bulk-section"}>
                      <summary>
                        <span className="inventory-bulk-icon">
                          <SquarePen size={16} />
                        </span>
                        <span>
                          <strong>Bulk Edit</strong>
                          <small>Select multiple items and edit them at once</small>
                        </span>
                        <ChevronDown size={14} />
                      </summary>
                      <button type="button" disabled>
                        <FileSpreadsheet size={15} />
                        Bulk Edit Items
                      </button>
                      <button type="button" disabled>
                        <Percent size={15} />
                        Edit GST Rates
                      </button>
                    </details>
                  </div>
                </>
              )}
              <div className="inventory-create-shortcut">
                <button
                  ref={createButton}
                  type="button"
                  disabled={inventory && !inventory.canWrite}
                  className="inventory-create"
                  aria-keyshortcuts="Alt+M"
                  aria-describedby={actionId + "-create-shortcut"}
                  onClick={() => {
                    setItemCategory("");
                    setCreateOpen(true);
                  }}
                >
                  Create Item
                </button>
                <span id={actionId + "-create-shortcut"} role="tooltip">
                  <kbd>Alt</kbd> + <kbd>M</kbd>
                </span>
              </div>
            </div>
          </div>
          <div className="inventory-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">
                    <FormInput
                      type="checkbox"
                      aria-label="Select all visible items"
                      title="Select all visible items"
                      checked={allSelected}
                      disabled={!visible.length}
                      onChange={() =>
                        setSelected((current) =>
                          allSelected
                            ? current.filter((code) => !visible.some((item) => item.code === code))
                            : [...new Set([...current, ...visible.map((item) => item.code)])],
                        )
                      }
                    />
                  </th>
                  <th
                    scope="col"
                    aria-sort={
                      sort.field === "name"
                        ? sort.direction === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => changeSort("name")}>Item Name ↕</button>
                  </th>
                  <th scope="col">Item Code</th>
                  <th
                    scope="col"
                    aria-sort={
                      sort.field === "quantity"
                        ? sort.direction === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button onClick={() => changeSort("quantity")}>Stock QTY ↕</button>
                  </th>
                  <th scope="col">Selling Price</th>
                  <th scope="col">Purchase Price</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {inventoryPending && <TableSkeletonRows columns={7} />}
                {visible.map((item) => item.live?.deletedAt ? (
                  <tr key={item.code}>
                    <td />
                    <td>{item.name}</td>
                    <td>{item.live.sku ?? "—"}</td>
                    <td>{formatQty(item.quantity)} {item.unit}</td>
                    <td>{formatINR(item.sale)}</td>
                    <td>{formatINR(item.purchase)}</td>
                    <td>{inventory?.canWrite && inventory.restoreItem && (
                      <button type="button" onClick={() => setRestoreItem(item.live)}>Restore</button>
                    )}</td>
                  </tr>
                ) : (
                  <tr
                    key={item.code}
                    className="inventory-item-row"
                    onClick={(event) => {
                      if (
                        event.target instanceof Element &&
                        !event.target.closest("button, input, [popover]")
                      )
                        setDetailCode(item.code);
                    }}
                  >
                    <td>
                      <FormInput
                        type="checkbox"
                        aria-label={`Select ${item.name}`}
                        checked={selected.includes(item.code)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelected((current) =>
                            checked
                              ? [...current, item.code]
                              : current.filter((code) => code !== item.code),
                          );
                        }}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="inventory-item-name"
                        onClick={() => setDetailCode(item.code)}
                      >
                        {item.name}
                      </button>
                    </td>
                    <td>{item.live ? (item.live.sku ?? "—") : item.code}</td>
                    <td>
                      {formatQty(item.quantity)} {item.unit}
                    </td>
                    <td>{formatINR(item.sale)}</td>
                    <td>{formatINR(item.purchase)}</td>
                    <td className="inventory-row-action">
                      <button
                        type="button"
                        className="inventory-icon"
                        popoverTarget={actionId + item.code}
                        aria-label={"Actions for " + item.name}
                        title={"Actions for " + item.name}
                      >
                        <EllipsisVertical size={17} />
                      </button>
                      <div
                        id={actionId + item.code}
                        popover="auto"
                        className="inventory-popover"
                        aria-label={"Actions for " + item.name}
                      >
                        <button
                          type="button"
                          onClick={(event) => {
                            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                            setItemCategory(
                              inventory ? (item.live?.categoryId ?? "") : item.category,
                            );
                            setEditCode(item.code);
                          }}
                          disabled={inventory && !inventory.canWrite}
                        >
                          Edit
                        </button>
                        <StockAdjustmentAction
                          reason={adjustmentBlockReason(item)}
                          onClick={(event) => {
                            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                            selectAdjustment(item.code);
                          }}
                        />
                        {inventory?.canWrite && !inventory.itemManagement && inventory.convertToBatch && item.live?.type === "product" &&
                          item.live.tracking.mode === "none" && item.live.stockQtyMilli > 0 && (
                          <button type="button" onClick={(event) => {
                            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                            setBatchConversion(item.live);
                          }}>Convert Stock to Batch</button>
                        )}
                        {!item.serials && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                              openBarcode(item.code);
                            }}
                          >
                            Print Barcode
                          </button>
                        )}
                        <button
                          type="button"
                          className="inventory-delete"
                          onClick={(event) => {
                            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                            setDeleteCode(item.code);
                          }}
                          disabled={inventory && !inventory.canWrite}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!inventoryPending && !inventoryError && !visible.length && (
                  <tr>
                    <td colSpan={7} className="inventory-empty">
                      <PackageOpen size={28} aria-hidden="true" />
                      {lowOnly && !query && !category
                        ? "No items below low stock level"
                        : "No items match your filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {paged && pageData && pageData.totalCount > 0 && (
            <div className="inventory-toolbar" aria-label="Item pages">
              <PagePagination
                page={page} pageInfo={pageData} maxPage={10000} onPageChange={setPage}
                status={`Page ${page} of ${Math.ceil(pageData.totalCount / pageData.perPage)} · ${pageData.totalCount} items`}
              />
            </div>
          )}
        </section>
      )}
      {categoryDraft !== undefined && (
        <InventoryCategoryDialog
          initial={categoryDraft}
          categories={categoryNames}
          live={Boolean(inventory)}
          onClose={() => setCategoryEditor(undefined)}
          onSave={async (name, mutationId) => {
            if (inventory) {
              const current = categoryEditor?.live;
              if (categoryDraft !== null && !current)
                throw new Error("Category is no longer available.");
              const saved = current
                ? await inventory.updateCategory?.(current.id, {
                    mutationId,
                    baseVersion: current.version,
                    name,
                  })
                : await inventory.createCategory?.({ mutationId, name });
              if (!saved) throw new Error("Category saving is unavailable.");
              if (!current && categoryEditor?.fromItem) setItemCategory(saved.id);
              setCategoryEditor(undefined);
              return;
            }
            setCategories((current) =>
              categoryDraft === null
                ? [...current, name]
                : current.map((value) => (value === categoryDraft ? name : value)),
            );
            if (categoryDraft !== null) {
              setItems((current) =>
                current.map((item) =>
                  item.category === categoryDraft ? { ...item, category: name } : item,
                ),
              );
              if (category === categoryDraft) setCategory(name);
              if (itemCategory === categoryDraft) setItemCategory(name);
            }
            if (categoryDraft === null && categoryEditor?.fromItem) setItemCategory(name);
            setCategoryEditor(undefined);
          }}
          onDelete={async (mutationId) => {
            if (inventory) {
              const current = categoryEditor?.live;
              if (!current || !inventory.updateCategory)
                throw new Error("Category deletion is unavailable.");
              await inventory.updateCategory(current.id, {
                mutationId,
                baseVersion: current.version,
                archived: true,
              });
              if (category === current.id) {
                setCategory("");
                setPage(1);
              }
              if (itemCategory === current.id) setItemCategory("");
              setCategoryEditor(undefined);
              return;
            }
            setCategories((current) => current.filter((name) => name !== categoryDraft));
            setItems((current) =>
              current.map((item) =>
                item.category === categoryDraft ? { ...item, category: "" } : item,
              ),
            );
            if (category === categoryDraft) setCategory("");
            if (itemCategory === categoryDraft) setItemCategory("");
            setCategoryEditor(undefined);
          }}
        />
      )}
      {(createOpen || editedItem) && (
        <CreateItemPreview
          businessName={businessName}
          printHref={editCode && barcodePrintHref ? barcodePrintHref(editCode) : undefined}
          item={editedItem}
          liveItem={editedItem?.live}
          inventory={inventory}
          onSave={(changes) => {
            setItems((current) =>
              current.map((item) =>
                item.code === editCode ? { ...item, ...changes, category: itemCategory } : item,
              ),
            );
            setEditCode(undefined);
          }}
          categories={categories}
          category={itemCategory}
          onCategoryChange={setItemCategory}
          onEditCategory={
            canManageCategories ? (initial) => openCategoryEditor(initial, true) : undefined
          }
          onClose={() => {
            setCreateOpen(false);
            setEditCode(undefined);
          }}
          onSettings={() => setSettingsSection("custom")}
        />
      )}
      {barcodeItem && (
        <ViewBarcodePreview
          businessName={businessName}
          settings={barcodePrintSettings}
          item={{
            ...barcodeItem,
            code: barcodeItem.live ? (barcodeItem.live.sku ?? "") : barcodeItem.code,
            customFields: barcodeItem.live?.customFields,
          }}
          onClose={() => setBarcodeCode(undefined)}
        />
      )}
      {restoreItem && inventory?.restoreItem && (
        <InventoryForm title={"Restore " + restoreItem.name + "?"} submitLabel="Restore"
          onClose={() => setRestoreItem(undefined)} onSave={async (_, mutationId) => {
            await inventory.restoreItem!(restoreItem.id, { mutationId, baseVersion: restoreItem.version });
          }}>
          <p className="col-span-full">Return this item to the active catalogue. Existing invoices keep their original details.</p>
        </InventoryForm>
      )}
      {batchConversion && inventory?.convertToBatch && (
        <BatchConversionEditor item={batchConversion} inventory={inventory}
          onClose={() => setBatchConversion(undefined)} />
      )}
      {deletedItem && (
        <ConfirmationDialog
          title={"Delete " + deletedItem.name + "?"}
          description={
            inventory
              ? "Delete this item. Stock must be zero at every location."
              : "This removes the item from the Inventory preview for this session."
          }
          pending={deleteAction.pending}
          icon={<Trash2 size={34} className="text-danger" />}
          confirmLabel="Delete"
          onClose={() => {
            if (!deleteAction.pending) setDeleteCode(undefined);
          }}
          onConfirm={() => {
            void deleteAction.run(async () => {
              if (inventory)
                await inventory.removeItem(deletedItem.code, deletedItem.live?.version);
              else setItems((current) => current.filter((item) => item.code !== deletedItem.code));
              setSelected((current) => current.filter((code) => code !== deletedItem.code));
              if (detailCode === deletedItem.code) setDetailCode(undefined);
              setDeleteCode(undefined);
            }, deleteIntent);
          }}
        />
      )}
      {adjustedItem && (
        <AdjustStockPreview
          live={
            inventory
              ? {
                  godowns: inventory.godowns.data ?? [],
                  balances:
                    inventory.balances.data?.itemId === adjustedItem.code
                      ? inventory.balances.data?.balances
                      : undefined,
                  save: (input) => inventory.adjustStock({ ...input, itemId: adjustedItem.code }),
                }
              : undefined
          }
          name={adjustedItem.name}
          unit={adjustedItem.unit}
          currentQtyMilli={adjustedItem.quantity}
          onClose={() => selectAdjustment(undefined)}
          onSave={(quantity, date) => {
            setItems((current) =>
              current.map((item) =>
                item.code === adjustCode
                  ? {
                      ...item,
                      quantity,
                      movements: [
                        {
                          date,
                          type: quantity > item.quantity ? "Add Stock" : "Reduce Stock",
                          quantity: quantity - item.quantity,
                          closing: quantity,
                          ...(item.batch && { batch: item.batch.number }),
                        },
                        ...item.movements,
                      ],
                    }
                  : item,
              ),
            );
            selectAdjustment(undefined);
          }}
        />
      )}
      {inventory && stockAction && detailItem?.live && (
        <StockEditor
          inventory={inventory}
          item={detailItem.live}
          mode={stockAction}
          onClose={() => setStockAction(undefined)}
        />
      )}
      {settingsSection && (
        <ItemSettingsPreview
          inventory={inventory}
          initialSection={settingsSection}
          onClose={() => setSettingsSection(undefined)}
        />
      )}
    </>
  );
}
