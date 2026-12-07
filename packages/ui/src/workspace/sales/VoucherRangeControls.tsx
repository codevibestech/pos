import { useState } from 'react';
import { calendarDaySchema } from '@pos/contracts';
import { DateRangeFilter } from '../DateRangeFilter.tsx';
import { workspaceDateRange } from '../dateRange.ts';

export function useVoucherRange(today: string, initial = 'Last 365 Days') {
  const [period, setPeriod] = useState(initial);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const invalid = period === 'Custom' && (!calendarDaySchema.safeParse(from).success || !calendarDaySchema.safeParse(to).success || from > to || to > today);
  const range = workspaceDateRange(period, today, from, to);
  return { today, period, from, to, invalid, setPeriod, setFrom, setTo, includes: (date: string) => !invalid && date >= range.from && date <= range.to };
}

export function VoucherRangeControls({ label, value, onChange, allDatesLabel }: {
  label: string; value: ReturnType<typeof useVoucherRange>; onChange?: () => void; allDatesLabel?: string;
}) {
  const change = (set: (input: string) => void) => (input: string) => { set(input); onChange?.(); };
  return <DateRangeFilter label={label + ' date range'} fromLabel={label + ' from date'} toLabel={label + ' to date'}
    {...(allDatesLabel && { allDatesLabel })}
    period={value.period} from={value.from} to={value.to} maxDate={value.today} invalid={value.invalid} constrainDates
    onPeriodChange={change(value.setPeriod)} onFromChange={change(value.setFrom)} onToChange={change(value.setTo)} />;
}

