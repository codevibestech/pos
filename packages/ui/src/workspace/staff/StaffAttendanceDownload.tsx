import { useCallback, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { PopoverPanel } from "../../components/PopoverPanel.tsx";
import { useDropdownPopover } from "../../hooks/useDropdownPopover.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { blankAttendance, savedAttendance, staffMonthDays, type SavedDay, type StaffDayView } from "./staffAttendanceModel.ts";

export function StaffAttendanceDownload({ staffId, today, readPreviewDay, loadSaved }: {
  staffId: string;
  today: string;
  readPreviewDay: (date: string) => StaffDayView;
  loadSaved: ((month: string) => Promise<SavedDay[]>) | undefined;
}) {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadMonth, setDownloadMonth] = useState(today.slice(0, 7));
  const downloadAction = useUIAction();
  const downloadIntent = useMemo(() => ({}), [downloadMonth, staffId, downloadOpen]);
  const closeDownload = useCallback(() => setDownloadOpen(false), []);
  const popover = useDropdownPopover(downloadOpen, closeDownload, 200, 280);
  const download = () => {
    void downloadAction.run(async () => {
      const entries = await loadSaved?.(downloadMonth);
      const byDate = entries && new Map(entries.map((entry) => [entry.date, entry]));
      const rows = [
        ["Date", "Attendance", "Check In", "Check Out", "Overtime minutes"],
        ...staffMonthDays(downloadMonth).map((date) => {
          const entry = byDate?.get(date);
          const value = byDate
            ? (entry ? savedAttendance(entry) : blankAttendance)
            : readPreviewDay(date);
          return [date, value.status ?? "", value.checkIn, value.checkOut, String(value.overtime)];
        }),
      ];
      const blob = new Blob(
        [
          "\uFEFF" +
            rows
              .map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","))
              .join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `staff-attendance-${staffId}-${downloadMonth}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      closeDownload();
      return true;
    }, downloadIntent);
  };
  return (
    <div ref={popover.rootRef} className="staff-download">
      <div ref={popover.anchorRef}>
        <Button
          type="button"
          aria-label="Download attendance"
          title="Download attendance CSV"
          aria-expanded={downloadOpen}
          onClick={() => setDownloadOpen((current) => !current)}
        >
          <Download size={17} />
        </Button>
      </div>
      {downloadOpen && (
        <PopoverPanel
          ref={popover.menuRef}
          className="staff-download-popover"
          style={{ ...popover.position, overflowY: undefined }}
        >
          <label>
            Attendance month
            <FormInput
              aria-label="Download month"
              type="month"
              value={downloadMonth}
              max={today.slice(0, 7)}
              onChange={(event) => {
                if (event.target.value && event.target.value <= today.slice(0, 7))
                  setDownloadMonth(event.target.value);
              }}
            />
          </label>
          <p>{loadSaved ? "Download saved attendance as CSV." : "Download this staff member’s attendance as CSV. Session preview only."}</p>
          <footer>
            <Button type="button" onClick={closeDownload}>
              Cancel
            </Button>
            <Button
              type="button"
              className="staff-primary"
              disabled={downloadAction.pending}
              onClick={download}
            >
              Download
            </Button>
          </footer>
        </PopoverPanel>
      )}
    </div>
  );
}
