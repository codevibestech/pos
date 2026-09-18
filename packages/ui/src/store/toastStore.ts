import { create } from "zustand";

export type ToastKind = "success" | "error" | "warning";

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const DURATION_MS = 4000;

let nextId = 0;

interface ToastState {
  toasts: Toast[];
  /** True while a modal <dialog> is open, so the right toast outlet renders. */
  modalOpen: boolean;
  push: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
  setModalOpen: (open: boolean) => void;
}

const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  modalOpen: false,
  push: (kind, message) => {
    const id = ++nextId;
    set((state) => ({ toasts: [...state.toasts, { id, kind, message }] }));
    setTimeout(() => get().dismiss(id), DURATION_MS);
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
  setModalOpen: (modalOpen) => set({ modalOpen }),
}));

export { useToastStore };

/** Callable from anywhere, including non-React code. */
export const toast = {
  success: (message: string) => useToastStore.getState().push("success", message),
  error: (message: string) => useToastStore.getState().push("error", message),
  warning: (message: string) => useToastStore.getState().push("warning", message),
};
