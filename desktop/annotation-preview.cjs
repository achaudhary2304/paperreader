const { ipcRenderer } = require('electron');
ipcRenderer.on('preview:show', (_event, { note, tags, color, token }) => {
  const card = document.querySelector('article');
  card.className = color;
  card.querySelector('p').textContent = note || 'Highlight only';
  card.querySelector('small').textContent = tags ? 'Click to edit · ' + tags : 'Click to edit';
  ipcRenderer.send('preview:action', 'size', token, card.offsetHeight);
  card.onclick = () => ipcRenderer.send('preview:action', 'edit', token);
  card.onmouseenter = () => ipcRenderer.send('preview:action', 'enter', token);
  card.onmouseleave = () => ipcRenderer.send('preview:action', 'leave', token);
});
