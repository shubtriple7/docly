const { app, BrowserWindow, Menu, dialog, ipcMain, Notification, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const { createHash, randomUUID } = require('node:crypto');

protocol.registerSchemesAsPrivileged([{
  scheme: 'docly-ollama',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
}]);

let mainWindow = null;
let fileToOpenOnStartup = null;

const MAX_DOCUMENT_BYTES = 128 * 1024 * 1024;
const { pathToFileURL, fileURLToPath } = require('node:url');
const documentUrl = pathToFileURL(path.join(__dirname, 'index.html')).href;
const runtimeRoot = fs.realpathSync(__dirname);
const runtimeFiles = new Set(['index.html', 'styles.css', 'sample-pdf.js', 'exporter.js']);
const storeBuild = app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'docly-store-runtime.json'));

function isRuntimeFile(url) {
  if (url.hostname) return false;
  try {
    const filename = fs.realpathSync(fileURLToPath(url));
    const relative = path.relative(runtimeRoot, filename).split(path.sep).join('/');
    return runtimeFiles.has(relative) ||
      /^(?:src|vendor|assets)\//.test(relative) ||
      /^node_modules\/(?:pdfjs-dist|tesseract\.js)\//.test(relative);
  } catch {
    return false;
  }
}
const saveGrants = new Map();
let readGrants;

function requireDocumentFrame(event) {
  const sender = mainWindow?.webContents;
  if (!sender || event.sender !== sender || event.senderFrame !== sender.mainFrame ||
      event.senderFrame.url !== documentUrl) {
    throw new Error('Unauthorized document request');
  }
}

function getReadGrants() {
  if (!readGrants) {
    try {
      const stored = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'document-grants.json'), 'utf8'));
      readGrants = new Set(Array.isArray(stored) ? stored.filter((name) => typeof name === 'string' && path.isAbsolute(name)) : []);
    } catch {
      readGrants = new Set();
    }
  }
  return readGrants;
}

function atomicWrite(filename, content) {
  const temp = path.join(path.dirname(filename), '.docly-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temp, content, { flag: 'wx', flush: true });
    fs.renameSync(temp, filename);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function authorizeRead(filePath) {
  const grants = getReadGrants();
  grants.delete(filePath);
  grants.add(filePath);
  if (grants.size > 500) grants.delete(grants.values().next().value);
  const journal = path.join(app.getPath('userData'), 'document-grants.json');
  try {
    atomicWrite(journal, JSON.stringify([...grants]));
  } catch (error) {
    console.warn('Could not persist document access:', error.message);
  }
}

function readDocument(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_DOCUMENT_BYTES) throw new Error('Unsupported document size or type');
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) break;
      offset += count;
    }
    return new Uint8Array(bytes.subarray(0, offset));
  } finally {
    fs.closeSync(fd);
  }
}

function openedDocument(selectedPath) {
  const filePath = fs.realpathSync(selectedPath);
  const bytes = readDocument(filePath);
  authorizeRead(filePath);
  return { filePath, fileName: path.basename(selectedPath), bytes };
}

function authorizeSave(event, selection) {
  requireDocumentFrame(event);
  if (selection.canceled || !selection.filePath) return null;
  const filePath = path.join(fs.realpathSync(path.dirname(selection.filePath)), path.basename(selection.filePath));
  for (const [name, expiry] of saveGrants) {
    if (expiry < Date.now()) saveGrants.delete(name);
  }
  saveGrants.set(filePath, Date.now() + 5 * 60 * 1000);
  return filePath;
}

function defaultSaveName(name, fallback) {
  return typeof name === 'string' && name.length <= 255 ? path.basename(name) || fallback : fallback;
}

// Parse file argument if opened via Windows "Open with..." or double click
if (process.argv.length >= 2) {
  const possibleFile = process.argv[1];
  if (possibleFile && !possibleFile.startsWith('--') && fs.existsSync(possibleFile)) {
    const ext = path.extname(possibleFile).toLowerCase();
    if (['.pdf', '.txt', '.html', '.htm'].includes(ext)) {
      fileToOpenOnStartup = possibleFile;
    }
  }
}

