const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, session, shell } = require('electron');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { serverOrigin, chooseRelease } = require('./config.cjs');
const { parseReleaseNotes } = require('./notes.cjs');

const repo = 'https://github.com/V3rsayk/rion-player';
const releaseApi = 'https://api.github.com/repos/V3rsayk/rion-player/releases/latest';
const iconPath = join(__dirname, '..', 'assets', 'icon.png');
const setupPath = join(__dirname, 'connect.html');
const newsPath = join(__dirname, 'whats-new.html');
const themeCss = readFileSync(join(__dirname, 'theme.css'), 'utf8');
const bundledRelease = {
  version: app.getVersion(),
  notes: readFileSync(join(__dirname, 'release-notes.txt'), 'utf8').trim()
};

let settings = {};
let settingsPath;
let player;
let connect;
let newsWindow;
let activeNews;
let themeCssKey;
let checkingNews = false;

function themeEnabled() {
  return settings.theme !== false;
}

function saveSettings(changes) {
  const next = { ...settings, ...changes };
  const temp = settingsPath + '.tmp';
  writeFileSync(temp, JSON.stringify(next), { mode: 0o600 });
  renameSync(temp, settingsPath);
  settings = next;
}

async function syncPlayerTheme(window = player) {
  if (!window || window.isDestroyed()) return;
  try {
    if (themeEnabled()) {
      if (themeCssKey) {
        await window.webContents.removeInsertedCSS(themeCssKey).catch(() => {});
      }
      themeCssKey = await window.webContents.insertCSS(themeCss);
    } else if (themeCssKey) {
      await window.webContents.removeInsertedCSS(themeCssKey).catch(() => {});
      themeCssKey = undefined;
    }
  } catch {
    themeCssKey = undefined;
  }
}

function toggleTheme() {
  saveSettings({ theme: !themeEnabled() });
  refreshMenu();
  void syncPlayerTheme();
}

function openSetup() {
  if (connect) {
    connect.focus();
    return;
  }

  connect = new BrowserWindow({
    title: 'Rion Player',
    icon: iconPath,
    width: 520,
    height: 480,
    minWidth: 440,
    minHeight: 440,
    autoHideMenuBar: true,
    backgroundColor: '#0f1116',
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
    icon: iconPath,
    width: 1280,
    height: 820,
    minWidth: 620,
    minHeight: 460,
    autoHideMenuBar: true,
    backgroundColor: '#0f1116',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  player = window;
  themeCssKey = undefined;
  const origin = new URL(page).origin;
  function keepOnServer(event, url) {
    if (URL.canParse(url) && new URL(url).origin === origin) return;
    event.preventDefault();
  }
  window.webContents.on('will-navigate', keepOnServer);
  window.webContents.on('will-redirect', keepOnServer);
  window.webContents.on('dom-ready', () => {
    if (player === window) void syncPlayerTheme(window);
  });
  window.webContents.on('context-menu', (_event, params) => {
    const items = [];
    if (params.isEditable) {
      items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' });
    } else if (params.selectionText) {
      items.push({ role: 'copy' }, { type: 'separator' });
    }
    items.push(
      { label: 'Reload', click: () => window.webContents.reload() },
      { label: 'Rion Cinema Theme', type: 'checkbox', checked: themeEnabled(), click: toggleTheme },
      { type: 'separator' },
      { label: 'Change Server…', click: openSetup },
      { label: 'What’s New', click: () => { void showNews(true); } }
    );
    Menu.buildFromTemplate(items).popup({ window });
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.on('closed', () => {
    if (player === window) {
      player = undefined;
      themeCssKey = undefined;
    }
  });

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

function openNewsWindow(release, manual) {
  if (newsWindow && !newsWindow.isDestroyed()) {
    newsWindow.focus();
    return;
  }

  const parent = connect || player;
  if (!parent || parent.isDestroyed()) return;

  activeNews = {
    version: release.version,
    online: Boolean(release.online),
    manual: Boolean(manual),
    blocks: parseReleaseNotes(release.notes)
  };

  newsWindow = new BrowserWindow({
    title: 'What’s New',
    icon: iconPath,
    width: 540,
    height: 620,
    minWidth: 440,
    minHeight: 420,
    autoHideMenuBar: true,
    resizable: true,
    backgroundColor: '#0f1116',
    parent,
    modal: true,
    webPreferences: {
      preload: join(__dirname, 'preload-news.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  newsWindow.webContents.on('will-navigate', event => event.preventDefault());
  newsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  newsWindow.on('closed', () => {
    if (activeNews && !activeNews.manual) {
      saveSettings({ lastSeen: activeNews.version });
    }
    activeNews = undefined;
    newsWindow = undefined;
  });
  void newsWindow.loadFile(newsPath);
}

async function showNews(manual) {
  if (checkingNews) return;
  checkingNews = true;
  try {
    const release = chooseRelease(bundledRelease, await latestRelease(), manual ? undefined : settings.lastSeen);
    const window = connect || player;
    if (!release || !window || window.isDestroyed()) return;
    openNewsWindow(release, manual);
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

function isNewsRequest(event) {
  return newsWindow && event.senderFrame === newsWindow.webContents.mainFrame
    && event.senderFrame.url === pathToFileURL(newsPath).href;
}

function refreshMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Server',
      submenu: [
        { label: 'Change Server…', accelerator: 'CmdOrCtrl+Shift+S', click: openSetup },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Rion Cinema Theme', type: 'checkbox', checked: themeEnabled(), click: toggleTheme },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'What’s New', accelerator: 'F1', click: () => { void showNews(true); } }
      ]
    }
  ]));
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

ipcMain.handle('news:data', event => isNewsRequest(event) && activeNews ? {
  version: activeNews.version,
  online: activeNews.online,
  blocks: activeNews.blocks
} : null);

ipcMain.handle('news:action', async (event, kind) => {
  if (!isNewsRequest(event) || !activeNews) return;
  const { version } = activeNews;
  if (kind === 'open') {
    await shell.openExternal(repo + '/releases/tag/v' + version);
  }
  if (newsWindow && !newsWindow.isDestroyed()) newsWindow.close();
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
    const window = newsWindow || connect || player;
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    nativeTheme.themeSource = 'dark';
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

    refreshMenu();

    const server = serverOrigin(settings.page);
    if (server) showPlayer(server + '/web/index.html');
    else openSetup();
    void showNews(false);
  });
  app.on('window-all-closed', () => app.quit());
}
