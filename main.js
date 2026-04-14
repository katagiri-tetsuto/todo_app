const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

// アプリバージョン
const APP_VERSION = "1.0.0";

let mainWindow;
const storageDir = path.join(os.homedir(), ".todo_app_data");
const versionFile = path.join(storageDir, "version.json");

// データディレクトリが存在しない場合は作成
if (!fs.existsSync(storageDir)) {
  fs.mkdirSync(storageDir, { recursive: true });
}

// バージョンファイルの初期化
function initializeVersion() {
  if (!fs.existsSync(versionFile)) {
    fs.writeFileSync(
      versionFile,
      JSON.stringify(
        {
          version: APP_VERSION,
          lastUpdateDate: new Date().toISOString(),
          upgradeHistory: [
            {
              from: "0.0.0",
              to: APP_VERSION,
              date: new Date().toISOString(),
            },
          ],
        },
        null,
        2,
      ),
    );
  }
}

initializeVersion();

// ストレージファイルのパス
const getStorageFilePath = (key) => path.join(storageDir, `${key}.json`);

// localStorageのデータをファイルに保存
ipcMain.handle("save-storage", async (event, key, value) => {
  try {
    const filePath = getStorageFilePath(key);
    fs.writeFileSync(filePath, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error("Failed to save storage:", error);
    return false;
  }
});

// ファイルからデータを読み込み
ipcMain.handle("load-storage", async (event, key) => {
  try {
    const filePath = getStorageFilePath(key);
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, "utf-8");
      return JSON.parse(data);
    }
    return null;
  } catch (error) {
    console.error("Failed to load storage:", error);
    return null;
  }
});

// 全ストレージキーを列挙
ipcMain.handle("get-all-storage-keys", async () => {
  try {
    const files = fs.readdirSync(storageDir);
    return files
      .filter((f) => f.endsWith(".json") && f !== "version.json")
      .map((f) => f.replace(".json", ""));
  } catch (error) {
    console.error("Failed to get storage keys:", error);
    return [];
  }
});

// バージョン情報を取得
ipcMain.handle("get-app-version", async () => {
  try {
    const data = fs.readFileSync(versionFile, "utf-8");
    return JSON.parse(data);
  } catch (error) {
    console.error("Failed to get app version:", error);
    return { version: APP_VERSION };
  }
});

// バージョン更新時のマイグレーション
ipcMain.handle("check-migration", async (event, currentVersion) => {
  try {
    // バージョンが異なる場合、マイグレーションを実行
    if (currentVersion !== APP_VERSION) {
      console.log(`Migrating from ${currentVersion} to ${APP_VERSION}`);

      // 更新履歴に記録
      const versionData = JSON.parse(fs.readFileSync(versionFile, "utf-8"));
      versionData.version = APP_VERSION;
      versionData.lastUpdateDate = new Date().toISOString();
      versionData.upgradeHistory.push({
        from: currentVersion,
        to: APP_VERSION,
        date: new Date().toISOString(),
      });
      fs.writeFileSync(versionFile, JSON.stringify(versionData, null, 2));

      return {
        needsMigration: true,
        fromVersion: currentVersion,
        toVersion: APP_VERSION,
      };
    }
    return { needsMigration: false };
  } catch (error) {
    console.error("Failed to check migration:", error);
    return { needsMigration: false };
  }
});

// バックアップ機能
ipcMain.handle("create-backup", async (event, filename) => {
  try {
    const backupDir = path.join(storageDir, "backups");
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupName = `${filename || "backup"}-${timestamp}.json`;
    const backupPath = path.join(backupDir, backupName);

    // 全データをバックアップ
    const allData = {};
    const files = fs.readdirSync(storageDir);
    for (const file of files) {
      if (file.endsWith(".json") && file !== "version.json") {
        const key = file.replace(".json", "");
        const filePath = path.join(storageDir, file);
        allData[key] = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      }
    }

    fs.writeFileSync(backupPath, JSON.stringify(allData, null, 2));
    return { success: true, backupPath, filename: backupName };
  } catch (error) {
    console.error("Failed to create backup:", error);
    return { success: false, error: error.message };
  }
});

// バックアップを復元
ipcMain.handle("restore-backup", async (event, backupFilename) => {
  try {
    const backupDir = path.join(storageDir, "backups");
    const backupPath = path.join(backupDir, backupFilename);

    if (!fs.existsSync(backupPath)) {
      throw new Error("Backup file not found");
    }

    const backupData = JSON.parse(fs.readFileSync(backupPath, "utf-8"));

    // バックアップデータを復元
    for (const [key, value] of Object.entries(backupData)) {
      const filePath = path.join(storageDir, `${key}.json`);
      fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
    }

    return { success: true, message: "Backup restored successfully" };
  } catch (error) {
    console.error("Failed to restore backup:", error);
    return { success: false, error: error.message };
  }
});

// バックアップ一覧を取得
ipcMain.handle("list-backups", async () => {
  try {
    const backupDir = path.join(storageDir, "backups");
    if (!fs.existsSync(backupDir)) {
      return [];
    }

    const files = fs.readdirSync(backupDir);
    const backups = files
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const filePath = path.join(backupDir, f);
        const stats = fs.statSync(filePath);
        return {
          filename: f,
          createdAt: stats.birthtime,
          size: stats.size,
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return backups;
  } catch (error) {
    console.error("Failed to list backups:", error);
    return [];
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    minWidth: 600,
    minHeight: 400,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      enableRemoteModule: false,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, "assets/to-do-app.ico"),
    autoHideMenuBar: true,
  });

  // 起動時に全画面化
  mainWindow.maximize();

  mainWindow.loadFile("index.html");

  // 開発時はDevToolsを開く
  if (process.argv.includes("--dev")) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
