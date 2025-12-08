const { contextBridge, ipcRenderer } = require("electron");

// localStorageをオーバーライド
const electronStorage = {
  setItem: async (key, value) => {
    await ipcRenderer.invoke("save-storage", key, value);
  },
  getItem: async (key) => {
    const data = await ipcRenderer.invoke("load-storage", key);
    return data !== null ? JSON.stringify(data) : null;
  },
  removeItem: async (key) => {
    // キーを削除する処理（簡略版）
    await ipcRenderer.invoke("save-storage", key, null);
  },
  clear: async () => {
    const keys = await ipcRenderer.invoke("get-all-storage-keys");
    for (const key of keys) {
      await ipcRenderer.invoke("save-storage", key, null);
    }
  },
};

// 同期版のlocalStorage（主にrenderer.jsで使用）
const localStorageCache = {};

// Preloadでlocalstorageをセットアップ
contextBridge.exposeInMainWorld("electronAPI", {
  // 非同期ストレージ API
  saveToStorage: (key, value) => ipcRenderer.invoke("save-storage", key, value),
  loadFromStorage: (key) => ipcRenderer.invoke("load-storage", key),
  getAllStorageKeys: () => ipcRenderer.invoke("get-all-storage-keys"),

  // 初期化時に全データを読み込む
  initializeStorage: async () => {
    try {
      const keys = await ipcRenderer.invoke("get-all-storage-keys");
      for (const key of keys) {
        const data = await ipcRenderer.invoke("load-storage", key);
        if (data !== null) {
          localStorageCache[key] = JSON.stringify(data);
        }
      }
      return true;
    } catch (error) {
      console.error("Failed to initialize storage:", error);
      return false;
    }
  },

  // バージョン管理 API
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  checkMigration: (currentVersion) =>
    ipcRenderer.invoke("check-migration", currentVersion),

  // バックアップ/復元 API
  createBackup: (filename) => ipcRenderer.invoke("create-backup", filename),
  restoreBackup: (backupFilename) =>
    ipcRenderer.invoke("restore-backup", backupFilename),
  listBackups: () => ipcRenderer.invoke("list-backups"),
});

// localStorage のポリフィル
window.localStorage = new Proxy(
  {},
  {
    get(target, prop) {
      if (prop === "getItem") {
        return (key) => {
          // 最初はキャッシュから返す
          return localStorageCache[key] || null;
        };
      }
      if (prop === "setItem") {
        return (key, value) => {
          localStorageCache[key] = value;
          // バックグラウンドで非同期に保存
          ipcRenderer.invoke("save-storage", key, JSON.parse(value));
        };
      }
      if (prop === "removeItem") {
        return (key) => {
          delete localStorageCache[key];
          ipcRenderer.invoke("save-storage", key, null);
        };
      }
      if (prop === "clear") {
        return () => {
          Object.keys(localStorageCache).forEach((key) => {
            delete localStorageCache[key];
          });
        };
      }
      if (prop === "key") {
        return (index) => Object.keys(localStorageCache)[index] || null;
      }
      if (prop === "length") {
        return Object.keys(localStorageCache).length;
      }
      return undefined;
    },
    set(target, prop, value) {
      return true;
    },
  }
);

// preloadでローカルストレージを初期化
window.addEventListener("DOMContentLoaded", async () => {
  await window.electronAPI.initializeStorage();
});
