import type { ReactNode } from "react";
import { WorkspaceContext, type WorkspaceUIAdapter } from "./WorkspaceContext.ts";

/** Each app passes its own data and callbacks; this provider performs no IO. */
export function WorkspaceUIProvider({
  value,
  children,
}: {
  value: WorkspaceUIAdapter;
  children: ReactNode;
}) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
