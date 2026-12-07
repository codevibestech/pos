import { Button } from "../../components/Button.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, CreditCard, Landmark, PhoneCall, Server, UserRoundPlus } from "lucide-react";
import { partyDraftSchemaForDate, type PartyPreviewDraft, type ShippingAddressDraft } from "@pos/contracts";
import { parseScaledDecimal } from "@pos/domain";
import { PendingButton } from "../../components/AsyncState.tsx";
import { Modal } from "../../components/Modal.tsx";
import { UnsavedDraftScope } from "../../components/UnsavedDraftScope.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import type { ActionResult, PartyRow } from "../types.ts";
import { CategoryDialog } from "./PartyCategorySelect.tsx";
import {
  PartyAddressSection, PartyBankFields, PartyBasicFields, PartyContactFields, PartyCreditFields, PartyCustomValueFields,
} from "./PartyFormSections.tsx";
import { PartySettingsDialog } from "./PartySettingsDialog.tsx";
import { ShippingAddressDialog } from "./ShippingAddressDialog.tsx";
import { emptyPartyAddress } from "./partyForm.ts";
import "./party-dialog.css";

const sections = [
  { id: "basic", label: "Basic Details", icon: UserRoundPlus },
  { id: "address", label: "Address", icon: AtSign },
  { id: "credit", label: "Credit Settings", icon: CreditCard },
  { id: "contact", label: "Contact Person Details", icon: PhoneCall },
  { id: "bank", label: "Party Bank Account", icon: Landmark },
  { id: "custom", label: "Custom Fields", icon: Server },
] as const;
type Section = typeof sections[number]["id"];

export function emptyPartyDraft(live: boolean): PartyPreviewDraft {
  return {
    type: "Customer", category: "", name: "", phone: "", gstin: "", pan: "", email: "", openingBalance: "0",
    openingDirection: "collect", billing: emptyPartyAddress(), shipping: [],
    creditPeriod: "30", creditUnit: "days", creditLimit: live ? "" : "0", customValues: {},
    contactName: "", dateOfBirth: "", bankNumber: "", bankConfirm: "", ifsc: "",
    accountHolder: "", bankName: "", branchName: "", upi: "",
  };
}

function initialDraft(party: PartyRow | undefined, live: boolean): PartyPreviewDraft {
  if (!party) return emptyPartyDraft(live);
  return party.details ?? {
    ...emptyPartyDraft(false), name: party.name, phone: party.phone, category: party.category, type: party.type,
    openingBalance: party.displayBalance.replaceAll(",", "").trim(),
    openingDirection: party.direction === "pay" ? "pay" : "collect",
  };
}

function sectionFor(field: string): Section {
  if (field.startsWith("customValues")) return "custom";
  if (field.startsWith("billing") || field.startsWith("shipping")) return "address";
  if (field.startsWith("credit")) return "credit";
  if (["contactName", "dateOfBirth"].includes(field)) return "contact";
  if (["bankNumber", "bankConfirm", "ifsc", "accountHolder", "bankName", "branchName", "upi"].includes(field)) return "bank";
  return "basic";
}

function PartyFormNavigation({ selected, errors, onSelect }: {
  selected: Section;
  errors: Record<string, string>;
  onSelect: (section: Section) => void;
}) {
  const invalidSections = new Set(Object.keys(errors).map(sectionFor));
  return (
    <nav className="party-section-nav" aria-label="Party details sections">
      {sections.map(({ id, label, icon: Icon }) => (
        <div key={id}>
          {id === "credit" && <h3>Advance Details</h3>}
          <Button type="button" aria-current={selected === id ? "step" : undefined} onClick={() => onSelect(id)}>
            <Icon size={20} /><span>{label}{id === "basic" && <em>*</em>}</span>
            {invalidSections.has(id) && <span className="party-section-error" aria-label="Contains errors">!</span>}
          </Button>
        </div>
      ))}
    </nav>
  );
}

