import { BrowserWindow, dialog } from "electron";
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { renderFinancialOutput } from "@pos/api-client";
import type { FinancialOutput } from "@pos/contracts";
/** Only main-created snapshot HTML is accepted; renderer cannot supply markup or a filesystem path. */
export async function printFinancialSnapshot(output: FinancialOutput, operation: "pdf" | "print") {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: "invoice-output-" + randomUUID(),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.session.webRequest.onBeforeRequest((details, done) =>
    done({ cancel: !details.url.startsWith("data:text/html") }),
  );
  try {
    await window.loadURL(
      "data:text/html;charset=utf-8," + encodeURIComponent(renderFinancialOutput(output)),
    );
    if (operation === "pdf") {
      const selected = await dialog.showSaveDialog({
        title: "Save invoice PDF",
        defaultPath: output.transaction.number.replace(/[^a-zA-Z0-9_-]/g, "-") + ".pdf",
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (selected.canceled || !selected.filePath) return { cancelled: true };
      const buffer = await window.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4",
        preferCSSPageSize: true,
      });
      await writeFile(selected.filePath, buffer);
      return { cancelled: false };
    }
    return await new Promise<{ cancelled: boolean }>((resolve, reject) =>
      window.webContents.print({ silent: false, printBackground: true }, (success, reason) =>
        success
          ? resolve({ cancelled: false })
          : /cancel/i.test(reason)
            ? resolve({ cancelled: true })
            : reject(new Error(reason || "System printing failed.")),
      ),
    );
  } finally {
    window.destroy();
  }
}
