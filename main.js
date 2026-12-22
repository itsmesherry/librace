import { app, BrowserWindow, Menu } from 'electron';
import { fileURLToPath } from 'node:url';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const debug = process.argv.includes('--recorder');
const logs = join(app.getPath('home'), 'Library/Logs/COASTBREAKER');
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }]));
  const w = new BrowserWindow({ fullscreen: true, backgroundColor: '#0b0d12', title: 'COASTBREAKER', webPreferences: { backgroundThrottling: false } });
  if (debug) { // the recorder's lines and pictures: ~/Library/Logs/COASTBREAKER/<start time>/
    const dir = join(logs, new Date().toISOString().slice(0, 19).replace(/:/g, '-')), file = join(dir, 'log.jsonl'); mkdirSync(dir, { recursive: true });
    const flag = join(logs, 'record'); rmSync(flag, { force: true }); let was = false; // filming follows this file: there = on, gone = paused
    setInterval(() => { const want = existsSync(flag); if (want !== was) { was = want; w.webContents.executeJavaScript(`window.__record?.(${want})`).catch(() => {}); } }, 500);
    w.webContents.session.on('will-download', (e, item) => { if (item.getFilename().startsWith('film-')) item.setSavePath(join(dir, item.getFilename())); });
    w.webContents.on('console-message', e => {
      if (!e.message.startsWith('DBG ')) { if (e.level === 'error') appendFileSync(file, JSON.stringify({ kind: 'ERROR', text: e.message }) + '\n'); return; }
      const line = e.message.slice(4); appendFileSync(file, line + '\n'); const shot = JSON.parse(line).shot; if (shot) w.webContents.capturePage().then(i => writeFileSync(join(dir, shot + '.jpg'), i.resize({ width: 1440 }).toJPEG(80))).catch(() => {});
    });
  }
  w.loadFile(fileURLToPath(new URL('index.html', import.meta.url)), debug ? { query: { debug: '1' } } : {});
});
app.on('window-all-closed', () => app.quit());
