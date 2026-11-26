const { contextBridge, ipcRenderer, webUtils } = require('electron');

const api = {
  isElectron: true,
  openFileDialog: () => ipcRenderer.invoke('dialog:open-document'),
  openDroppedFile: (file) => {
    let filePath;
    try {
      filePath = webUtils.getPathForFile(file);
    } catch {
      return null;
    }
    return filePath ? ipcRenderer.invoke('file:open-selected', filePath) : null;
  },
  saveFileDialog: (defaultName) => ipcRenderer.invoke('dialog:save-document', defaultName),
  saveLibraryBackupDialog: () => ipcRenderer.invoke('dialog:save-library-backup'),
  printDocument: () => ipcRenderer.invoke('document:print'),
  synthesizeReading: (text, speed) => ipcRenderer.invoke('speech:synthesize-reading', { text, speed }),
  chooseBatchDestination: () => ipcRenderer.invoke('dialog:batch-destination'),
  writeBatchPdf: (token, name, bytes) => ipcRenderer.invoke('file:write-batch-pdf', { token, name, bytes }),
  saveFileBytes: (filePath, uint8Array) => ipcRenderer.invoke('file:save-bytes', { filePath, bytes: new Uint8Array(uint8Array) }),
  readFileBytes: (filePath) => ipcRenderer.invoke('file:read-bytes', filePath),
  getLibraryFolders: () => ipcRenderer.invoke('library:folders'),
  addLibraryFolder: () => ipcRenderer.invoke('library:add-folder'),
  removeLibraryFolder: (root) => ipcRenderer.invoke('library:forget-folder', root),
  scanLibraryFolder: (root) => ipcRenderer.invoke('library:scan', root),
  readLibraryPdf: (root, relative, open = false) => ipcRenderer.invoke('library:read-pdf', { root, relative, open }),
  getStudyData: () => ipcRenderer.invoke('store:get-study-data'),
  saveStudyData: (data) => ipcRenderer.invoke('store:save-study-data', data),
  showNotification: (options) => ipcRenderer.invoke('system:notify', options),
  getUserDataPath: () => ipcRenderer.invoke('system:get-userdata-path'),
  getEmbeddings: (fingerprint) => ipcRenderer.invoke('store:get-embeddings', fingerprint),
  saveEmbeddings: (fingerprint, data) => ipcRenderer.invoke('store:save-embeddings', { fingerprint, data }),
  startOllamaService: () => ipcRenderer.invoke('ollama:start-service'),
  saveSession: (data) => ipcRenderer.invoke('session:save', data),
  getSession: () => ipcRenderer.invoke('session:get'),
  clearSession: () => ipcRenderer.invoke('session:clear'),
  listRecoveryHistory: () => ipcRenderer.invoke('session:history-list'),
  getRecoveryVersion: (id) => ipcRenderer.invoke('session:history-open', id),
  getSettings: () => ipcRenderer.invoke('store:get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('store:save-settings', settings),
  logCrash: (entry) => ipcRenderer.invoke('log:crash', entry),
  getCrashLogs: () => ipcRenderer.invoke('log:get-crashes'),
  getAppInfo: () => ipcRenderer.invoke('system:get-app-info'),
  onFileOpened: (callback) => ipcRenderer.on('app:open-file', (event, data) => callback(data)),
  onTriggerAction: (callback) => ipcRenderer.on('app:trigger-action', (event, action) => callback(action))
};

if (process.contextIsolated && contextBridge) {
  contextBridge.exposeInMainWorld('electronAPI', api);
} else {
  window.electronAPI = api;
}
