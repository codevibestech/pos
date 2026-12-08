import {
  canonicalJson, uploadBatchResponseSchema,
  type CommandQueueEntry,
  type CommandReceipt,
  type UploadBatchResponse,
} from "@pos/contracts";

export type WorkspaceUploadTransport = {
  push(input: { commands: CommandQueueEntry["command"][] }): Promise<UploadBatchResponse>;
  command(mutationId: string): Promise<{ receipt: CommandReceipt | null }>;
};
export type WorkspaceUploadStore = {
  readyCommands(now: number): CommandQueueEntry[] | Promise<CommandQueueEntry[]>;
  beginAttempt(mutationId: string, now: number): void | Promise<void>;
  acknowledge(receipt: CommandReceipt): void | Promise<void>;
};
/** Run one bounded pass. The platform supplies scope checks and durable transactions. */
export async function uploadWorkspaceCommands(options: {
  now(): number;
  api: WorkspaceUploadTransport;
  store: WorkspaceUploadStore;
}) {
  const ready = (await options.store.readyCommands(options.now())).slice(0, 25);
  for (const entry of ready) {
    const acknowledge = async (receipt: CommandReceipt) => {
      if (canonicalJson(receipt.command) !== canonicalJson(entry.command))
        throw new Error("Upload receipt did not match the command");
      await options.store.acknowledge(receipt);
    };
    await options.store.beginAttempt(entry.command.mutationId, options.now());
    // An earlier attempt may have committed even when its response never arrived.
    const existing =
      entry.attempts > 0 ? (await options.api.command(entry.command.mutationId)).receipt : null;
    if (existing) {
      await acknowledge(existing);
      continue;
    }
    const batch = uploadBatchResponseSchema.parse(
      await options.api.push({ commands: [entry.command] }),
    );
    if (batch.results.length !== 1) throw new Error("Upload response did not match the command");
    const result = batch.results[0]!;
    if (result.status === "blocked") {
      if (result.mutationId !== entry.command.mutationId)
        throw new Error("Upload response did not match the command");
      continue;
    }
    await acknowledge(result);
  }
}
