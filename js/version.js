/**
 * バージョン管理とマイグレーションモジュール
 * アプリケーションのバージョンアップ対応とデータの互換性維持
 */

/**
 * マイグレーション関数の定義
 * 各バージョン間のデータ変換処理を実装
 */
const migrations = {
  // 例: 1.0.0 から 1.1.0 へのマイグレーション
  // "1.0.0-to-1.1.0": async () => {
  //   console.log("Migrating from 1.0.0 to 1.1.0");
  //   // ここにデータ変換処理を記述
  // },
  // 例: 1.1.0 から 1.2.0 へのマイグレーション
  // "1.1.0-to-1.2.0": async () => {
  //   console.log("Migrating from 1.1.0 to 1.2.0");
  //   // ここにデータ変換処理を記述
  // },
};

/**
 * 現在のアプリバージョンを取得
 */
export async function getCurrentAppVersion() {
  try {
    const versionInfo = await window.electronAPI.getAppVersion();
    return versionInfo.version;
  } catch (error) {
    console.error("Failed to get app version:", error);
    return "1.0.0";
  }
}

/**
 * バージョン更新時のマイグレーション実行
 */
export async function runMigration(fromVersion, toVersion) {
  try {
    console.log(`Running migration from ${fromVersion} to ${toVersion}`);

    // バックアップを作成
    const backupResult = await window.electronAPI.createBackup(
      `auto-backup-before-${toVersion}`
    );
    if (!backupResult.success) {
      console.warn("Failed to create automatic backup:", backupResult.error);
    } else {
      console.log("Automatic backup created:", backupResult.filename);
    }

    // マイグレーション関数が存在する場合は実行
    const migrationKey = `${fromVersion}-to-${toVersion}`;
    if (migrations[migrationKey]) {
      await migrations[migrationKey]();
      console.log(`Migration ${migrationKey} completed`);
    } else {
      console.log(`No specific migration defined for ${migrationKey}`);
    }

    return {
      success: true,
      message: `Successfully migrated from ${fromVersion} to ${toVersion}`,
    };
  } catch (error) {
    console.error("Migration failed:", error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * アプリケーション初期化時のバージョンチェック
 */
export async function checkAndPerformMigration(storedVersion) {
  try {
    const currentVersion = await getCurrentAppVersion();

    // バージョンチェック
    const migrationResult = await window.electronAPI.checkMigration(
      storedVersion
    );

    if (migrationResult.needsMigration) {
      console.log(
        `Version mismatch: stored=${storedVersion}, current=${currentVersion}`
      );
      const result = await runMigration(
        migrationResult.fromVersion,
        migrationResult.toVersion
      );
      return result;
    }

    return { success: true, migrationNeeded: false };
  } catch (error) {
    console.error("Failed to check and perform migration:", error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * バックアップを作成（ユーザーから呼び出し可能）
 */
export async function createManualBackup(filename = "manual-backup") {
  try {
    const result = await window.electronAPI.createBackup(filename);
    return result;
  } catch (error) {
    console.error("Failed to create backup:", error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * バックアップ一覧を取得
 */
export async function getBackupList() {
  try {
    const backups = await window.electronAPI.listBackups();
    return backups;
  } catch (error) {
    console.error("Failed to get backup list:", error);
    return [];
  }
}

/**
 * バックアップを復元
 */
export async function restoreFromBackup(backupFilename) {
  try {
    // 復元前に現在のデータをバックアップ
    const beforeRestore = await window.electronAPI.createBackup(
      "before-restore"
    );

    if (!beforeRestore.success) {
      console.warn(
        "Failed to create backup before restore:",
        beforeRestore.error
      );
    }

    // バックアップを復元
    const result = await window.electronAPI.restoreBackup(backupFilename);
    return result;
  } catch (error) {
    console.error("Failed to restore backup:", error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * マイグレーション関数を登録（プラグインシステム）
 * 新しいバージョンへのマイグレーション処理を追加できます
 *
 * 使用例:
 * registerMigration("1.0.0-to-1.1.0", async () => {
 *   // データ変換処理
 * });
 */
export function registerMigration(migrationKey, migrationFunction) {
  if (typeof migrationFunction !== "function") {
    throw new Error("Migration function must be a function");
  }
  migrations[migrationKey] = migrationFunction;
  console.log(`Migration registered: ${migrationKey}`);
}

/**
 * 登録済みマイグレーション一覧を取得
 */
export function getRegisteredMigrations() {
  return Object.keys(migrations);
}
