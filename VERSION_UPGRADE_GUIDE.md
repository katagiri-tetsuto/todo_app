# アプリケーション バージョンアップガイド

## 概要

このドキュメントは、todo_app をバージョンアップする際の手順とベストプラクティスをまとめたものです。データの互換性維持とユーザー体験を損なわないようにするための仕組みを提供しています。

## バージョンアップの種類

### 1. パッチ更新 (x.x.Z)

**例**: 1.0.0 → 1.0.1

- バグ修正のみ
- データ変更なし
- マイグレーション不要

### 2. マイナーバージョン更新 (x.Y.0)

**例**: 1.0.0 → 1.1.0

- 新機能追加
- データ構造が変わらない、または下位互換性あり
- マイグレーション可能

### 3. メジャーバージョン更新 (X.0.0)

**例**: 1.0.0 → 2.0.0

- 大幅な機能変更
- データ構造の大きな変更
- マイグレーション必須

## バージョンアップの手順

### ステップ 1: package.json のバージョン更新

```json
{
  "version": "1.1.0"
}
```

### ステップ 2: package-lock.json の更新

```powershell
npm install
```

### ステップ 3: マイグレーション関数の実装（必要な場合）

`js/version.js` にマイグレーション関数を追加します：

```javascript
// 1.0.0 から 1.1.0 へのマイグレーション
const migrations = {
  "1.0.0-to-1.1.0": async () => {
    console.log("Migrating from 1.0.0 to 1.1.0");

    // データ構造の変更例：
    // タスクに新しいフィールド "category" を追加

    const tasks = localStorage.getItem("tasks");
    if (tasks) {
      const taskList = JSON.parse(tasks);
      const updatedTasks = taskList.map((task) => ({
        ...task,
        category: task.category || "default", // 新しいフィールドにデフォルト値を設定
      }));
      localStorage.setItem("tasks", JSON.stringify(updatedTasks));
    }
  },
};
```

### ステップ 4: main.js のバージョン番号更新

```javascript
const APP_VERSION = "1.1.0";
```

### ステップ 5: コードの変更と テスト

新しい機能やバグ修正を実装し、十分にテストします。

```powershell
# 開発モードで起動（DevTools 有効）
npm run dev

# または通常起動
npm start
```

### ステップ 6: ビルドとリリース

```powershell
# Windows 用にビルド
npm run build:win

# macOS 用にビルド
npm run build:mac

# Linux 用にビルド
npm run build:linux
```

## マイグレーション関数の実装ガイド

### 基本テンプレート

```javascript
"1.0.0-to-1.1.0": async () => {
  console.log("Starting migration from 1.0.0 to 1.1.0");

  try {
    // 1. 古いデータを読み込む
    const oldData = localStorage.getItem("oldDataKey");

    // 2. データを変換
    const transformedData = transformDataStructure(oldData);

    // 3. 新しいデータを保存
    localStorage.setItem("newDataKey", JSON.stringify(transformedData));

    // 4. 古いデータを削除（必要に応じて）
    localStorage.removeItem("oldDataKey");

    console.log("Migration from 1.0.0 to 1.1.0 completed");
  } catch (error) {
    console.error("Migration failed:", error);
    throw error;
  }
},
```

### 具体例：フィールド追加

```javascript
"1.0.0-to-1.1.0": async () => {
  const tasks = JSON.parse(localStorage.getItem("tasks") || "[]");

  // 各タスクに "lastModified" フィールドを追加
  const updated = tasks.map((task) => ({
    ...task,
    lastModified: task.lastModified || new Date().toISOString(),
  }));

  localStorage.setItem("tasks", JSON.stringify(updated));
},
```

### 具体例：フィールド削除

```javascript
"1.1.0-to-1.2.0": async () => {
  const tasks = JSON.parse(localStorage.getItem("tasks") || "[]");

  // 古い "legacyField" フィールドを削除
  const updated = tasks.map((task) => {
    const { legacyField, ...cleanedTask } = task;
    return cleanedTask;
  });

  localStorage.setItem("tasks", JSON.stringify(updated));
},
```

### 具体例：ネストされたデータの変換

```javascript
"1.2.0-to-1.3.0": async () => {
  const sections = JSON.parse(localStorage.getItem("sections") || "[]");

  // 各セクションの構造を変更
  const updated = sections.map((section) => ({
    ...section,
    metadata: {
      createdAt: section.createdAt || new Date().toISOString(),
      updatedAt: section.updatedAt || new Date().toISOString(),
      archived: section.archived || false,
    },
  }));

  localStorage.setItem("sections", JSON.stringify(updated));
},
```

## バックアップシステムの利用

