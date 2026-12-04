import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "./Button.tsx";

type TabId = string | number;
export type WorkspaceTabOption<T extends TabId> = {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
};

const tabId = (group: string, value: TabId) => `${group}-tab-${encodeURIComponent(value)}`;
const panelId = (group: string, value?: TabId) =>
  value === undefined ? `${group}-panel` : `${group}-panel-${encodeURIComponent(value)}`;

export function WorkspaceTab({ id, panel, selected, disabled, title, className, onSelect, onNavigate, children }: {
  id: string;
  panel: string;
  selected: boolean;
  disabled?: boolean | undefined;
  title?: string | undefined;
  className?: string | undefined;
  onSelect: () => void;
  onNavigate: (event: KeyboardEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      role="tab"
      id={id}
      aria-controls={panel}
      aria-selected={selected}
      className={className}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      title={title}
      onClick={onSelect}
      onKeyDown={onNavigate}
    >
      {children}
    </Button>
  );
}

export function WorkspaceTabGroup<T extends TabId>({
  id, label, options, value, onChange, className, orientation = "horizontal", separatePanels = false,
}: {
  id: string;
  label: string;
  options: readonly WorkspaceTabOption<T>[];
  value: T;
  onChange?: (value: T) => void;
  className?: string;
  orientation?: "horizontal" | "vertical";
  separatePanels?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  const enabled = options.filter((option) => !option.disabled);
  function navigate(event: KeyboardEvent<HTMLButtonElement>, current: T) {
    const index = enabled.findIndex((option) => option.id === current);
    const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    const previousKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    let next: WorkspaceTabOption<T> | undefined;
    switch (event.key) {
      case "Home": next = enabled[0]; break;
      case "End": next = enabled.at(-1); break;
      case nextKey: next = enabled[(index + 1) % enabled.length]; break;
      case previousKey: next = enabled[(index - 1 + enabled.length) % enabled.length]; break;
      default: return;
    }
    if (!next) return;
    event.preventDefault();
    const nextId = tabId(id, next.id);
    const button = Array.from(list.current?.querySelectorAll("button") ?? [])
      .find((element) => element.id === nextId);
    button?.focus();
    onChange?.(next.id);
  }

  return (
    <div ref={list} className={className} role="tablist" aria-label={label} aria-orientation={orientation}>
      {options.map((option) => (
        <WorkspaceTab
          key={option.id}
          id={tabId(id, option.id)}
          panel={panelId(id, separatePanels ? option.id : undefined)}
          selected={option.id === value}
          disabled={option.disabled}
          title={option.title}
          className={option.className}
          onSelect={() => onChange?.(option.id)}
          onNavigate={(event) => navigate(event, option.id)}
        >
          {option.icon}{option.label}
        </WorkspaceTab>
      ))}
    </div>
  );
}

export function workspaceTabPanelAttributes(groupId: string, tab: TabId, separate = false) {
  return {
    id: panelId(groupId, separate ? tab : undefined),
    role: "tabpanel" as const,
    tabIndex: 0,
    "aria-labelledby": tabId(groupId, tab),
  };
}

export function WorkspaceTabPanel({ groupId, tab, className, hidden, separate = false, labelled = true, children }: {
  groupId: string;
  tab: TabId;
  className?: string;
  hidden?: boolean;
  separate?: boolean;
  labelled?: boolean;
  children: ReactNode;
}) {
  const panel = workspaceTabPanelAttributes(groupId, tab, separate);
  return (
    <div
      {...(labelled ? panel : { id: panel.id, tabIndex: panel.tabIndex })}
      className={className}
      hidden={hidden}
    >
      {children}
    </div>
  );
}