async function proxyOllama(request) {
  const url = new URL(request.url);
  const port = Number(url.searchParams.get('port') || 11434);
  const method = {
    '/api/tags': 'GET', '/api/chat': 'POST', '/api/generate': 'POST',
    '/api/embeddings': 'POST', '/api/pull': 'POST'
  }[url.pathname];
  const headers = {
    'Access-Control-Allow-Origin': 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type'
  };
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !Number.isInteger(port) ||
      port < 1 || port > 65535 || !method || (request.method !== method && request.method !== 'OPTIONS')) {
    return new Response(null, { status: 400, headers });
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    const upstream = await fetch('http://127.0.0.1:' + port + url.pathname, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1' } :
        { Origin: 'http://127.0.0.1' },
      body: request.body || undefined,
      duplex: 'half',
      signal: request.signal,
      redirect: 'error'
    });
    headers['Content-Type'] = upstream.headers.get('content-type') || 'application/json';
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response(null, { status: 502, headers });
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
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false
    }
  });

  const { webContents } = mainWindow;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (event, url) => {
    if (url !== documentUrl) event.preventDefault();
  });
  webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  webContents.session.setPermissionCheckHandler(() => false);
  webContents.session.webRequest.onBeforeRequest(({ url }, callback) => {
    const target = new URL(url);
    const local = ['blob:', 'data:', 'docly-ollama:'].includes(target.protocol) ||
      (target.protocol === 'file:' && isRuntimeFile(target)) ||
      (target.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(target.hostname));
    callback({ cancel: !local });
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
    saveGrants.clear();
    mainWindow = null;
  });
}

function loadFileIntoWindow(win, filePath) {
  try {
    win.webContents.send('app:open-file', openedDocument(filePath));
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
        {
          label: 'Save As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => mainWindow.webContents.send('app:trigger-action', 'save-as')
        },
        {
          label: 'Print...',
          accelerator: 'CmdOrCtrl+P',
          click: () => mainWindow.webContents.send('app:trigger-action', 'print-doc')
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
          label: 'Keyboard Shortcuts Reference',
          accelerator: 'CmdOrCtrl+/',
          click: () => mainWindow && mainWindow.webContents.send('app:trigger-action', 'open-shortcuts')
        },
        {
          label: 'Open Command Palette',
          accelerator: 'CmdOrCtrl+K',
          click: () => mainWindow && mainWindow.webContents.send('app:trigger-action', 'open-palette')
        },
        {
          label: 'Restore Previous Session...',
          click: () => mainWindow && mainWindow.webContents.send('app:trigger-action', 'restore-session')
        },
        { type: 'separator' },
        {
          label: 'About Docly Desktop Editors',
          click: () => mainWindow && mainWindow.webContents.send('app:trigger-action', 'open-about')
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers
async function openDocumentDialog(event) {
  requireDocumentFrame(event);
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Document in Docly',
    properties: ['openFile'],
    filters: [
      { name: 'Supported Documents', extensions: ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'html', 'htm'] },
      { name: 'PDF Documents (*.pdf)', extensions: ['pdf'] },
      { name: 'All Files (*.*)', extensions: ['*'] }
    ]
  });
  requireDocumentFrame(event);
  if (res.canceled || res.filePaths.length === 0) return null;
  return openedDocument(res.filePaths[0]);
}
ipcMain.handle('dialog:open-document', openDocumentDialog);
ipcMain.handle('dialog:open-pdf', openDocumentDialog);
ipcMain.handle('file:open-selected', (event, filePath) => {
  requireDocumentFrame(event);
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('Invalid selected file');
  return openedDocument(filePath);
});

ipcMain.handle('dialog:save-document', async (event, defaultName) => {
  requireDocumentFrame(event);
  const ext = path.extname(typeof defaultName === 'string' ? defaultName : '').slice(1).toLowerCase();
  const format = ['docx', 'xlsx', 'pptx'].includes(ext) ? ext : 'pdf';
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Document',
    defaultPath: defaultSaveName(defaultName, 'Edited_Document.pdf'),
    filters: [{ name: format.toUpperCase() + ' Documents', extensions: [format] }]
  });
  return authorizeSave(event, res);
});

ipcMain.handle('dialog:save-library-backup', async (event) => {
  requireDocumentFrame(event);
  const selection = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Docly library backup',
    defaultPath: 'Docly-library-backup.json',
    filters: [{ name: 'Docly library backup', extensions: ['json'] }]
  });
  if (!selection.canceled && !/\.json$/i.test(selection.filePath || '')) throw new Error('Choose a .json filename.');
  return authorizeSave(event, selection);
});

ipcMain.handle('document:print', (event) => {
  requireDocumentFrame(event);
  return new Promise((resolve) => {
    event.sender.print({ silent: false, printBackground: true }, (success, error) => {
      resolve({ success, error });
    });
  });
});

