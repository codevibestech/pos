import type { ReactNode } from "react";
import { workspaceDatePresets } from "./dateRange.ts";
import { FormInput } from "../components/FormControls.tsx";
import { WorkspaceFilterSelect } from "../components/WorkspaceFilters.tsx";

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
  allDatesLabel?: string;
  customLabel?: string;
  wrapPresetLabel?: boolean;
  constrainDates?: boolean;
  invalid?: boolean;
  presetOptions?: readonly { value: string; label: string }[];
  customValue?: string;
  maxDate?: string;
  children?: ReactNode;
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
  allDatesLabel = "All Dates",
  customLabel = "Custom",
  wrapPresetLabel = false,
  constrainDates = false,
  invalid,
  presetOptions,
  customValue = "Custom",
  maxDate,
  children,
}: DateRangeFilterProps) {
  const options = presetOptions ?? (allowAllDates ? workspaceDatePresets : boundedPresets).map((preset) => ({
    value: preset,
    label: preset === "Custom" ? customLabel : preset === "All Dates" ? allDatesLabel : preset,
  }));

  return (
    <>
      <WorkspaceFilterSelect label={label} value={period} onChange={onPeriodChange} options={options} wrapLabel={wrapPresetLabel} />
      {children}
      {period === customValue && (
        <>
          <label>
            From
            <FormInput
              className="workspace-filter-control"
              type="date"
              aria-label={fromLabel}
              value={from}
              max={constrainDates ? to || maxDate : maxDate}
              aria-invalid={invalid}
              onChange={(event) => onFromChange(event.target.value)}
            />
          </label>
          <label>
            To
            <FormInput
              className="workspace-filter-control"
              type="date"
              aria-label={toLabel}
              value={to}
              min={constrainDates ? from : undefined}
              max={maxDate}
              aria-invalid={invalid}
              onChange={(event) => onToChange(event.target.value)}
            />
          </label>
        </>
      )}
    </>
  );
}
