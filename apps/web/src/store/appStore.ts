import { create } from 'zustand'
import type { UserProfile } from '../types'

interface AppState {
  currentUser: UserProfile | null
  setCurrentUser: (user: UserProfile | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  currentUser: null,
  setCurrentUser: (currentUser) => set({ currentUser }),
}))