### 自動バックアップ

アプリは以下のタイミングで自動的にバックアップを作成します：

1. **バージョン更新時**

   - マイグレーション前に `auto-backup-before-{version}` が作成される

2. **復元前**
   - ユーザーがバックアップから復元する前に `before-restore` が作成される

### 手動バックアップ

renderer.js から以下の方法でバックアップを作成できます：

```javascript
// 手動バックアップを作成（console から実行可能）
await window.electronAPI.createBackup("my-backup-name");

// バックアップ一覧を取得
const backups = await window.electronAPI.listBackups();
console.log(backups);

// バックアップから復元
await window.electronAPI.restoreBackup("my-backup-name.json");
```

### バックアップデータの位置

```
~/.todo_app_data/backups/
├── auto-backup-before-1.1.0-2025-12-08T10-30-45-123Z.json
├── before-restore-2025-12-08T11-45-30-456Z.json
└── my-backup-name-2025-12-08T12-00-00-789Z.json
```

## テストチェックリスト

バージョンアップリリース前に以下をチェック：

- [ ] package.json のバージョンが更新されている
- [ ] main.js の APP_VERSION が更新されている
- [ ] マイグレーション関数が実装されている（必要な場合）
- [ ] マイグレーション関数が正常に動作することを確認
- [ ] 旧バージョンのデータで新バージョンが正常に動作する
- [ ] 自動バックアップが作成される
- [ ] 復元機能が正常に動作する
- [ ] すべての新機能が正常に動作する
- [ ] 既存機能が破損していない

## テスト方法

### ローカルテスト環境での検証

1. **古いバージョンのバックアップをコピー**

   ```powershell
   Copy-Item ~/.todo_app_data ~/.todo_app_data_backup -Recurse
   ```

2. **新バージョンでアプリを起動**

   ```powershell
   npm start
   ```

3. **マイグレーションが自動的に実行されることを確認**

   - DevTools で console を確認: `npm run dev`

4. **データが正常に保存されることを確認**

   - タスクを追加・編集・削除
   - アプリを終了して再起動
   - データが保持されていることを確認

5. **必要に応じて復元テスト**
   ```javascript
   // DevTools console から実行
   await window.electronAPI.restoreBackup("auto-backup-before-1.1.0-....json");
   ```

## トラブルシューティング

### マイグレーション失敗時

1. **自動バックアップから復元**

   ```javascript
   const backups = await window.electronAPI.listBackups();
   const autoBackup = backups.find((b) => b.filename.includes("auto-backup"));
   await window.electronAPI.restoreBackup(autoBackup.filename);
   ```

2. **ログを確認**
   ```powershell
   npm run dev  # DevTools を開いて console を確認
   ```

### データが見つからない場合

バージョンファイルの場所：

```
~/.todo_app_data/version.json
```

バージョン情報の確認：

```javascript
await window.electronAPI.getAppVersion();
```

## ベストプラクティス

### 1. 常にバックアップを作成

マイグレーション前に必ず自動バックアップが作成されます。

### 2. マイグレーション関数はべき等に

同じマイグレーション関数を複数回実行しても結果は同じになるように実装します。

### 3. エラーハンドリング

```javascript
try {
  // マイグレーション処理
} catch (error) {
  console.error("Migration error:", error);
  // 復元を促すメッセージをユーザーに表示
  throw error;
}
```

### 4. ロギング

マイグレーション過程を十分にログに記録します。

### 5. 段階的な展開

重大な変更の場合は、段階的にユーザーに展開します。

## バージョン履歴ファイル

`~/.todo_app_data/version.json`:

```json
{
  "version": "1.1.0",
  "lastUpdateDate": "2025-12-08T10:30:45.123Z",
  "upgradeHistory": [
    {
      "from": "0.0.0",
      "to": "1.0.0",
      "date": "2025-01-01T00:00:00.000Z"
    },
    {
      "from": "1.0.0",
      "to": "1.1.0",
      "date": "2025-12-08T10:30:45.123Z"
    }
  ]
}
```

## サポートされるマイグレーションチェーン

複数のバージョンを経由する場合、各ステップのマイグレーション関数が順番に実行されます：

```
1.0.0 → 1.1.0 → 1.2.0 → 2.0.0
```

各矢印の間でマイグレーション関数が実行されます。

## 関連ファイル

- `main.js` - Electron メインプロセス（バージョン管理、IPC ハンドラー）
- `js/version.js` - マイグレーション管理モジュール
- `preload.js` - IPC ブリッジ
- `renderer.js` - UI ロジック（バージョンチェック実装）
- `IMPLEMENTATION_SUMMARY.md` - データ永続化の詳細説明
