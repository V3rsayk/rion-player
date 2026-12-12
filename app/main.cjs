const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, screen, session, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { serverOrigin, chooseRelease, resolveWindowBounds, MIN_WINDOW } = require('./config.cjs');
const { parseReleaseNotes } = require('./notes.cjs');

const repo = 'https://github.com/V3rsayk/rion-player';
const iconPath = join(__dirname, '..', 'assets', 'icon.png');
const setupPath = join(__dirname, 'connect.html');
const newsPath = join(__dirname, 'whats-new.html');
const updaterPath = join(__dirname, 'updater.html');
const installSplashScriptPath = join(__dirname, 'install-splash.ps1');
const splashDir = join(tmpdir(), 'rion-player-install-splash');
const splashReadyFile = join(splashDir, 'ready');
const splashStateFile = join(splashDir, 'state');
const splashDoneFile = join(splashDir, 'done');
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
let updaterWindow;
let activeNews;
let themeCssKey;
let checkingNews = false;
let manualUpdateCheck = false;
let updaterState = null;
let isUpdating = false;
let isInstallingUpdate = false;
let pendingReloadWindow = null;
const launchedAfterUpdate = process.argv.includes('--updated');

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

function pushUpdaterState(state) {
  updaterState = state;
  if (updaterWindow && !updaterWindow.isDestroyed()) {
    updaterWindow.webContents.send('updater:state', state);
  }
}

function hasActiveNativeSplash() {
  if (process.platform !== 'win32') return false;
  try {
    if (!existsSync(splashReadyFile) || existsSync(splashDoneFile)) return false;
    return (Date.now() - statSync(splashReadyFile).mtimeMs) < 120000;
  } catch {
    return false;
  }
}

function signalNativeSplash(mode) {
  if (process.platform !== 'win32') return;
  try {
    if (mode === 'opening' && hasActiveNativeSplash()) {
      writeFileSync(splashStateFile, 'opening', 'utf8');
    } else if (mode === 'done') {
      if (existsSync(splashDir)) writeFileSync(splashDoneFile, '1', 'utf8');
      rmSync(splashReadyFile, { force: true });
    }
  } catch {
    // Ignore transient temp cleanup issues.
  }
}

async function launchNativeInstallSplash(currentVersion, nextVersion) {
  if (process.platform !== 'win32') return false;
  try {
    mkdirSync(splashDir, { recursive: true });
    rmSync(splashReadyFile, { force: true });
    rmSync(splashStateFile, { force: true });
    rmSync(splashDoneFile, { force: true });

    const tempScript = join(splashDir, 'splash.ps1');
    const tempIcon = join(splashDir, 'icon.png');
    writeFileSync(tempScript, readFileSync(installSplashScriptPath));
    writeFileSync(tempIcon, readFileSync(iconPath));

    const child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden',
      '-ExecutionPolicy', 'Bypass', '-STA',
      '-File', tempScript,
      '-StateDir', splashDir,
      '-CurrentVersion', currentVersion || '',
      '-NextVersion', nextVersion || '',
      '-IconPath', tempIcon
    ], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();

    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      if (existsSync(splashReadyFile)) return true;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    return existsSync(splashReadyFile);
  } catch {
    return false;
  }
}

