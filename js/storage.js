/**
 * ストレージモジュール
 * LocalStorageの操作を一元管理
 */

import {
  STORAGE_KEY,
  SECTIONS_STORAGE_KEY,
  COLLAPSED_TASKS_KEY,
  COLLAPSED_SECTIONS_KEY,
  BUCKET_NAME_KEY,
  SETTINGS_KEY,
  BUCKETS_KEY,
  CURRENT_BUCKET_KEY,
} from "./constants.js";

import {
  appSettings,
  setAppSettings,
  buckets,
  setBuckets,
  currentBucketId,
  setCurrentBucketId,
  tasks,
  setTasks,
  sections,
  setSections,
  collapsedTasks,
  setCollapsedTasks,
  collapsedSections,
  setCollapsedSections,
  savedCollapsedTasks,
  setSavedCollapsedTasks,
  savedCollapsedSections,
  setSavedCollapsedSections,
} from "./state.js";

/**
 * 設定を読み込み
 */
export function loadSettings() {
  const stored = localStorage.getItem(SETTINGS_KEY);
  if (stored) {
    try {
      setAppSettings(JSON.parse(stored));
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
  }
  // チェックボックスの状態を反映
  const checkbox = document.getElementById("showCompletedTasks");
  if (checkbox) {
    checkbox.checked = appSettings.showCompletedTasks;
  }
}

/**
 * 設定を保存
 */
export function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
}

/**
 * バケット一覧をローカルストレージから読み込み
 */
export function loadBuckets() {
  const stored = localStorage.getItem(BUCKETS_KEY);
  if (stored) {
    setBuckets(JSON.parse(stored));
  } else {
    // 初回起動時：既存のデータをデフォルトバケットに移行
    const defaultBucket = {
      id: Date.now(),
      name: localStorage.getItem(BUCKET_NAME_KEY) || "マイタスク",
      createdAt: new Date().toISOString(),
      isDefault: true,
    };
    setBuckets([defaultBucket]);
    saveBuckets();
  }
}

/**
 * バケット一覧をローカルストレージに保存
 */
export function saveBuckets() {
  localStorage.setItem(BUCKETS_KEY, JSON.stringify(buckets));
}

/**
 * 現在のバケットIDを読み込み
 */
export function loadCurrentBucket() {
  const stored = localStorage.getItem(CURRENT_BUCKET_KEY);
  if (stored) {
    const id = parseInt(stored, 10);
    // 存在しないバケットIDの場合は最初のバケットを選択
    if (!buckets.find((b) => b.id === id)) {
      setCurrentBucketId(buckets.length > 0 ? buckets[0].id : null);
      saveCurrentBucket();
    } else {
      setCurrentBucketId(id);
    }
  } else if (buckets.length > 0) {
    setCurrentBucketId(buckets[0].id);
    saveCurrentBucket();
  }
}

/**
 * 現在のバケットIDをローカルストレージに保存
 */
export function saveCurrentBucket() {
  if (currentBucketId !== null) {
    localStorage.setItem(CURRENT_BUCKET_KEY, String(currentBucketId));
  }
}

/**
 * バケット固有のデータを読み込み
 * @param {number} bucketId - バケットID
 */
export function loadBucketData(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  const sectionsKey = `sections_${bucketId}`;
  const collapsedTasksKey = `collapsedTasks_${bucketId}`;
  const collapsedSectionsKey = `collapsedSections_${bucketId}`;

  // タスクを読み込み
  const storedTasks = localStorage.getItem(tasksKey);
  if (storedTasks) {
    setTasks(JSON.parse(storedTasks));
  } else {
    // 旧データの移行（最初のバケットの場合）
    const oldTasks = localStorage.getItem(STORAGE_KEY);
    if (oldTasks && buckets.length > 0 && buckets[0].id === bucketId) {
      setTasks(JSON.parse(oldTasks));
      saveBucketTasks(bucketId);
    } else {
      setTasks([]);
    }
  }

  // セクションを読み込み
  const storedSections = localStorage.getItem(sectionsKey);
  if (storedSections) {
    setSections(JSON.parse(storedSections));
  } else {
    // 旧データの移行
    const oldSections = localStorage.getItem(SECTIONS_STORAGE_KEY);
    if (oldSections && buckets.length > 0 && buckets[0].id === bucketId) {
      setSections(JSON.parse(oldSections));
      saveBucketSections(bucketId);
    } else {
      setSections([
        {
          id: Date.now(),
          name: "マイタスク",
          createdAt: new Date().toISOString(),
          isDefault: true,
        },
      ]);
      saveBucketSections(bucketId);
    }
  }

  // 折りたたみ状態を読み込み
  const storedCollapsedTasks = localStorage.getItem(collapsedTasksKey);
  if (storedCollapsedTasks) {
    setCollapsedTasks(new Set(JSON.parse(storedCollapsedTasks)));
  } else {
    setCollapsedTasks(new Set());
  }

  const storedCollapsedSections = localStorage.getItem(collapsedSectionsKey);
  if (storedCollapsedSections) {
    setCollapsedSections(new Set(JSON.parse(storedCollapsedSections)));
  } else {
    setCollapsedSections(new Set());
  }

  setSavedCollapsedTasks(new Set(collapsedTasks));
  setSavedCollapsedSections(new Set(collapsedSections));
}

