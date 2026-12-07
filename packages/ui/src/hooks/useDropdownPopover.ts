import { useLayoutEffect, useRef, useState } from "react";

/** Keep an anchored menu in the top layer, within its dialog/viewport bounds. */
export function useDropdownPopover(open: boolean, onClose: () => void, preferredHeight = 176, minimumWidth = 0,
  placement?: { width: number; align: "start" | "end" }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 176 });
  const { width: preferredWidth, align = "start" } = placement ?? {};

  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    if (!root || !anchor || !menu) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const dialog = root.closest("dialog");
      const bounds = dialog?.getBoundingClientRect();
      const footer = dialog?.querySelector("footer")?.getBoundingClientRect();
      const header = dialog?.querySelector("header")?.getBoundingClientRect();
      const topLimit = Math.max(8, header?.bottom ?? bounds?.top ?? 8);
      const bottomLimit = Math.min(window.innerHeight - 8, footer?.top ?? bounds?.bottom ?? window.innerHeight - 8);
      const above = Math.max(0, rect.top - topLimit - 4);
      const below = Math.max(0, bottomLimit - rect.bottom - 4);
      const upwards = below < preferredHeight && above > below;
      const maxHeight = Math.min(preferredHeight, upwards ? above : below);
      const height = Math.min(menu.scrollHeight, maxHeight);
      const width = Math.min(preferredWidth ?? Math.max(rect.width, minimumWidth), window.innerWidth - 16);
      const left = align === "end" ? rect.right - width : rect.left;
      setPosition({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top: upwards ? rect.top - height - 4 : rect.bottom + 4, width, maxHeight });
    };
    menu.showPopover();
    place();
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.contains(event.target)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); anchor.querySelector<HTMLElement>("input, button")?.focus(); }
    };
    const resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(menu);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      menu.hidePopover();
      resizeObserver.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, onClose, preferredHeight, minimumWidth, preferredWidth, align]);

  return { rootRef, anchorRef, menuRef, position };
}
