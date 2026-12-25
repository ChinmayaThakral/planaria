// What the page of the desktop app can do beyond a browser tab. lib/text.js finds it as `desktop`.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('planariaApp', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'), // gives the path, or nothing when you cancel
  theme: (theme) => ipcRenderer.send('theme', theme), // for the title bar and the menus
  nudge: () => ipcRenderer.send('nudge'), // a hop in the Dock or a flash in the taskbar
  onMenu: (call) => { ipcRenderer.on('menu', (_, what) => call(what)); },
});
