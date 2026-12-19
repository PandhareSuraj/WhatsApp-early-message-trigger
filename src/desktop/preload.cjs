const { contextBridge, ipcRenderer } = require('electron')

if (location.pathname.endsWith('/popup.html')) {
  contextBridge.exposeInMainWorld('alertView', {
    prepare: listener => ipcRenderer.on('popup:prepare', async (_event, payload) => {
      try {
        await listener(payload)
        ipcRenderer.send('popup:prepared', payload.sequence, true)
      } catch {
        ipcRenderer.send('popup:prepared', payload.sequence, false)
      }
    })
  })
} else contextBridge.exposeInMainWorld('triggerDesktop', {
  settings: () => ipcRenderer.invoke('monitor:settings'),
  link: () => ipcRenderer.invoke('monitor:link'),
  start: settings => ipcRenderer.invoke('monitor:start', settings),
  stop: () => ipcRenderer.invoke('monitor:stop'),
  test: settings => ipcRenderer.invoke('trigger:test', settings),
  position: (settings, position) => ipcRenderer.invoke('popup:position', settings, position),
  onDisplays: listener => ipcRenderer.on('popup:displays', (_event, displays) => listener(displays)),
  exportReport: () => ipcRenderer.invoke('report:export'),
  onStatus: listener => {
    const handler = (_event, value) => listener(value)
    ipcRenderer.on('monitor:status', handler)
    return () => ipcRenderer.removeListener('monitor:status', handler)
  }
})
