# データ永続化実装サマリー

## 問題の概要

**症状**: デスクトップアプリを閉じて開き直すと、すべてのタスク記録が消失していた
**原因**: Electron の browser localStorage は信頼できない永続化を提供していない

## 実装した解決策

### 1. **main.js の修正** ✅ 完了

- Electron のメインプロセスに IPC ハンドラーを追加
- ファイルシステムベースの永続化を実装
- 3 つの IPC ハンドラーを追加:
  - `save-storage`: データをファイルに保存
  - `load-storage`: ファイルからデータを読み込み
  - `get-all-storage-keys`: 保存されたキーを列挙
- データ保存先: `~/.todo_app_data/` (ユーザーのホームディレクトリ)
- セキュリティ強化:
  - `contextIsolation: true` に設定
  - `nodeIntegration: false` に設定
  - preload.js 経由での通信

### 2. **preload.js の作成** ✅ 完了

- Electron の contextBridge を使用して、安全に IPC を公開
- `localStorage` の Proxy ポリフィルを実装
- すべての localStorage 呼び出しを自動的に IPC に変換
- キャッシュメカニズムで同期的な操作もサポート

### 3. **renderer.js の修正** ✅ 完了

- `init()` 関数を async に変更
- ストレージ初期化を待つようにアップデート
- エラーハンドリングを追加

## データフロー

### アプリ起動時:

1. preload.js が localStorage キャッシュを初期化
2. `window.electronAPI.initializeStorage()` が IPC で全データを読み込み
3. renderer.js の `init()` がローカルストレージから通常通りデータを読み込み
4. すべての読み込みがキャッシュから実行される（同期的）

### データ保存時:

1. renderer.js/storage.js が `localStorage.setItem()` を呼び出し
2. preload.js の Proxy が呼び出しをインターセプト
3. `ipcRenderer.invoke()` で main.js に送信
4. main.js が `~/.todo_app_data/` にファイルとして保存

## ファイル構造

```
~/.todo_app_data/
├── buckets.json              # バケット一覧
├── current_bucket_id.json    # 現在のバケットID
├── tasks.json                # デフォルトバケットのタスク
├── tasks_[bucketId].json    # 各バケットのタスク
├── sections.json             # デフォルトバケットのセクション
├── sections_[bucketId].json # 各バケットのセクション
└── [その他のストレージキー].json
```

## 変更ファイル一覧

### 修正されたファイル:

1. **main.js** (47 行 → 117 行)

   - IPC ハンドラー追加
   - ストレージディレクトリ管理
   - セキュリティ設定強化

2. **renderer.js**
   - `init()` 関数を async に変更
   - ストレージ初期化の待機処理追加

### 新規作成ファイル:

1. **preload.js** (新規作成)
   - localStorage Proxy ポリフィル
   - IPC ブリッジ実装
   - contextBridge 経由での安全な通信

### 変更なしファイル（互換性維持）:

- **renderer.js** の storage 関連コード (そのまま動作)
- **js/storage.js** (そのまま動作)
- **js/state.js** (そのまま動作)
- **package.json** (変更不要)

## テスト手順

1. **アプリケーションの起動**

   ```
   npm start
   ```

2. **データの永続化確認**

   - タスクを複数作成
   - セクションを追加
   - 新しいバケットを作成
   - アプリケーションを完全に終了
   - アプリケーションを再起動
   - ✅ すべてのタスク/セクション/バケットが保持されていることを確認

3. **ファイルシステムの確認**

   - `~/.todo_app_data/` にファイルが作成されていることを確認
   - JSON ファイルの内容が正しくエンコードされていることを確認

4. **エラーハンドリングの確認**
   - `~/.todo_app_data/` ディレクトリを削除してアプリを再起動
   - アプリが自動的にディレクトリを再作成すること
   - エラーなしで正常に起動すること

## 技術的な詳細

### Proxy ポリフィルの動作:

```javascript
// renderer.js からの呼び出し:
localStorage.setItem("tasks", JSON.stringify(data));

// preload.js の Proxy が以下に変換:
window.ipcRenderer.invoke(
  "save-storage",
  "tasks",
  JSON.parse(JSON.stringify(data))
);

// main.js でファイルに保存:
fs.writeFileSync("~/.todo_app_data/tasks.json", JSON.stringify(data));
```

### 同期性の確保:

- localStorage の API は同期的だが、IPC は非同期
- preload.js でキャッシュを使用して同期的なアクセスをサポート
- 背景で非同期に IPC を実行

### セキュリティの改善:

- **以前**: `nodeIntegration: true`, `contextIsolation: false`
  - 危険: Renderer プロセスが Node.js API に直接アクセス可能
- **現在**: `nodeIntegration: false`, `contextIsolation: true`
  - 安全: Preload スクリプト経由でのみ IPC を公開

## トラブルシューティング

### データが保存されない場合:

1. ファイアウォール設定を確認
2. `~/.todo_app_data/` のディレクトリ権限を確認
3. `--dev` フラグで DevTools を開いて console を確認
   ```
   npm run dev
   ```

### IPC エラーが発生する場合:

1. preload.js が正しくロードされているか確認
2. contextIsolation が true に設定されているか確認
3. IPC チャンネル名が一致しているか確認

## 互換性

- **Electron バージョン**: 28.0.0 以上
- **OS**: Windows, macOS, Linux (テスト推奨)
- **Node.js**: 14.0.0 以上

## パフォーマンスへの影響

- データ読み込み: 初回起動時に一度だけ IPC を実行 (ほぼ無視できる)
- データ保存: 非同期なので UI をブロックしない
- メモリ: キャッシュのため追加メモリ使用 (最小限)

## 今後の改善案

1. ファイル圧縮 (大規模データの場合)
2. データベース化 (SQLite など)
3. バージョン管理 (マイグレーション対応)
4. 自動バックアップ機能
5. データの同期機能 (複数デバイス間)
