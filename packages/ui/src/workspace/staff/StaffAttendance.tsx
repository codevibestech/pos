import { Button } from "../../components/Button.tsx";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import type { StaffSettingsPreview } from "@pos/contracts";
import { formatINR, formatScaledInteger } from "@pos/domain";
import { StaffRoster, type StaffFilter } from "./StaffRoster.tsx";
import { StaffDetail } from "./StaffDetail.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import {
  StaffEditor,
  StaffPaymentDialog,
  StaffSettingsDialog,
  StaffTimeDialog,
  StaffOvertimeDialog,
} from "./StaffDialogs.tsx";
import "./staff-attendance.css";
import { AsyncError, LoadingSpinner } from "../../components/AsyncState.tsx";
import { useLiveStaffAttendance } from "./useLiveStaffAttendance.ts";
import {
  defaultSettings, displayAttendance, displayDay, parseStaffPaise, previewBalance,
  savedAttendance, settingsDraft, staffRow, staffToday,
  type StaffDayView, type Payment, type SavedDay, type SavedSettings,
  type StaffAttendanceIntegration, type StaffRow,
} from "./staffAttendanceModel.ts";

type DayEditor = { row: StaffRow; date: string; initial: StaffDayView; saved: SavedDay | undefined };

function staffReadError(error: unknown) {
  return error instanceof Error ? error.message : "Could not load staff attendance.";
}

