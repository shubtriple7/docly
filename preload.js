const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  openFileDialog: () => ipcRenderer.invoke('dialog:open-document'),
  saveFileDialog: (defaultName) => ipcRenderer.invoke('dialog:save-document', defaultName),
  saveFileBytes: (filePath, uint8Array) => ipcRenderer.invoke('file:save-bytes', { filePath, bytes: Array.from(uint8Array) }),
  readFileBytes: (filePath) => ipcRenderer.invoke('file:read-bytes', filePath),
  onFileOpened: (callback) => ipcRenderer.on('app:open-file', (event, data) => callback(data)),
  onTriggerAction: (callback) => ipcRenderer.on('app:trigger-action', (event, action) => callback(action))
});
