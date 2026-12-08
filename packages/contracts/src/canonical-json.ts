/** Preserve array order while making JSON object key order irrelevant to replay. */
function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    return Object.fromEntries(entries.map(([key, entry]) => [key, canonicalValue(entry)]));
  }
  return value;
}
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalValue(value));
}
