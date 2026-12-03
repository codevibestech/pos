import { workspaceDatePresets } from "./dateRange.ts";
import { FormInput, FormSelect } from "../components/FormControls.tsx";

const boundedPresets = workspaceDatePresets.filter((preset) => preset !== "All Dates");

type DateRangeFilterProps = {
  label: string;
  fromLabel: string;
  toLabel: string;
  period: string;
  from: string;
  to: string;
  onPeriodChange: (value: string) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  allowAllDates?: boolean;
  customLabel?: string;
  wrapPresetLabel?: boolean;
  constrainDates?: boolean;
  invalid?: boolean;
};

export function DateRangeFilter({
  label,
  fromLabel,
  toLabel,
  period,
  from,
  to,
  onPeriodChange,
  onFromChange,
  onToChange,
  allowAllDates = true,
  customLabel = "Custom",
  wrapPresetLabel = false,
  constrainDates = false,
  invalid,
}: DateRangeFilterProps) {
  const select = (
    <FormSelect
      aria-label={label}
      value={period}
      onChange={(event) => onPeriodChange(event.target.value)}
    >
      {(allowAllDates ? workspaceDatePresets : boundedPresets).map((preset) => (
        <option key={preset} value={preset}>
          {preset === "Custom" ? customLabel : preset}
        </option>
      ))}
    </FormSelect>
  );

  return (
    <>
      {wrapPresetLabel ? (
        <label>
          <span className="sr-only">{label}</span>
          {select}
        </label>
      ) : (
        select
      )}
      {period === "Custom" && (
        <>
          <label>
            From
            <FormInput
              type="date"
              aria-label={fromLabel}
              value={from}
              max={constrainDates ? to : undefined}
              aria-invalid={invalid}
              onChange={(event) => onFromChange(event.target.value)}
            />
          </label>
          <label>
            To
            <FormInput
              type="date"
              aria-label={toLabel}
              value={to}
              min={constrainDates ? from : undefined}
              aria-invalid={invalid}
              onChange={(event) => onToChange(event.target.value)}
            />
          </label>
        </>
      )}
    </>
  );
}
