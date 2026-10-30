import { useState } from "react";
import { useBlocker, useBeforeUnload } from "react-router-dom";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog.tsx";

/** Requires a data router. Protects links, sidebar navigation and browser Back. */
export function UnsavedNavigation({ dirty, onSave, onDiscard, savingDisabled = false }: {
  dirty: boolean;
  onSave: () => boolean;
  onDiscard: () => void;
  savingDisabled?: boolean;
}) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  const [validating, setValidating] = useState(false);
  useBeforeUnload((event) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } });
  if (blocker.state !== "blocked" || validating) return null;
  return <UnsavedChangesDialog savingDisabled={savingDisabled} onClose={() => blocker.reset()}
    onDiscard={() => { onDiscard(); blocker.proceed(); }}
    onSave={() => {
      setValidating(true);
      requestAnimationFrame(() => {
        if (onSave()) blocker.proceed(); else blocker.reset();
        setValidating(false);
      });
    }} />;
}
