import { app, BrowserWindow, Menu } from 'electron';
import { fileURLToPath } from 'node:url';
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }]));
  const w = new BrowserWindow({ fullscreen: true, backgroundColor: '#0b0d12', title: 'COASTBREAKER', webPreferences: { backgroundThrottling: false } });
  w.loadFile(fileURLToPath(new URL('index.html', import.meta.url)));
});
app.on('window-all-closed', () => app.quit());
