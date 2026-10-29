import { create } from "zustand";
import { persist } from "zustand/middleware";

// ponytail: mock user directory (phone -> password) so "already registered" and
// "wrong password" behave believably in a demo. Backed by localStorage so it
// survives reload, not by a Set-once memory value. Replace with real API calls
// (register/login/reset) once the backend exists — every caller of this store
// moves to those endpoints unchanged in shape (hasAccount/setPassword/verify).
interface MockAuthState {
  passwords: Record<string, string>;
  hasAccount: (phone: string) => boolean;
  setPassword: (phone: string, password: string) => void;
  verifyPassword: (phone: string, password: string) => boolean;
}

export const useMockAuthStore = create<MockAuthState>()(
  persist(
    (set, get) => ({
      passwords: {},
      hasAccount: (phone) => phone in get().passwords,
      setPassword: (phone, password) =>
        set((state) => ({ passwords: { ...state.passwords, [phone]: password } })),
      verifyPassword: (phone, password) => get().passwords[phone] === password,
    }),
    { name: "mock-auth-directory" },
  ),
);
