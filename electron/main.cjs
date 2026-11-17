const { app, BrowserWindow, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([
  { scheme: 'kindred', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function createWindow() {
  const window = new BrowserWindow({
    width: 520,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    title: 'Kindred · Animal Rescue',
    backgroundColor: '#f8f8f3',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.loadURL('kindred://app/index.html');
}

app.whenReady().then(() => {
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
