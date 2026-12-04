import { useRef } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@pos/api-client";
import {
  putStaffAttendanceSchema,
  type StaffDailyInput,
  type StaffPreviewDraft,
  type StaffSettingsPreview,
  type UpdateStaffInput,
} from "@pos/contracts";
import { uuidv7 } from "uuidv7";
import { workspaceReadPolicy } from "../readPolicy.ts";
import {
  blankAttendance,
  savedAttendance,
  staffPay,
  type StaffDayView,
  type SavedDay,
  type SavedMonth,
  type SavedSettings,
  type StaffAttendanceIntegration,
  type StaffRow,
} from "./staffAttendanceModel.ts";

export function useLiveStaffAttendance(
  integration: StaffAttendanceIntegration | undefined,
  filters: StaffDailyInput,
  selectedId: string | null,
  month: string,
) {
  const cache = useQueryClient();
  const available = Boolean(integration);
  const profileId = selectedId ?? "";
  const key = ["staff-attendance", integration?.scope] as const;
  const directoryKey = [...key, "directory"];
  const dailyKey = [...key, "daily"];
  const profileKey = [...key, "profile"];
  const monthKey = (id: string, value: string) => [...key, "month", id, value];
  const settingsKey = [...key, "settings"];
  const read: StaffAttendanceIntegration["read"] = (work) =>
    integration?.read(work) ?? Promise.reject(new Error("The Staff API is unavailable."));
  const write: StaffAttendanceIntegration["write"] = (work) =>
    integration?.write(work) ?? Promise.reject(new Error("The Staff API is unavailable."));

  const daily = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: [...dailyKey, filters],
    enabled: available,
    queryFn: ({ pageParam }) => read((staff) => staff.daily({ ...filters, offset: pageParam })),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const directory = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: directoryKey,
    enabled: available,
    queryFn: ({ pageParam }) => read((staff) => staff.list({ status: "all", offset: pageParam })),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const profile = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...profileKey, profileId],
    enabled: available && Boolean(profileId),
    queryFn: () => read((staff) => staff.get(profileId)),
  });
  const monthQuery = useQuery({
    ...workspaceReadPolicy,
    queryKey: monthKey(profileId, month),
    enabled: available && Boolean(profileId),
    queryFn: () => read((staff) => staff.attendance(profileId, month)),
  });
  const settings = useQuery({
    ...workspaceReadPolicy,
    queryKey: settingsKey,
    enabled: available,
    queryFn: () => read((staff) => staff.settings()),
  });

  const identities = useRef(new Map<string, { mutationId: string; id: string }>());
  // An uncertain response can be retried with exactly the same command.
  async function submit<T>(
    payload: unknown,
    run: (identity: { mutationId: string; id: string }) => Promise<T>,
    refresh: () => Promise<void>,
  ): Promise<T> {
    const fingerprint = JSON.stringify(payload);
    let identity = identities.current.get(fingerprint);
    if (!identity) {
      identity = { mutationId: uuidv7(), id: uuidv7() };
      identities.current.set(fingerprint, identity);
    }
    let result: T;
    try {
      result = await run(identity);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status >= 400 && error.status < 500 &&
        error.status !== 408 && error.status !== 429
      ) {
        identities.current.delete(fingerprint);
        if (error.status === 409 && error.message.startsWith("Reload the record")) {
          await refresh();
          throw new Error("This record changed. Review the latest values before saving again.");
        }
      }
      throw error;
    }
    identities.current.delete(fingerprint);
    return result;
  }

  async function refreshStaff(id?: string) {
    await Promise.all([
      cache.invalidateQueries({ queryKey: directoryKey }),
      cache.invalidateQueries({ queryKey: dailyKey }),
      ...(id ? [cache.invalidateQueries({ queryKey: [...profileKey, id] })] : []),
    ]);
  }

  async function updateStaff(row: StaffRow, changes: UpdateStaffInput["changes"]) {
    if (!row.member || Object.keys(changes).length === 0) return;
    const { id, version: baseVersion } = row.member;
    const input = { baseVersion, changes };
    const saved = await submit(
      ["profile", id, input],
      ({ mutationId }) => write((staff) => staff.update(id, { ...input, mutationId })),
      () => refreshStaff(id),
    );
    cache.setQueryData([...profileKey, id], saved);
    await refreshStaff(id);
  }

  async function saveProfile(draft: StaffPreviewDraft, row: StaffRow | undefined) {
    if (!row) {
      const { name, phone, staffType } = draft;
      const input = { name, phone, staffType, pay: staffPay(draft) };
      await submit(
        ["add", input],
        (identity) => write((staff) => staff.create({ ...input, ...identity })),
        refreshStaff,
      );
      await refreshStaff();
      return;
    }
    const changes: UpdateStaffInput["changes"] = {};
    if (draft.name !== row.name) changes.name = draft.name;
    if (draft.phone !== row.phone) changes.phone = draft.phone;
    if (draft.staffType !== row.staffType) changes.staffType = draft.staffType;
    if (row.member?.pay === null) changes.pay = staffPay(draft);
    await updateStaff(row, changes);
  }

  async function saveSettings(initial: SavedSettings, draft: StaffSettingsPreview) {
    const input = {
      baseVersion: initial.version,
      settings: {
        presentDefault: draft.presentDefault,
        weeklyOff: draft.weeklyOff,
        shiftMinutes: draft.hours * 60 + draft.minutes,
      },
    };
    const refresh = () => cache.invalidateQueries({ queryKey: settingsKey });
    const saved = await submit(
      ["settings", input],
      ({ mutationId }) => write((staff) => staff.saveSettings({ ...input, mutationId })),
      refresh,
    );
    cache.setQueryData(settingsKey, saved);
  }

  async function saveDay(
    id: string,
    date: string,
    entry: SavedDay | undefined,
    patch: Partial<StaffDayView>,
  ) {
    const current = entry ? savedAttendance(entry) : blankAttendance;
    const updated = { ...current, ...patch };
    const allowsTime = updated.status === "P" || updated.status === "HD";
    if (!allowsTime && !Object.hasOwn(patch, "status")) {
      throw new Error("Mark Present or Half Day before adding time or overtime.");
    }
    if (!entry && !updated.status) return;
    const input = {
      baseVersion: entry?.version ?? 0,
      code: updated.status ?? null,
      checkIn: allowsTime ? updated.checkIn || null : null,
      checkOut: allowsTime ? updated.checkOut || null : null,
      overtimeMinutes: allowsTime ? updated.overtime : 0,
    };
    if (
      entry?.code === input.code &&
      entry.checkIn === input.checkIn &&
      entry.checkOut === input.checkOut &&
      entry.overtimeMinutes === input.overtimeMinutes
    ) return;

    const attendanceKey = monthKey(id, date.slice(0, 7));
    const refresh = async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: dailyKey }),
        cache.invalidateQueries({ queryKey: attendanceKey }),
      ]);
    };
    const saved = await submit(
      ["day", id, date, input],
      ({ mutationId }) => write((staff) =>
        staff.saveAttendance(id, date, putStaffAttendanceSchema.parse({ ...input, mutationId }))),
      refresh,
    );
    cache.setQueryData<SavedMonth>(attendanceKey, (previous) => {
      if (!previous) return previous;
      return { entries: [...previous.entries.filter((day) => day.date !== date), saved] };
    });
    await refresh();
  }

  function loadMonth(id: string, value: string) {
    return cache.fetchQuery({
      ...workspaceReadPolicy,
      queryKey: monthKey(id, value),
      queryFn: () => read((staff) => staff.attendance(id, value)),
    });
  }

  return {
    daily, directory, profile, month: monthQuery, settings,
    saveProfile, saveSettings, saveDay, updateStaff, loadMonth,
  };
}
