const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("launcher", {
  launchGame: (username) => ipcRenderer.invoke("launch-game", username),
  updateFiles: () => ipcRenderer.invoke("update-files"),
  reinstallEnv: () => ipcRenderer.invoke("reinstall-env"),
  openFolder: () => ipcRenderer.invoke("open-folder"),
  onStatus: (callback) => ipcRenderer.on("status", (event, text) => callback(text))
});