export default function CreatePartyDialog({ onClose, onSave, initial, initialSection = "basic", wholeDayCredit = false }: {
  onClose: () => void;
  onSave: (draft: PartyPreviewDraft) => ActionResult;
  initial?: PartyRow;
  initialSection?: Section;
  wholeDayCredit?: boolean;
}) {
  const { partySettings, partyIntegration: live } = useWorkspaceUI();
  // Embedded invoice creation loads definitions when this dialog opens.
  useEffect(() => { live?.loadDefinitions(); }, [live?.scope]);
  const isLive = !!live;
  const [draft, setDraft] = useState(() => initialDraft(initial, isLive));
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [attempted, setAttempted] = useState(false);
  const [failure, setFailure] = useState("");
  const [closing, setClosing] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<"save" | "new" | null>(null);
  const [section, setSection] = useState<Section>(initialSection);
  const [categoryEditor, setCategoryEditor] = useState<{ initial: string | null } | null>(null);
  const [shippingIndex, setShippingIndex] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const action = useUIAction();

  useEffect(() => { if (closing) onClose(); }, [closing, onClose]);

  function change<K extends keyof PartyPreviewDraft>(key: K, value: PartyPreviewDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: isLive ? "Asia/Kolkata" : undefined, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const schema = useMemo(() => partyDraftSchemaForDate(today), [today]);
  const fieldsKey = JSON.stringify(partySettings.customFields);
  const value = useMemo(() => ({
    ...draft,
    customValues: {
      ...(isLive ? draft.customValues : {}),
      ...Object.fromEntries(partySettings.customFields.map((field) => [field.id, draft.customValues[field.id] ?? ""])),
    },
  }), [draft, fieldsKey, isLive]);

  const openingLocked = Boolean(live && (initial?.archived || initial?.details?.openingAsOfDate));
  const hasOpening = (parseScaledDecimal(draft.openingBalance, 2) ?? 0) > 0;
  const extraErrors: Record<string, string> = {};
  if (isLive && !openingLocked && hasOpening && !draft.openingAsOfDate) {
    extraErrors.openingAsOfDate = "Enter the opening balance date.";
  }
  for (const key of ["openingBalance", "creditLimit"] as const) {
    if (isLive && key === "creditLimit" && draft[key] === "") continue;
    const amount = parseScaledDecimal(draft[key], 2);
    if (amount === null || amount < 0) extraErrors[key] = "Enter a valid non-negative amount within the supported range.";
  }

  const validation = useFormValidation(schema, value, { extraErrors });
  const form = { draft, errors: validation.errors, change };
  const dirty = !closing && JSON.stringify(draft) !== baseline;

  function focusField(name: string) {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus());
  }

  async function save() {
    const parsed = validation.validate();
    if (!parsed) {
      const first = validation.firstError ?? "name";
      setSection(sectionFor(first));
      focusField(first);
      return false;
    }
    if (isLive) setAttempted(true);
    const saved = await action.run(async () => {
      setFailure("");
      try {
        return await (live ? live.save(parsed, initial, operationId) : onSave(parsed));
      } catch (error) {
        setFailure(error instanceof Error ? error.message : "Save could not be confirmed. Retry the unchanged form.");
        throw error;
      }
    }, value);
    if (saved) setBaseline(JSON.stringify(draft));
    return saved;
  }

  const guard = useUnsavedClose({ dirty, onClose: () => setClosing(true), onSave: save, savingDisabled: action.pending });
  function requestClose() {
    if (!action.pending && !closing) guard.requestClose();
  }

  async function submit(another: boolean) {
    if (action.pending) return;
    setPendingSubmit(another ? "new" : "save");
    if (!(await save())) return;
    if (!another) {
      setClosing(true);
      return;
    }

    const fresh = emptyPartyDraft(isLive);
    setDraft(fresh);
    setBaseline(JSON.stringify(fresh));
    setOperationId(crypto.randomUUID());
    setAttempted(false);
    validation.reset();
    setSection("basic");
    focusField("name");
  }

  function saveShipping(address: ShippingAddressDraft) {
    if (shippingIndex === null) return;
    if (shippingIndex < 0) {
      const identity = isLive ? { id: crypto.randomUUID(), isDefault: draft.shipping.length === 0 } : {};
      change("shipping", [...draft.shipping, { ...address, ...identity }]);
      return;
    }
    change("shipping", draft.shipping.map((current, index) => {
      if (index !== shippingIndex) return current;
      const identity = isLive ? { id: current.id, isDefault: current.isDefault } : {};
      return { ...address, ...identity };
    }));
  }

  const submitDisabled = !draft.name.trim() || action.pending || closing;
  return (
    <UnsavedDraftScope dirty={dirty} onSave={save} onDiscard={() => setBaseline(JSON.stringify(draft))} savingDisabled={action.pending}>
      <Modal title={initial ? "Edit Party" : "Create New Party"} className="party-create-dialog" onClose={requestClose}>
        <WorkspaceForm ref={formRef} className="party-create-form" inert={action.pending || closing} onSubmit={() => submit(false)}>
          <div className="party-dialog-layout">
            <PartyFormNavigation selected={section} errors={form.errors} onSelect={setSection} />
            <div className="party-section-content">
              {isLive && attempted && <p role="status">Retry uses the same save request. Close and reopen to start another edit.</p>}
              {failure && <p role="alert">{failure}</p>}
              <fieldset disabled={isLive && attempted} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                {section === "basic" && (
                  <PartyBasicFields form={form} live={isLive} editing={!!initial} openingLocked={openingLocked}
                    hasOpening={hasOpening} onEditCategory={(name) => setCategoryEditor({ initial: name })} />
                )}
                {section === "address" && <PartyAddressSection form={form} live={isLive} onEditShipping={setShippingIndex} />}
                {section === "credit" && <PartyCreditFields form={form} wholeDayCredit={isLive || wholeDayCredit} />}
                {section === "contact" && <PartyContactFields form={form} today={today} />}
                {section === "bank" && <PartyBankFields form={form} />}
                {section === "custom" && (
                  <PartyCustomValueFields form={form} fields={partySettings.customFields} onOpenSettings={() => setSettingsOpen(true)} />
                )}
              </fieldset>
            </div>
          </div>
          <footer className="party-dialog-footer">
            <Button type="button" onClick={requestClose}>Cancel</Button>
            <div>
              {!initial && (
                <PendingButton type="button" pending={action.pending && pendingSubmit === "new"}
                  disabled={submitDisabled} onClick={() => void submit(true)}>Save &amp; New</PendingButton>
              )}
              <PendingButton type="submit" pending={action.pending && pendingSubmit === "save"}
                className="party-dialog-save" disabled={submitDisabled}>Save</PendingButton>
            </div>
          </footer>
        </WorkspaceForm>
      </Modal>
      {shippingIndex !== null && (
        <ShippingAddressDialog billing={draft.billing} initial={shippingIndex >= 0 ? draft.shipping[shippingIndex] : undefined}
          onClose={() => setShippingIndex(null)} onSave={saveShipping} />
      )}
      {categoryEditor && (
        <CategoryDialog initial={categoryEditor.initial}
          onClose={() => {
            setCategoryEditor(null);
            requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>(".party-category-select input")?.focus());
          }}
          onSaved={(name) => {
            if (categoryEditor.initial === null || draft.category === categoryEditor.initial) change("category", name);
          }}
          onDeleted={() => {
            if (draft.category === categoryEditor.initial) change("category", "");
          }} />
      )}
      {settingsOpen && <PartySettingsDialog initialSection="custom" onClose={() => setSettingsOpen(false)} />}
      {guard.confirmation}
    </UnsavedDraftScope>
  );
}
