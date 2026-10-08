'use strict';

const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// Where the UI comes from:
//   MOCKPOS_URL=https://pos.example.com  -> a deployed server/web build (shared data)
//   (unset)                              -> the bundled Expo web export under ./web (offline demo or manual server URL)
const REMOTE_URL = process.env.MOCKPOS_URL || '';
const WEB_ROOT = fs.existsSync(path.join(__dirname, 'web'))
  ? path.join(__dirname, 'web')
  : path.join(__dirname, '..', 'app', 'dist');
const SCHEME = 'mockpos';
const ORIGIN = `${SCHEME}://app`;

// A custom "standard" scheme gives the bundled app a stable origin (localStorage persists, absolute asset paths work).
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

function registerAppProtocol() {
  protocol.handle(SCHEME, (request) => {
    const { pathname } = new URL(request.url);
    // Resolve inside WEB_ROOT only; reject path traversal.
    const requested = path.normalize(path.join(WEB_ROOT, decodeURIComponent(pathname)));
    const inside = requested.startsWith(WEB_ROOT + path.sep);
    const safe = inside && fs.existsSync(requested) && fs.statSync(requested).isFile();
    // Single-page app: unknown paths fall back to index.html so deep links work.
    const file = safe ? requested : path.join(WEB_ROOT, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });
}

// The bundled UI may call any MockPOS server over http(s); everything else stays local.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' http: https:",
].join('; ');

function applyCsp() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    if (details.url.startsWith(`${ORIGIN}/`)) headers['Content-Security-Policy'] = [CSP];
    callback({ responseHeaders: headers });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#6F4E37',
    title: 'MockPOS',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const allowed = REMOTE_URL ? new URL(REMOTE_URL).origin : ORIGIN;

  // Keep the POS window on its own origin; send everything else to the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== allowed) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  win.loadURL(REMOTE_URL || `${ORIGIN}/`);
}

app.whenReady().then(() => {
  if (!REMOTE_URL) {
    registerAppProtocol();
    applyCsp();
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  );
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
