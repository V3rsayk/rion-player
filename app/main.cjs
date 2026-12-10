const { app, BrowserWindow, Menu, dialog, ipcMain, net, session, shell } = require('electron');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { serverOrigin, chooseRelease } = require('./config.cjs');

const repo = 'https://github.com/V3rsayk/rion-player';
const releaseApi = 'https://api.github.com/repos/V3rsayk/rion-player/releases/latest';
const setupPath = join(__dirname, 'connect.html');
const bundledRelease = {
  version: app.getVersion(),
  notes: readFileSync(join(__dirname, 'release-notes.txt'), 'utf8').trim()
};

let settings = {};
let settingsPath;
let player;
let connect;
let checkingNews = false;

function saveSettings(changes) {
  const next = { ...settings, ...changes };
  const temp = settingsPath + '.tmp';
  writeFileSync(temp, JSON.stringify(next), { mode: 0o600 });
  renameSync(temp, settingsPath);
  settings = next;
}

function openSetup() {
  if (connect) {
    connect.focus();
    return;
  }

  connect = new BrowserWindow({
    title: 'Rion Player',
    icon: join(__dirname, '..', 'assets', 'icon.png'),
    width: 540,
    height: 440,
    minWidth: 450,
    minHeight: 420,
    autoHideMenuBar: true,
    backgroundColor: '#171a20',
    parent: player || undefined,
    modal: Boolean(player),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  connect.webContents.on('will-navigate', event => event.preventDefault());
  connect.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  connect.on('closed', () => { connect = undefined; });
  void connect.loadFile(setupPath);
}

function showPlayer(page) {
  if (player) player.close();

  const window = new BrowserWindow({
    title: 'Rion Player',
    icon: join(__dirname, '..', 'assets', 'icon.png'),
    width: 1280,
    height: 820,
    minWidth: 620,
    minHeight: 460,
    backgroundColor: '#131519',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  player = window;
  const origin = new URL(page).origin;
  function keepOnServer(event, url) {
    if (URL.canParse(url) && new URL(url).origin === origin) return;
    event.preventDefault();
  }
  window.webContents.on('will-navigate', keepOnServer);
  window.webContents.on('will-redirect', keepOnServer);
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.on('closed', () => { if (player === window) player = undefined; });

  void window.loadURL(page).catch(async () => {
    if (player !== window || window.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(window, {
      type: 'error',
      message: 'Could not open Jellyfin',
      detail: 'Check the server address and your connection.',
      buttons: ['Change Server', 'Close']
    });
    if (response === 0) openSetup();
    else window.close();
  });
}

async function latestRelease() {
  try {
    const response = await net.fetch(releaseApi, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Rion-Player' },
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function showNews(manual) {
  if (checkingNews) return;
  checkingNews = true;
  try {
    const release = chooseRelease(bundledRelease, await latestRelease(), manual ? undefined : settings.lastSeen);
    const window = connect || player;
    if (!release || !window || window.isDestroyed()) return;

    const detail = release.notes.trim().slice(0, 3600) || 'Read the release notes on GitHub.';
    const { response } = await dialog.showMessageBox(window, {
      type: 'info',
      title: 'What’s New',
      message: release.online
        ? 'Rion Player ' + release.version + ' is available'
        : 'What’s New in Rion Player ' + release.version,
      detail,
      buttons: ['Close', release.online ? 'Open Download Page' : 'View Release'],
      defaultId: 0,
      cancelId: 0
    });
    if (!manual) saveSettings({ lastSeen: release.version });
    if (response === 1) await shell.openExternal(repo + '/releases/tag/v' + release.version);
  } catch (error) {
    console.error('Could not show release notes:', error.message);
  } finally {
    checkingNews = false;
  }
}

function isSetupRequest(event) {
  return connect && event.senderFrame === connect.webContents.mainFrame
    && event.senderFrame.url === pathToFileURL(setupPath).href;
}

ipcMain.handle('setup:server', event => isSetupRequest(event) ? serverOrigin(settings.page) || '' : '');
ipcMain.handle('setup:connect', async (event, value) => {
  if (!isSetupRequest(event)) return 'Open the connection window again.';
  const server = serverOrigin(value);
  if (!server) return 'Enter a Jellyfin server address over HTTPS.';

  try {
    const response = await net.fetch(server + '/System/Info/Public', {
      signal: AbortSignal.timeout(8000),
      redirect: 'error'
    });
    if (!response.ok || !(await response.json()).Version) return 'The address did not respond as a Jellyfin server.';
    if (!isSetupRequest(event)) return 'Open the connection window again.';

    const page = server + '/web/index.html';
    saveSettings({ page });
    const window = connect;
    setImmediate(() => {
      showPlayer(page);
      if (!window.isDestroyed()) window.close();
    });
    return '';
  } catch {
    return 'Could not connect. Check the address and try again.';
  }
});

if (app.commandLine.hasSwitch('no-sandbox')) {
  const message = 'Rion Player requires the Chromium sandbox to open a Jellyfin server.';
  console.error(message);
  dialog.showErrorBox('Rion Player cannot start safely', message);
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = connect || player;
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    session.defaultSession.setPermissionCheckHandler((contents, permission) =>
      contents === player?.webContents && permission === 'fullscreen');
    session.defaultSession.setPermissionRequestHandler((contents, permission, respond) =>
      respond(contents === player?.webContents && permission === 'fullscreen'));
    settingsPath = join(app.getPath('userData'), 'settings.json');
    try {
      const loaded = JSON.parse(readFileSync(settingsPath, 'utf8'));
      if (loaded && typeof loaded === 'object') settings = loaded;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Could not read the app settings:', error.message);
    }

    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'Server', submenu: [{ label: 'Change Server…', click: openSetup }, { role: 'quit' }] },
      { role: 'viewMenu' },
      { label: 'Help', submenu: [{ label: 'What’s New', click: () => { void showNews(true); } }] }
    ]));

    const server = serverOrigin(settings.page);
    if (server) showPlayer(server + '/web/index.html');
    else openSetup();
    void showNews(false);
  });
  app.on('window-all-closed', () => app.quit());
}
