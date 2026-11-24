const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  openFileDialog: () => ipcRenderer.invoke('dialog:open-document'),
  saveFileDialog: (defaultName) => ipcRenderer.invoke('dialog:save-document', defaultName),
  saveFileBytes: (filePath, uint8Array) => ipcRenderer.invoke('file:save-bytes', { filePath, bytes: Array.from(uint8Array) }),
  readFileBytes: (filePath) => ipcRenderer.invoke('file:read-bytes', filePath),
  getStudyData: () => ipcRenderer.invoke('store:get-study-data'),
  saveStudyData: (data) => ipcRenderer.invoke('store:save-study-data', data),
  showNotification: (options) => ipcRenderer.invoke('system:notify', options),
  getUserDataPath: () => ipcRenderer.invoke('system:get-userdata-path'),
  getEmbeddings: (fingerprint) => ipcRenderer.invoke('store:get-embeddings', fingerprint),
  saveEmbeddings: (fingerprint, data) => ipcRenderer.invoke('store:save-embeddings', { fingerprint, data }),
  startOllamaService: () => ipcRenderer.invoke('ollama:start-service'),
  onFileOpened: (callback) => ipcRenderer.on('app:open-file', (event, data) => callback(data)),
  onTriggerAction: (callback) => ipcRenderer.on('app:trigger-action', (event, action) => callback(action))
});
