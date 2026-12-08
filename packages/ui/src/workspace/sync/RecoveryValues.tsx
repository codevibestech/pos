import { useState } from "react";
import type { LocalRecord } from "@pos/contracts";
import { formatScaledInteger, parseExactScaledDecimal } from "@pos/domain";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";

export const recoveryLabel = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[.-]/g, " ")
    .replace(/^./, (value) => value.toUpperCase())
    .replace(/ Paise$/, " (₹)")
    .replace(/ Milli$/, "")
    .replace(/ Bp$/, " (%)");
const reserved = new Set(["mutationId", "baseVersion", "id", "createdAt", "archivedAt"]);
function scaleFor(key: string) {
  return key.endsWith("Paise") ? 2 : key.endsWith("Milli") ? 3 : key.endsWith("Bp") ? 2 : 0;
}
function display(value: unknown, key: string, records: LocalRecord[]): string {
  if (value === null || value === undefined) return "Empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return formatScaledInteger(value, scaleFor(key));
  if (typeof value === "string" && /Ids?$/.test(key)) {
    const row = records.find((record) => record.recordId === value && "name" in record.value);
    return row && "name" in row.value
      ? row.value.name
      : value === "main"
        ? "Main Godown"
        : "Saved reference";
  }
  return String(value);
}
export function RecoveryValues({
  value,
  records,
  name = "",
}: {
  value: unknown;
  records: LocalRecord[];
  name?: string;
}) {
  if (Array.isArray(value))
    return (
      <div className="space-y-2">
        {value.length ? (
          value.map((row, index) => (
            <div className="border-l pl-3" key={index}>
              <RecoveryValues value={row} records={records} name={name} />
            </div>
          ))
        ) : (
          <p>None</p>
        )}
      </div>
    );
  if (value && typeof value === "object")
    return (
      <dl className="space-y-1">
        {Object.entries(value)
          .filter(
            ([key]) =>
              !reserved.has(key) &&
              key !== "businessId" &&
              key !== "updatedByUserId" &&
              key !== "deviceId" &&
              key !== "createdByUserId",
          )
          .map(([key, row]) => (
            <div key={key}>
              <dt className="font-medium">{recoveryLabel(key)}</dt>
              <dd className="pl-3">
                <RecoveryValues value={row} records={records} name={key} />
              </dd>
            </div>
          ))}
      </dl>
    );
  return <span>{display(value, name, records)}</span>;
}
function ScalarEditor({
  name,
  value,
  onChange,
  records,
}: {
  name: string;
  value: unknown;
  onChange(value: unknown): void;
  records: LocalRecord[];
}) {
  const scale = scaleFor(name),
    numeric = typeof value === "number" || /Paise$|Milli$|Bp$|Days$/.test(name);
  const [text, setText] = useState(() =>
    value == null
      ? ""
      : typeof value === "number"
        ? formatScaledInteger(value, scale)
        : String(value),
  );
  const boolean = typeof value === "boolean" || name === "gstRegistered";
  const entity =
    name === "categoryId"
      ? undefined
      : /GodownId$|^godownId$/.test(name)
        ? "godown"
        : name === "partyId"
          ? "party"
          : undefined;
  const options =
    name === "categoryId"
      ? records.filter((row) => row.entity === "party-category" || row.entity === "item-category")
      : entity
        ? records.filter((row) => row.entity === entity)
        : [];
  return (
    <label className="sync-recovery-field">
      <span>{recoveryLabel(name)}</span>
      {boolean ? (
        <FormSelect
          value={value == null ? "" : String(value)}
          onChange={(event) =>
            onChange(event.target.value === "" ? null : event.target.value === "true")
          }
        >
          <option value="">Empty</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </FormSelect>
      ) : options.length ? (
        <FormSelect
          value={value == null ? "" : String(value)}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">None</option>
          {options.map((row) => (
            <option key={row.entity + row.recordId} value={row.recordId}>
              {"name" in row.value ? row.value.name : "Saved reference"}
              {("archived" in row.value && row.value.archived) ||
              ("archivedAt" in row.value && row.value.archivedAt)
                ? " (archived)"
                : ""}
            </option>
          ))}
        </FormSelect>
      ) : (
        <FormInput
          value={text}
          inputMode={numeric ? "decimal" : undefined}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            if (numeric) {
              if (next === "" && value === null) {
                onChange(null);
                return;
              }
              try {
                onChange(parseExactScaledDecimal(next, scale));
              } catch {
                onChange(next);
              }
            } else onChange(next === "" && value === null ? null : next);
          }}
        />
      )}
    </label>
  );
}
export function RecoveryEditor({
  value,
  onChange,
  records,
  root = true,
}: {
  value: unknown;
  onChange(value: unknown): void;
  records: LocalRecord[];
  root?: boolean;
}) {
  if (Array.isArray(value))
    return (
      <div className="space-y-3">
        {value.map((row, index) => (
          <div key={index} className="rounded border p-2">
            <p className="text-sm">Entry {index + 1}</p>
            <RecoveryEditor
              value={row}
              records={records}
              root={false}
              onChange={(next) => onChange(value.map((entry, i) => (i === index ? next : entry)))}
            />
          </div>
        ))}
      </div>
    );
  if (!value || typeof value !== "object")
    return <RecoveryValues value={value} records={records} />;
  return (
    <div className="grid gap-3">
      {Object.entries(value)
        .filter(([key]) => !reserved.has(key) && !(root && key === "itemId"))
        .map(([key, row]) =>
          row && typeof row === "object" ? (
            <fieldset className="rounded border p-3" key={key}>
              <legend>{recoveryLabel(key)}</legend>
              <RecoveryEditor
                value={row}
                records={records}
                root={false}
                onChange={(next) => onChange({ ...value, [key]: next })}
              />
            </fieldset>
          ) : (
            <ScalarEditor
              key={key}
              name={key}
              value={row}
              records={records}
              onChange={(next) => onChange({ ...value, [key]: next })}
            />
          ),
        )}
    </div>
  );
}
