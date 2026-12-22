import { installDiagnostics } from './diagnostics.js';
import electronUpdater from 'electron-updater';
import { createUpdateService } from './updates.js';
import { registerAppImage } from './linuxIntegration.js';
import { installEditCommands } from './editCommands.js';
import { installWebpageView } from './webpageView.js';
import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
  clipboard,
} from 'electron';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createProviderSettings } from './providerSettings.js';
import { createLibraryFolderService } from './libraryFolders.js';

// Preserve the original keyring identity and Chromium profile across the rename.
app.setName('paperlens');
if (process.platform === 'linux') {
  app.setDesktopName('paperlens.desktop');
}
const profileDirectory = join(app.getPath('appData'), 'paperlens');
mkdirSync(profileDirectory, { recursive: true });
app.setPath('userData', profileDirectory);
app.setPath('sessionData', app.getPath('userData'));

const PORT = 37841; // Keep the origin stable so the browser library survives restarts.
const desktopToken = randomBytes(32).toString('hex');
let server;
let mainWindow;
let recordExit = () => {};

const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) {
  app.quit();
} else {
  recordExit = installDiagnostics({ app, directory: join(profileDirectory, 'logs') });
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow?.focus();
  });
}

async function startDesktop() {
  const getUpdater = () => {
    if (updatesSupported) {
      return electronUpdater.autoUpdater;
    }
    return null;
  };

  if (process.platform === 'linux' && app.isPackaged && process.env.APPIMAGE) {
    try {
      await registerAppImage({
        appImage: process.env.APPIMAGE,
        iconPath: join(app.getAppPath(), 'desktop/icon.png'),
      });
    } catch (error) {
      // A read-only home directory must not prevent opening the reader.
      console.warn('Could not register the PaperReader launcher:', error.message);
    }
  }

  const providerSettings = createProviderSettings(app.getPath('userData'), safeStorage);
  const libraryFolders = createLibraryFolderService(app.getPath('userData'), dialog);
  try {
    await providerSettings.load();
  } catch (error) {
    dialog.showErrorBox(
      'Provider settings could not load',
      `${error.message}\n\nYour saved keys were not deleted.`,
    );
  }
  try {
    await libraryFolders.load();
  } catch (error) {
    dialog.showErrorBox('Library folders could not load', error.message);
  }
  process.env.PAPERLENS_DESKTOP = '1';
  process.env.PAPERLENS_CACHE_DIR = join(app.getPath('userData'), 'cache');

  try {
    const { startServer } = await import('../server/index.js');
    server = await startServer({ port: PORT, host: '127.0.0.1', desktopToken });
  } catch (error) {
    dialog.showErrorBox(
      'PaperReader could not start',
      `The local app service could not start. Another program may be using port ${PORT}.\n\n${error.message}`,
    );
    app.quit();
    return;
  }

  const origin = `http://127.0.0.1:${PORT}`;
  const trusted = (event) => event.senderFrame?.origin === origin;
  const updatesSupported =
    app.isPackaged &&
    (process.platform === 'win32' ||
      (process.platform === 'linux' && Boolean(process.env.APPIMAGE)));
  const updates = createUpdateService({
    updater: getUpdater(),
    version: app.getVersion(),
    supported: updatesSupported,
    notify: (status) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
          window.webContents.send('updates:status', status);
        }
      }
    },
    confirmInstall: async () => {
      const result = await dialog.showMessageBox({
        type: 'question',
        title: 'Update PaperReader',
        message: 'Restart PaperReader to install the update?',
        detail: 'Active AI requests will stop. Your saved library and notes will remain.',
        buttons: ['Restart and update', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
      });
      return result.response === 0;
    },
  });
  ipcMain.handle('updates:status', (event) => {
    if (!trusted(event)) {
      throw new Error('Untrusted update request.');
    }
    return updates.status();
  });
  ipcMain.handle('updates:action', async (event, action) => {
    if (!trusted(event) || !['check', 'download', 'install', 'releases'].includes(action)) {
      throw new Error('Invalid update request.');
    }
    if (action === 'releases') {
      await shell.openExternal('https://github.com/achaudhary2304/paperreader/releases/latest');
      return updates.status();
    }
    return updates[action]();
  });
  let updateTimer;
  if (updatesSupported) {
    updateTimer = setTimeout(() => {
      updates.check();
    }, 15_000);
    updateTimer.unref();
  }
  app.on('before-quit', () => {
    clearTimeout(updateTimer);
    updates.dispose();
  });

  ipcMain.handle('provider-settings:get', (event) => {
    if (!trusted(event)) {
      throw new Error('Untrusted settings request.');
    }
    return providerSettings.status();
  });
  ipcMain.handle('provider-settings:save', (event, changes) => {
    if (!trusted(event)) {
      throw new Error('Untrusted settings request.');
    }
    return providerSettings.save(changes);
  });
  ipcMain.handle('library:choose-folder', async (event) => {
    if (!trusted(event)) {
      throw new Error('Untrusted library folder request.');
    }
    return libraryFolders.choose(BrowserWindow.fromWebContents(event.sender));
  });
  ipcMain.handle('library:scan-folders', (event) => {
    if (!trusted(event)) {
      throw new Error('Untrusted library folder request.');
    }
    return libraryFolders.scanAll();
  });
  ipcMain.handle('library:scan-folder', (event, folderId) => {
    if (!trusted(event) || typeof folderId !== 'string') {
      throw new Error('Untrusted library folder request.');
    }
    return libraryFolders.scan(folderId);
  });
  ipcMain.handle('library:read-pdf', (event, fileId) => {
    if (!trusted(event) || typeof fileId !== 'string') {
      throw new Error('Untrusted library file request.');
    }
    return libraryFolders.readPdf(fileId);
  });
  ipcMain.handle('library:write-pdf', (event, fileId, expectedHash, bytes) => {
    if (
      !trusted(event) ||
      typeof fileId !== 'string' ||
      typeof expectedHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(expectedHash) ||
      !(bytes instanceof Uint8Array)
    ) {
      throw new Error('Invalid library PDF write request.');
    }
    return libraryFolders.writePdf(fileId, expectedHash, bytes);
  });
  ipcMain.handle('library:remove-folder', async (event, folderId) => {
    if (!trusted(event) || typeof folderId !== 'string') {
      throw new Error('Untrusted library folder request.');
    }
    await libraryFolders.remove(folderId);
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  const window = new BrowserWindow({
    title: 'PaperReader',
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 650,
    backgroundColor: '#f7f7f5',
    icon: join(app.getAppPath(), 'desktop/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: join(app.getAppPath(), 'desktop/preload.cjs'),
    },
  });
  mainWindow = window;
  window.on('closed', () => {
    mainWindow = null;
  });
  window.webContents.on('render-process-gone', async (_event, details) => {
    if (details.reason === 'clean-exit' || window.isDestroyed()) {
      return;
    }
    try {
      const getMessage = () => {
        if (details.reason === 'oom') {
          return 'The reader ran out of memory.';
        }
        return 'The reader process stopped unexpectedly.';
      };

      const result = await dialog.showMessageBox(window, {
        type: 'error',
        title: 'Reader stopped unexpectedly',
        message: getMessage(),
        detail:
          'You can reload the reader. Saved papers, notes, and chats remain on this computer. Local diagnostics are in the app profile’s logs folder.',
        buttons: ['Reload reader', 'Keep window open'],
        defaultId: 0,
        cancelId: 1,
      });
      if (result.response === 0 && !window.isDestroyed()) {
        window.webContents.reload();
      }
    } catch {
      recordExit('recovery-dialog-failed');
    }
  });
  installEditCommands(window.webContents, {
    onZoom: (direction) => window.webContents.send('reader:zoom', direction),
  });
  installWebpageView(window, origin);
  ipcMain.handle('reader:copy-article', (event, text) => {
    if (!trusted(event) || event.sender !== window.webContents || typeof text !== 'string') {
      throw new Error('Invalid article copy request.');
    }
    clipboard.writeText(text);
  });
  ipcMain.handle('reader:zen', (event, active) => {
    if (!trusted(event) || typeof active !== 'boolean') {
      throw new Error('Invalid Zen mode request.');
    }
    window.setMenuBarVisibility(!active);
  });
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: [`${origin}/*`] },
    (details, callback) => {
      details.requestHeaders['X-PaperLens-Desktop'] = desktopToken;
      callback({ requestHeaders: details.requestHeaders });
    },
  );
  window.loadURL(origin);
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) {
        shell.openExternal(url);
      }
    }
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          {
            label: 'Provider settings…',
            click: () => window.webContents.send('provider-settings:open', 'providers'),
          },
          {
            label: 'Check for updates…',
            click: () => {
              window.webContents.send('provider-settings:open', 'updates');
              updates.check();
            },
          },
          {
            label: 'Open diagnostics folder…',
            click: () => shell.openPath(join(profileDirectory, 'logs')),
          },
          {
            label: 'Restart PaperReader',
            click: () => {
              recordExit('restart-requested');
              app.relaunch();
              app.quit();
            },
          },
          { role: 'quit' },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo', registerAccelerator: false },
          { role: 'redo', registerAccelerator: false },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }] },
    ]),
  );
}

if (primaryInstance) {
  app
    .whenReady()
    .then(startDesktop)
    .catch((error) => {
      recordExit('startup-failed', { name: error.name, code: error.code });
      dialog.showErrorBox('PaperReader could not start', error.message);
      app.quit();
    });
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => server?.close());
