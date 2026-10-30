import { useEffect } from "react";
import { Drawer } from "./Drawer.tsx";

interface KeyboardShortcutsProps {
  open: boolean;
  onClose: () => void;
  onToggle: () => void;
  enabled?: boolean;
  groups: readonly { title: string; items: readonly { label: string; keys: readonly string[] }[] }[];
}

export function KeyboardShortcuts({ open, onClose, onToggle, enabled = true, groups }: KeyboardShortcutsProps) {
  useEffect(() => {
    let altOnly = false;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Alt" && !event.repeat && !event.ctrlKey && !event.shiftKey && !event.metaKey) {
        if (!enabled || (!open && document.querySelector("dialog[open]"))) return;
        altOnly = true;
        event.preventDefault();
      } else { altOnly = false; }
    };
    const keyup = (event: KeyboardEvent) => {
      if (event.key === "Alt" && altOnly) { event.preventDefault(); altOnly = false; onToggle(); }
    };
    const reset = () => { altOnly = false; };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", reset);
    };
  }, [enabled, open, onToggle]);

  return <Drawer open={open} onClose={onClose} title="Keyboard shortcuts" widthClass="w-full max-w-[420px] shortcut-drawer">
    <p className="shortcut-panel-hint">Press <kbd>Alt</kbd> to open or close the shortcuts panel</p>
    {groups.map((group) => <section key={group.title} aria-label={group.title} className="shortcut-panel-group">
      <h3>{group.title}</h3>
      <ul>{group.items.map((item) => <li key={item.label}><span>{item.label}</span><span className="shortcut-panel-keys">{item.keys.map((key, index) => <kbd key={`${key}-${index}`}>{key}</kbd>)}</span></li>)}</ul>
    </section>)}
  </Drawer>;
}
