import { WebContentsView, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';

// Private notes belong in a separate local surface above the guest, never in its DOM.
export function createAnnotationPreview(window, edit) {
  let panel, ready, current, timer;
  let token = 0;
  function hide() {
    clearTimeout(timer);
    if (current && window.contentView.children.includes(panel))
      window.contentView.removeChildView(panel);
    current = null;
    token++;
  }
  function leave() {
    clearTimeout(timer);
    timer = setTimeout(hide, 180);
  }
  async function show(guest, item, point) {
    hide();
    const request = token;
    if (!panel) {
      panel = new WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          preload: fileURLToPath(new URL('./annotation-preview.cjs', import.meta.url)),
        },
      });
      panel.setBackgroundColor('#00000000');
      panel.webContents.on('will-navigate', (event) => event.preventDefault());
      panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      ready = panel.webContents.loadFile(
        fileURLToPath(new URL('./annotation-preview.html', import.meta.url)),
      );
    }
    await ready;
    if (token !== request) return;
    const bounds = guest.getBounds();
    const scale = guest.webContents.getZoomFactor();
    const width = Math.min(300, bounds.width - 16);
    if (width < 80 || bounds.height < 60) return;
    const x =
      bounds.x + Math.round(Math.max(8, Math.min(bounds.width - width - 8, point.x * scale - 24)));
    const top = Math.max(0, Math.round(point.top * scale));
    const bottom = Math.min(bounds.height, Math.round(point.bottom * scale));
    current = { id: item.id, bounds, x, width, top, bottom };
    panel.setBounds({ x, y: bounds.y, width, height: 240 });
    panel.webContents.send('preview:show', {
      token,
      note: item.note,
      tags: item.tags,
      color: item.color,
    });
  }
  function handle(event, action, request, size) {
    if (!current || event.sender !== panel.webContents || token !== request) return;
    if (action === 'enter') clearTimeout(timer);
    if (action === 'leave') leave();
    if (action === 'edit') {
      const id = current.id;
      hide();
      edit(id);
    }
    if (action === 'size') {
      const { x, width, bounds, top, bottom } = current;
      const below = bounds.height - bottom - 16;
      const above = top - 16;
      const height = Math.min(220, size, Math.max(below, above));
      if (height < 32) return hide();
      const y = bounds.y + (below >= height ? bottom + 8 : top - height - 8);
      panel.setBounds({ x, y, width, height });
      window.contentView.addChildView(panel);
    }
  }
  ipcMain.on('preview:action', handle);
  window.on('closed', () => {
    clearTimeout(timer);
    token++;
    ipcMain.removeListener('preview:action', handle);
    if (panel && !panel.webContents.isDestroyed()) panel.webContents.close();
  });
  return { show, hide, leave };
}
