const { app, BrowserWindow, Menu, dialog, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let fileToOpenOnStartup = null;

// Parse file argument if opened via Windows "Open with..." or double click
if (process.argv.length >= 2) {
  const possibleFile = process.argv[1];
  if (possibleFile && !possibleFile.startsWith('--') && fs.existsSync(possibleFile)) {
    const ext = path.extname(possibleFile).toLowerCase();
    if (['.pdf', '.docx', '.xlsx', '.pptx', '.txt', '.html', '.htm', '.csv'].includes(ext)) {
      fileToOpenOnStartup = possibleFile;
    }
  }
}

function createWindow() {
  const iconPath = process.platform === 'win32'
    ? path.join(__dirname, 'assets', 'docly_icon.ico')
    : path.join(__dirname, 'assets', 'docly_icon.png');

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Docly — Desktop Editors',
    icon: fs.existsSync(iconPath) ? iconPath : path.join(__dirname, 'assets', 'docly_icon.png'),
    backgroundColor: '#222429',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.webContents.on('did-finish-load', () => {
    if (fileToOpenOnStartup) {
      loadFileIntoWindow(mainWindow, fileToOpenOnStartup);
      fileToOpenOnStartup = null;
    }
  });

  buildAppMenu();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function loadFileIntoWindow(win, filePath) {
  try {
    const data = fs.readFileSync(filePath);
    const fileName = path.basename(filePath);
    win.webContents.send('app:open-file', {
      filePath,
      fileName,
      bytes: Array.from(new Uint8Array(data))
    });
  } catch (err) {
    console.error('Failed to read file:', err);
  }
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Document (DOCX)',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('app:trigger-action', 'new-doc')
        },
        {
          label: 'New Spreadsheet (XLSX)',
          accelerator: 'CmdOrCtrl+Shift+N',
          click: () => mainWindow.webContents.send('app:trigger-action', 'new-sheet')
        },
        {
          label: 'New PDF Editor',
          click: () => mainWindow.webContents.send('app:trigger-action', 'new-pdf')
        },
        { type: 'separator' },
        {
          label: 'Open Document...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const res = await dialog.showOpenDialog(mainWindow, {
              title: 'Open Document in Docly',
              properties: ['openFile'],
              filters: [
                { name: 'All Supported Documents', extensions: ['docx', 'xlsx', 'pptx', 'pdf', 'txt', 'html', 'csv'] },
                { name: 'Word Documents (*.docx)', extensions: ['docx'] },
                { name: 'Excel Spreadsheets (*.xlsx)', extensions: ['xlsx'] },
                { name: 'PDF Documents (*.pdf)', extensions: ['pdf'] },
                { name: 'All Files (*.*)', extensions: ['*'] }
              ]
            });
            if (!res.canceled && res.filePaths.length > 0) {
              loadFileIntoWindow(mainWindow, res.filePaths[0]);
            }
          }
        },
        {
          label: 'Save / Export Document',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow.webContents.send('app:trigger-action', 'save-doc')
        },
        { type: 'separator' },
        {
          label: 'Preferences...',
          accelerator: 'CmdOrCtrl+,',
          click: () => mainWindow.webContents.send('app:trigger-action', 'open-settings')
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: 'Exit Docly' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => mainWindow.webContents.send('app:trigger-action', 'undo')
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Y',
          click: () => mainWindow.webContents.send('app:trigger-action', 'redo')
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+=',
          click: () => mainWindow.webContents.send('app:trigger-action', 'zoom-in')
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          click: () => mainWindow.webContents.send('app:trigger-action', 'zoom-out')
        },
        {
          label: 'Actual Size (100%)',
          accelerator: 'CmdOrCtrl+0',
          click: () => mainWindow.webContents.send('app:trigger-action', 'zoom-reset')
        },
        { type: 'separator' },
        {
          label: 'Toggle Navigation Drawer',
          accelerator: 'CmdOrCtrl+T',
          click: () => mainWindow.webContents.send('app:trigger-action', 'toggle-thumbs')
        },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Docly AI',
      submenu: [
        {
          label: 'Open Docly AI Assistant',
          accelerator: 'CmdOrCtrl+Space',
          click: () => mainWindow.webContents.send('app:trigger-action', 'toggle-ai')
        },
        {
          label: 'Summarize Document',
          click: () => mainWindow.webContents.send('app:trigger-action', 'ai-summarize')
        },
        {
          label: 'Generate Exam Questions',
          click: () => mainWindow.webContents.send('app:trigger-action', 'ai-exam-questions')
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About Docly Desktop Editors',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Docly',
              message: 'Docly Desktop Editors v1.0.0',
              detail: 'Complete Office Suite for Documents (DOCX), Spreadsheets (XLSX), and In-Place PDF Editing.\nEngineered faithfully from the architecture of ONLYOFFICE DesktopEditors.'
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers
ipcMain.handle('dialog:open-document', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Document in Docly',
    properties: ['openFile'],
    filters: [
      { name: 'All Supported Documents', extensions: ['docx', 'xlsx', 'pptx', 'pdf', 'txt', 'html', 'csv'] },
      { name: 'Word Documents (*.docx)', extensions: ['docx'] },
      { name: 'Excel Spreadsheets (*.xlsx)', extensions: ['xlsx'] },
      { name: 'PDF Documents (*.pdf)', extensions: ['pdf'] },
      { name: 'All Files (*.*)', extensions: ['*'] }
    ]
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const bytes = fs.readFileSync(filePath);
  return {
    filePath,
    fileName: path.basename(filePath),
    bytes: Array.from(new Uint8Array(bytes))
  };
});

ipcMain.handle('dialog:open-pdf', async () => {
  return await ipcMain.handlers.get('dialog:open-document')();
});

ipcMain.handle('dialog:save-document', async (event, defaultName) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Document As',
    defaultPath: defaultName || 'Docly_Document.docx',
    filters: [
      { name: 'Word Document (*.docx)', extensions: ['docx'] },
      { name: 'Excel Spreadsheet (*.xlsx)', extensions: ['xlsx'] },
      { name: 'PDF Document (*.pdf)', extensions: ['pdf'] },
      { name: 'Web Page (*.html)', extensions: ['html'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] }
    ]
  });
  return res.canceled ? null : res.filePath;
});