export function StaffAttendanceView({ integration }: { integration?: StaffAttendanceIntegration } = {}) {
  const staffLifecycleAction = useUIAction();
  const markAction = useUIAction();
  const today = staffToday();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [period, setPeriod] = useState("today");
  const [filter, setFilter] = useState<StaffFilter>("All");
  const [staff, setStaff] = useState<StaffRow[]>(() => integration ? [] : [
    {
      id: uuidv7(),
      name: "Demo Staff",
      phone: "9000000000",
      staffType: "Staff",
      payout: "Monthly",
      salary: "8000",
      cycle: 1,
      opening: "0",
      direction: "To Pay",
      active: true,
      added: today,
    },
  ]);
  const [attendance, setAttendance] = useState<Record<string, StaffDayView>>({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [previewSettings, setPreviewSettings] = useState<StaffSettingsPreview>(defaultSettings);
  const [editor, setEditor] = useState<StaffRow | "new" | null>(null);
  const [paymentStaff, setPaymentStaff] = useState<StaffRow | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [deleteStaff, setDeleteStaff] = useState<StaffRow | null>(null);
  const [timeEditor, setTimeEditor] = useState<DayEditor | null>(null);
  const [overtimeEditor, setOvertimeEditor] = useState<DayEditor | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [settingsEditor, setSettingsEditor] = useState<StaffSettingsPreview | SavedSettings | null>(null);
  const [notice, setNotice] = useState("");
  const live = useLiveStaffAttendance(integration, {
    date: day,
    status: filter === "Deactivated Staff" ? "inactive" : "active",
    ...(filter !== "All" && filter !== "Deactivated Staff" ? { staffType: filter } : {}),
  }, detail, month);
  const dailyRows = live.daily.data?.pages.flatMap((page) => page.rows) ?? [];
  const dailyEntries = new Map(dailyRows.map(({ staff, attendance }) => [staff.id, attendance]));
  const monthEntries = live.month.data
    ? new Map(live.month.data.entries.map((entry) => [entry.date, entry]))
    : undefined;
  const staffDirectory = integration
    ? live.directory.data?.pages.flatMap((page) => page.staff.map(staffRow)) ?? []
    : staff.filter((row) => !deletedIds.includes(row.id));
  const settings = integration
    ? (live.settings.data ? settingsDraft(live.settings.data) : { ...defaultSettings, weeklyOff: [] })
    : previewSettings;
  const balance = (row: StaffRow, date: string) => integration ? null : previewBalance(row, payments, date);

  function findSavedDay(row: StaffRow, date: string) {
    if (row.id === detail && date.startsWith(month) && monthEntries) {
      return monthEntries.get(date);
    }
    if (date === day) return dailyEntries.get(row.id) ?? undefined;
    return undefined;
  }

  const readAttendance = (row: StaffRow, date = day): StaffDayView => {
    const entry = findSavedDay(row, date);
    const value = integration
      ? entry && savedAttendance(entry)
      : attendance[`${row.id}:${date}`];
    return displayAttendance(row, date, today, settings, value);
  };
  async function updateAttendance(
    row: StaffRow, date: string, patch: Partial<StaffDayView>, entry: SavedDay | undefined,
  ) {
    if (integration) await live.saveDay(row.id, date, entry, patch);
    else setAttendance((current) => ({
      ...current, [`${row.id}:${date}`]: { ...readAttendance(row, date), ...patch },
    }));
    setNotice(`${row.name}: attendance updated for ${displayDay(date)}.`);
    return true;
  }

  function markAttendance(row: StaffRow, date: string, patch: Partial<StaffDayView>) {
    void markAction.run(() => updateAttendance(row, date, patch, findSavedDay(row, date)));
  }

  function resetAttendance(row: StaffRow) {
    if (integration) {
      markAttendance(row, day, { status: undefined });
      return;
    }
    const key = `${row.id}:${day}`;
    setAttendance((current) => {
      const existing = current[key];
      if (!existing) return current;
      const { status: _status, ...rest } = existing;
      return { ...current, [key]: rest };
    });
    setNotice(`${row.name}: manual attendance reset for ${displayDay(day)}.`);
  }

  const dayEditor = (row: StaffRow, date: string): DayEditor => ({
    row, date, initial: readAttendance(row, date), saved: findSavedDay(row, date),
  });
  const visible = integration
    ? dailyRows.map(({ staff }) => staffRow(staff))
    : staffDirectory.filter((row) => filter === "Deactivated Staff"
        ? !row.active
        : row.active && (filter === "All" || filter === row.staffType));
  const selected = live.profile.data
    ? staffRow(live.profile.data)
    : staffDirectory.find((row) => row.id === detail) ?? visible.find((row) => row.id === detail);
  const hasStaff = staffDirectory.length > 0;
  const serverTotals = live.daily.data?.pages[0]?.totals;
  const detailReady = !integration || Boolean(live.profile.data);
  const settingsReady = !integration || live.settings.data !== undefined;
  const paymentBalance = paymentStaff ? balance(paymentStaff, today) : null;
  const payableAmount = (paymentBalance ?? 0) * (collecting ? -1 : 1);
  return (
    <section className="staff-page" aria-labelledby="staff-title">
      {!detail && (
        <StaffRoster
          integration={Boolean(integration)}
          today={today}
          day={day}
          setDay={setDay}
          period={period}
          setPeriod={setPeriod}
          filter={filter}
          setFilter={setFilter}
          notice={notice}
          visible={visible}
          hasStaff={hasStaff}
          status={{
            loading: live.daily.isPending,
            error: live.daily.isError ? staffReadError(live.daily.error) : undefined,
            retry: () => void live.daily.refetch(),
            settingsError: live.settings.isError,
            retrySettings: () => void live.settings.refetch(),
            emptyReady: live.daily.isSuccess && live.directory.isSuccess,
            directoryError: live.directory.isError,
            retryDirectory: () => void live.directory.refetch(),
            ...(live.daily.hasNextPage ? {
              loadMore: () => void live.daily.fetchNextPage(),
              loadingMore: live.daily.isFetchingNextPage,
            } : {}),
          }}
          serverTotals={serverTotals}
          settingsReady={settingsReady}
          marksPending={markAction.pending}
          readAttendance={readAttendance}
          markAttendance={markAttendance}
          resetAttendance={resetAttendance}
          balance={balance}
          openSettings={() => setSettingsEditor(live.settings.data ?? previewSettings)}
          addStaff={() => setEditor("new")}
          selectStaff={(id) => {
            setMonth(today.slice(0, 7));
            setDetail(id);
          }}
          openTime={(row) => setTimeEditor(dayEditor(row, day))}
          openOvertime={(row) => setOvertimeEditor(dayEditor(row, day))}
          openPayment={(row) => {
            setCollecting(false);
            setPaymentStaff(row);
          }}
        />
      )}
      {editor && (
        <StaffEditor
          {...(editor !== "new" ? {
            initial: editor,
            linked: Boolean(editor.member && editor.member.source !== "manual"),
            payMode: editor.member ? (editor.member.pay ? "locked" : "setup") : "preview",
          } : {})}
          onClose={() => setEditor(null)}
          onSave={async (draft) => {
            if (integration) await live.saveProfile(draft, editor === "new" ? undefined : editor);
            else {
              const row: StaffRow = {
                ...draft,
                id: editor === "new" ? uuidv7() : editor.id,
                active: editor === "new" ? true : editor.active,
                added: editor === "new" ? today : editor.added,
              };
              setStaff((current) =>
                editor === "new" ? [...current, row] : current.map((value) => (value.id === row.id ? row : value)));
            }
            if (editor === "new") {
              setFilter("All");
              setDay(today);
              setPeriod("today");
            }
            setNotice(
              `${draft.name}: ${editor === "new" ? "added to attendance" : "staff details updated"}.`,
            );
            return true;
          }}
        />
      )}
      {settingsEditor && (
        <StaffSettingsDialog
          initial={"version" in settingsEditor ? {
            ...settingsDraft(settingsEditor),
            reminder: previewSettings.reminder,
            reminderTime: previewSettings.reminderTime,
          } : settingsEditor}
          live={Boolean(integration)}
          onClose={() => setSettingsEditor(null)}
          onSave={async (draft) => {
            if ("version" in settingsEditor) await live.saveSettings(settingsEditor, draft);
            setPreviewSettings(draft);
            setNotice("Attendance settings updated.");
            return true;
          }}
        />
      )}
      {timeEditor && (
        <StaffTimeDialog
          initial={{ checkIn: timeEditor.initial.checkIn, checkOut: timeEditor.initial.checkOut }}
          onClose={() => setTimeEditor(null)}
          onSave={(draft) => updateAttendance(timeEditor.row, timeEditor.date, draft, timeEditor.saved)}
        />
      )}
      {overtimeEditor && (
        <StaffOvertimeDialog
          initial={{ minutes: overtimeEditor.initial.overtime }}
          onClose={() => setOvertimeEditor(null)}
          onSave={(draft) => updateAttendance(overtimeEditor.row, overtimeEditor.date, { overtime: draft.minutes }, overtimeEditor.saved)}
        />
      )}
      {paymentStaff && (
        <StaffPaymentDialog
          firstDay={paymentStaff.added}
          today={today}
          name={paymentStaff.name}
          live={Boolean(integration)}
          initial={{
            paymentType: collecting ? "Collection" : "Salary",
            date: today,
            amount: payableAmount > 0 ? formatScaledInteger(payableAmount, 2) : "",
            method: "Cash",
            remarks: "",
          }}
          onClose={() => setPaymentStaff(null)}
          onSave={(draft) => {
            if (integration) throw new Error("Staff payment posting is unavailable. Your draft has not been recorded.");
            setPayments((current) => [
              ...current,
              { ...draft, id: uuidv7(), staffId: paymentStaff.id },
            ]);
            setNotice(
              `${paymentStaff.name}: ${draft.paymentType.toLowerCase()} payment of ${formatINR(parseStaffPaise(draft.amount))} recorded in preview.`,
            );
            return true;
          }}
        />
      )}
      {detail && !selected && live.profile.isPending && <LoadingSpinner label="Loading staff profile" />}
      {detail && live.profile.isError && (
        <AsyncError title="Could not load the staff profile." onRetry={() => void live.profile.refetch()}>
          <Button type="button" onClick={() => setDetail(null)}>Back to staff</Button>
        </AsyncError>
      )}
      {selected && (
        <StaffDetail
          staff={staffDirectory.some((row) => row.id === selected.id) ? staffDirectory : [...staffDirectory, selected]}
          selected={selected}
          today={today}
          month={month}
          onMonthChange={setMonth}
          balance={(row) => balance(row, today)}
          read={readAttendance}
          mark={markAttendance}
          onSelect={setDetail}
          onBack={() => setDetail(null)}
          onAdd={() => setEditor("new")}
          onEdit={() => setEditor(selected)}
          onPayment={() => {
            setCollecting(false);
            setPaymentStaff(selected);
          }}
          onCollect={() => {
            setCollecting(true);
            setPaymentStaff(selected);
          }}
          onDelete={() => setDeleteStaff(selected)}
          onTime={(date) => setTimeEditor(dayEditor(selected, date))}
          onOvertime={(date) => setOvertimeEditor(dayEditor(selected, date))}
          payments={payments}
          pending={staffLifecycleAction.pending}
          marksPending={markAction.pending}
          {...(integration ? { live: {
            ready: detailReady,
            monthPending: live.month.isPending,
            monthError: live.month.isError,
            retryMonth: () => void live.month.refetch(),
            manualCount: (code) => live.month.data?.entries.filter((entry) => entry.code === code).length ?? "—",
            loadExport: async (value) => (await live.loadMonth(selected.id, value)).entries,
            ...(live.directory.hasNextPage ? {
              loadMore: () => void live.directory.fetchNextPage(),
              loadingMore: live.directory.isFetchingNextPage,
            } : {}),
          } } : {})}
          onToggle={() => {
            void staffLifecycleAction.run(async () => {
              if (integration) await live.updateStaff(selected, { status: selected.active ? "inactive" : "active" });
              else setStaff((current) =>
                current.map((row) =>
                  row.id === selected.id ? { ...row, active: !selected.active } : row,
                ),
              );
              setDetail(null);
              return true;
            }, selected);
          }}
        />
      )}
      {deleteStaff && (
        <ConfirmationDialog
          title="Delete staff?"
          description={integration
            ? "This staff record can be deactivated. Deletion is currently unavailable."
            : `Remove ${deleteStaff.name} from this session preview? Attendance and payment history remain retained internally; business access is unchanged.`}
          confirmLabel="Delete staff"
          pending={staffLifecycleAction.pending}
          onClose={() => {
            if (!staffLifecycleAction.pending) setDeleteStaff(null);
          }}
          onConfirm={() => {
            void staffLifecycleAction.run(() => {
              if (integration) throw new Error("Staff deletion is unavailable. Use Deactivate staff to remove an active manual staff record from the roster.");
              setDeletedIds((current) => [...current, deleteStaff.id]);
              setDeleteStaff(null);
              setDetail(null);
              return true;
            }, deleteStaff);
          }}
        />
      )}
    </section>
  );
}
