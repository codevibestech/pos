import { QueryClient } from "@tanstack/react-query";

// Desktop query functions call authorized native repositories. Chromium's
// connectivity flag must not prevent SQLite reads or local saves from running.
// Operations that require a connection still fail through their online adapter.
export function createDesktopQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { networkMode: "always" },
      mutations: { networkMode: "always" },
    },
  });
}