let activeReadAloudJobs = 0;
ipcMain.handle('speech:synthesize-reading', (event, { text, speed } = {}) => {
  requireDocumentFrame(event);
  if (process.platform !== 'win32') return null;
  if (typeof text !== 'string' || !text.trim() || text.length > 750 ||
      !Number.isFinite(speed) || speed < 0.6 || speed > 1.8) throw new Error('Invalid read aloud request.');
  if (activeReadAloudJobs >= 3) throw new Error('The local reader is busy. Try again in a moment.');
  const executable = storeBuild
    ? path.join(process.resourcesPath, 'DoclySpeech.exe')
    : path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Speech',
    '$inputStream=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.Encoding]::UTF8)',
    '$request=$inputStream.ReadToEnd() | ConvertFrom-Json',
    '$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer',
    '$wave=[IO.MemoryStream]::new()',
    'try { $voice.Rate=[int]$request.rate; $voice.SetOutputToWaveStream($wave); $voice.Speak([string]$request.text);',
    '$bytes=$wave.ToArray(); [Console]::OpenStandardOutput().Write($bytes,0,$bytes.Length) }',
    'finally { $voice.Dispose(); $wave.Dispose(); $inputStream.Dispose() }'
  ].join('; ').replace('}; finally', '} finally').replace('; finally', ' finally');
  const { execFile } = require('node:child_process');
  const rate = Math.round(6 * Math.log2(speed));
  const args = storeBuild ? [String(rate)] : ['-NoProfile', '-NonInteractive', '-Command', script];
  activeReadAloudJobs++;
  return new Promise((resolve, reject) => {
    const child = execFile(executable, args, {
      windowsHide: true, encoding: 'buffer', timeout: 60000, maxBuffer: 8 * 1024 * 1024
    }, (error, output) => {
      activeReadAloudJobs--;
      if (error || output?.subarray(0, 4).toString('ascii') !== 'RIFF') {
        reject(new Error('Windows could not generate speech using its installed voice.'));
      } else resolve(new Uint8Array(output));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(storeBuild ? text : JSON.stringify({ text, rate }), 'utf8');
  });
});

let batchDestination = null;

ipcMain.handle('dialog:batch-destination', async (event) => {
  requireDocumentFrame(event);
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Choose a folder for the PDF copies', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return null;
  const directory = fs.realpathSync(result.filePaths[0]);
  batchDestination = { directory, token: randomUUID(), expiry: Date.now() + 30 * 60 * 1000 };
  return batchDestination.token;
});

ipcMain.handle('file:write-batch-pdf', async (event, { token, name, bytes } = {}) => {
  requireDocumentFrame(event);
  const grant = batchDestination;
  if (!grant || token !== grant.token || Date.now() >= grant.expiry) throw new Error('Choose the output folder again.');
  if (typeof name !== 'string' || !/^[^<>:"/\\|?*\u0000-\u001f]{1,220}\.pdf$/i.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name) || fs.realpathSync(grant.directory) !== grant.directory ||
      !(bytes instanceof Uint8Array) || bytes.length > MAX_DOCUMENT_BYTES) {
    throw new Error('Invalid PDF batch output.');
  }
  const destination = path.join(grant.directory, name);
  const temporary = path.join(grant.directory, '.docly-batch-' + randomUUID());
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx' });
    fs.linkSync(temporary, destination);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(name + ' already exists. Choose another output folder.');
    throw error;
  } finally {
    fs.rmSync(temporary, { force: true });
  }
});

ipcMain.handle('file:save-bytes', async (event, payload) => {
  try {
    requireDocumentFrame(event);
    const { filePath, bytes } = payload || {};
    const expiry = saveGrants.get(filePath);
    if (!expiry || expiry < Date.now() ||
        fs.realpathSync(path.dirname(filePath)) !== path.dirname(filePath)) {
      throw new Error('Choose a destination with Save As first');
    }
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_DOCUMENT_BYTES) {
      throw new Error('Unsupported document data or size');
    }
    const existing = fs.lstatSync(filePath, { throwIfNoEntry: false });
    let backupPath = null;
    if (existing) {
      if (!existing.isFile()) throw new Error('Choose a regular file as the save destination');
      const extension = path.extname(filePath);
      backupPath = path.join(path.dirname(filePath), '.docly-backup-' + randomUUID() + extension);
      atomicWrite(backupPath, readDocument(filePath));
    }
    atomicWrite(filePath, bytes);
    saveGrants.delete(filePath);
    authorizeRead(filePath);
    return { success: true, ...(backupPath ? { backupPath } : {}) };
  } catch (err) {
    if (['EACCES', 'EPERM', 'EBUSY', 'EROFS'].includes(err.code)) {
      return { success: false, error: 'The location is locked, read-only, or you do not have permission. Close the file in other apps or select a different folder.' };
    }
    if (err.code === 'ENOSPC' || err.code === 'EDQUOT') {
      return { success: false, error: 'There is not enough space to save the document and its backup. Free space or select a different drive.' };
    }
    if (err.code === 'ENAMETOOLONG') {
      return { success: false, error: 'The save path is too long. Choose a shorter name or a different folder.' };
    }
    return { success: false, error: err.message };
  }
});