/**
 * バケットのタスクを保存
 * @param {number} bucketId - バケットID
 */
export function saveBucketTasks(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  localStorage.setItem(tasksKey, JSON.stringify(tasks));
}

/**
 * バケットのセクションを保存
 * @param {number} bucketId - バケットID
 */
export function saveBucketSections(bucketId) {
  const sectionsKey = `sections_${bucketId}`;
  localStorage.setItem(sectionsKey, JSON.stringify(sections));
}

/**
 * セクションをローカルストレージから読み込み
 */
export function loadSections() {
  const stored = localStorage.getItem(SECTIONS_STORAGE_KEY);
  if (stored) {
    setSections(JSON.parse(stored));
  } else {
    // 初回起動時のみデフォルトセクションを作成
    setSections([
      {
        id: 1,
        name: "マイタスク",
        createdAt: new Date().toISOString(),
        isDefault: true,
      },
    ]);
    saveSections();
  }
}

/**
 * セクションをローカルストレージに保存
 */
export function saveSections() {
  if (currentBucketId) {
    saveBucketSections(currentBucketId);
  }
  localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify(sections));
}

/**
 * タスクをローカルストレージから読み込み
 */
export function loadTasks() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    const loadedTasks = JSON.parse(stored);
    // 既存タスクにsectionIdがない場合、デフォルトセクションに割り当て
    loadedTasks.forEach((task) => {
      if (!task.sectionId && sections.length > 0) {
        task.sectionId = sections[0].id;
      }
    });
    setTasks(loadedTasks);
    saveTasks();
  } else {
    setTasks([]);
    saveTasks();
  }
}

/**
 * タスクをローカルストレージに保存
 */
export function saveTasks() {
  if (currentBucketId) {
    saveBucketTasks(currentBucketId);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

/**
 * 折りたたみ状態をローカルストレージから読み込み
 */
export function loadCollapsedState() {
  const storedCollapsedTasks = localStorage.getItem(COLLAPSED_TASKS_KEY);
  if (storedCollapsedTasks) {
    setCollapsedTasks(new Set(JSON.parse(storedCollapsedTasks)));
  }

  const storedCollapsedSections = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
  if (storedCollapsedSections) {
    setCollapsedSections(new Set(JSON.parse(storedCollapsedSections)));
  }

  // savedの状態も初期化
  setSavedCollapsedTasks(new Set(collapsedTasks));
  setSavedCollapsedSections(new Set(collapsedSections));
}

/**
 * 折りたたみ状態をローカルストレージに保存
 */
export function saveCollapsedState() {
  if (currentBucketId) {
    localStorage.setItem(
      `collapsedTasks_${currentBucketId}`,
      JSON.stringify([...collapsedTasks])
    );
    localStorage.setItem(
      `collapsedSections_${currentBucketId}`,
      JSON.stringify([...collapsedSections])
    );
  }
  localStorage.setItem(
    COLLAPSED_TASKS_KEY,
    JSON.stringify([...collapsedTasks])
  );
  localStorage.setItem(
    COLLAPSED_SECTIONS_KEY,
    JSON.stringify([...collapsedSections])
  );
}

/**
 * バケット名を読み込み
 */
export function loadBucketName() {
  const storedName = localStorage.getItem(BUCKET_NAME_KEY);
  if (storedName) {
    const h1 = document.querySelector(".header-title h1");
    if (h1) {
      h1.textContent = storedName;
    }
  }
}

/**
 * バケット内のタスク数を取得
 * @param {number} bucketId - バケットID
 * @returns {number} タスク数
 */
export function getTaskCountForBucket(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  const stored = localStorage.getItem(tasksKey);
  if (stored) {
    try {
      const bucketTasks = JSON.parse(stored);
      return bucketTasks.length;
    } catch (e) {
      return 0;
    }
  }
  return 0;
}

/**
 * バケット内のセクション数を取得
 * @param {number} bucketId - バケットID
 * @returns {number} セクション数
 */
export function getSectionCountForBucket(bucketId) {
  const sectionsKey = `sections_${bucketId}`;
  const stored = localStorage.getItem(sectionsKey);
  if (stored) {
    try {
      const bucketSections = JSON.parse(stored);
      return bucketSections.length;
    } catch (e) {
      return 0;
    }
  }
  // 現在のバケットの場合
  if (currentBucketId === bucketId) {
    return tasks.length;
  }
  return 0;
}
