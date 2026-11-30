/** Availability failures are retryable by the caller, never automatically replayed here. */
export function isDatabaseConnectionError(error: unknown): boolean {
  for (let depth = 0; depth < 5 && error && typeof error === "object"; depth++) {
    const value = error as { code?: unknown; message?: unknown; cause?: unknown };
    if (
      typeof value.code === "string" &&
      (/^08[A-Z0-9]{3}$/.test(value.code) ||
        [
          "57P01",
          "57P02",
          "57P03",
          "53300",
          "ECONNRESET",
          "ECONNREFUSED",
          "EPIPE",
          "ETIMEDOUT",
        ].includes(value.code))
    )
      return true;
    if (
      value.message === "Connection terminated unexpectedly" ||
      value.message === "Connection terminated"
    )
      return true;
    error = value.cause;
  }
  return false;
}
