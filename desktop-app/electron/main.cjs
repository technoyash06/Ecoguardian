const { app, BrowserWindow, Menu, ipcMain, protocol, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const APPLE_CALENDAR_SCRIPT = `
tell application "Calendar"
  set rangeStart to current date
  set rangeEnd to rangeStart + (7 * days)
  set epochStart to current date
  set year of epochStart to 1970
  set month of epochStart to January
  set day of epochStart to 1
  set time of epochStart to 0
  set outputText to ""
  repeat with calendarItem in calendars
    repeat with calendarEvent in (every event of calendarItem whose start date ≥ rangeStart and start date ≤ rangeEnd)
      set eventStart to start date of calendarEvent
      set eventEpoch to (eventStart - epochStart) as integer
      set eventEndEpoch to (end date of calendarEvent - epochStart) as integer
      set outputText to outputText & (summary of calendarEvent as text) & tab & (eventEpoch as text) & tab & (eventEndEpoch as text) & linefeed
    end repeat
  end repeat
  return outputText
end tell
`;

function readAppleCalendarEvents() {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') { reject(new Error('Apple Calendar is available only in the macOS app.')); return; }
    execFile('osascript', ['-e', APPLE_CALENDAR_SCRIPT], { timeout: 15000, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) { reject(new Error(String(stderr || error.message || 'Apple Calendar access was denied.'))); return; }
      resolve(String(stdout || '').trim());
    });
  });
}

const AUTH_SCHEME = 'kindred:';
let mainWindow;

function logRendererHealth(message) {
  try {
    const logPath = path.join(app.getPath('userData'), 'renderer-health.log');
    fs.appendFile(logPath, `[${new Date().toISOString()}] ${message}\\n`).catch(() => {});
  } catch (_) {}
}

function installRendererRecovery(window) {
  const contents = window.webContents;
  let unresponsiveTimer = null;
  let lastRecoveryAt = 0;
  let rendererUnresponsive = false;

  const clearUnresponsiveTimer = () => {
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer);
    unresponsiveTimer = null;
  };

  const recover = (reason) => {
    if (window.isDestroyed() || contents.isDestroyed()) return;
    const now = Date.now();
    if (now - lastRecoveryAt < 20000) return;
    lastRecoveryAt = now;
    logRendererHealth(`Recovering renderer: ${reason}; url=${contents.getURL()}`);
    contents.reload();
  };

  contents.on('unresponsive', () => {
    rendererUnresponsive = true;
    logRendererHealth(`Renderer became unresponsive; url=${contents.getURL()}`);
    clearUnresponsiveTimer();
    unresponsiveTimer = setTimeout(() => {
      if (rendererUnresponsive) recover('renderer stayed unresponsive for 8 seconds');
    }, 8000);
  });

  contents.on('responsive', () => {
    rendererUnresponsive = false;
    clearUnresponsiveTimer();
    logRendererHealth('Renderer became responsive again');
  });

  contents.on('render-process-gone', (_event, details) => {
    rendererUnresponsive = false;
    clearUnresponsiveTimer();
    logRendererHealth(`Renderer process exited: reason=${details?.reason || 'unknown'}, exitCode=${details?.exitCode ?? 'unknown'}`);
    if (details?.reason !== 'clean-exit') {
      setTimeout(() => recover('renderer process exited'), 1200);
    }
  });

  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      logRendererHealth(`Main-frame load failed: code=${errorCode}, description=${errorDescription}, url=${validatedURL}`);
    }
  });

  window.on('closed', clearUnresponsiveTimer);
}
let pendingAuthCallback = process.argv.map(getAuthCallback).find(Boolean) || null;

