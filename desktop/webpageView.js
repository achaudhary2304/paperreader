import { fileURLToPath } from 'node:url';
import { installEditCommands } from './editCommands.js';
import { WebContentsView, ipcMain, session, shell } from 'electron';
import { installNoteEditor } from './noteEditor.js';
import { createAnnotationPreview } from './annotationPreview.js';
import { articleUrl } from '../server/articles.js';
import { selectionFontSize } from '../shared/selectionFontSize.js';

// Untrusted sites run in their own sandbox and session, with no app preload or API keys.
export function installWebpageView(window, origin) {
  let view,
    source = '',
    attached = false,
    previousBounds = '',
    previousZoom;
  const editor = installNoteEditor(window, origin);
  function syncToolbarSize() {
    const { width } = view.getBounds();
    const zoom = view.webContents.getZoomFactor();
    // Chromium already applies the website zoom to its entire overlay.
    view.webContents.send('webpage:toolbar-size', selectionFontSize(width, zoom) / zoom);
  }
  let lastPoint;
  ipcMain.handle('webpage:edit-note', (event, data) => {
    if (!trusted(event)) throw new Error('Untrusted editor request');
    if (!data) {
      editor.close();
      return;
    }
    if (!attached || !view) return { action: 'fallback' };
    preview.hide();
    const point = lastPoint;
    lastPoint = null;
    return editor.open(view, point, data);
  });
  const annotationSets = new Map();
  const syncAnnotations = () => {
    if (view && source) {
      view.webContents.send(
        'webpage:annotations',
        (annotationSets.get(source) || []).map(({ id, text, color, anchor, note }) => ({
          hasNote: Boolean(note.trim()),
          id,
          text,
          color,
          anchor,
        })),
      );
    }
  };
  const trusted = (event) =>
    event.sender === window.webContents && event.senderFrame?.origin === origin;
  const emit = (data) => {
    if (!window.isDestroyed()) {
      window.webContents.send('webpage:event', data);
    }
  };
  const preview = createAnnotationPreview(window, (id) =>
    emit({ type: 'annotation', id, url: source }),
  );
  const detach = () => {
    editor.close();
    lastPoint = null;
    preview.hide();
    if (attached && view) {
      const restoreFocus = view.webContents.isFocused();
      view.webContents.send('webpage:dismiss');
      window.contentView.removeChildView(view);
      attached = false;
      if (restoreFocus) {
        window.webContents.focus();
      }
    }
  };
  ipcMain.handle('webpage:show', async (event, options) => {
    if (!trusted(event)) {
      throw new Error('Untrusted webpage request.');
    }
    const url = articleUrl(options.url).href;
    const bounds = Object.fromEntries(
      ['x', 'y', 'width', 'height'].map((key) => [
        key,
        Math.max(0, Math.round(Number(options.bounds?.[key]) || 0)),
      ]),
    );
    const [width, height] = window.getContentSize();
    if (bounds.x + bounds.width > width + 2 || bounds.y + bounds.height > height + 2) {
      throw new Error('Invalid webpage bounds.');
    }
    if (!view) {
      const guest = session.fromPartition('paperlens-webpages');
      guest.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
      guest.setPermissionCheckHandler(() => false);
      view = new WebContentsView({
        webPreferences: {
          partition: 'paperlens-webpages',
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webSecurity: true,
          navigateOnDragDrop: false,
          preload: fileURLToPath(new URL('./webpage-preload.cjs', import.meta.url)),
        },
      });
      installEditCommands(view.webContents, {
        onZoom: (direction) => window.webContents.send('reader:zoom', direction),
      });
      view.webContents.setWindowOpenHandler(({ url: target }) => {
        if (/^https?:\/\//.test(target)) {
          shell.openExternal(target);
        }
        return { action: 'deny' };
      });
      view.webContents.on('will-navigate', (navigation, target) => {
        const current = new URL(source);
        const next = new URL(target);
        current.hash = '';
        next.hash = '';
        if (current.href !== next.href) {
          navigation.preventDefault();
          if (/^https?:\/\//.test(target)) {
            shell.openExternal(target);
          }
        }
      });
      view.webContents.on('dom-ready', () => {
        syncToolbarSize();
        view.webContents
          .insertCSS(
            '::highlight(paperlens-resize){background:#68adff88}::highlight(paperlens-yellow){background:#ffe67a;color:#181820}::highlight(paperlens-green){background:#a3e7bc;color:#181820}::highlight(paperlens-blue){background:#afd3ff;color:#181820}',
          )
          .catch(() => {});
        syncAnnotations();
        emit({ type: 'loaded', url: source });
      });
      view.webContents.on('did-fail-load', (_event, code, description, _url, main) => {
        if (main && code !== -3) {
          detach();
          emit({ type: 'error', error: description });
        }
      });
    }
    const boundsKey = JSON.stringify(bounds);
    const zoom = Math.max(0.5, Math.min(3, Number(options.zoom) || 1));
    const resized = boundsKey !== previousBounds || zoom !== previousZoom;
    if (boundsKey !== previousBounds) {
      preview.hide();
      view.setBounds(bounds);
      editor.resize();
      previousBounds = boundsKey;
    }
    if (zoom !== previousZoom) {
      view.webContents.setZoomFactor(zoom);
      previousZoom = zoom;
    }
    if (resized && source === url) syncToolbarSize();
    if (!attached) {
      window.contentView.addChildView(view);
      attached = true;
    }
    if (source !== url) {
      preview.hide();
      editor.close();
      lastPoint = null;
      source = url;
      emit({ type: 'loading', url });
      view.webContents.loadURL(url).catch((error) => emit({ type: 'error', error: error.message }));
    }
    return true;
  });
  ipcMain.handle('webpage:hide', (event) => {
    if (!trusted(event)) {
      throw new Error('Untrusted webpage request.');
    }
    detach();
  });
  ipcMain.handle('webpage:annotations', (event, payload) => {
    const getArrayIsArrayPayloadAnnotations = () => {
      if (Array.isArray(payload.annotations)) {
        return payload.annotations;
      }
      return [];
    };

    if (!trusted(event)) {
      throw new Error('Untrusted annotation request.');
    }
    const url = articleUrl(payload.url).href;
    const items = getArrayIsArrayPayloadAnnotations()
      .slice(0, 3000)
      .map((item) => {
        const getColor = () => {
          if (['green', 'blue'].includes(item.color)) {
            return item.color;
          }
          return 'yellow';
        };
        return {
          id: String(item.id).slice(0, 100),
          text: String(item.text || '').slice(0, 1800),
          color: getColor(),
          note: String(item.note || '').slice(0, 20000),
          tags: Array.isArray(item.tags) ? item.tags.join(', ').slice(0, 500) : '',
          anchor: {
            prefix: String(item.anchor?.prefix || '').slice(-80),
            suffix: String(item.anchor?.suffix || '').slice(0, 80),
          },
        };
      });
    annotationSets.set(url, items);
    if (annotationSets.size > 20) {
      annotationSets.delete(annotationSets.keys().next().value);
    }
    if (url === source) {
      syncAnnotations();
    }
  });
  const interaction = (event, payload) => {
    if (
      !view ||
      !attached ||
      event.sender !== view.webContents ||
      event.senderFrame !== view.webContents.mainFrame ||
      !payload ||
      editor.active()
    ) {
      return;
    }
    if (
      payload.type === 'selection' ||
      payload.type === 'annotation' ||
      (payload.type === 'hover' && payload.id)
    ) {
      const p = payload.point || payload;
      lastPoint = [p.left, p.top, p.right, p.bottom].every(Number.isFinite)
        ? { left: p.left, top: p.top, right: p.right, bottom: p.bottom }
        : null;
    }
    if (
      payload.type === 'selection' &&
      typeof payload.text === 'string' &&
      payload.text.trim().length > 0 &&
      [
        'explain',
        'ask',
        'concept',
        'math',
        'literature',
        'search',
        'highlight',
        'annotate',
      ].includes(payload.action)
    ) {
      emit({
        type: 'selection',
        action: payload.action,
        text: payload.text.slice(0, 1800),
        anchor: {
          prefix: String(payload.anchor?.prefix || '').slice(-80),
          suffix: String(payload.anchor?.suffix || '').slice(0, 80),
        },
        url: source,
      });
    } else if (payload.type === 'hover' && !payload.id) {
      if (payload.immediate) preview.hide();
      else preview.leave();
    } else {
      const item = annotationSets.get(source)?.find((item) => item.id === payload.id);
      if (!item) return;
      if (payload.type === 'mark-change') {
        const change = { type: 'mark-change', id: item.id, url: source };
        if (['yellow', 'green', 'blue'].includes(payload.color))
          emit({ ...change, color: payload.color });
        else if (
          typeof payload.text === 'string' &&
          payload.text.trim() &&
          payload.text.length <= 1800
        ) {
          emit({
            ...change,
            text: payload.text,
            anchor: {
              prefix: String(payload.anchor?.prefix || '').slice(-80),
              suffix: String(payload.anchor?.suffix || '').slice(0, 80),
            },
          });
        }
      } else if (payload.type === 'annotation') {
        preview.hide();
        emit({ type: 'annotation', id: item.id, ai: payload.ai === true, url: source });
      } else if (
        payload.type === 'hover' &&
        [payload.x, payload.top, payload.bottom].every(Number.isFinite)
      ) {
        preview.show(view, item, payload).catch(() => preview.hide());
      }
    }
  };
  ipcMain.on('webpage:interaction', interaction);
  window.on('closed', () => {
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.close();
    }
    ipcMain.removeHandler('webpage:edit-note');
    ipcMain.removeHandler('webpage:show');
    ipcMain.removeHandler('webpage:hide');
    ipcMain.removeHandler('webpage:annotations');
    ipcMain.removeListener('webpage:interaction', interaction);
  });
  return { hide: detach };
}