ipcMain.handle('file:read-bytes', async (event, filePath) => {
  try {
    requireDocumentFrame(event);
    if (!getReadGrants().has(filePath) || fs.realpathSync(filePath) !== filePath) {
      throw new Error('Select the document again to authorize access');
    }
    return { success: true, bytes: readDocument(filePath) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function libraryFolders() {
  const filename = path.join(app.getPath('userData'), 'pdf-library-folders.json');
  let folders = [];
  try { folders = JSON.parse(fs.readFileSync(filename, 'utf8')); } catch {}
  return { filename, folders: Array.isArray(folders) ? folders : [] };
}

ipcMain.handle('library:folders', (event) => {
  requireDocumentFrame(event);
  return libraryFolders().folders;
});

ipcMain.handle('library:add-folder', async (event) => {
  requireDocumentFrame(event);
  const selection = await dialog.showOpenDialog(mainWindow, { title: 'Add a folder to the PDF library', properties: ['openDirectory'] });
  if (selection.canceled || !selection.filePaths[0]) return null;
  const root = await fs.promises.realpath(selection.filePaths[0]);
  const { filename, folders } = libraryFolders();
  if (!folders.includes(root)) atomicWrite(filename, JSON.stringify([...folders, root]));
  return root;
});

ipcMain.handle('library:forget-folder', (event, root) => {
  requireDocumentFrame(event);
  const { filename, folders } = libraryFolders();
  atomicWrite(filename, JSON.stringify(folders.filter((folder) => folder !== root)));
});

async function requireLibraryFolder(event, root) {
  requireDocumentFrame(event);
  if (typeof root !== 'string' || !libraryFolders().folders.includes(root) || await fs.promises.realpath(root) !== root) {
    throw new Error('Add the PDF folder again to access it.');
  }
}

ipcMain.handle('library:scan', async (event, root) => {
  await requireLibraryFolder(event, root);
  const directories = [root];
  const files = [];
  let truncated = false;
  for (const directory of directories) {
    if (await fs.promises.realpath(directory) !== directory) continue;
    const entries = await fs.promises.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (directories.length < 2000) directories.push(file);
        else truncated = true;
      } else if (entry.isFile() && /\.pdf$/i.test(entry.name)) {
        const stat = await fs.promises.stat(file);
        if (files.length >= 2000) return { files, truncated: true };
        files.push({ relative: path.relative(root, file), size: stat.size, modified: stat.mtimeMs });
      }
    }
  }
  return { files, truncated };
});

ipcMain.handle('library:read-pdf', async (event, { root, relative, open } = {}) => {
  await requireLibraryFolder(event, root);
  if (typeof relative !== 'string' || path.isAbsolute(relative) || !/\.pdf$/i.test(relative)) throw new Error('Choose a PDF in the library.');
  const filePath = path.resolve(root, relative);
  const inside = path.relative(root, filePath);
  if (!inside || /^\.\.(?:[\\/]|$)/.test(inside) || path.isAbsolute(inside) || await fs.promises.realpath(filePath) !== filePath) {
    throw new Error('The PDF has moved outside the chosen folder.');
  }
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_DOCUMENT_BYTES) throw new Error('Unsupported document size or type.');
    const buffer = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) throw new Error('The file changed while being read. Refresh the library.');
      offset += bytesRead;
    }
    if (open === true) authorizeRead(filePath);
    return { filePath, fileName: path.basename(filePath), bytes: new Uint8Array(buffer) };
  } finally { await handle.close(); }
});

