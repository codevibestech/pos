import { createHash } from 'node:crypto';
import { canonicalJson } from '@pos/contracts';

/** Server-only replay fingerprint. Call with already validated JSON input. */
export function mutationRequestHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}
