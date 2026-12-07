import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthProvider as SharedAuthProvider } from '@pos/ui/auth';
import { observeAuthSession, sessionController } from './session.ts';

const source = { config: sessionController.config, restore: sessionController.restore, observe: observeAuthSession };
export { useAuth } from '@pos/ui/auth';

export function WebAuthProvider({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  return <SharedAuthProvider source={source} queries={queries}>{children}</SharedAuthProvider>;
}
