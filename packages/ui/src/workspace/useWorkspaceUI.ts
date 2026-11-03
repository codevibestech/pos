import { useContext } from 'react'
import { WorkspaceContext } from './WorkspaceContext.ts'

export function useWorkspaceUI() {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('WorkspaceUIProvider is missing')
  return value
}
