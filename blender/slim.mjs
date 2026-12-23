import { app, BrowserWindow } from 'electron'; import fs from 'node:fs'; import path from 'node:path';
const [dir, out] = process.argv.slice(-2); app.setPath('userData', path.dirname(out) + '/ud_bake' + process.pid);
app.whenReady().then(async () => { const w = new BrowserWindow({ width: 600, height: 400 }); w.webContents.setAudioMuted(true); w.webContents.on('console-message', e => e.level === 'error' && console.log(e.message));
  await w.loadFile(path.join(dir, 'index.html'), { search: 'slim' });
  const b = await w.webContents.executeJavaScript(`new Promise(r=>{const f=()=>window.SLIM?r(new Uint32Array(SLIM)):setTimeout(f,50);f()})`);
  fs.writeFileSync(out, Buffer.from(b.buffer, b.byteOffset, b.byteLength)); console.log('baked', (b.byteLength / 1e6).toFixed(1), 'MB'); app.exit(); });
setTimeout(() => { console.log('timeout'); app.exit(1); }, 40000);
