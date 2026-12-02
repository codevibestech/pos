/** A first request was rejected. Never use this to discard an earlier ambiguous attempt. */
export function definitiveWriteRejection(failure: unknown): boolean {
  return (
    !!failure &&
    typeof failure === "object" &&
    "status" in failure &&
    typeof failure.status === "number" &&
    failure.status >= 400 &&
    failure.status < 500 &&
    ![408, 429].includes(failure.status)
  );
}
