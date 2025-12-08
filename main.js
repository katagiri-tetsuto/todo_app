const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

let mainWindow;
const storageDir = path.join(os.homedir(), ".todo_app_data");

// データディレクトリが存在しない場合は作成
if (!fs.existsSync(storageDir)) {
  fs.mkdirSync(storageDir, { recursive: true });
}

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
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(".json", ""));
  } catch (error) {
    console.error("Failed to get storage keys:", error);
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
    icon: path.join(__dirname, "assets/icon.png"),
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
