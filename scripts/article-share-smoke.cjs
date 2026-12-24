// Run after npm run build. Isolated session with a test clipboard.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const express = require('express');
const { resolve } = require('node:path');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app
  .whenReady()
  .then(async () => {
    const site = express();
    site.get('/seed', (_req, res) => res.send('<body>Test</body>'));
    let longPdf;
    site.get('/sample-paper.pdf', (_req, res, next) =>
      longPdf ? res.type('pdf').send(longPdf) : next(),
    );
    site.use(express.static(resolve(__dirname, '../dist')));
    const server = site.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const win = new BrowserWindow({
      show: false,
      width: 1480,
      height: 920,
      webPreferences: { partition: 'article-share-smoke', backgroundThrottling: false },
    });
    const wc = win.webContents;
    const run = (code) =>
      wc.executeJavaScript(code).catch((err) => {
        console.error(code.slice(0, 240));
        throw err;
      });
    wc.on('console-message', (ev) => {
      if (ev.level === 'error') console.error(ev.message.slice(0, 200));
    });
    const checkPlacement = async (id) => {
      const result = await run(`(()=>{
        const focus = document.querySelector('.passage-focus').getBoundingClientRect();
        const card = document.querySelector('.note-card').getBoundingClientRect();
        const marks = [...document.querySelectorAll('[data-annotation-id="${id}"]')];
        return {
          visible: focus.width>0 && focus.height>0,
          clear: card.left>=focus.right || card.right<=focus.left || card.top>=focus.bottom || card.bottom<=focus.top,
          fits: card.left>=0 && card.right<=innerWidth && card.top>=0 && card.bottom<=innerHeight,
          covered: marks.every(mark=>{
            const r=mark.getBoundingClientRect();
            return focus.left<=r.left && focus.top<=r.top && focus.right>=r.right && focus.bottom>=r.bottom;
          }),
        };
      })()`);
      assert.deepEqual(result, { visible: true, clear: true, fits: true, covered: true });
    };
    await wc.loadURL(origin + '/seed');
    await run(`(async()=>{
   const doc={id:'article1',name:'CUDA course',kind:'article',sourceUrl:'https://example.org/course'};
   localStorage.setItem('paperlens:active',doc.id);
   localStorage.setItem('paperlens:defaultPrompts',JSON.stringify({explain:'Explain this to me simply.'}));
   localStorage.setItem('paperlens:docs',JSON.stringify([doc]));
   localStorage.setItem('paperlens:annotations', JSON.stringify([
    {id:'a',docId:doc.id,text:'CUDA streams',note:'My question',page:1,tags:[],color:'yellow'},
    {id:'b',docId:'other',text:'Private draft',note:'unrelated',page:1}
   ]));
   localStorage.setItem('paperlens:reading',JSON.stringify({article1:{threadId:'t'}}));
   localStorage.setItem('paperlens:threads',JSON.stringify([{id:'t',mode:'explain',docId:doc.id,page:1,title:'CUDA',messages:[
     {id:'answer',role:'assistant',content:'Sample answer $x^2$ [Paper p. 1] $$x=2$$',evidence:[{label:'Paper',page:1,docId:'article1',quote:'CUDA streams'}],agents:['Test agent'],timings:{server:{test:1}},sources:[{title:'Source',kind:'Web',url:'https://example.org'}]}
   ]}]));
   const article={version:1,title:doc.name,sourceUrl:doc.sourceUrl,sections:[{page:1,text:'CUDA streams and events',html:'<p>CUDA streams and events</p>'},{page:2,text:'Another section',html:'<p>Another section</p>'}]};
   const req=indexedDB.open('paperlens-files',3);
   await new Promise((ok,fail)=>{
     req.onupgradeneeded=()=>['pdfs','images','paperText'].forEach(k=>req.result.createObjectStore(k));
     req.onsuccess=()=>{const tx=req.result.transaction('pdfs','readwrite');tx.objectStore('pdfs').put(new Blob([JSON.stringify(article)]),doc.id);tx.oncomplete=()=>{req.result.close();ok()};tx.onerror=fail};
     req.onerror=fail;
   });
 })()`);
    await wc.loadURL(origin);
    for (
      let i = 0;
      i < 40 && !(await run('!!document.querySelector("[aria-label=\\"Share with AI\\"]")'));
      i++
    )
      await wait(50);
    await run(`window.paperlensDesktop={copyArticle:text=>window.copied=text};
 window.exportsForTest={};
 HTMLAnchorElement.prototype.click=async function(){window.exportsForTest[this.download]=await (await fetch(this.href)).text()};
 document.querySelector('[aria-label="Share with AI"]').click()`);
    await wait(120);
    await run(
      `document.querySelectorAll('.article-share button').forEach((b,i)=>{if(i<3)b.click()})`,
    );
    await wait(200);
    const [text, files] = await run('[window.copied,window.exportsForTest]');
    assert.match(text, /My question/);
    assert.match(text, /Another section/);
    assert(!text.includes('unrelated'));
    assert.equal(text, files['CUDA course-annotated.txt']);
    const data = JSON.parse(files['CUDA course-annotated.json']);
    assert.equal(data.annotations.length, 1);
    assert.equal(data.sections[1].html, '<p>Another section</p>');
    console.log('Passed: copy and both download buttons, scope and full article.');
    assert.equal(await run("document.querySelector('.answer-details').open"), false);
    assert.equal(await run("document.querySelectorAll('.answer-content .katex').length"), 2);
    assert.equal(
      await run("document.querySelectorAll('.answer-content .katex-display').length"),
      1,
    );
    assert.equal(
      await run("document.querySelector('.answer-content [data-paper-page]').title"),
      'CUDA streams',
    );
    const chatSizes = () =>
      run(`['.mode-badge', '.answer-byline strong', '.mode-select', '.answer-content']
        .map(selector => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize))`);
    assert.deepEqual(await chatSizes(), [16, 16, 14, 16]);
    await run('document.querySelector(\'[aria-label="Increase chat font size"]\').click()');
    await wait(50);
    assert.deepEqual(await chatSizes(), [17, 17, 15, 17]);
    await run("document.querySelector('.mode-select').click()");
    await wait(50);
    assert.equal(await run("document.querySelector('.mode-menu strong').textContent"), 'Ask AI');
    assert.equal(
      await run(
        "document.querySelectorAll('.mode-badge svg, .answer-byline svg, .composer-top svg').length",
      ),
      0,
    );
    await run("document.querySelector('.mode-select').click()");
    await run("document.querySelector('.answer-details > summary').click()");
    assert.match(await run("document.querySelector('.answer-details').innerText"), /Test agent/);
    assert.match(await run("document.querySelector('.answer-details').innerText"), /Source/);
    const select = async () => {
      await run(`(()=>{
        const el=document.querySelector('[data-pdf-page="2"] p');
        const range=document.createRange(); range.selectNodeContents(el);
        getSelection().removeAllRanges();getSelection().addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
      })()`);
      await wait(90);
    };
    await select();
    assert.deepEqual(
      await run(
        `Array.from(document.querySelectorAll('.selection-actions button'),b=>b.textContent)`,
      ),
      ['Ask AI', 'Highlight', 'Annotate', 'More'],
    );
    await run("document.querySelector('.selection-actions button[aria-expanded]').click()");
    await wait(80);
    assert.equal(await run("document.querySelectorAll('.selection-actions button').length"), 8);
    assert.equal(await run("document.querySelectorAll('.selection-actions svg').length"), 0);
    assert.equal(
      await run(`[...document.querySelectorAll('.selection-actions button')].every(button => {
        const style = getComputedStyle(button);
        return parseFloat(style.fontSize) > 13 && style.fontWeight === '600' && style.textDecorationLine === 'none'
          && parseFloat(style.paddingTop) < parseFloat(style.fontSize) / 3;
      })`),
      true,
    );
    assert.equal(
      await run(
        "getComputedStyle(document.querySelector('.selection-actions button')).backgroundColor",
      ),
      'rgba(0, 0, 0, 0)',
    );
    assert.equal(
      await run(
        "getComputedStyle(document.querySelector('.selection-actions button + button'), '::before').width",
      ),
      '1px',
    );
    const menuSize = () =>
      run(
        "parseFloat(getComputedStyle(document.querySelector('.selection-actions button')).fontSize)",
      );
    const initialZoom = await run("document.querySelector('.zoom-controls span').textContent");
    for (const [button, direction] of [
      [1, 1],
      [0, -1],
      [0, -1],
      [1, 1],
    ]) {
      const before = await menuSize();
      await run(`document.querySelectorAll('.zoom-controls button')[${button}].click()`);
      await wait(120);
      assert.ok(((await menuSize()) - before) * direction > 0);
    }
    assert.equal(
      await run("document.querySelector('.zoom-controls span').textContent"),
      initialZoom,
    );
    await run("document.querySelector('.selection-actions button').click()");
    await wait(110);
    assert.deepEqual(
      await run(
        `(()=>{const t=document.querySelector('.composer textarea');return [t.value,t.selectionStart,t.selectionEnd, t===document.activeElement]})()`,
      ),
      ['Explain this to me simply.', 0, 26, true],
    );
    await select();
    await run("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'n',bubbles:true}))");
    await wait(100);
    assert.equal(await run('document.activeElement.tagName'), 'TEXTAREA');
    await checkPlacement('');
    await run(`(()=>{const t=document.querySelector('.note-card textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Unfinished');
      t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait(70);
    await run(`document.querySelector('[aria-label="Close annotation"]').click()`);
    await wait(90);
    await run("document.querySelector('.annotation-resume').click()");
    await wait(90);
    assert.equal(await run("document.querySelector('.note-card textarea').value"), 'Unfinished');
    await run("document.querySelector('.note-card').requestSubmit()");
    await wait(100);
    assert.equal(await run("document.querySelectorAll('.annotation-resume').length"), 0);
    await run(
      `document.querySelector('mark[data-annotation-id="a"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))`,
    );
    await wait(70);
    await run("document.querySelector('.note-card footer button[aria-expanded]').click()");
    await wait(70);
    await checkPlacement('a');
    await run("document.querySelectorAll('.note-ai-actions button')[1].click()");
    await wait(110);
    const prompt = await run("document.querySelector('.composer textarea').value");
    assert.match(prompt, /My question/);
    assert.match(prompt, /misconceptions/);
    assert.match(
      await run("document.querySelector('.draft-selection').textContent"),
      /CUDA streams/,
    );
    console.log(
      'Passed: Reader toolbar, shortcuts, draft recovery, saving and annotation AI context.',
    );
    const mouse = (type, x, y) =>
      wc.sendInputEvent({
        type,
        modifiers: type !== 'mouseUp' ? ['leftButtonDown'] : [],
        x: Math.round(x),
        y: Math.round(y),
        button: 'left',
        clickCount: 1,
      });
    const drag = async (x, y, toX, toY) => {
      mouse('mouseDown', x, y);
      await wait(50);
      mouse('mouseMove', toX, toY);
      await wait(65);
      mouse('mouseUp', toX, toY);
      await wait(140);
    };
    const box = (selector) =>
      run(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);

    await run("document.querySelector('mark[data-annotation-id=a]').click()");
    await wait(100);
    const startHandle = await box('[aria-label="Resize highlight start"]');
    const articleLine = await box('mark[data-annotation-id=a]');
    await drag(
      startHandle.left + 7,
      startHandle.top + 7,
      articleLine.left + articleLine.width * 0.45,
      articleLine.top + articleLine.height / 2,
    );
    const articleMark = await run(
      "JSON.parse(localStorage.getItem('paperlens:annotations')).find(a=>a.id==='a')",
    );
    assert.equal(articleMark.text, 'streams');
    assert.equal(articleMark.note, 'My question');
    await run("document.querySelector('.note-indicator[data-note-id=a]').click()");
    await wait(100);
    assert.equal(
      await run("document.querySelector('.note-card blockquote').textContent"),
      'streams',
    );
    assert.equal(await run("document.querySelector('.note-card textarea').value"), 'My question');
    console.log('Passed: Reader highlight start resize, margin note and retained comment.');
    await wc.loadURL(origin + '/seed');
    await run(`(()=>{
      localStorage.clear();
      localStorage.setItem('paperlens:active','sample');
      localStorage.setItem('paperlens:docs',JSON.stringify([{id:'sample',name:'Test PDF',kind:'pdf'}]));
      localStorage.setItem('paperlens:annotations',JSON.stringify([{
        id:'multi',docId:'sample',text:'Sample multi-line highlight. '.repeat(8),
        note:'My question',page:1,kind:'Highlight',tags:[],color:'yellow',
        rects:[.52,.77,.41].map((w,i)=>({x:.1,y:.2+.03*i,w,h:.03}))
      }]));
    })()`);
    await wc.loadURL(origin);
    const marks = 'document.querySelectorAll(\'[data-annotation-id="multi"]\')';
    for (let i = 0; i < 80 && !(await run(marks + '.length')); i++) await wait(50);
    assert.equal(await run(marks + '.length'), 3);
    await run(marks + "[0].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
    await wait(100);
    await checkPlacement('multi');
    await run(
      "document.querySelector('.note-ai-button').click();document.querySelector('.note-card footer button[aria-expanded]').click()",
    );
    await wait(100);
    await checkPlacement('multi');
    console.log('Passed: multiline PDF and Reader selections stay clear of expanded note editor.');
    await run(`document.querySelector('[aria-label="Close annotation"]').click()`);
    await wait(300);
    const sentence = await run(`(()=>{
      const el=Array.from(document.querySelectorAll('.react-pdf__Page__textContent span')).find(el=>el.textContent.startsWith('Suppose we observe'));
      el.scrollIntoView({block:'center'});
      const range=document.createRange();range.setStart(el.firstChild,2);range.setEnd(el.firstChild,9);
      return range.getBoundingClientRect().toJSON();
    })()`);
    await wait(250);
    const mid = sentence.top + sentence.height / 2;
    await drag(sentence.left, mid, sentence.right, mid);
    assert.equal(await run('getSelection().toString()'), 'Suppose we');
    assert.ok(await run("document.querySelector('.textglide-fill') !== null"));
    await run("document.querySelector('.selection-actions button').click()");
    await wait(150);
    assert.match(await run("document.querySelector('.draft-selection').textContent"), /Suppose we/);
    await wc.loadURL(origin);
    await wait(700);
    const frame = await box('.pdf-page-frame');
    assert.ok(await run("!!document.querySelector('.note-indicator')"));
    await run('document.querySelector(\'button[title^="Draw a box"]\').click()');
    await drag(frame.left + 55, frame.top + 55, frame.left + 385, frame.top + 150);
    assert.equal(
      await run("document.querySelector('.note-card blockquote')?.innerText"),
      'Figure or table region',
    );
    await run('document.querySelector(\'.note-card [title^="Keep this region"]\').click()');
    await wait(320);
    assert.ok(await run("document.querySelector('.pinned-region canvas')?.width>300"));
    assert.ok(
      await run(
        `(()=>{const c=document.querySelector('.pinned-region canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((n,i)=>i%4===0&&n>0&&n<230)})()`,
      ),
    );
    const panel = await box('.pinned-region');
    await drag(panel.x + 60, panel.y + 20, panel.x - 40, panel.y + 50);
    const moved = await box('.pinned-region');
    assert.equal(moved.left, panel.left - 100);
    const grip = await box('.pinned-region .floating-preview-resize');
    await drag(grip.x + 12, grip.y + 12, grip.x + 52, grip.y + 52);
    assert.equal((await box('.pinned-region')).width, moved.width + 40);
    await run("document.querySelector('.reader-scroll').scrollTop=600");
    await wait(120);
    assert.equal((await box('.pinned-region')).left, moved.left);
    await run(
      "document.querySelector('.pinned-region header button').click(); document.querySelector('.reader-scroll').scrollTop=0",
    );
    await wait(150);
    console.log('Passed: render, move, resize, scroll past and close a pinned crop.');
    win.showInactive();
    await wait(280);
    const zoomAt = async (x, y, delta) => {
      await run(
        `document.querySelector('.reader-scroll').dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:${delta},clientX:${x},clientY:${y},bubbles:true,cancelable:true}))`,
      );
      await wait(45);
      assert.ok(
        await run("document.querySelector('.paper-surface').style.willChange==='transform'"),
      );
      await wait(360);
    };
    const beforeZoom = await box('.pdf-page-frame');
    const x = Math.round(beforeZoom.x + beforeZoom.width * 0.6),
      y = Math.round(beforeZoom.y + beforeZoom.height * 0.44);
    await zoomAt(x, y, -37);
    const zoomed = await box('.pdf-page-frame');
    assert.ok(zoomed.width / beforeZoom.width > 1.11 && zoomed.width / beforeZoom.width < 1.13);
    assert.ok(
      Math.abs(zoomed.left + ((x - beforeZoom.left) / beforeZoom.width) * zoomed.width - x) < 3,
    );
    assert.ok(
      Math.abs(zoomed.top + ((y - beforeZoom.top) / beforeZoom.height) * zoomed.height - y) < 3,
    );
    assert.equal(await run("document.querySelectorAll('.zoom-snapshot').length"), 0);
    console.log('Passed: continuous zoom at the cursor and sharp canvas replacement.');
    win.hide();
    const line = await run(`(()=>{
      const el=Array.from(document.querySelectorAll('.react-pdf__Page__textContent span')).find(el=>el.textContent.startsWith('Suppose we observe'));
      el.scrollIntoView({block:"center"});
      const range=document.createRange(); range.setStart(el.firstChild,0);range.setEnd(el.firstChild,10);
      const r=range.getBoundingClientRect();
      return r.toJSON();
    })()`);
    await wait(200);
    await drag(
      line.left + 3,
      line.top + line.height / 2,
      line.right - 3,
      line.top + line.height / 2,
    );
    await wait(100);
    await run('document.querySelector(\'[title="Highlight (H)"]\').click()');
    await wait(130);
    const saved = () =>
      run("JSON.parse(localStorage.getItem('paperlens:annotations')).find(a=>a.id!=='multi')");
    const initial = await saved();
    assert.equal(initial.text, 'Suppose we');
    assert.ok(await run("document.querySelector('.pdf-highlight path')?.getAttribute('d')"));
    await drag(line.x + 12, line.y + 5, line.x + 12, line.y + 5);
    const handle = await box('[aria-label="Resize highlight end"]');
    await drag(handle.x + 7, handle.y + 7, line.right + 40, line.y + line.height / 2);
    const resized = await saved();
    assert.ok(resized.text.startsWith('Suppose we observe'), resized.text);
    assert.equal(resized.id, initial.id);
    await drag(line.x + 12, line.y + 5, line.x + 12, line.y + 5);
    await run("document.querySelector('.highlight-colors .green').click()");
    await wait(130);
    assert.equal((await saved()).color, 'green');
    const undo = async () => {
      await run(
        "document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))",
      );
      await wait(120);
    };
    await undo();
    assert.equal((await saved()).color, initial.color);
    await undo();
    assert.equal((await saved()).text, initial.text);
    console.log('Passed: PDF resize, quick recolor and independent undo.');
    win.showInactive();
    const { PDFDocument } = require('pdf-lib');
    const book = await PDFDocument.create();
    for (let n = 1; n <= 150; n++) book.addPage([612, 792]).drawText('Sample page ' + n);
    longPdf = Buffer.from(await book.save());
    await wc.loadURL(origin + '/seed');
    await run(
      `localStorage.clear();localStorage.setItem('paperlens:active','sample');localStorage.setItem('paperlens:docs',JSON.stringify([{id:'sample',name:'Long PDF',kind:'pdf'}]));`,
    );
    await wc.session.clearCache();
    await wc.loadURL(origin);
    for (
      let i = 0;
      i < 80 && !(await run("document.querySelectorAll('.pdf-page-block').length===150"));
      i++
    )
      await wait(50);
    await wait(180);
    assert.equal(await run("document.querySelectorAll('.pdf-page-block').length"), 150);
    for (const n of [2, 4, 60, 65, 80, 70, 17, 148]) {
      await run(`document.querySelector('[data-pdf-page="${n}"]').scrollIntoView({block:'start'})`);
      await wait(140);
      const visible = await run(
        `Array.from(document.querySelectorAll('.pdf-page-block canvas.react-pdf__Page__canvas'),c=>Number(c.closest('[data-pdf-page]').dataset.pdfPage))`,
      );
      assert.ok(visible.includes(n) && visible.length <= 8, visible.join(','));
      if (n === 80) assert.ok(visible.includes(82));
      if (n === 70) assert.ok(visible.includes(68));
    }
    console.log('Passed: 150-page PDF, forward and reverse prefetch and bounded canvas count.');
    server.close();
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
