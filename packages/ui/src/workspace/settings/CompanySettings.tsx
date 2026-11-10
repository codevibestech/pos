import { PendingButton } from "../../components/AsyncState.tsx";
import { uuidv7 } from "uuidv7";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import {
  type BusinessProfile,
  type BusinessCatalogs,
  type PatchBusinessInput,
  businessProfileForm,
  businessEditFormSchema,
  businessCustomFieldSchema,
  GST_STATES,
  BUSINESS_TYPES,
  INDUSTRY_TYPES,
  REGISTRATION_TYPES,
} from "@pos/contracts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { emptyBusinessSettings } from "../types.ts";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { useNavigate } from "react-router-dom";
import {
  cloneElement,
  isValidElement,
  useId,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CalendarDays,
  ImagePlus,
  Keyboard,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { KeyboardShortcuts } from "../../components/KeyboardShortcuts.tsx";
import { UnsavedNavigation } from "../../components/UnsavedNavigation.tsx";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { MultiSelect } from "../../components/MultiSelect.tsx";
import { toast } from "../../store/toastStore.ts";

import { useImagePreview } from "../../hooks/useImagePreview.ts";
import "./company-settings.css";
import CreateBusinessDialog from "./CreateBusinessDialog.tsx";
import DeleteBusinessDialog from "./DeleteBusinessDialog.tsx";
import { BUSINESS_SHORTCUT_GROUPS } from "../config/keyboardShortcuts.ts";

function Field({
  label,
  children,
  error,
}: {
  label: string;
  children: ReactNode;
  error?: string | undefined;
}) {
  const errorId = useId();
  const control = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(children, {
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? errorId : undefined,
      })
    : children;
  return (
    <label className="business-field">
      <span className="outlined-field-caption">{label}</span>
      {control}
      {error && (
        <p id={errorId} className="text-danger" role="alert">
          {error}
        </p>
      )}
    </label>
  );
}

export default function CompanySettingsView({
  integration,
}: {
  integration?: {
    profile: BusinessProfile | null;
    catalogs: BusinessCatalogs;
    canEdit: boolean;
    save: (input: PatchBusinessInput) => Promise<BusinessProfile>;
    reload: () => Promise<BusinessProfile>;
  };
} = {}) {
  const navigate = useNavigate();
  const gstErrorId = useId();
  const preview = useWorkspaceUI();
  const action = useUIAction();
  const formRef = useRef<HTMLFormElement>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const toggleShortcuts = useCallback(() => setShortcutsOpen((current) => !current), []);
  const [deleteBusinessOpen, setDeleteBusinessOpen] = useState(false);
  const [createBusinessOpen, setCreateBusinessOpen] = useState(false);
  const [creationDraft, setCreationDraft] = useState(preview.businessCreationDraft);
  const { currentUser: user } = useWorkspaceUI();
  const [profile, setProfile] = useState(integration?.profile ?? null);
  const live = Boolean(integration);
  const canEdit = !integration || integration.canEdit;
  const catalogOptions = (
    options: readonly { id: string; label: string }[],
    values: readonly string[],
  ) => [
    ...options,
    ...values
      .filter((value) => value && !options.some((option) => option.id === value))
      .map((value) => ({ id: value, label: value + " (saved value)" })),
  ];
  const businessOptions = catalogOptions(
    integration?.catalogs.businessTypes ?? BUSINESS_TYPES,
    integration?.profile?.businessTypes ?? [],
  );
  const toSettings = (value: BusinessProfile) => ({
    ...businessProfileForm(value),
    images: { logo: "", signature: "" },
  });
  const initial = integration
    ? profile
      ? toSettings(profile)
      : {
          ...emptyBusinessSettings("", ""),
          draft: { ...emptyBusinessSettings("", "").draft, gst: "" },
        }
    : (preview.saved ?? emptyBusinessSettings(user?.name ?? "My Business", user?.phone ?? ""));
  const [saved, setSaved] = useState(initial.draft);
  const [draft, setDraft] = useState(initial.draft);
  const [types, setTypes] = useState<string[]>(initial.types);
  const [savedTypes, setSavedTypes] = useState<string[]>(initial.types);
  const [logo, setLogo] = useState(initial.images.logo);
  const logoPreview = useImagePreview();
  const signaturePreview = useImagePreview();
  const imagePending = logoPreview.pending || signaturePreview.pending;
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [signature, setSignature] = useState(initial.images.signature);
  const [savedImages, setSavedImages] = useState(initial.images);
  const [details, setDetails] = useState(initial.details);
  const [savedDetails, setSavedDetails] = useState(initial.details);
  const [detailLabel, setDetailLabel] = useState("Website");
  const [detailValue, setDetailValue] = useState("");
  const validation = useFormValidation(businessEditFormSchema, {
    baseline: profile,
    draft,
    types,
    details: details.map((item) => ({ ...item, id: String(item.id) })),
  });
  const errors = live ? validation.errors : {};
  const [conflict, setConflict] = useState(false);
  const [detailError, setDetailError] = useState("");
  const revision = useMemo(
    () => ({}),
    [draft, types, live ? null : logo, live ? null : signature, details],
  );
  const patchId = useMemo(() => uuidv7(), [revision, profile?.version]);
  const detailRevision = useMemo(() => ({}), [detailLabel, detailValue]);
  const dirty =
    JSON.stringify({ draft, types, ...(live ? {} : { logo, signature }), details }) !==
    JSON.stringify({
      draft: saved,
      types: savedTypes,
      ...(live ? {} : savedImages),
      details: savedDetails,
    });
  const update = (key: keyof typeof draft, value: string | boolean) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const textInput = (key: keyof typeof draft, placeholder: string, type = "text") => (
    <input
      name={key}
      aria-invalid={Boolean(errors[key])}
      type={type}
      value={String(draft[key])}
      placeholder={placeholder}
      onChange={(event) => update(key, event.target.value)}
    />
  );
  const addDetail = () => {
    if (!detailLabel.trim() || !detailValue.trim()) return;
    const parsed = businessCustomFieldSchema.safeParse({
      id: uuidv7(),
      label: detailLabel.trim(),
      value: detailValue.trim(),
    });
    if (live && (!parsed.success || details.length >= 20)) {
      setDetailError(
        details.length >= 20
          ? "Use at most 20 business details."
          : parsed.success
            ? ""
            : parsed.error.issues[0]!.message,
      );
      return;
    }
    setDetailError("");
    void action.run(() => {
      setDetails((current) => [
        ...current,
        {
          id: live && parsed.success ? parsed.data.id : Date.now(),
          label: detailLabel.trim(),
          value: detailValue.trim(),
        },
      ]);
      setDetailValue("");
    }, detailRevision);
  };
  const goToExport = (email: string) =>
    navigate("/app/settings/tally-export", { state: { email } });
  const saveDraft = async () => {
    if (!dirty && !imagePending && !detailValue.trim()) return true;
    if (!live && (imagePending || !formRef.current?.reportValidity())) return false;
    if (detailValue.trim()) {
      toast.warning("Add the pending business detail before saving.");
      return false;
    }
    if (integration) {
      if (!profile || !canEdit) return false;
      const changes = validation.validate();
      if (!changes) {
        formRef.current
          ?.querySelector<HTMLElement>('[name="' + validation.firstError + '"]')
          ?.focus();
        return false;
      }
      if (!Object.keys(changes).length) return true;
      let accepted: BusinessProfile | null = null;
      const success = await action.run(async () => {
        try {
          accepted = await integration.save({
            mutationId: patchId,
            baseVersion: profile.version,
            changes,
          });
        } catch (error) {
          if (error instanceof Error && "status" in error && error.status === 409)
            setConflict(true);
          throw error;
        }
      }, revision);
      if (!success || !accepted) return false;
      const updated = accepted as BusinessProfile;
      const next = toSettings(updated);
      setProfile(updated);
      setDraft(next.draft);
      setSaved(next.draft);
      setTypes(next.types);
      setSavedTypes(next.types);
      setDetails(next.details);
      setSavedDetails(next.details);
      setConflict(false);
      validation.reset();
      toast.success("Business details saved.");
    } else {
      if (
        !(await action.run(
          () =>
            preview.save({
              draft: { ...draft },
              types: [...types],
              images: { logo, signature },
              details: [...details],
            }),
          revision,
        ))
      )
        return false;
      setSaved({ ...draft });
      setSavedTypes([...types]);
      setSavedImages({ logo, signature });
      setSavedDetails([...details]);
    }
    return true;
  };
  const discardDraft = () => {
    logoPreview.cancel();
    signaturePreview.cancel();
    setDraft(saved);
    setTypes(savedTypes);
    setLogo(savedImages.logo);
    setSignature(savedImages.signature);
    setDetails(savedDetails);
    setDetailValue("");
  };
  const hasUnsaved = dirty || (!live && imagePending) || Boolean(detailValue.trim());
  const cancelGuard = useUnsavedClose({
    dirty: hasUnsaved,
    onClose: () => {},
    onSave: saveDraft,
    onDiscard: discardDraft,
    savingDisabled: imagePending || action.pending,
  });

  return (
    <section className="business-settings" aria-labelledby="business-heading">
      <header className="business-header">
        <div className="business-heading">
          <h1 id="business-heading">Business Settings</h1>
          <p>Edit Your Company Settings And Information</p>
        </div>
        <button
          className="business-create"
          type="button"
          disabled={action.pending}
          onClick={() => {
            void action.run(async () => {
              setCreationDraft(
                preview.businessCreationUnavailableReason
                  ? undefined
                  : ((await preview.getBusinessCreationDraft?.()) ?? preview.businessCreationDraft),
              );
              setCreateBusinessOpen(true);
            });
          }}
        >
          Create new business
        </button>
        <div className="business-header-actions">
          <div className="business-shortcut">
            <button
              className="business-keyboard"
              type="button"
              aria-label="Keyboard shortcuts"
              aria-describedby="business-shortcut-tooltip"
              aria-expanded={shortcutsOpen}
              onClick={toggleShortcuts}
            >
              <Keyboard size={21} />
            </button>
            <span id="business-shortcut-tooltip" role="tooltip">
              Press Alt to open or close the shortcuts panel
            </span>
          </div>
          <button
            className="business-support"
            type="button"
            disabled={live}
            title={live ? "Support integration is not available yet" : undefined}
            onClick={() => void action.run(preview.support)}
          >
            <MessageCircle size={17} /> Chat Support
          </button>
          <button
            type="button"
            disabled={live}
            title="Financial-year closing is not connected"
            onClick={() => void action.run(preview.closeFinancialYear)}
          >
            <CalendarDays size={17} /> Close Financial Year
          </button>
          <button
            type="button"
            disabled={!dirty && !imagePending && !detailValue.trim()}
            onClick={cancelGuard.requestClose}
          >
            Cancel
          </button>
          <PendingButton
            pending={action.pending}
            className="business-save"
            type="submit"
            form="business-form"
            disabled={
              (!dirty && !detailValue.trim()) ||
              (!live && imagePending) ||
              action.pending ||
              Boolean(integration && (!profile || !canEdit))
            }
          >
            Save Changes
          </PendingButton>
        </div>
      </header>
      {integration && !profile && (
        <p role="status" className="px-4 py-2">
          No business selected. Create a business or select one from the sidebar.
        </p>
      )}
      {conflict && (
        <div role="alert" className="px-4 py-2">
          <p>
            The business changed on the server. Your draft is retained. Reload discards this draft
            and loads the current profile.
          </p>
          <button
            type="button"
            onClick={() => {
              void action.run(async () => {
                const updated = await integration!.reload();
                const next = toSettings(updated);
                setProfile(updated);
                setDraft(next.draft);
                setSaved(next.draft);
                setTypes(next.types);
                setSavedTypes(next.types);
                setDetails(next.details);
                setSavedDetails(next.details);
                setDetailValue("");
                setConflict(false);
                validation.reset();
              });
            }}
          >
            Discard draft and reload
          </button>
        </div>
      )}
      {integration && profile && !canEdit && (
        <p role="status" className="px-4 py-2">
          Only the current business owner can edit these details.
        </p>
      )}
      <form
        noValidate={live}
        onBlurCapture={live ? validation.onBlur : undefined}
        inert={action.pending}
        ref={formRef}
        id="business-form"
        className="business-scroll"
        onSubmit={(event) => {
          event.preventDefault();
          void saveDraft();
        }}
      >
        <fieldset
          disabled={Boolean(integration && (!profile || !canEdit))}
          className="business-edit-fields"
        >
          <div className="business-columns">
            <div className="business-column">
              <div className="business-identity">
                <div className="business-logo">
                  <input
                    ref={logoInputRef}
                    className="business-logo-input"
                    aria-label="Upload business logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      logoPreview.read(event.target.files?.[0], setLogo);
                      event.target.value = "";
                    }}
                  />
                  {logo ? (
                    <>
                      <img src={logo} alt="Business logo preview" />
                      <div className="business-logo-actions">
                        <button
                          type="button"
                          aria-label="Edit business logo"
                          title="Edit logo"
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <Pencil size={19} />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete business logo"
                          title="Delete logo"
                          onClick={() => {
                            logoPreview.cancel();
                            setLogo("");
                          }}
                        >
                          <Trash2 size={19} />
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      className="business-logo-add"
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <ImagePlus size={29} />
                      <span>Add business logo</span>
                    </button>
                  )}
                </div>
                <Field label="Business Name *" error={errors.name}>
                  <input
                    name="name"
                    aria-invalid={Boolean(errors.name)}
                    required
                    maxLength={200}
                    value={draft.name}
                    placeholder="Enter business name"
                    onChange={(event) => update("name", event.target.value)}
                  />
                </Field>
              </div>
              <div className="business-field-row">
                <Field label="Company Phone Number" error={errors.phone}>
                  {textInput("phone", "Enter phone number", "tel")}
                </Field>
                <Field label="Company E-Mail" error={errors.email}>
                  {textInput("email", "Enter company e-mail", "email")}
                </Field>
              </div>
              <Field label="Billing Address" error={errors.address}>
                <textarea
                  name="address"
                  rows={3}
                  value={draft.address}
                  placeholder="Enter Billing Address"
                  onChange={(event) => update("address", event.target.value)}
                />
              </Field>
              <div className="business-field-row">
                <Field label="State" error={errors.state}>
                  {live ? (
                    <select
                      name="state"
                      aria-invalid={Boolean(errors.state)}
                      value={draft.state}
                      onChange={(event) => update("state", event.target.value)}
                    >
                      <option value="">Not specified</option>
                      {draft.state &&
                        !GST_STATES.some((option) => String(option.code) === draft.state) && (
                          <option value={draft.state}>Saved state code {draft.state}</option>
                        )}
                      {GST_STATES.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    textInput("state", "Enter State")
                  )}
                </Field>
                <Field label="Pincode" error={errors.pincode}>
                  <input
                    name="pincode"
                    inputMode="numeric"
                    maxLength={6}
                    value={draft.pincode}
                    placeholder="Enter Pincode"
                    onChange={(event) => update("pincode", event.target.value)}
                  />
                </Field>
              </div>
              <Field label="City" error={errors.city}>
                {textInput("city", "Enter City")}
              </Field>
              <fieldset
                className="business-gst"
                aria-invalid={Boolean(errors.gst)}
                aria-describedby={errors.gst ? gstErrorId : undefined}
              >
                <legend>Are you GST Registered?</legend>
                <div className="business-field-row">
                  {["yes", "no"].map((value) => (
                    <label key={value}>
                      {value === "yes" ? "Yes" : "No"}
                      <input
                        type="radio"
                        name="gst"
                        value={value}
                        checked={draft.gst === value}
                        onChange={() => update("gst", value)}
                      />
                    </label>
                  ))}
                </div>
                {errors.gst && (
                  <p id={gstErrorId} role="alert" className="text-danger">
                    {errors.gst}
                  </p>
                )}
              </fieldset>
              {draft.gst === "yes" && (
                <Field label="GSTIN" error={errors.gstin}>
                  {textInput("gstin", "Enter GSTIN")}
                </Field>
              )}
              <div className="business-einvoice">
                <span>Enable e-Invoicing</span>
                <span className="business-new">New</span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Enable e-Invoicing (coming soon)"
                  disabled
                />
              </div>
              <Field label="PAN Number" error={errors.pan}>
                {textInput("pan", "Enter your PAN Number")}
              </Field>
              {(["tds", "tcs"] as const).map((key) => (
                <label className="business-toggle" key={key}>
                  <span>Enable {key.toUpperCase()}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={live}
                    title="TDS/TCS integration is not available"
                    checked={draft[key]}
                    onChange={(event) => update(key, event.target.checked)}
                  />
                </label>
              ))}
            </div>
            <div className="business-column">
              <div className="business-field-row business-classification">
                <MultiSelect
                  name="types"
                  invalid={Boolean(errors.types)}
                  label="Business Type (Select multiple, if applicable)"
                  options={businessOptions}
                  value={types}
                  onChange={setTypes}
                />
                <Field label="Industry Type" error={errors.industry}>
                  <select
                    name="industry"
                    value={draft.industry}
                    onChange={(event) => update("industry", event.target.value)}
                  >
                    <option value="">Select industry</option>
                    {catalogOptions(integration?.catalogs.industryTypes ?? INDUSTRY_TYPES, [
                      draft.industry,
                    ]).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="business-registration">
                <Field label="Business Registration Type" error={errors.registration}>
                  <select
                    name="registration"
                    value={draft.registration}
                    onChange={(event) => update("registration", event.target.value)}
                  >
                    <option value="">Select registration type</option>
                    {catalogOptions(integration?.catalogs.registrationTypes ?? REGISTRATION_TYPES, [
                      draft.registration,
                    ]).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="business-note">
                <strong>Note:</strong>{" "}
                {live
                  ? "Logo and signature are local previews only; they are not uploaded or rendered on invoices."
                  : "Terms & Conditions and Signature added below will be shown on your Invoices"}
              </p>
              <div className="business-field">
                <span>Signature</span>
                <label className="business-signature">
                  {signature ? (
                    <img src={signature} alt="Signature preview" />
                  ) : (
                    <>
                      <Plus size={16} /> Add Signature
                    </>
                  )}
                  <input
                    aria-label="Upload signature"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      signaturePreview.read(event.target.files?.[0], setSignature);
                      event.target.value = "";
                    }}
                  />
                </label>
                {signature && (
                  <button
                    className="business-remove"
                    type="button"
                    onClick={() => {
                      signaturePreview.cancel();
                      setSignature("");
                    }}
                  >
                    Remove signature
                  </button>
                )}
              </div>
              <section className="business-details">
                {(errors.details || detailError) && (
                  <p role="alert" className="text-danger">
                    {errors.details || detailError}
                  </p>
                )}
                {errors.types && (
                  <p role="alert" className="text-danger">
                    {errors.types}
                  </p>
                )}
                <div className="business-details-heading">
                  <h2>Add Business Details</h2>
                  <p>Add additional business information such as MSME number, Website etc.</p>
                </div>
                <div
                  className="business-details-body"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
                      event.preventDefault();
                      addDetail();
                    }
                  }}
                >
                  {details.map((item) => (
                    <div className="business-detail-row" key={item.id}>
                      <span>{item.label}</span>
                      <span>=</span>
                      <span>{item.value}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${item.label}`}
                        onClick={() =>
                          setDetails((current) => current.filter((entry) => entry.id !== item.id))
                        }
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                  <div className="business-detail-row">
                    <input
                      aria-label="Business detail name"
                      placeholder="Website"
                      value={detailLabel}
                      onChange={(event) => setDetailLabel(event.target.value)}
                    />
                    <span>=</span>
                    <input
                      aria-label="Business detail value"
                      placeholder="www.website.com"
                      value={detailValue}
                      onChange={(event) => setDetailValue(event.target.value)}
                    />
                    <button
                      className="business-save"
                      type="button"
                      disabled={!detailLabel.trim() || !detailValue.trim()}
                      onClick={addDetail}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </section>
            </div>
          </div>
          <section className="business-company">
            <h2>Company Settings</h2>
            <div className="business-company-actions">
              <button
                type="button"
                disabled={live}
                title="Tally export is not connected"
                onClick={() => goToExport(saved.email)}
              >
                <Upload size={22} />
                <span>
                  Data Export to Tally<small>Transfer vouchers, items and parties to Tally</small>
                </span>
                <span className="business-new">New</span>
              </button>
              <button
                type="button"
                disabled={live}
                title="Business deletion is not available"
                onClick={() => setDeleteBusinessOpen(true)}
              >
                <Trash2 size={22} />
                <span>
                  Delete Business<small>Business will be permanently deleted</small>
                </span>
              </button>
            </div>
          </section>
        </fieldset>
      </form>
      <KeyboardShortcuts
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onToggle={toggleShortcuts}
        enabled={!createBusinessOpen && !deleteBusinessOpen && !cancelGuard.open}
        groups={BUSINESS_SHORTCUT_GROUPS}
      />
      <UnsavedNavigation
        dirty={hasUnsaved}
        onSave={saveDraft}
        onDiscard={discardDraft}
        savingDisabled={imagePending || action.pending}
      />
      {cancelGuard.confirmation}
      {deleteBusinessOpen && (
        <DeleteBusinessDialog
          preview={preview.preview}
          onDelete={preview.deleteBusiness}
          businessName={saved.name}
          onClose={() => setDeleteBusinessOpen(false)}
        />
      )}
      {createBusinessOpen && (
        <CreateBusinessDialog
          {...(preview.businessCreationUnavailableReason
            ? { unavailableReason: preview.businessCreationUnavailableReason }
            : {})}
          {...(creationDraft ? { initialDraft: creationDraft } : {})}
          {...(integration ? { catalogs: integration.catalogs, live: true } : {})}
          preview={preview.preview}
          onSave={preview.createBusiness}
          onClose={() => setCreateBusinessOpen(false)}
        />
      )}
    </section>
  );
}
