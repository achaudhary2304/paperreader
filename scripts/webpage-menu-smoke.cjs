const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: true,
      width: 820,
      height: 580,
      webPreferences: {
        preload: path.resolve(__dirname, '../desktop/webpage-preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    const wc = win.webContents;
    wc.on('preload-error', (_e, _p, err) => console.error(err));
    wc.on('console-message', (details) => {
      if (details.level === 'error') console.error(details.message);
    });
    const changes = [],
      edits = [],
      events = [],
      hovers = [];
    ipcMain.on('webpage:interaction', (_e, data) => {
      if (data.type === 'mark-change') changes.push(data);
      if (data.type === 'hover' && data.id) hovers.push(data);
      if (data.type === 'annotation') edits.push(data);
      if (data.type === 'selection') events.push(data);
    });
    await wc.loadURL(
      'data:text/html,' +
        encodeURIComponent(
          '<body style="margin:50px;font:20px monospace"><p>CUDA streams and events.</p><p style="position:fixed;bottom:10px">CUDA streams and events.</p></body>',
        ),
    );
    const run = (code) => wc.executeJavaScript(code);
    const { selectionFontSize } = await import('../shared/selectionFontSize.js');
    wc.send('webpage:toolbar-size', selectionFontSize(win.getContentBounds().width, 1));
    const mouse = (type, x, y) => wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
    async function select(index) {
      const { x, y } = await run(
        `(()=>{const r=document.querySelectorAll('p')[${index}].getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y)+10}})()`,
      );
      mouse('mouseDown', x + 1, y);
      mouse('mouseMove', x + 122, y);
      mouse('mouseUp', x + 122, y);
      await wait(160);
      assert.equal(await run('getSelection().toString()'), 'CUDA streams');
      assert.equal(
        await run('document.elementFromPoint(70,' + (index ? y - 41 : y + 44) + ').tagName'),
        'DIV',
      );
      return y;
    }
    async function click(x, y) {
      mouse('mouseDown', x, y);
      mouse('mouseUp', x, y);
      await wait(120);
    }
    const y = await select(0);
    assert.equal(events.length, 0);
    await click(146, y + 40);
    assert.equal(events[0]?.action, 'highlight');
    assert.equal(events[0].text, 'CUDA streams');
    wc.send('webpage:annotations', [{ ...events[0], id: '1', color: 'yellow', hasNote: true }]);
    await wait(90);
    assert.equal(await run("CSS.highlights.get('paperlens-yellow').size"), 1);
    const rect = await run(
      "Array.from(CSS.highlights.get('paperlens-yellow'))[0].getBoundingClientRect().toJSON()",
    );
    await wait(120);
    await click((await run('innerWidth')) - 10, Math.round(rect.top + 5));
    assert.equal(edits.at(-1)?.id, '1');
    await click(86, y);
    await click(Math.round(rect.left + 47), Math.round(rect.bottom + 30));
    assert.equal(changes.at(-1)?.color, 'green');
    await click(86, y);
    for (const [type, x, py] of [
      ['mouseDown', rect.right, rect.bottom],
      ['mouseMove', rect.right + 36, y],
      ['mouseUp', rect.right + 36, y],
    ]) {
      wc.sendInputEvent({
        type,
        button: 'left',
        clickCount: 1,
        x: Math.round(x),
        y: Math.round(py),
        modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
      });
      await wait(70);
    }
    assert.equal(changes.at(-1)?.text, 'CUDA streams and');
    assert.equal(changes.at(-1)?.id, '1');
    console.log('Passed: website highlight resize and color controls.');
    const bottom = await select(1);
    await click(235, bottom - 39);
    assert.equal(events[1]?.action, 'annotate');
    assert.notEqual(events[1].anchor.prefix, events[0].anchor.prefix);
    await select(0);
    await click(90, y + 44);
    assert.equal(events[2]?.action, 'ask');
    await select(0);
    await click(501, 254);
    assert.equal(
      await run('document.elementFromPoint(70,' + (y + 60) + ').tagName !== "DIV"'),
      true,
    );
    assert.equal(events.length, 3);

    for (const [name, x] of [
      ['concept', 74],
      ['math', 154],
      ['literature', 230],
      ['search', 310],
    ]) {
      await select(0);
      await click(315, y + 40);
      await click(x, y + 73);
      assert.equal(events.at(-1).action, name);
    }
    for (const [keyCode, action] of [
      ['H', 'highlight'],
      ['N', 'annotate'],
    ]) {
      await select(0);
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      wc.sendInputEvent({ type: 'keyUp', keyCode });
      await wait(100);
      assert.equal(events.at(-1).action, action);
    }
    for (const [button, clickCount] of [
      ['left', 2],
      ['right', 1],
    ]) {
      for (const type of ['mouseDown', 'mouseUp'])
        wc.sendInputEvent({ type, x: 85, y, button, clickCount });
      await wait(100);
      assert.equal(edits.at(-1)?.id, '1');
      assert.equal(edits.at(-1)?.ai, button === 'right');
    }
    const { createAnnotationPreview } = await import('../desktop/annotationPreview.js');
    let edited;
    const preview = createAnnotationPreview(win, (id) => {
      edited = id;
    });
    const guest = { getBounds: () => ({ x: 20, y: 10, width: 560, height: 520 }), webContents: wc };
    const item = { id: '1', note: 'My private note <b>test</b>', tags: 'CUDA', color: 'green' };
    mouse('mouseMove', 86, y);
    await wait(120);
    const point = hovers.at(-1);
    assert.equal(point?.id, '1');
    await preview.show(guest, item, point);
    await wait(180);
    const panel = win.contentView.children.at(-1);
    assert(panel && panel.webContents !== wc);
    const first = panel.getBounds();
    assert(first.y > point.bottom + 10 && first.x < 130 && first.height > 45);
    assert.equal(
      await panel.webContents.executeJavaScript("document.querySelector('p').textContent"),
      item.note,
    );
    assert.equal(await run("document.body.textContent.includes('My private note')"), false);
    await preview.show(guest, item, { x: 535, top: 463, bottom: 490 });
    await wait(150);
    const last = panel.getBounds();
    assert(last.y + last.height < 473 && last.x + last.width < 580);
    for (const type of ['mouseDown', 'mouseUp'])
      panel.webContents.sendInputEvent({ type, x: 20, y: 24, button: 'left', clickCount: 1 });
    await wait(120);
    assert.equal(edited, item.id);
    assert(!win.contentView.children.includes(panel));
    const express = require('express');
    const server = express()
      .use(express.static(path.resolve(__dirname, '../dist')))
      .listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const { installNoteEditor } = await import('../desktop/noteEditor.js');
    const editor = installNoteEditor(win, 'http://127.0.0.1:' + server.address().port);
    const args = {
      initial: {
        docId: 'fixture',
        text: 'CUDA streams',
        note: '',
        color: 'yellow',
        page: 3,
        tags: [],
      },
      projects: [{ id: 'a', name: 'CUDA project' }],
      projectId: 'a',
    };
    const result = editor.open(guest, point, args);
    for (let i = 0; i < 60 && !win.contentView.children.length; i++) await wait(50);
    const form = win.contentView.children.at(-1);
    assert(form);
    const exec = (code) => form.webContents.executeJavaScript(code);
    assert.equal(await exec('document.activeElement.tagName'), 'TEXTAREA');
    assert(form.getBounds().y > 10 + point.bottom);
    assert.equal(await run('document.querySelector("p").textContent'), 'CUDA streams and events.');
    await form.webContents.insertText('Stream note');
    await exec('document.querySelector("footer button[aria-expanded]").click()');
    await wait(140);
    assert.equal(await exec('document.querySelector("textarea").value'), 'Stream note');
    await exec(
      'document.querySelector("button.green").click();document.querySelector("select").value="a";document.querySelector("select").dispatchEvent(new Event("change",{bubbles:true}));document.querySelector("textarea").focus()',
    );
    form.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
    const saved = await result;
    assert.equal(saved.note, 'Stream note');
    assert.equal(saved.action, 'save');
    assert.equal(saved.color, 'green');
    assert.equal(saved.project, 'a');
    assert(saved.linkToProject);
    assert.ok(point.left < point.right);
    const wider = { ...guest, getBounds: () => ({ x: 20, y: 10, width: 940, height: 520 }) };
    const reopened = editor.open(wider, point, { ...args, showAI: true });
    for (let i = 0; i < 60 && !win.contentView.children.length; i++) await wait(50);
    assert.ok(win.contentView.children.at(-1).getBounds().x >= 20 + point.right);
    const restored = win.contentView.children.at(-1).webContents;
    assert.equal(
      await restored.executeJavaScript('document.querySelector("textarea").value'),
      'Stream note',
    );
    await restored.executeJavaScript(
      'document.querySelectorAll(".note-ai-actions button")[1].click()',
    );
    const ask = await reopened;
    assert.deepEqual(ask, { action: 'ask', mode: 'check', note: 'Stream note' });
    server.close();
    console.log('Passed: visible website, focused editor, color, project linking, Enter to save');
    console.log('Passed: private annotation overlay, placement below and above, click to edit');
    console.log(
      'Passed: all seven actions, shortcuts, double-click, right-click and draft recovery, word snapping, placement, repeated phrase anchors, outside dismissal',
    );
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
