/** A portable cash/bank movement, independent of transport and storage. */
export type CashAccountMovement = {
  kind: "add" | "reduce" | "transfer";
  sourceId: string;
  destinationId: string;
  amountPaise: number;
};

/** Transfer legs cancel across accounts; positive is received, negative is paid. */
export function cashAccountEffect(movement: CashAccountMovement, accountId: string): number {
  if (!Number.isSafeInteger(movement.amountPaise) || movement.amountPaise <= 0)
    throw new RangeError("Expected positive safe integer paise");
  if (
    movement.kind === "transfer" &&
    (!movement.destinationId || movement.destinationId === movement.sourceId)
  )
    throw new RangeError("Transfer requires different accounts");
  if (accountId === movement.sourceId)
    return movement.kind === "add" ? movement.amountPaise : -movement.amountPaise;
  return movement.kind === "transfer" && accountId === movement.destinationId
    ? movement.amountPaise
    : 0;
}