function getAuthCallback(value) {
  if (typeof value !== 'string' || !value.startsWith(AUTH_SCHEME)) return null;
  try {
    const url = new URL(value);
    return url.protocol === AUTH_SCHEME && url.hostname === 'auth' && url.pathname === '/callback'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function appUrlForAuthCallback(authCallback) {
  const url = new URL('kindred://app/index.html');
  url.searchParams.set('auth_callback', authCallback);
  return url.toString();
}

function openAuthCallback(authCallback) {
  if (!authCallback) return;
  pendingAuthCallback = authCallback;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  mainWindow.loadURL(appUrlForAuthCallback(authCallback));
  pendingAuthCallback = null;
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const authCallback = commandLine.map(getAuthCallback).find(Boolean);
    if (authCallback) openAuthCallback(authCallback);
    else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('open-url', (event, value) => {
    event.preventDefault();
    openAuthCallback(getAuthCallback(value));
  });
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'kindred', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function addAppOriginToFrameAncestors(policy) {
  let found = false;
  const updated = policy.split(';').map((rawDirective) => {
    const match = rawDirective.match(/^(\s*frame-ancestors)(\s+)(.*)$/i);
    if (!match) return rawDirective;
    found = true;
    const sources = match[3].trim().split(/\s+/).filter(Boolean);
    if (sources.includes('kindred://app')) return rawDirective;
    return `${match[1]}${match[2]}${[...sources, 'kindred://app'].join(' ')}`;
  });
  return found ? updated.join(';') : policy;
}

function installDesklingFramePolicyCompatibility() {
  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['https://deskling.app/*'] },
    (details, callback) => {
      if (
        details.resourceType !== 'subFrame' ||
        !mainWindow ||
        mainWindow.isDestroyed() ||
        details.webContentsId !== mainWindow.webContents.id
      ) {
        callback({});
        return;
      }

      const responseHeaders = { ...details.responseHeaders };
      for (const name of Object.keys(responseHeaders)) {
        if (name.toLowerCase() !== 'content-security-policy') continue;
        const values = Array.isArray(responseHeaders[name]) ? responseHeaders[name] : [responseHeaders[name]];
        responseHeaders[name] = values.map((policy) => addAppOriginToFrameAncestors(String(policy)));
      }
      callback({ responseHeaders });
    },
  );
}

function sendDesklingMenuCommand(command) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.executeJavaScript(
    `window.dispatchEvent(new CustomEvent('ecoguardian:menu', { detail: ${JSON.stringify(command)} }));`
  ).catch(() => {});
}

function installAppMenu() {
  const template = [
    { label: app.name || 'EcoGuardian', submenu: [
      { label: 'Open EcoGuardian', click: () => { if (!mainWindow || mainWindow.isDestroyed()) createWindow(); else { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } } },
      { type: 'separator' },
      { label: 'Open Deskling companion', click: () => sendDesklingMenuCommand('companion') },
      { label: 'Hide Milo', click: () => sendDesklingMenuCommand('hide') },
      { label: 'Bring Milo Back', click: () => sendDesklingMenuCommand('show') },
      { label: 'Reload EcoGuardian', accelerator: 'CmdOrCtrl+R', click: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload(); } },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 520,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    title: 'EcoGuardian · Animal Rescue',
    backgroundColor: '#f8f8f3',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
    },
  });

  mainWindow.webContents.setUserAgent(`${mainWindow.webContents.getUserAgent()} EcoGuardianAnimalRescue/1.0`);
  installRendererRecovery(mainWindow);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('geo:')) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.loadURL(pendingAuthCallback ? appUrlForAuthCallback(pendingAuthCallback) : 'kindred://app/index.html');
  pendingAuthCallback = null;
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  app.setAsDefaultProtocolClient('kindred');
  const appOrigin = (origin) => String(origin).startsWith('kindred://app');
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, origin) =>
    appOrigin(origin) && ['geolocation', 'media', 'notifications'].includes(permission));
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || webContents.getURL();
    callback(appOrigin(requestingUrl) && ['geolocation', 'media', 'notifications'].includes(permission));
  });
  installDesklingFramePolicyCompatibility();
  installAppMenu();
  ipcMain.handle('calendar:list-apple-events', async () => {
    try { return { eventsText: await readAppleCalendarEvents() }; }
    catch (error) { return { error: error.message || 'Could not read Apple Calendar.' }; }
  });
  const exportDirectory = path.join(__dirname, '..', 'dist');
  protocol.handle('kindred', async (request) => {
    const requestUrl = new URL(request.url);
    let pathname = decodeURIComponent(requestUrl.pathname);
    if (pathname === '/' || pathname === '') pathname = '/index.html';

    const resolvedFile = path.resolve(exportDirectory, `.${pathname}`);
    if (!resolvedFile.startsWith(`${exportDirectory}${path.sep}`) && resolvedFile !== path.join(exportDirectory, 'index.html')) {
      return new Response('Not found', { status: 404 });
    }

    try {
      const contents = await fs.readFile(resolvedFile);
      const extension = path.extname(resolvedFile).toLowerCase();
      const contentTypes = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.map': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
        '.ico': 'image/x-icon',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.wasm': 'application/wasm',
      };
      return new Response(contents, {
        status: 200,
        headers: { 'Content-Type': contentTypes[extension] || 'application/octet-stream' },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
