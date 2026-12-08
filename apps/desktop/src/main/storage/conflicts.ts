import {
  canonicalJson,
  conflictRequestSchema,
  conflictResultSchema,
  type ConflictRequest,
  type ConflictResult,
  type LocalWorkspaceScope,
  type AccountContext,
  type OfflinePermission,
  type CommandReceipt,
  type ResolutionPreview,
} from "@pos/contracts";
import {
  affectedLocalChanges,
  inspectLocalChange,
  localChangeSummaries,
  previewLocalResolution,
} from "@pos/api-client";
import type { DesktopWorkspace } from "./workspace.ts";

type Options = {
  local<T>(
    scope: LocalWorkspaceScope,
    permission: OfflinePermission,
    work: (
      identity: AccountContext,
      workspace: DesktopWorkspace,
      permissions: readonly OfflinePermission[],
    ) => T,
  ): Promise<T>;
  verify(
    scope: LocalWorkspaceScope,
    ids: string[],
  ): Promise<{ deviceId: string; receipts: (CommandReceipt | null)[] }>;
  refresh(scope: LocalWorkspaceScope): Promise<void>;
  now(): string;
  newId(): string;
};
export class DesktopConflictRecovery {
  private readonly options: Options;
  private readonly previews = new Map<
    string,
    {
      scope: LocalWorkspaceScope;
      preview: ResolutionPreview;
      basedOn: string;
      deviceId: string;
      permission: OfflinePermission;
    }
  >();
  constructor(options: Options) {
    this.options = options;
  }
  private local<T>(
    scope: LocalWorkspaceScope,
    permission: OfflinePermission,
    work: (workspace: DesktopWorkspace, permissions: readonly OfflinePermission[]) => T,
  ) {
    return this.options.local(scope, permission, (identity, workspace, permissions) => {
      if (
        identity.role !== "owner" ||
        identity.userId !== scope.userId ||
        identity.businessId !== scope.businessId
      )
        throw new Error("Only the authorized business owner can review local changes.");
      return work(workspace, permissions);
    });
  }
  private async checked(scope: LocalWorkspaceScope, rootId: string) {
    const data = await this.local(scope, "recovery.export", (workspace) => workspace.localData());
    const affected = affectedLocalChanges(data, rootId);
    const verified = await this.options.verify(
      scope,
      affected.map((entry) => entry.save.command.mutationId),
    );
    let accepted = false;
    await this.local(scope, "recovery.export", (workspace) => {
      for (let index = 0; index < affected.length; index++) {
        const entry = affected[index]!,
          receipt = verified.receipts[index];
        if (!receipt) {
          if (entry.save.command.mutationId === rootId || entry.status !== "pending")
            throw new Error(
              "The original server result could not be verified. Refresh or export recovery; no changes were resolved.",
            );
          continue;
        }
        if (
          receipt.userId !== scope.userId ||
          receipt.businessId !== scope.businessId ||
          receipt.deviceId !== verified.deviceId ||
          canonicalJson(receipt.command) !== canonicalJson(entry.save.command)
        )
          throw new Error(
            "The server result does not match this account, device and saved change.",
          );
        workspace.acknowledge(receipt);
        if (receipt.status === "accepted") accepted = true;
      }
    });
    if (accepted)
      throw new Error(
        "An affected change was already accepted. Its result was retained. Refresh downloaded data before continuing.",
      );
    return verified.deviceId;
  }
  async request(input: unknown): Promise<ConflictResult> {
    try {
      return conflictResultSchema.parse({
        ok: true,
        value: await this.run(conflictRequestSchema.parse(input)),
      });
    } catch (error) {
      if (error && typeof error === "object" && "issues" in error && Array.isArray(error.issues))
        return {
          ok: false,
          message: error.issues
            .slice(0, 3)
            .map((issue) =>
              typeof issue === "object" && issue && "message" in issue
                ? String(issue.message)
                : "Check the reviewed values.",
            )
            .join(" "),
        };
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Could not complete recovery. Saved changes were retained.",
      };
    }
  }
  private async run(request: ConflictRequest) {
    const scope = request.scope;
    if (request.operation === "list")
      return this.local(scope, "recovery.export", (workspace) => {
        const rows = localChangeSummaries(workspace.localData()).filter(
          (row) =>
            request.filter === "all" ||
            (request.filter === "resolved"
              ? row.status === "resolved"
              : ["conflict", "rejected", "blocked"].includes(row.status)),
        );
        return {
          changes: rows.slice((request.page - 1) * request.perPage, request.page * request.perPage),
          page: request.page,
          perPage: request.perPage,
          totalCount: rows.length,
        };
      });
    if (request.operation === "inspect")
      return this.local(scope, "recovery.export", (workspace) => {
        const resolutionId = workspace.resolutionFor(request.mutationId);
        return inspectLocalChange(
          workspace.localData(),
          request.mutationId,
          resolutionId ? workspace.resolutionDecision(resolutionId) : null,
        );
      });
    if (request.operation === "refresh") {
      await this.local(scope, "recovery.export", () => true);
      await this.options.refresh(scope);
      return { refreshed: true as const };
    }
    if (request.operation === "preview") {
      await this.local(scope, "recovery.export", () => true);
      await this.options.refresh(scope);
      const deviceId = await this.checked(scope, request.mutationId);
      const permission = await this.local(
        scope,
        "recovery.export",
        (workspace) =>
          affectedLocalChanges(workspace.localData(), request.mutationId)[0]!.save.command
            .operation,
      );
      return this.local(
        scope,
        request.action === "replace" ? permission : "recovery.export",
        (workspace, permissions) => {
          const data = workspace.localData();
          const preview = previewLocalResolution({
            data,
            scope,
            rootId: request.mutationId,
            action: request.action,
            payload: request.payload,
            corrections: request.corrections,
            newRecords: request.newRecords,
            now: this.options.now(),
            newId: this.options.newId,
          });
          if (preview.replacements.some((save) => !permissions.includes(save.command.operation)))
            throw new Error(
              "This offline authorization does not permit every replacement operation. Reconnect to authorize the business.",
            );
          for (const [id, entry] of this.previews)
            if (new Date(entry.preview.expiresAt) <= new Date(this.options.now()))
              this.previews.delete(id);
          while (this.previews.size >= 100)
            this.previews.delete(this.previews.keys().next().value!);
          this.previews.set(preview.id, {
            scope,
            preview,
            basedOn: workspace.recoveryFingerprint(),
            deviceId,
            permission,
          });
          return preview;
        },
      );
    }
    const prior = await this.local(scope, "recovery.export", (workspace) =>
      workspace.resolutionDecision(request.reviewId),
    );
    if (prior) return prior;
    const prepared = this.previews.get(request.reviewId);
    if (!prepared || canonicalJson(prepared.scope) !== canonicalJson(scope))
      throw new Error("This review expired or the app restarted. Preview the resolution again.");
    if (new Date(prepared.preview.expiresAt) <= new Date(this.options.now()))
      throw new Error("This review expired. Preview the resolution again.");
    let deviceId: string;
    try {
      deviceId = await this.checked(scope, prepared.preview.rootId);
    } catch (error) {
      const committed = await this.local(scope, "recovery.export", (workspace) =>
        workspace.resolutionDecision(request.reviewId),
      );
      if (committed) return committed;
      throw error;
    }
    if (deviceId !== prepared.deviceId)
      throw new Error("The authorized device changed. Preview the resolution again.");
    const decision = await this.local(
      scope,
      prepared.preview.action === "replace" ? prepared.permission : "recovery.export",
      (workspace, permissions) => {
        if (
          prepared.preview.replacements.some(
            (save) => !permissions.includes(save.command.operation),
          )
        )
          throw new Error("This authorization does not permit every replacement operation.");
        return workspace.applyResolution(
          prepared.preview,
          prepared.basedOn,
          deviceId,
          this.options.now(),
        );
      },
    );
    this.previews.delete(request.reviewId);
    return decision;
  }
}