ipcMain.handle('dialog:save-pdf', async (event, defaultName) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Edited PDF',
    defaultPath: defaultName || 'Edited_Document.pdf',
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
  });
  return res.canceled ? null : res.filePath;
});

ipcMain.handle('file:save-bytes', async (event, { filePath, bytes }) => {
  try {
    fs.writeFileSync(filePath, Buffer.from(bytes));
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('file:read-bytes', async (event, filePath) => {
  try {
    const data = fs.readFileSync(filePath);
    return { success: true, bytes: Array.from(new Uint8Array(data)) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ── STUDY DATA ATOMIC PERSISTENCE (Electron userData JSON Store) ──
const getStudyStorePaths = () => {
  const userDataDir = app.getPath('userData');
  return {
    storePath: path.join(userDataDir, 'docly_study_store.json'),
    backupPath: path.join(userDataDir, 'docly_study_store.bak'),
    tempPath: path.join(userDataDir, 'docly_study_store.tmp'),
    userDataDir
  };
};

ipcMain.handle('store:get-study-data', async () => {
  const { storePath, backupPath } = getStudyStorePaths();
  try {
    if (fs.existsSync(storePath)) {
      const raw = fs.readFileSync(storePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('Primary study store unreadable, attempting backup recovery:', err);
    try {
      if (fs.existsSync(backupPath)) {
        const raw = fs.readFileSync(backupPath, 'utf-8');
        return JSON.parse(raw);
      }
    } catch (bakErr) {
      console.warn('Backup study store also unreadable:', bakErr);
    }
  }
  return null;
});

ipcMain.handle('store:save-study-data', async (event, data) => {
  const { storePath, backupPath, tempPath } = getStudyStorePaths();
  try {
    const content = JSON.stringify(data, null, 2);
    // 1. Write to temp file
    fs.writeFileSync(tempPath, content, 'utf-8');
    // 2. Atomic rename to target store
    fs.renameSync(tempPath, storePath);
    // 3. Create backup copy
    fs.copyFileSync(storePath, backupPath);
    return { success: true };
  } catch (err) {
    console.error('Failed saving study data atomically:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('system:notify', async (event, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      new Notification({
        title: title || 'Docly Notification',
        body: body || '',
        silent: false
      }).show();
      return { success: true };
    }
  } catch (err) {
    console.warn('Notification error:', err);
  }
  return { success: false };
});

ipcMain.handle('system:get-userdata-path', async () => {
  return app.getPath('userData');
});

// ── EMBEDDING CACHE PER DOCUMENT FINGERPRINT ──
ipcMain.handle('store:get-embeddings', async (event, fingerprint) => {
  try {
    const embeddingsDir = path.join(app.getPath('userData'), 'embeddings');
    const filePath = path.join(embeddingsDir, `${fingerprint}.json`);
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (err) {
    console.warn('Failed reading embeddings cache:', err);
  }
  return null;
});

ipcMain.handle('store:save-embeddings', async (event, { fingerprint, data }) => {
  try {
    const embeddingsDir = path.join(app.getPath('userData'), 'embeddings');
    if (!fs.existsSync(embeddingsDir)) {
      fs.mkdirSync(embeddingsDir, { recursive: true });
    }
    const filePath = path.join(embeddingsDir, `${fingerprint}.json`);
    fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8');
    return { success: true };
  } catch (err) {
    console.warn('Failed saving embeddings cache:', err);
    return { success: false, error: err.message };
  }
});

// ── OLLAMA LOCAL SERVICE AUTO-START ──
ipcMain.handle('ollama:start-service', async () => {
  const { spawn } = require('child_process');
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'),
    'C:\\Users\\gamin\\AppData\\Local\\Programs\\Ollama\\ollama.exe',
    'ollama.exe',
    'ollama'
  ];

  for (const bin of candidates) {
    try {
      if (fs.existsSync(bin)) {
        const proc = spawn(bin, ['serve'], { detached: true, stdio: 'ignore' });
        proc.unref();
        return { success: true, path: bin };
      }
    } catch {}
  }
  return { success: false, error: 'Ollama binary not found on local disk.' };
});

// App lifecycle
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
