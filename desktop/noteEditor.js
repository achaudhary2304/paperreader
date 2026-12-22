import { WebContentsView, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { notePlacement } from '../shared/notePlacement.js';

export function installNoteEditor(window, origin) {
  let current;
  function close(result = { action: 'close' }) {
    if (!current) return;
    const { panel, resolve, timer } = current;
    clearTimeout(timer);
    current = null;
    if (!window.isDestroyed()) {
      if (window.contentView.children.includes(panel)) window.contentView.removeChildView(panel);
      window.webContents.focus();
    }
    if (!panel.webContents.isDestroyed()) panel.webContents.close();
    resolve(result);
  }
  function resize() {
    if (!current) return;
    const { panel, guest, point, size } = current;
    const bounds = guest.getBounds();
    const zoom = guest.webContents.getZoomFactor();
    const passage = point && {
      left: point.left * zoom,
      right: point.right * zoom,
      top: point.top * zoom,
      bottom: point.bottom * zoom,
    };
    const { x, y, width, height, overflow } = notePlacement(
      bounds,
      { width: 354, height: size || 260 },
      passage,
    );
    if (size && current.fullQuote !== Boolean(overflow || !passage)) {
      current.fullQuote = Boolean(overflow || !passage);
      panel.webContents.send('note:full-quote', current.fullQuote);
    }
    panel.setBounds({ x: bounds.x + x, y: bounds.y + y, width, height });
  }
  function open(guest, point, data) {
    close();
    return new Promise((resolve) => {
      const panel = new WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          preload: fileURLToPath(new URL('./noteEditor.cjs', import.meta.url)),
        },
      });
      const timer = setTimeout(() => close({ action: 'fallback' }), 5000);
      current = { panel, guest, point, resolve, timer };
      panel.setBackgroundColor('#00000000');
      resize();
      const wc = panel.webContents;
      wc.on('will-navigate', (event) => event.preventDefault());
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      wc.once('render-process-gone', () => {
        if (current?.panel === panel) close({ action: 'fallback' });
      });
      wc.loadURL(origin + '/annotation.html')
        .then(() => {
          if (current?.panel !== panel) return;
          wc.send('note:open', data);
        })
        .catch(() => {
          if (current?.panel === panel) close({ action: 'fallback' });
        });
    });
  }
  function size(event, height) {
    if (
      !current ||
      event.sender !== current.panel.webContents ||
      !Number.isFinite(height) ||
      height <= 0
    )
      return;
    clearTimeout(current.timer);
    current.size = height;
    resize();
    if (!window.contentView.children.includes(current.panel)) {
      window.contentView.addChildView(current.panel);
      current.panel.webContents.focus();
    }
  }
  function finish(event, result) {
    if (current && event.sender === current.panel.webContents) close(result);
  }
  ipcMain.on('note:size', size);
  ipcMain.on('note:finish', finish);
  window.on('closed', () => {
    close();
    ipcMain.removeListener('note:size', size);
    ipcMain.removeListener('note:finish', finish);
  });
  return { open, close, resize, active: () => Boolean(current) };
}