function openUpdaterWindow() {
  if (updaterWindow && !updaterWindow.isDestroyed()) {
    updaterWindow.focus();
    return;
  }

  updaterWindow = new BrowserWindow({
    title: 'Updating Rion Player',
    icon: iconPath,
    width: 400,
    height: 292,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    center: true,
    backgroundColor: '#0f1116',
    webPreferences: {
      preload: join(__dirname, 'preload-updater.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  updaterWindow.webContents.on('will-navigate', event => event.preventDefault());
  updaterWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  updaterWindow.on('closed', () => {
    updaterWindow = undefined;
    if (!isInstallingUpdate && player && !player.isDestroyed() && !player.isVisible()) {
      player.show();
      player.focus();
    }
  });
  void updaterWindow.loadFile(updaterPath);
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

  if (!isUpdating) {
    if (hasActiveNativeSplash()) {
      signalNativeSplash('opening');
    } else {
      pushUpdaterState({
        status: 'starting',
        currentVersion: app.getVersion(),
        updated: launchedAfterUpdate
      });
      openUpdaterWindow();
    }
  }

  const windowOptions = {
    title: 'Rion Player',
    icon: iconPath,
    width: bounds.width,
    height: bounds.height,
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    show: false,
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
  player = window;
  themeCssKey = undefined;
  let revealed = false;

  let saveBoundsTimer;
  function persistWindowBounds() {
    if (window.isDestroyed() || !revealed) return;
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
  function revealPlayer() {
    if (revealed || player !== window || window.isDestroyed() || isUpdating) return;
    revealed = true;
    clearTimeout(revealTimer);
    if (bounds.maximized) window.maximize();
    else window.show();
    window.focus();
    signalNativeSplash('done');
    if (updaterWindow && !updaterWindow.isDestroyed() && updaterState?.status === 'starting') {
      updaterWindow.close();
    }
    void showNews(false);
  }
  const revealTimer = setTimeout(revealPlayer, 6000);

  window.on('move', schedulePersistBounds);
  window.on('resize', schedulePersistBounds);
  window.on('maximize', schedulePersistBounds);
  window.on('unmaximize', schedulePersistBounds);
  window.on('close', () => {
    clearTimeout(saveBoundsTimer);
    clearTimeout(revealTimer);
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
  window.webContents.once('did-finish-load', async () => {
    if (player !== window || window.isDestroyed()) return;
    await syncPlayerTheme(window);
    revealPlayer();
  });
  window.webContents.on('context-menu', (_event, params) => {
    const items = [];
    if (params.isEditable) {
      items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' });
    } else if (params.selectionText) {
      items.push({ role: 'copy' }, { type: 'separator' });
    }
    items.push(
      { label: 'Reload & Check for Updates', click: () => { void reloadOrUpdate(window); } },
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
    clearTimeout(revealTimer);
    if (player === window) {
      player = undefined;
      themeCssKey = undefined;
    }
  });

  void window.loadURL(page).catch(async () => {
    if (player !== window || window.isDestroyed()) return;
    revealPlayer();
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

function openNewsWindow(release, manual) {
  if (newsWindow && !newsWindow.isDestroyed()) {
    newsWindow.focus();
    return;
  }

  const parent = connect || player;
  if (!parent || parent.isDestroyed() || !parent.isVisible()) return;

  activeNews = {
    version: release.version,
    online: false,
    manual: Boolean(manual),
    blocks: parseReleaseNotes(release.notes),
    updateState: null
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
  if (checkingNews || isUpdating) return;
  checkingNews = true;
  try {
    const release = manual
      ? { ...bundledRelease, online: false }
      : chooseRelease(bundledRelease, null, settings.lastSeen);
    const window = connect || player;
    if (!release || !window || window.isDestroyed() || !window.isVisible()) return;
    openNewsWindow(release, manual);
  } catch (error) {
    console.error('Could not show release notes:', error.message);
  } finally {
    checkingNews = false;
  }
}

function flushPendingReload() {
  const window = pendingReloadWindow;
  pendingReloadWindow = null;
  if (window && !window.isDestroyed()) window.webContents.reloadIgnoringCache();
}

function configureAutoUpdater() {
  if (!canAutoUpdate()) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;

  autoUpdater.on('update-available', info => {
    manualUpdateCheck = false;
    pendingReloadWindow = null;
    isUpdating = true;
    isInstallingUpdate = false;
    if (newsWindow && !newsWindow.isDestroyed()) newsWindow.close();
    if (player && !player.isDestroyed() && player.isVisible()) {
      const normal = player.getNormalBounds();
      saveSettings({
        windowBounds: {
          x: normal.x,
          y: normal.y,
          width: normal.width,
          height: normal.height,
          maximized: player.isMaximized()
        }
      });
      player.hide();
    }
    pushUpdaterState({
      status: 'downloading',
      currentVersion: app.getVersion(),
      nextVersion: info.version,
      percent: 0,
      transferred: 0,
      total: 0
    });
    openUpdaterWindow();
  });

  autoUpdater.on('download-progress', progress => {
    pushUpdaterState({
      ...(updaterState || { currentVersion: app.getVersion() }),
      status: 'downloading',
      percent: progress.percent || 0,
      transferred: progress.transferred || 0,
      total: progress.total || 0
    });
  });

  autoUpdater.on('update-downloaded', async info => {
    const nextVersion = info.version || updaterState?.nextVersion || '';
    pushUpdaterState({
      ...(updaterState || { currentVersion: app.getVersion() }),
      nextVersion,
      status: 'installing',
      percent: 100
    });
    openUpdaterWindow();
    const splashShown = await launchNativeInstallSplash(app.getVersion(), nextVersion);
    isInstallingUpdate = true;
    // Release Chromium renderer/GPU locks before NSIS swaps the app files.
    if (newsWindow && !newsWindow.isDestroyed()) newsWindow.destroy();
    if (connect && !connect.isDestroyed()) connect.destroy();
    if (player && !player.isDestroyed()) player.destroy();
    if (updaterWindow && !updaterWindow.isDestroyed()) updaterWindow.destroy();
    // Stay completely silent when our native obsidian splash is already on screen.
    const silent = process.platform !== 'win32' || splashShown;
    autoUpdater.quitAndInstall(silent, true);
  });

  autoUpdater.on('update-not-available', () => {
    flushPendingReload();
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
    isUpdating = false;
    isInstallingUpdate = false;
    updaterState = null;
    if (updaterWindow && !updaterWindow.isDestroyed()) updaterWindow.close();
    if (player && !player.isDestroyed() && !player.isVisible()) {
      player.show();
      player.focus();
    }
    flushPendingReload();
    if (wasManual) {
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

async function reloadOrUpdate(window = player) {
  if (!window || window.isDestroyed()) return;
  if (!canAutoUpdate()) {
    window.webContents.reloadIgnoringCache();
    return;
  }
  if (isUpdating) {
    if (updaterWindow && !updaterWindow.isDestroyed()) updaterWindow.focus();
    return;
  }
  pendingReloadWindow = window;
  manualUpdateCheck = false;
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    flushPendingReload();
  }
}

async function checkForUpdates(manual) {
  if (!canAutoUpdate()) {
    if (manual) await showNews(true);
    return;
  }
  if (isUpdating) {
    if (updaterWindow && !updaterWindow.isDestroyed()) updaterWindow.focus();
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

function isUpdaterRequest(event) {
  return updaterWindow && event.senderFrame === updaterWindow.webContents.mainFrame
    && event.senderFrame.url === pathToFileURL(updaterPath).href;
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
        { label: 'Reload & Check for Updates', accelerator: 'CmdOrCtrl+R', click: () => { void reloadOrUpdate(); } },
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

ipcMain.handle('updater:data', event => isUpdaterRequest(event) ? updaterState : null);

ipcMain.handle('news:data', event => isNewsRequest(event) && activeNews ? {
  version: activeNews.version,
  online: activeNews.online,
  blocks: activeNews.blocks,
  updateState: activeNews.updateState || null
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
    const window = updaterWindow || newsWindow || connect || player;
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
    else {
      signalNativeSplash('done');
      openSetup();
      void showNews(false);
    }

    void checkForUpdates(false);
  });
  app.on('window-all-closed', () => app.quit());
}
