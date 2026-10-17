import { app, BrowserWindow, dialog, Menu, session } from 'electron';
import path, { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
import { isDev } from './util.js';
import { electronApp, optimizer } from '@electron-toolkit/utils';
import { registerIpcHandlers } from './ipc/register.js';
import { cancelCoverEdits } from '../services/cover-art.service.js';
import { closeDb } from '../services/db/connection.js';
import { guardWindowClose } from './ipc/lifecycle.ipc.js';
import { ASSET_SCHEME } from '../../src/shared/local-audio.js';
import { handleAssetProtocol, registerAssetScheme } from './asset-protocol.js';
import {
  DATA_FOLDER, LEGACY_DATA_FOLDER, migrateUserData, migrationFailureText, UserDataMigrationError,
} from '../services/user-data-migration.js';
import { setLocale, t } from '../../src/shared/i18n/index.js';
import { localeForSystem } from '../../src/shared/i18n/system-locale.js';

// A folder chosen in the command line is used as it is, and never receives the real data
const usesOwnFolder = !app.commandLine.hasSwitch('user-data-dir');
// Before the lock, which is kept in this folder. Set here, it is the same in development and in the installed app
if (usesOwnFolder) app.setPath('userData', path.join(app.getPath('appData'), DATA_FOLDER));

// Duas cópias abertas tocariam ao mesmo tempo e disputariam o banco
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();

/** Brings the data of the old folder, or explains why not and closes: an empty app would look like lost data. */
function bringLegacyData(): boolean {
  const legacyDir = path.join(app.getPath('appData'), LEGACY_DATA_FOLDER);
  const dataDir = app.getPath('userData');
  try {
    migrateUserData(legacyDir, dataDir);
    return true;
  } catch (error) {
    if (!(error instanceof UserDataMigrationError)) throw error;
    // Windows only tells its language once the app is ready
    void app.whenReady().then(() => {
      setLocale(localeForSystem(app.getLocale()));
      dialog.showErrorBox(t('system.migrationTitle'), migrationFailureText(error, legacyDir, dataDir));
      app.exit(1);
    });
    return false;
  }
}

// After the lock, so that two copies never migrate together, and before Chromium and SQLite open the folder
const canStart = isFirstInstance && (!usesOwnFolder || bringLegacyData());

// The Keeper reads a PDF over the app, or minimizes it. After about a minute hidden and
// silent, Chromium fires timers once a minute, at the lowest priority: the next step of a scene would come late.
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

registerAssetScheme();

// Mantemos a referência da janela principal globalmente
let mainWindow: BrowserWindow | null = null;

function configureSession(): void {
  // Only the microphone is used; every other permission request is refused
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const wantsCamera = 'mediaTypes' in details && details.mediaTypes?.includes('video');
    callback(permission === 'media' && !wantsCamera);
  });

  if (!isDev()) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ${ASSET_SCHEME}:; media-src 'self' blob: ${ASSET_SCHEME}:; img-src 'self' data: blob: ${ASSET_SCHEME}:`,
          ],
        },
      });
    });
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    autoHideMenuBar: true,
    // Stays hidden until the first paint, so the opening never plays unseen or after a white flash
    show: false,
    backgroundColor: '#04090a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const window = mainWindow;
  window.once('ready-to-show', () => window.show());
  // Without a page there is no first paint: show the window so the failure is visible
  window.webContents.once('did-fail-load', () => window.show());

  guardWindowClose(window);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // The interface is a single page: it never opens windows or navigates elsewhere
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => {
    if (event.url !== mainWindow?.webContents.getURL()) event.preventDefault();
  });

  // Carregamento da Interface
  if (isDev()) {
    mainWindow.loadURL(`http://localhost:${Number(process.env.TENEBRISONA_PORT ?? 6767)}`);
  } else {  
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist-react', 'index.html'));
  }
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

// Ciclo de Vida do App
if (canStart) app.whenReady().then(() => {
  // Define o ID do app no Windows (o mesmo appId do electron-builder.json)
  electronApp.setAppUserModelId('com.tenebrisona.app');
  // Until the settings are read, which the page asks for, and always when the database does not open
  setLocale(localeForSystem(app.getLocale()));

  // F12 para DevTools e Ctrl+R para recarregar a janela
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  // Registra todos os manipuladores (Handlers) IPC do Back-end
  registerIpcHandlers();
  handleAssetProtocol();

  // Alt would show the default menu, whose reload skips saving
  Menu.setApplicationMenu(null);
  configureSession();
  createWindow();

  // Recria a janela no macOS se o app estiver aberto mas sem janelas ativas
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// O editor aberto não foi salvo: a capa volta ao que era, antes de o banco fechar
app.on('will-quit', cancelCoverEdits);
// Junta o log de escrita ao arquivo do banco
app.on('will-quit', closeDb);

// Encerra o processo do Node.js quando todas as janelas forem fechadas (exceto no macOS)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});