// ── STUDY DATA ATOMIC PERSISTENCE (Electron userData JSON Store) ──
const getStudyStorePaths = () => {
  const userDataDir = app.getPath('userData');
  return {
    storePath: path.join(userDataDir, 'docly_study_store.json'),
    backupPath: path.join(userDataDir, 'docly_study_store.bak'),

  };
};

ipcMain.handle('store:get-study-data', async () => {
  const { storePath, backupPath } = getStudyStorePaths();
  for (const filename of [storePath, backupPath]) {
    try {
      return JSON.parse(fs.readFileSync(filename, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('Study store unreadable:', path.basename(filename), error.message);
      }
    }
  }
  return null;
});

ipcMain.handle('store:save-study-data', async (event, data) => {
  const { storePath, backupPath } = getStudyStorePaths();
  try {
    const content = JSON.stringify(data, null, 2);
    let previous;
    try {
      previous = fs.readFileSync(storePath, 'utf8');
      JSON.parse(previous);
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      previous = null;
    }
    if (previous !== null) atomicWrite(backupPath, previous);
    atomicWrite(storePath, content);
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
function getEmbeddingCachePath(fingerprint) {
  if (typeof fingerprint !== 'string' || !fingerprint.trim() || fingerprint.length > 1024) {
    throw new TypeError('Invalid document fingerprint');
  }
  const filename = createHash('sha256').update(fingerprint).digest('hex') + '.json';
  return path.join(app.getPath('userData'), 'embeddings', filename);
}
ipcMain.handle('store:get-embeddings', async (event, fingerprint) => {
  try {
    const filePath = getEmbeddingCachePath(fingerprint);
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
    const filePath = getEmbeddingCachePath(fingerprint);
    if (!Array.isArray(data) || data.some((vector) => !Array.isArray(vector) || vector.some((v) => !Number.isFinite(v)))) {
      throw new TypeError('Invalid embedding vectors');
    }
    const content = JSON.stringify(data);
    if (Buffer.byteLength(content, 'utf8') > 32 * 1024 * 1024) {
      throw new RangeError('Embedding cache entry exceeds 32 MiB');
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    atomicWrite(filePath, content);
    return { success: true };
  } catch (err) {
    console.warn('Failed saving embeddings cache:', err);
    return { success: false, error: err.message };
  }
});

// ── OLLAMA LOCAL SERVICE AUTO-START ──
let ollamaStartup = null;
let ollamaChild = null;

ipcMain.handle('ollama:start-service', (event) => {
  requireDocumentFrame(event);
  if (storeBuild) return { success: false, error: 'Start Ollama separately, then reopen the Docly AI panel.' };
  if (ollamaStartup) return ollamaStartup;
  if (ollamaChild && ollamaChild.exitCode === null) return { success: true };

  const installRoots = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles];
  const executable = installRoots.filter((dir) => dir && path.isAbsolute(dir))
    .map((dir) => path.join(dir, 'Ollama', 'ollama.exe')).find((file) => fs.existsSync(file));
  if (!executable) return { success: false, error: 'Ollama was not found in a standard installation location.' };

  const { spawn } = require('node:child_process');
  ollamaStartup = new Promise((resolve) => {
    const child = spawn(executable, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('spawn', () => {
      ollamaChild = child;
      child.unref();
      resolve({ success: true });
    });
    child.once('error', (error) => resolve({ success: false, error: error.message }));
    child.once('exit', () => {
      if (ollamaChild === child) ollamaChild = null;
    });
  }).finally(() => { ollamaStartup = null; });
  return ollamaStartup;
});

// ── LOCAL CRASH LOGGING ──
function getCrashLogPath() {
  const logDir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  return path.join(logDir, 'crash.log');
}

function appendCrashLog(entry) {
  try {
    const p = getCrashLogPath();
    const line = `[${new Date().toISOString()}] [${entry.type || 'ERROR'}] ${entry.message || ''}\n${entry.stack || ''}\n${'-'.repeat(60)}\n`;
    fs.appendFileSync(p, line, 'utf-8');
  } catch (err) {
    console.error('Failed appending crash log:', err);
  }
}

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception in Main Process:', err);
  appendCrashLog({ type: 'MAIN_UNCAUGHT', message: err.message, stack: err.stack });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection in Main Process:', reason);
  appendCrashLog({ type: 'MAIN_UNHANDLED_REJECTION', message: String(reason), stack: reason && reason.stack });
});

ipcMain.handle('log:crash', async (event, entry) => {
  appendCrashLog(entry || {});
  return { success: true };
});

ipcMain.handle('log:get-crashes', async () => {
  try {
    const p = getCrashLogPath();
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf-8');
  } catch {}
  return '';
});

// ── SESSION JOURNAL (CRASH RECOVERY) ──
function getSessionPaths() {
  const primary = path.join(app.getPath('userData'), 'session_journal.json');
  return { primary, backup: primary + '.bak' };
}

function readSessionContents(filename) {
  try {
    const contents = fs.readFileSync(filename, 'utf8');
    JSON.parse(contents);
    return contents;
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

function recoveryHistoryPath() {
  return path.join(app.getPath('userData'), 'recovery-history.json');
}

function readRecoveryHistory() {
  try {
    return JSON.parse(readSessionContents(recoveryHistoryPath()) || '[]');
  } catch {
    return [];
  }
}

function recordRecoveryVersions(sessionData) {
  const history = readRecoveryHistory();
  for (const document of sessionData?.documents || []) {
    if (!document.isModified || !['pdf', 'docx', 'xlsx'].includes(document.type)) continue;
    if ((document.type === 'pdf' || document.nativeOffice) && !document.pdfSnapshot && !document.officeSnapshot) continue;
    const copy = { ...document, filePath: null, scrollPos: 0 };
    const content = JSON.stringify({ ...copy, id: null, zoomLevel: 100 });
    const hash = createHash('sha256').update(content).digest('hex');
    if (history.some((entry) => entry.hash === hash)) continue;
    history.unshift({ id: randomUUID(), timestamp: sessionData.timestamp, hash, document: copy });
  }
  history.splice(10);
  let serialized = JSON.stringify(history);
  while (history.length && Buffer.byteLength(serialized) > 16 * 1024 * 1024) {
    history.pop();
    serialized = JSON.stringify(history);
  }
  if (serialized !== '[]' && serialized !== readSessionContents(recoveryHistoryPath())) {
    atomicWrite(recoveryHistoryPath(), serialized);
  }
}

ipcMain.handle('session:history-list', (event) => {
  requireDocumentFrame(event);
  return readRecoveryHistory().map(({ id, timestamp, document }) =>
    ({ id, timestamp, title: document.title, type: document.type }));
});

ipcMain.handle('session:history-open', (event, id) => {
  requireDocumentFrame(event);
  return readRecoveryHistory().find((entry) => entry.id === id)?.document ?? null;
});

ipcMain.handle('session:save', async (_event, sessionData) => {
  try {
    const { primary, backup } = getSessionPaths();
    const previous = readSessionContents(primary);
    if (previous !== null) atomicWrite(backup, previous);
    atomicWrite(primary, JSON.stringify(sessionData, null, 2));
    try { recordRecoveryVersions(sessionData); } catch (error) {
      console.warn('Could not record recovery history:', error.message);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('session:get', async () => {
  const { primary, backup } = getSessionPaths();
  for (const filename of [primary, backup]) {
    try {
      const contents = readSessionContents(filename);
      if (contents !== null) return JSON.parse(contents);
    } catch (error) {
      console.warn('Failed reading session journal:', error);
    }
  }
  return null;
});

ipcMain.handle('session:clear', async () => {
  try {
    const { primary, backup } = getSessionPaths();
    fs.rmSync(backup, { force: true });
    fs.rmSync(primary, { force: true });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ── PERSISTENT APP SETTINGS ──
function getSettingsPath() {
  return path.join(app.getPath('userData'), 'docly_settings.json');
}

ipcMain.handle('store:get-settings', async () => {
  try {
    const p = getSettingsPath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch (err) {
    console.warn('Failed reading settings:', err);
  }
  return null;
});

ipcMain.handle('store:save-settings', async (event, settings) => {
  try {
    const p = getSettingsPath();
    atomicWrite(p, JSON.stringify(settings, null, 2));
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ── APP INFO ──
ipcMain.handle('system:get-app-info', async () => {
  return {
    name: 'Docly Desktop Editors',
    version: app.getVersion() || '1.0.0',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    userData: app.getPath('userData')
  };
});

// App lifecycle
app.whenReady().then(() => {
  protocol.handle('docly-ollama', proxyOllama);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  for (const filename of Object.values(getSessionPaths())) {
    try {
      const contents = readSessionContents(filename);
      if (contents !== null) {
        const data = JSON.parse(contents);
        data.crashed = false;
        atomicWrite(filename, JSON.stringify(data, null, 2));
      }
    } catch {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
