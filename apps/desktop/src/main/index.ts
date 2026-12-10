import { app, shell, BrowserWindow } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import icon from "../../resources/icon.png?asset";
import { registerAuthHandlers } from "./auth";

function createWindow(rendererUrl: string): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === "linux" ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
    },
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    // Store and share links open in the default browser; nothing else leaves the app.
    if (/^https?:\/\//i.test(details.url)) void shell.openExternal(details.url);
    return { action: "deny" };
  });

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  void mainWindow.loadURL(rendererUrl);
}

// A single main process owns the encrypted session and refresh rotation.
if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId("com.pos.desktop");

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  const devUrl = is.dev && process.env["ELECTRON_RENDERER_URL"];
  const rendererUrl = devUrl ? new URL(devUrl).href : pathToFileURL(join(__dirname, "../renderer/index.html")).href;
  registerAuthHandlers(rendererUrl);
  createWindow(rendererUrl);

  function showWindow() {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) { createWindow(rendererUrl); return; }
    if (window.isMinimized()) window.restore();
    window.focus();
  }
  app.on("activate", showWindow);
  app.on("second-instance", showWindow);
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
