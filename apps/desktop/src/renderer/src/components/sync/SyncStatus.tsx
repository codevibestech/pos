import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Button,
  ConflictReview,
  FormSelect,
  IconButton,
  LocalChangeIndicatorsProvider,
  Modal,
  PagePagination,
  useUIAction,
} from "@pos/ui";
import { X } from "lucide-react";
import { useAuth } from "@pos/ui/auth";
import {
  commandQueueViewSchema,
  localChangePageSchema,
  changeInspectionSchema,
  resolutionPreviewSchema,
  type CommandQueueView,
  type LocalWorkspaceScope,
  type ChangeInspection,
  type ResolutionPreview,
  type ConflictRequest,
} from "@pos/contracts";

export function SyncStatus({ children }: { children: ReactNode }) {
  const { context, canWrite, offlineAccess } = useAuth();
  if (!context?.businessId) return <>{children}</>;
  return (
    <ScopedSyncStatus
      key={context.userId + ":" + context.businessId}
      scope={{ userId: context.userId, businessId: context.businessId }}
      owner={context.role === "owner"}
      canWrite={canWrite}
      online={!offlineAccess}
    >
      {children}
    </ScopedSyncStatus>
  );
}
function ScopedSyncStatus({
  scope,
  owner,
  canWrite,
  online,
  children,
}: {
  scope: LocalWorkspaceScope;
  owner: boolean;
  canWrite: boolean;
  online: boolean;
  children: ReactNode;
}) {
  const [view, setView] = useState<CommandQueueView>();
  const [workspaceError, setWorkspaceError] = useState("");
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(false),
    [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [filter, setFilter] = useState<"attention" | "all" | "resolved">("attention");
  const [listing, setListing] = useState<ReturnType<typeof localChangePageSchema.parse>>();
  const [inspection, setInspection] = useState<ChangeInspection>(),
    [preview, setPreview] = useState<ResolutionPreview>();
  const action = useUIAction(),
    intents = useMemo(() => ({ retrySync: {}, exportRecovery: {} }), [view]);
  useEffect(() => {
    if (!owner) {
      setOpen(false);
      setInspection(undefined);
      setPreview(undefined);
    }
  }, [owner]);
  useEffect(() => {
    let active = true,
      running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      try {
        const result = await window.api.storage.request({ operation: "syncStatus", scope });
        if (active) {
          if (result.ok) {
            const parsed = commandQueueViewSchema.parse(result.value);
            setView(parsed);
            setWorkspaceError("");
          } else {
            setWorkspaceError(result.message);
          }
        }
      } catch {
        if (active) setWorkspaceError("Could not read local workspace status. Restart the desktop app and try again. Saved work was retained.");
      } finally {
        running = false;
      }
    };
    void refresh().catch(() => {});
    const timer = setInterval(() => {
      void refresh().catch(() => {});
    }, 10000);
    const stop = window.api.storage.observe((selected) => {
      if (selected.userId === scope.userId && selected.businessId === scope.businessId)
        void refresh().catch(() => {});
    });
    return () => {
      active = false;
      stop();
      clearInterval(timer);
    };
  }, [scope.userId, scope.businessId]);
  useEffect(() => {
    if (!open || !owner) return;
    let active = true;
    void window.api.storage
      .conflict({ operation: "list", scope, page, perPage: 20, filter })
      .then((result) => {
        if (!active) return;
        if (result.ok) setListing(localChangePageSchema.parse(result.value));
        else setError(result.message);
      })
      .catch(() => {
        if (active) setError("Could not read saved changes.");
      });
    return () => {
      active = false;
    };
  }, [open, owner, page, filter, scope.userId, scope.businessId, view]);
  const recovery = async (operation: "retrySync" | "exportRecovery") => {
    setError("");
    try {
      const result = await window.api.storage.request({ operation, scope });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return !(
        "cancelled" in (result.value ?? {}) && (result.value as { cancelled: boolean }).cancelled
      );
    } catch {
      setError("Could not complete synchronization recovery. Try again.");
      return false;
    }
  };
  const request = async (input: ConflictRequest) => {
    setError("");
    const result = await window.api.storage.conflict(input);
    if (!result.ok) {
      setError(result.message);
      return null;
    }
    return result.value;
  };
  const run = (work: () => Promise<unknown>) => {
    void action.run(async () => {
      try {
        await work();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Recovery could not complete.");
      }
      return false;
    }, {});
  };
  const inspect = (mutationId: string) =>
    run(async () => {
      const value = await request({ operation: "inspect", scope, mutationId });
      if (value) {
        setInspection(changeInspectionSchema.parse(value));
        setPreview(undefined);
      }
    });
  const unsynced = view ? view.pending + view.conflicts + view.rejected + view.awaitingDownload : 0;
  // The "all synchronized" notice is only history; let the user hide it until new work needs attention.
  useEffect(() => { if (unsynced) setDismissed(false); }, [unsynced]);
  return (
    <LocalChangeIndicatorsProvider records={view?.records ?? []}>
      {workspaceError && <p role="alert" className="border-b border-border bg-amber-50 px-3 py-2 text-sm">{workspaceError}</p>}
      {view &&
        !!(view.pending + view.accepted + view.conflicts + view.rejected + view.resolved) &&
        !(dismissed && !unsynced && online) && (
          <div className="relative border-b border-border bg-amber-50 px-3 py-2 text-sm">
            {!unsynced && online && (
              <IconButton
                variant="neutral"
                aria-label="Hide synchronization status"
                title="Hide"
                className="absolute right-3 top-2"
                onClick={() => setDismissed(true)}
              >
                <X size={16} aria-hidden="true" />
              </IconButton>
            )}
            <p role="status">
              {view.pending + view.conflicts + view.rejected
                ? `${view.pending} pending · ${view.conflicts} conflicts · ${view.rejected} failed changes`
                : view.awaitingDownload
                  ? `${view.awaitingDownload} accepted change(s) awaiting download.`
                  : "All active local changes are synchronized."}
            </p>
            {!!(view.pending + view.conflicts + view.rejected) && (
              <p>
                Views and totals include saved local changes. {view.blocked} change(s) are waiting
                on earlier changes.
              </p>
            )}
            {owner && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="neutral"
                  disabled={action.pending}
                  onClick={() => {
                    setError("");
                    setOpen(true);
                  }}
                >
                  Review saved changes
                </Button>
                <Button
                  variant="neutral"
                  disabled={action.pending}
                  onClick={() => {
                    void action.run(() => recovery("retrySync"), intents.retrySync);
                  }}
                >
                  Retry pending changes
                </Button>
                <Button
                  variant="neutral"
                  disabled={action.pending}
                  onClick={() => {
                    void action.run(() => recovery("exportRecovery"), intents.exportRecovery);
                  }}
                >
                  Export recovery file
                </Button>
              </div>
            )}
            {!open && error && <p role="alert">{error}</p>}
          </div>
        )}
      {children}
      {open && owner && (
        <Modal
          title="Saved changes and recovery"
          className="pos-modal sync-recovery-modal"
          onClose={() => {
            if (!action.pending) {
              setOpen(false);
              setInspection(undefined);
              setPreview(undefined);
              setError("");
            }
          }}
        >
          <div className="pos-modal-content">
            {inspection ? (
              <ConflictReview
                key={inspection.original.command.mutationId}
                inspection={inspection}
                preview={preview}
                busy={action.pending}
                canWrite={canWrite}
                error={error}
                onInspect={inspect}
                onBack={() => {
                  setInspection(undefined);
                  setPreview(undefined);
                  setError("");
                }}
                onPreview={(resolution, corrections, newRecords) =>
                  run(async () => {
                    setPreview(undefined);
                    const value = await request({
                      operation: "preview",
                      scope,
                      mutationId: inspection.original.command.mutationId,
                      action: resolution,
                      corrections,
                      newRecords,
                    });
                    if (value) setPreview(resolutionPreviewSchema.parse(value));
                  })
                }
                onApply={() =>
                  run(async () => {
                    if (!preview) return;
                    const value = await request({
                      operation: "apply",
                      scope,
                      reviewId: preview.id,
                    });
                    if (value) {
                      setInspection(undefined);
                      setPreview(undefined);
                      const status = await window.api.storage.request({
                        operation: "syncStatus",
                        scope,
                      });
                      if (status.ok) setView(commandQueueViewSchema.parse(status.value));
                    }
                  })
                }
              />
            ) : (
              <div className="space-y-3 p-4">
                <p>
                  Downloaded facts and unresolved local projections are kept separately. Original
                  changes remain in recovery history.
                </p>
                <div className="flex gap-2">
                  <FormSelect
                    aria-label="Saved changes filter"
                    value={filter}
                    onChange={(event) => {
                      setFilter(event.target.value as typeof filter);
                      setPage(1);
                    }}
                  >
                    <option value="attention">Needs attention</option>
                    <option value="all">All saved changes</option>
                    <option value="resolved">Resolved history</option>
                  </FormSelect>
                  <Button
                    variant="neutral"
                    disabled={action.pending}
                    onClick={() =>
                      run(async () => {
                        await request({ operation: "refresh", scope });
                        const value = await request({
                          operation: "list",
                          scope,
                          page,
                          perPage: 20,
                          filter,
                        });
                        if (value) setListing(localChangePageSchema.parse(value));
                      })
                    }
                  >
                    Refresh downloaded data
                  </Button>
                </div>
                {listing?.changes.map((change) => (
                  <div
                    className="flex items-center justify-between gap-2 border-b py-2"
                    key={change.mutationId}
                  >
                    <div>
                      <p className="font-medium">{change.label}</p>
                      <p>
                        {change.status} · {change.stockCount} stock effect(s) · {change.ledgerCount}{" "}
                        balance effect(s)
                      </p>
                      <p>{change.message}</p>
                    </div>
                    <Button
                      variant="neutral"
                      disabled={action.pending}
                      onClick={() => inspect(change.mutationId)}
                    >
                      Review change
                    </Button>
                  </div>
                ))}
                {listing && listing.totalCount === 0 && <p>No saved changes match this filter.</p>}
                {listing && (
                  <div className="flex items-center gap-2">
                    <PagePagination
                      page={page}
                      pageInfo={listing}
                      onPageChange={setPage}
                      pending={action.pending}
                      status={`Page ${page}`}
                    />
                  </div>
                )}
                {error && <p role="alert">{error}</p>}
              </div>
            )}
          </div>
        </Modal>
      )}
    </LocalChangeIndicatorsProvider>
  );
}
