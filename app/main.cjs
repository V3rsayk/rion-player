const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, screen, session, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { serverOrigin, chooseRelease, resolveWindowBounds, MIN_WINDOW } = require('./config.cjs');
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
let manualUpdateCheck = false;
let updateState = null;
let pendingUpdate = null;

function canAutoUpdate() {
  if (!app.isPackaged) return false;
  if (process.platform === 'linux' && !process.env.APPIMAGE) return false;
  return process.platform === 'win32' || process.platform === 'linux';
}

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

function pushUpdateState(state) {
  updateState = state;
  if (activeNews && activeNews.online) {
    activeNews.updateState = state;
  }
  if (newsWindow && !newsWindow.isDestroyed()) {
    newsWindow.webContents.send('news:state', state);
  }
}

function normalizeUpdaterNotes(raw) {
  if (typeof raw === 'string') {
    return raw.replace(/<[^>]+>/g, '').trim();
  }
  if (Array.isArray(raw)) {
    return raw.map(entry => (entry?.note ? String(entry.note).replace(/<[^>]+>/g, '').trim() : '')).filter(Boolean).join('\n');
  }
  return '';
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

  const displays = screen.getAllDisplays().map(display => display.workArea);
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  const bounds = resolveWindowBounds(settings.windowBounds, displays, primaryWorkArea);

  const windowOptions = {
    title: 'Rion Player',
    icon: iconPath,
    width: bounds.width,
    height: bounds.height,
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    autoHideMenuBar: true,
    backgroundColor: '#0f1116',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  };
  if (bounds.x !== undefined && bounds.y !== undefined) {
    windowOptions.x = bounds.x;
    windowOptions.y = bounds.y;
  }

  const window = new BrowserWindow(windowOptions);
  if (bounds.maximized) window.maximize();
  player = window;
  themeCssKey = undefined;

  let saveBoundsTimer;
  function persistWindowBounds() {
    if (window.isDestroyed()) return;
    const normal = window.getNormalBounds();
    saveSettings({
      windowBounds: {
        x: normal.x,
        y: normal.y,
        width: normal.width,
        height: normal.height,
        maximized: window.isMaximized()
      }
    });
  }
  function schedulePersistBounds() {
    clearTimeout(saveBoundsTimer);
    saveBoundsTimer = setTimeout(persistWindowBounds, 250);
  }
  window.on('move', schedulePersistBounds);
  window.on('resize', schedulePersistBounds);
  window.on('maximize', schedulePersistBounds);
  window.on('unmaximize', schedulePersistBounds);
  window.on('close', () => {
    clearTimeout(saveBoundsTimer);
    persistWindowBounds();
  });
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
      { label: 'Check for Updates…', click: () => { void checkForUpdates(true); } },
      { label: 'What’s New', click: () => { void showNews(true); } }
    );
    Menu.buildFromTemplate(items).popup({ window });
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.on('closed', () => {
    clearTimeout(saveBoundsTimer);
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
    blocks: parseReleaseNotes(release.notes),
    updateState: release.online ? updateState : null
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
    if (activeNews && !activeNews.manual && !activeNews.online) {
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
    if (pendingUpdate && (manual || settings.lastSeen !== pendingUpdate.version)) {
      openNewsWindow(pendingUpdate, manual);
      return;
    }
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

function configureAutoUpdater() {
  if (!canAutoUpdate()) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;

  autoUpdater.on('update-available', async info => {
    manualUpdateCheck = false;
    const github = await latestRelease();
    const notes = (github?.tag_name === 'v' + info.version && typeof github.body === 'string' && github.body.trim())
      ? github.body
      : normalizeUpdaterNotes(info.releaseNotes);
    pendingUpdate = { version: info.version, notes, online: true };
    pushUpdateState({ status: 'downloading', percent: 0 });
    openNewsWindow(pendingUpdate, true);
  });

  autoUpdater.on('download-progress', progress => {
    pushUpdateState({ status: 'downloading', percent: progress.percent || 0 });
  });

  autoUpdater.on('update-downloaded', info => {
    if (!pendingUpdate) {
      pendingUpdate = { version: info.version, notes: normalizeUpdaterNotes(info.releaseNotes), online: true };
    }
    pushUpdateState({ status: 'ready', percent: 100 });
    if (!newsWindow || newsWindow.isDestroyed()) {
      openNewsWindow(pendingUpdate, true);
    }
  });

  autoUpdater.on('update-not-available', () => {
    if (!manualUpdateCheck) return;
    manualUpdateCheck = false;
    const window = connect || player;
    if (!window || window.isDestroyed()) return;
    void dialog.showMessageBox(window, {
      type: 'info',
      title: 'Rion Player',
      message: 'Rion Player ' + app.getVersion() + ' is up to date'
    });
  });

  autoUpdater.on('error', () => {
    const wasManual = manualUpdateCheck;
    manualUpdateCheck = false;
    if (pendingUpdate) {
      pushUpdateState({ status: 'error' });
    } else if (wasManual) {
      const window = connect || player;
      if (window && !window.isDestroyed()) {
        void dialog.showMessageBox(window, {
          type: 'info',
          title: 'Update check',
          message: 'Could not check for updates right now',
          detail: 'Check your connection or view releases on GitHub.'
        });
      }
    }
  });
}

async function checkForUpdates(manual) {
  if (!canAutoUpdate()) {
    if (manual) await showNews(true);
    return;
  }
  if (updateState?.status === 'ready' && pendingUpdate) {
    openNewsWindow(pendingUpdate, true);
    return;
  }
  manualUpdateCheck = Boolean(manual);
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    manualUpdateCheck = false;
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
        { label: 'Check for Updates…', click: () => { void checkForUpdates(true); } },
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
  blocks: activeNews.blocks,
  updateState: activeNews.updateState || null
} : null);

ipcMain.handle('news:action', async (event, kind) => {
  if (!isNewsRequest(event) || !activeNews) return;
  const { version } = activeNews;
  if (kind === 'install' && updateState?.status === 'ready') {
    autoUpdater.quitAndInstall(false, true);
    return;
  }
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

    configureAutoUpdater();
    refreshMenu();

    const server = serverOrigin(settings.page);
    if (server) showPlayer(server + '/web/index.html');
    else openSetup();

    void showNews(false);
    void checkForUpdates(false);
  });
  app.on('window-all-closed', () => app.quit());
}
