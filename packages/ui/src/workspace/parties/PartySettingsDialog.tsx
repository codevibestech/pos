import { Button } from "../../components/Button.tsx";
import { PendingButton } from "../../components/AsyncState.tsx";
import { useEffect, useId, useRef, useState } from "react";
import { MessageSquareText, Server } from "lucide-react";
import { partySettingsPreviewSchema, type PartySettingsPreview } from "@pos/contracts";
import { Modal } from "../../components/Modal.tsx";
import { UnsavedDraftScope } from "../../components/UnsavedDraftScope.tsx";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { PartyCustomFieldSettings, PartyGreetingSettings } from "./PartySettingsSections.tsx";
import "./party-dialog.css";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";

type SettingsSection = "greetings" | "custom";
export function PartySettingsDialog({
  onClose,
  initialSection = "greetings",
}: {
  onClose: () => void;
  initialSection?: SettingsSection;
}) {
  const { partySettings, savePartySettings, partyIntegration: live } = useWorkspaceUI();
  const [saveSettings] = useState(() => savePartySettings);
  const [attempted, setAttempted] = useState(false);
  const [baseline, setBaseline] = useState(() => JSON.stringify(partySettings));
  const touched = useRef(false);
  const requestedDefinitions = useRef(false);
  const [draft, setDraft] = useState<PartySettingsPreview>(() => ({
    ...partySettings,
    customFields: partySettings.customFields.map((field) => ({ ...field })),
  }));
  const [section, setSection] = useState<SettingsSection>(live ? "custom" : initialSection);
  const validation = useFormValidation(partySettingsPreviewSchema, draft);
  const errors = validation.errors;
  const formRef = useRef<HTMLFormElement>(null);
  const action = useUIAction();
  const prefix = useId();
  const counter = useRef(0);
  const dirty = JSON.stringify(draft) !== baseline;
  useEffect(() => { if (live && !requestedDefinitions.current) { requestedDefinitions.current = true; live.loadDefinitions() } }, [live?.scope]);
  useEffect(() => {
    const next = { ...partySettings, customFields: partySettings.customFields.map(field => ({ ...field })) };
    const nextBaseline = JSON.stringify(next);
    if (live && !live.definitionsLoading && !touched.current && baseline !== nextBaseline) {
      setDraft(next); setBaseline(nextBaseline);
    }
  }, [live?.scope, live?.definitionsLoading, partySettings.customFields, baseline]);
  const update = <K extends keyof PartySettingsPreview>(key: K, value: PartySettingsPreview[K]) => {
    touched.current = true;
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const addField = () => {
    counter.current += 1;
    update("customFields", [
      ...draft.customFields,
      { id: live ? crypto.randomUUID() : `custom-${prefix}-${counter.current}`, name: "" },
    ]);
  };
  const save = async () => {
    if (live?.definitionsLoading || live?.definitionsError) return false;
    const result = validation.validate();
    if (!result) {
      setSection("custom");
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>(`[name="${validation.firstError}"]`)?.focus(),
      );
      return false;
    }
    if (live) setAttempted(true);
    return action.run(() => saveSettings(result), draft);
  };
  const guard = useUnsavedClose({ dirty, onClose, onSave: save, savingDisabled: action.pending });
  const close = () => {
    if (!action.pending) guard.requestClose();
  };
  return (
    <UnsavedDraftScope
      dirty={dirty}
      onSave={save}
      onDiscard={onClose}
      savingDisabled={action.pending}
    >
      <Modal
        title="Party Settings"
        className="party-create-dialog party-settings-dialog"
        onClose={close}
      >
        <WorkspaceForm
          ref={formRef}
          className="party-create-form"
          inert={action.pending}
          onSubmit={save}
          onSaved={onClose}
        >
          <div className="party-dialog-layout">
            <nav className="party-section-nav" aria-label="Party settings sections">
              <Button
                type="button"
                aria-current={section === "greetings" ? "step" : undefined}
                onClick={() => setSection("greetings")}
              >
                <MessageSquareText size={20} />
                Send Smart Greetings
              </Button>
              <Button
                type="button"
                aria-current={section === "custom" ? "step" : undefined}
                onClick={() => setSection("custom")}
              >
                <Server size={20} />
                Custom Fields
              </Button>
            </nav>
            <div className="party-section-content">
              {live && attempted && (
                <p>Some changes may already be saved. Retry the unchanged settings to finish.</p>
              )}
              <fieldset
                disabled={!!live && attempted}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                {section === "greetings" ? (
                  live
                    ? <p>Automated greetings are unavailable. No messages are sent or scheduled.</p>
                    : <PartyGreetingSettings draft={draft} update={update} />
                ) : (
                  <PartyCustomFieldSettings fields={draft.customFields} errors={errors}
                    loading={!!live?.definitionsLoading} loadError={!!live?.definitionsError}
                    onRetry={live?.retryDefinitions} onAdd={addField} onChange={(fields) => update("customFields", fields)} />
                )}
              </fieldset>
            </div>
          </div>
          <footer className="party-dialog-footer party-settings-footer">
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <PendingButton
              pending={action.pending}
              type="submit"
              className="party-dialog-save"
              disabled={!dirty || action.pending}
            >
              Save
            </PendingButton>
          </footer>
        </WorkspaceForm>
      </Modal>
      {guard.confirmation}
    </UnsavedDraftScope>
  );
}
