import { Button, IconButton } from "../../components/Button.tsx";
import { Cake, CreditCard, Link2, Plus, Trash2 } from "lucide-react";
import type { PartySettingsPreview } from "@pos/contracts";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { ContentSkeleton } from "../../components/AsyncState.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { PartyInput } from "./PartyFields.tsx";
import { BIRTHDAY_TEMPLATES, MILESTONE_TEMPLATES } from "./partyGreetingTemplates.ts";

type UpdateSettings = <K extends keyof PartySettingsPreview>(key: K, value: PartySettingsPreview[K]) => void;
type GreetingTemplate<Id extends string> = { id: Id; label: string; preview: string };

function GreetingCard<Id extends string>({
  title, description, templateLabel, templates, enabled, selected, onToggle, onSelect,
}: {
  title: string;
  description: string;
  templateLabel: string;
  templates: readonly GreetingTemplate<Id>[];
  enabled: boolean;
  selected: Id;
  onToggle: (enabled: boolean) => void;
  onSelect: (id: Id) => void;
}) {
  return (
    <section className="party-form-card party-greeting-card" aria-label={title}>
      <div>
        <h4>{title}</h4>
        <label>
          <span className="sr-only">Enable {title}</span>
          <FormInput type="checkbox" role="switch" checked={enabled} onChange={(event) => onToggle(event.target.checked)} />
        </label>
      </div>
      <p>{description}</p>
      <fieldset disabled={!enabled}>
        <DescriptionSelect label={templateLabel} options={templates} value={selected} onChange={(id) => {
          const template = templates.find((option) => option.id === id);
          if (template) onSelect(template.id);
        }} />
      </fieldset>
      <small>{templates.find((template) => template.id === selected)?.preview}</small>
    </section>
  );
}

export function PartyGreetingSettings({ draft, update }: { draft: PartySettingsPreview; update: UpdateSettings }) {
  return (
    <>
      <h3 className="party-greetings-heading">Select Templates to Share Automated Smart Greetings with Parties on WhatsApp</h3>
      <p className="party-settings-preview">Preview only. No WhatsApp messages are sent or scheduled.</p>
      <GreetingCard title="Invoice Milestones" description="Make every 10th, 25th, 50th or 100th invoice feel special."
        templateLabel="Invoice milestone template" templates={MILESTONE_TEMPLATES}
        enabled={draft.milestonesEnabled} selected={draft.milestoneTemplate}
        onToggle={(enabled) => update("milestonesEnabled", enabled)} onSelect={(id) => update("milestoneTemplate", id)} />
      <GreetingCard title="Birthday Wishes" description="Send a warm greeting on your party's birthday automatically."
        templateLabel="Birthday wishes template" templates={BIRTHDAY_TEMPLATES}
        enabled={draft.birthdayEnabled} selected={draft.birthdayTemplate}
        onToggle={(enabled) => update("birthdayEnabled", enabled)} onSelect={(id) => update("birthdayTemplate", id)} />
    </>
  );
}

export function PartyCustomFieldSettings({ fields, errors, loading, loadError, onRetry, onAdd, onChange }: {
  fields: PartySettingsPreview["customFields"];
  errors: Record<string, string>;
  loading: boolean;
  loadError: boolean;
  onRetry: (() => void) | undefined;
  onAdd: () => void;
  onChange: (fields: PartySettingsPreview["customFields"]) => void;
}) {
  return (
    <section className="party-form-card party-custom-settings">
      {loadError && <p role="alert">Saved custom fields could not be loaded. <Button type="button" onClick={onRetry}>Retry</Button></p>}
      {loading ? <ContentSkeleton label="Loading saved custom fields" cards={1} /> : fields.length > 0 ? (
        <>
          <h3>Add party custom fields</h3>
          {fields.map((field, index) => (
            <div className="party-custom-field-row" key={field.id}>
              <PartyInput name={`customFields.${index}.name`}
                label={index === 0 ? "Field Name" : `Field Name ${index + 1}`}
                value={field.name} maxLength={200} placeholder="Enter Custom Field Name"
                error={errors[`customFields.${index}.name`]}
                onChange={(event) =>
                  onChange(fields.map((item) => item.id === field.id ? { ...item, name: event.target.value } : item))
                } />
              <IconButton type="button" aria-label={`Delete custom field ${index + 1}`}
                onClick={() => onChange(fields.filter((item) => item.id !== field.id))}>
                <Trash2 size={18} />
              </IconButton>
            </div>
          ))}
          <Button type="button" className="party-add-shipping" disabled={fields.length >= 20} onClick={onAdd}>
            <Plus size={16} />Add New Field
          </Button>
        </>
      ) : (
        <div className="party-custom-empty">
          <div className="party-custom-illustration" aria-hidden="true">
            <span><CreditCard size={20} />License Number</span>
            <span><Cake size={20} />Birthday</span>
            <span><Link2 size={20} />Website Link</span>
          </div>
          <p>You don't have any custom fields created yet</p>
          <Button type="button" onClick={onAdd}><Plus size={16} />Create custom field</Button>
        </div>
      )}
    </section>
  );
}
