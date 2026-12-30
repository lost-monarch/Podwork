// The only things the window may ask for.
const { contextBridge, ipcRenderer } = require('electron');
const names = ['load', 'save', 'send', 'cancel', 'again', 'remove', 'tail', 'folder', 'open', 'pickviewer', 'identity', 'ping', 'wake', 'key', 'copy', 'busy', 'check', 'update', 'updatepc', 'pcfiles'];
contextBridge.exposeInMainWorld('mac', { ...Object.fromEntries(names.map((n) => [n, (...a) => ipcRenderer.invoke(n, ...a)])), onJobs: (fn) => ipcRenderer.on('jobs', (_, jobs, past) => fn(jobs, past)) });
