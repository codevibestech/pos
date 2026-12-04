import { Button } from "./Button.tsx";
import { WorkspaceForm } from "./WorkspaceForm.tsx";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Modal } from "./Modal.tsx";
import { UnsavedDraftScope } from "./UnsavedDraftScope.tsx";
import { useFormValidation } from "../hooks/useFormValidation.ts";
import { useUIAction } from "../hooks/useUIAction.ts";
import { useUnsavedClose } from "../hooks/useUnsavedClose.tsx";
type Schema<T> = {
  safeParse: (
    value: unknown,
  ) =>
    | { success: true; data: T }
    | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } };
};
export function PreviewDraftDialog<T extends object>({
  title,
  initial,
  schema,
  onSave,
  onClose,
  children,
  className = "expense-dialog",
}: {
  className?: string;
  title: string;
  initial: T;
  schema: Schema<T>;
  onSave: (value: T) => boolean;
  onClose: () => void;
  children: (
    draft: T,
    set: <K extends keyof T>(key: K, value: T[K]) => void,
    errors: Record<string, string>,
  ) => ReactNode;
}) {
  const [draft, setDraft] = useState(initial);
  const form = useRef<HTMLFormElement>(null);
  const validation = useFormValidation(schema, draft);
  const action = useUIAction();
  const revision = useMemo(() => ({}), [draft]);
  const save = async () => {
    const value = validation.validate();
    if (!value) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return false;
    }
    return action.run(() => {
      if (onSave(value) === false) return false;
      onClose();
      return true;
    }, revision);
  };
  const guard = useUnsavedClose({
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    onClose,
    onSave: save,
    savingDisabled: action.pending,
  });
  return (
    <UnsavedDraftScope
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      onSave={save}
      onDiscard={onClose}
      savingDisabled={action.pending}
    >
      <Modal
        title={title}
        className={className}
        onClose={() => {
          if (!action.pending) guard.requestClose();
        }}
      >
        <WorkspaceForm
          ref={form}
          noValidate
          onSubmit={() => {
            void save();
          }}
        >
          <fieldset disabled={action.pending}>
            {children(
              draft,
              (key, value) => setDraft((current) => ({ ...current, [key]: value })),
              validation.errors,
            )}
          </fieldset>
          <footer>
            <Button type="button" onClick={guard.requestClose}>
              Cancel
            </Button>
            <Button type="submit" className="expense-primary" disabled={action.pending}>
              Save Preview
            </Button>
          </footer>
        </WorkspaceForm>
      </Modal>
      {guard.confirmation}
    </UnsavedDraftScope>
  );
}
export { OutlinedField as PreviewField } from "./OutlinedField.tsx";
