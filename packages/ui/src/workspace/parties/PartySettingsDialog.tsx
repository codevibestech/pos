import { PendingButton } from "../../components/AsyncState.tsx";
import { useEffect, useId, useRef, useState } from "react";
import { Cake, CreditCard, Link2, MessageSquareText, Plus, Server, Trash2 } from "lucide-react";
import { partySettingsPreviewSchema, type PartySettingsPreview } from "@pos/contracts";
import { Modal } from "../../components/Modal.tsx";
import { UnsavedDraftScope } from "../../components/UnsavedDraftScope.tsx";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { PartyInput } from "./PartyFields.tsx";
import { BIRTHDAY_TEMPLATES, MILESTONE_TEMPLATES } from "./partyGreetingTemplates.ts";
import "./party-dialog.css";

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
        <form
          ref={formRef}
          className="party-create-form"
          inert={action.pending}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save().then((saved) => {
              if (saved) onClose();
            });
          }}
        >
          <div className="party-dialog-layout">
            <nav className="party-section-nav" aria-label="Party settings sections">
              <button
                type="button"
                aria-current={section === "greetings" ? "step" : undefined}
                onClick={() => setSection("greetings")}
              >
                <MessageSquareText size={20} />
                Send Smart Greetings
              </button>
              <button
                type="button"
                aria-current={section === "custom" ? "step" : undefined}
                onClick={() => setSection("custom")}
              >
                <Server size={20} />
                Custom Fields
              </button>
            </nav>
            <div className="party-section-content">
              {live && attempted && (
                <p>Some changes may already be saved. Retry the unchanged settings to finish.</p>
              )}
              <fieldset
                disabled={!!live && attempted}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                {section === "greetings" && live ? (
                  <p>Automated greetings are unavailable. No messages are sent or scheduled.</p>
                ) : section === "greetings" ? (
                  <>
                    <h3 className="party-greetings-heading">
                      Select Templates to Share Automated Smart Greetings with Parties on WhatsApp
                    </h3>
                    <p className="party-settings-preview">
                      Preview only. No WhatsApp messages are sent or scheduled.
                    </p>
                    <section
                      className="party-form-card party-greeting-card"
                      aria-label="Invoice Milestones"
                    >
                      <div>
                        <h4>Invoice Milestones</h4>
                        <label>
                          <span className="sr-only">Enable Invoice Milestones</span>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={draft.milestonesEnabled}
                            onChange={(event) => update("milestonesEnabled", event.target.checked)}
                          />
                        </label>
                      </div>
                      <p>Make every 10th, 25th, 50th or 100th invoice feel special.</p>
                      <fieldset disabled={!draft.milestonesEnabled}>
                        <DescriptionSelect
                          label="Invoice milestone template"
                          options={MILESTONE_TEMPLATES}
                          value={draft.milestoneTemplate}
                          onChange={(value) =>
                            update(
                              "milestoneTemplate",
                              value as PartySettingsPreview["milestoneTemplate"],
                            )
                          }
                        />
                      </fieldset>
                      <small>
                        {
                          MILESTONE_TEMPLATES.find(
                            (template) => template.id === draft.milestoneTemplate,
                          )?.preview
                        }
                      </small>
                    </section>
                    <section
                      className="party-form-card party-greeting-card"
                      aria-label="Birthday Wishes"
                    >
                      <div>
                        <h4>Birthday Wishes</h4>
                        <label>
                          <span className="sr-only">Enable Birthday Wishes</span>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={draft.birthdayEnabled}
                            onChange={(event) => update("birthdayEnabled", event.target.checked)}
                          />
                        </label>
                      </div>
                      <p>Send a warm greeting on your party's birthday automatically.</p>
                      <fieldset disabled={!draft.birthdayEnabled}>
                        <DescriptionSelect
                          label="Birthday wishes template"
                          options={BIRTHDAY_TEMPLATES}
                          value={draft.birthdayTemplate}
                          onChange={(value) =>
                            update(
                              "birthdayTemplate",
                              value as PartySettingsPreview["birthdayTemplate"],
                            )
                          }
                        />
                      </fieldset>
                      <small>
                        {
                          BIRTHDAY_TEMPLATES.find(
                            (template) => template.id === draft.birthdayTemplate,
                          )?.preview
                        }
                      </small>
                    </section>
                  </>
                ) : (
                  <section className="party-form-card party-custom-settings">
                    {live?.definitionsLoading && <p role="status">Loading saved custom fields…</p>}
                    {live?.definitionsError && <p role="alert">Saved custom fields could not be loaded. <button type="button" onClick={live.retryDefinitions}>Retry</button></p>}
                    {draft.customFields.length ? (
                      <>
                        <h3>Add party custom fields</h3>
                        {draft.customFields.map((field, index) => (
                          <div className="party-custom-field-row" key={field.id}>
                            <PartyInput
                              name={`customFields.${index}.name`}
                              label={index === 0 ? "Field Name" : `Field Name ${index + 1}`}
                              value={field.name}
                              maxLength={200}
                              placeholder="Enter Custom Field Name"
                              error={errors[`customFields.${index}.name`]}
                              onChange={(event) =>
                                update(
                                  "customFields",
                                  draft.customFields.map((item) =>
                                    item.id === field.id
                                      ? { ...item, name: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Delete custom field ${index + 1}`}
                              onClick={() =>
                                update(
                                  "customFields",
                                  draft.customFields.filter((item) => item.id !== field.id),
                                )
                              }
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="party-add-shipping"
                          disabled={draft.customFields.length >= 20}
                          onClick={addField}
                        >
                          <Plus size={16} />
                          Add New Field
                        </button>
                      </>
                    ) : (
                      <div className="party-custom-empty">
                        <div className="party-custom-illustration" aria-hidden="true">
                          <span>
                            <CreditCard size={20} />
                            License Number
                          </span>
                          <span>
                            <Cake size={20} />
                            Birthday
                          </span>
                          <span>
                            <Link2 size={20} />
                            Website Link
                          </span>
                        </div>
                        <p>You don't have any custom fields created yet</p>
                        <button type="button" onClick={addField}>
                          <Plus size={16} />
                          Create custom field
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </fieldset>
            </div>
          </div>
          <footer className="party-dialog-footer party-settings-footer">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <PendingButton
              pending={action.pending}
              type="submit"
              className="party-dialog-save"
              disabled={!dirty || action.pending}
            >
              Save
            </PendingButton>
          </footer>
        </form>
      </Modal>
      {guard.confirmation}
    </UnsavedDraftScope>
  );
}
