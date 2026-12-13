const { app, BrowserWindow, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const AUTH_SCHEME = 'kindred:';
let mainWindow;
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
    const match = rawDirective.match(/^(\\s*frame-ancestors)(\\s+)(.*)$/i);
    if (!match) return rawDirective;
    found = true;
    const sources = match[3].trim().split(/\\s+/).filter(Boolean);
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
      sandbox: true,
    },
  });

  mainWindow.webContents.setUserAgent(`${mainWindow.webContents.getUserAgent()} EcoGuardianAnimalRescue/1.0`);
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
  const exportDirectory = path.join(__dirname, '..', 'dist');
  protocol.handle('kindred', (request) => {
    const requestUrl = new URL(request.url);
    let pathname = decodeURIComponent(requestUrl.pathname);
    if (pathname === '/' || pathname === '') pathname = '/index.html';

    const resolvedFile = path.resolve(exportDirectory, `.${pathname}`);
    if (!resolvedFile.startsWith(`${exportDirectory}${path.sep}`) && resolvedFile !== path.join(exportDirectory, 'index.html')) {
      return new Response('Not found', { status: 404 });
    }

    return net.fetch(pathToFileURL(resolvedFile).toString());
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
