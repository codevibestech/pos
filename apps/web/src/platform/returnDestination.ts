/** Keep post-auth redirects inside the web workspace, including normalized paths. */
export function webReturnDestination(input: unknown): string {
  if (typeof input !== 'string' || !input.startsWith('/app/')) return '/app/dashboard';
  try {
    const url = new URL(input, 'https://workspace.invalid');
    return url.origin === 'https://workspace.invalid' && url.pathname.startsWith('/app/')
      ? url.pathname + url.search + url.hash : '/app/dashboard';
  } catch { return '/app/dashboard'; }
}
