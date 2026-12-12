import { createContext, useContext } from 'react'
import type { User, Workspace } from './types'
export const Account = createContext<User | null>(null)
export const useAccount = () => useContext(Account)!
export type WorkspaceContextValue = {
  w: Workspace
  busy: boolean
  change: <T = Workspace>(
    path: string,
    method?: string,
    body?: unknown,
    version?: number,
  ) => Promise<T>
}
export const WorkspaceContext = createContext<WorkspaceContextValue | null>(
  null,
)
export const useWorkspace = () => useContext(WorkspaceContext)!
