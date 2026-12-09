import { useMemo, useState } from "react";
import { isFinancialCommand, type ChangeInspection, type ResolutionPreview } from "@pos/contracts";
import { Button } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { RecoveryEditor, RecoveryValues, recoveryLabel } from "./RecoveryValues.tsx";
import "./recovery.css";

export function ConflictReview({
  inspection,
  preview,
  busy,
  canWrite,
  error,
  onPreview,
  onApply,
  onBack,
  onInspect,
}: {
  inspection: ChangeInspection;
  preview: ResolutionPreview | undefined;
  busy: boolean;
  canWrite: boolean;
  error: string;
  onPreview(
    action: "discard" | "replace",
    corrections: { mutationId: string; payload: unknown }[],
    newRecords: boolean,
  ): void;
  onApply(): void;
  onBack(): void;
  onInspect(id: string): void;
}) {
  const [edits, setEdits] = useState(
    () =>
      new Map(
        inspection.originals.map((save) => [
          save.command.mutationId,
          save.command.payload as unknown,
        ]),
      ),
  );
  const [newRecords, setNewRecords] = useState(false),
    [edited, setEdited] = useState(false);
  const corrections = useMemo(
    () => [...edits].map(([mutationId, payload]) => ({ mutationId, payload })),
    [edits],
  );
  const financial=inspection.originals.some(save=>isFinancialCommand(save.command.operation));
  const terminal = ["conflict", "rejected"].includes(inspection.change.status);
  const changeEdit = (id: string, payload: unknown) => {
    setEdited(true);
    setEdits((current) => new Map(current).set(id, payload));
  };
  const request = (action: "discard" | "replace") => {
    setEdited(false);
    onPreview(action, corrections, newRecords);
  };
  return (
    <div className="space-y-4 p-4">
      <Button variant="neutral" onClick={onBack} disabled={busy}>
        Back to saved changes
      </Button>
      <h3 className="text-lg font-semibold">{inspection.change.label}</h3>
      <p>{inspection.change.message || recoveryLabel(inspection.change.status)}</p>
      {inspection.blockers.map((row) => (
        <Button
          variant="neutral"
          key={row.mutationId}
          disabled={busy}
          onClick={() => onInspect(row.mutationId)}
        >
          Review blocking change: {row.label}
        </Button>
      ))}
      <p>
        This review includes {inspection.affected.length} saved change(s). Views include their local
        values until a resolution is applied.
      </p>
      {inspection.decision && (
        <p role="status">
          Resolved on {inspection.decision.decidedAt}:{" "}
          {inspection.decision.action === "discard"
            ? financial ? "Voided unaccepted local branch" : "Kept downloaded values"
            : "Created reviewed replacements"}
          . Original records and decisions remain in recovery history.
        </p>
      )}
      <details>
        <summary>Original change and local effects</summary>
        <RecoveryValues
          value={{
            change: inspection.original.command.payload,
            stock: inspection.original.stock,
            ledger: inspection.original.ledger,
          }}
          records={inspection.confirmed}
        />
      </details>
      <details>
        <summary>Downloaded values for these records</summary>
        {(preview?.confirmed ?? inspection.confirmed)
          .filter((row) =>
            inspection.originals.some(
              (save) =>
                save.command.resourceId === row.recordId ||
                save.records.some(
                  (local) => local.entity === row.entity && local.recordId === row.recordId,
                ),
            ),
          )
          .map((row) => (
            <section key={row.entity + row.recordId} className="border-b py-2">
              <h4>{recoveryLabel(row.entity)}</h4>
              <RecoveryValues value={row.value} records={inspection.confirmed} />
            </section>
          ))}
      </details>
      {financial && <p>Issued numbers and snapshots are final. Resubmission keeps the original document unchanged. Voiding removes only this unaccepted local branch from working balances; original documents, numbers and decisions remain in history. Accepted documents require an append-only cancellation.</p>}
      {terminal && (
        <>
          <p>
            Refresh and preview require current owner access online. A replacement is a new change
            and will be checked again by the server.
          </p>
          <fieldset disabled={busy || !canWrite} className="space-y-3">
            <legend>Review values to resubmit</legend>
            {inspection.originals.map((save) => (
              <details
                key={save.command.mutationId}
                open={save.command.mutationId === inspection.original.command.mutationId}
              >
                <summary>{recoveryLabel(save.command.operation)}</summary>
                {financial ? <RecoveryValues value={save.command.payload} records={inspection.confirmed}/> : <RecoveryEditor
                  value={edits.get(save.command.mutationId)}
                  records={[
                    ...inspection.confirmed,
                    ...inspection.originals.flatMap((row) => row.records),
                  ].filter(
                    (row) =>
                      row.entity !==
                      (save.command.operation.startsWith("item")
                        ? "party-category"
                        : "item-category"),
                  )}
                  onChange={(next) => changeEdit(save.command.mutationId, next)}
                />}
              </details>
            ))}
            {!financial && inspection.originals.some((save) => save.command.operation.endsWith(".create")) && (
              <label className="flex items-center gap-2">
                <FormInput
                  type="checkbox"
                  checked={newRecords}
                  onChange={(event) => {
                    setNewRecords(event.target.checked);
                    setEdited(true);
                  }}
                />
                Create separate records for these unsynced additions
              </label>
            )}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy || !canWrite}
              onClick={() => request("replace")}
            >
              Preview resubmission
            </Button>
            <Button variant="neutral" disabled={busy} onClick={() => request("discard")}>
              {financial ? "Preview voiding unaccepted local branch" : "Preview keeping downloaded values"}
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {preview && !edited && (
        <section className="space-y-3 rounded border border-amber-300 p-3">
          <h3 className="font-semibold">Review before applying</h3>
          <p>
            {preview.action === "discard"
              ? `Remove the local projection of ${preview.affected.length} unaccepted change(s) and keep downloaded values. Their original commands and effects remain in recovery history.`
              : `Replace ${preview.affected.length} unaccepted change(s) with ${preview.replacements.length} newly validated change(s), including dependent changes.`}
          </p>
          {preview.replacements.map((save) => {
            const member = preview.members.find(
                (row) => row.replacementId === save.command.mutationId,
              ),
              original = inspection.originals.find(
                (row) => row.command.mutationId === member?.mutationId,
              );
            return (
              <details key={save.command.mutationId}>
                <summary>
                  {recoveryLabel(save.command.operation)}
                  {"baseVersion" in save.command.payload
                    ? ` · reviewed version ${save.command.payload.baseVersion}`
                    : ""}
                </summary>
                {original && "baseVersion" in original.command.payload && (
                  <p>Original version: {original.command.payload.baseVersion}</p>
                )}
                <RecoveryValues
                  value={{ values: save.command.payload, stock: save.stock, ledger: save.ledger }}
                  records={[...preview.confirmed, ...save.records]}
                />
              </details>
            );
          })}
          <p>
            Preview expires at {new Date(preview.expiresAt).toLocaleTimeString()}. Changed data
            requires a new preview.
          </p>
          <Button
            variant="primary"
            disabled={busy || (preview.action === "replace" && !canWrite)}
            onClick={onApply}
          >
            Apply reviewed resolution
          </Button>
        </section>
      )}
    </div>
  );
}
