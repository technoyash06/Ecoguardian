const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ecoguardianNative', {
  listAppleCalendarEvents: () => ipcRenderer.invoke('calendar:list-apple-events'),
});
