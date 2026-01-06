/**
 * Storage helpers
 * - localStorage load/save for buckets, sections, tasks, settings, collapse state
 * - bucket-specific persistence helpers
 */

// バケット一覧をローカルストレージから読み込み
function loadBuckets() {
  const stored = localStorage.getItem(BUCKETS_KEY);
  if (stored) {
    buckets = JSON.parse(stored);
  } else {
    // 初回起動時：既存のデータをデフォルトバケットに移行
    const defaultBucket = {
      id: Date.now(),
      name: localStorage.getItem(BUCKET_NAME_KEY) || "マイタスク",
      createdAt: new Date().toISOString(),
      isDefault: true,
    };
    buckets = [defaultBucket];
    saveBuckets();
  }
}

// バケット一覧をローカルストレージに保存
function saveBuckets() {
  localStorage.setItem(BUCKETS_KEY, JSON.stringify(buckets));
}

// 現在のバケットIDを読み込み
function loadCurrentBucket() {
  const stored = localStorage.getItem(CURRENT_BUCKET_KEY);
  if (stored) {
    currentBucketId = parseInt(stored, 10);
    // 存在しないバケットIDの場合は最初のバケットを選択
    if (!buckets.find((b) => b.id === currentBucketId)) {
      currentBucketId = buckets.length > 0 ? buckets[0].id : null;
      saveCurrentBucket();
    }
  } else if (buckets.length > 0) {
    currentBucketId = buckets[0].id;
    saveCurrentBucket();
  }
}

// 現在のバケットIDをローカルストレージに保存
function saveCurrentBucket() {
  if (currentBucketId !== null) {
    localStorage.setItem(CURRENT_BUCKET_KEY, String(currentBucketId));
  }
}

// バケット固有のデータを読み込み
function loadBucketData(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  const sectionsKey = `sections_${bucketId}`;
  const collapsedTasksKey = `collapsedTasks_${bucketId}`;
  const collapsedSectionsKey = `collapsedSections_${bucketId}`;
  const tagSetsKey = `tagSets_${bucketId}`;
  const currentTagSetKey = `currentTagSetId_${bucketId}`;

  // タスクを読み込み
  const storedTasks = localStorage.getItem(tasksKey);
  if (storedTasks) {
    tasks = JSON.parse(storedTasks);
  } else {
    // 旧データの移行（最初のバケットの場合）
    const oldTasks = localStorage.getItem(STORAGE_KEY);
    if (oldTasks && buckets.length > 0 && buckets[0].id === bucketId) {
      tasks = JSON.parse(oldTasks);
      saveBucketTasks(bucketId);
    } else {
      tasks = [];
    }
  }

  // セクションを読み込み
  const storedSections = localStorage.getItem(sectionsKey);
  if (storedSections) {
    sections = JSON.parse(storedSections);
  } else {
    // 旧データの移行
    const oldSections = localStorage.getItem(SECTIONS_STORAGE_KEY);
    if (oldSections && buckets.length > 0 && buckets[0].id === bucketId) {
      sections = JSON.parse(oldSections);
      saveBucketSections(bucketId);
    } else {
      sections = [
        {
          id: Date.now(),
          name: "マイタスク",
          createdAt: new Date().toISOString(),
          isDefault: true,
        },
      ];
      saveBucketSections(bucketId);
    }
  }

  // タグセットを読み込み
  const storedTagSets = localStorage.getItem(tagSetsKey);
  const storedCurrentTagSetId = localStorage.getItem(currentTagSetKey);
  if (storedTagSets) {
    tagSets = JSON.parse(storedTagSets);
    currentTagSetId = storedCurrentTagSetId
      ? parseInt(storedCurrentTagSetId)
      : tagSets[0]?.id;
  } else {
    // 旧データの移行（グローバルなタグセットがある場合、最初のバケットにコピー）
    const oldTagSets = localStorage.getItem(TAG_SETS_KEY);
    const oldCurrentTagSetId = localStorage.getItem(CURRENT_TAG_SET_KEY);
    if (oldTagSets && buckets.length > 0 && buckets[0].id === bucketId) {
      tagSets = JSON.parse(oldTagSets);
      currentTagSetId = oldCurrentTagSetId
        ? parseInt(oldCurrentTagSetId)
        : tagSets[0]?.id;
      saveBucketTagSets(bucketId);
    } else {
      // デフォルトのタグセットを作成
      tagSets = [
        {
          id: 1,
          name: "デフォルト",
          tags: [],
        },
      ];
      currentTagSetId = 1;
      saveBucketTagSets(bucketId);
    }
  }

  // 現在のセットのタグをtagsに設定
  const currentSet = tagSets.find((s) => s.id === currentTagSetId);
  tags = currentSet ? currentSet.tags : [];

  // 折りたたみ状態を読み込み
  const storedCollapsedTasks = localStorage.getItem(collapsedTasksKey);
  if (storedCollapsedTasks) {
    collapsedTasks = new Set(JSON.parse(storedCollapsedTasks));
  } else {
    collapsedTasks = new Set();
  }

  const storedCollapsedSections = localStorage.getItem(collapsedSectionsKey);
  if (storedCollapsedSections) {
    collapsedSections = new Set(JSON.parse(storedCollapsedSections));
  } else {
    collapsedSections = new Set();
  }

  savedCollapsedTasks = new Set(collapsedTasks);
  savedCollapsedSections = new Set(collapsedSections);
}

// バケットのタスクを保存
function saveBucketTasks(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  localStorage.setItem(tasksKey, JSON.stringify(tasks));
}

// バケットのセクションを保存
function saveBucketSections(bucketId) {
  const sectionsKey = `sections_${bucketId}`;
  localStorage.setItem(sectionsKey, JSON.stringify(sections));
}

// バケットのタグセットを保存
function saveBucketTagSets(bucketId) {
  const tagSetsKey = `tagSets_${bucketId}`;
  const currentTagSetKey = `currentTagSetId_${bucketId}`;
  localStorage.setItem(tagSetsKey, JSON.stringify(tagSets));
  localStorage.setItem(currentTagSetKey, currentTagSetId.toString());
}

// バケット名を読み込み
function loadBucketName() {
  const storedName = localStorage.getItem(BUCKET_NAME_KEY);
  if (storedName) {
    const h1 = document.querySelector(".header-title h1");
    if (h1) {
      h1.textContent = storedName;
    }
  }
}

// 設定を読み込み
function loadSettings() {
  const stored = localStorage.getItem(SETTINGS_KEY);
  if (stored) {
    try {
      appSettings = { ...appSettings, ...JSON.parse(stored) };
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
  }
  const checkbox = document.getElementById("showCompletedTasks");
  if (checkbox) {
    checkbox.checked = appSettings.showCompletedTasks;
  }
}

// 設定を保存
function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
}

// セクションをローカルストレージから読み込み
function loadSections() {
  const stored = localStorage.getItem(SECTIONS_STORAGE_KEY);
  if (stored) {
    sections = JSON.parse(stored);
  } else {
    sections = [
      {
        id: 1,
        name: "マイタスク",
        createdAt: new Date().toISOString(),
        isDefault: true,
      },
    ];
    saveSections();
  }
}

// セクションをローカルストレージに保存
function saveSections() {
  if (currentBucketId) {
    saveBucketSections(currentBucketId);
  }
  localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify(sections));
}

// タスクをローカルストレージから読み込み
function loadTasks() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    tasks = JSON.parse(stored);
    tasks.forEach((task) => {
      if (!task.sectionId && sections.length > 0) {
        task.sectionId = sections[0].id;
      }
    });
    saveTasks();
  } else {
    tasks = [];
    saveTasks();
  }
}

// タスクをローカルストレージに保存
function saveTasks() {
  if (currentBucketId) {
    saveBucketTasks(currentBucketId);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// 折りたたみ状態をローカルストレージから読み込み
function loadCollapsedState() {
  const storedCollapsedTasks = localStorage.getItem(COLLAPSED_TASKS_KEY);
  if (storedCollapsedTasks) {
    collapsedTasks = new Set(JSON.parse(storedCollapsedTasks));
  }

  const storedCollapsedSections = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
  if (storedCollapsedSections) {
    collapsedSections = new Set(JSON.parse(storedCollapsedSections));
  }

  savedCollapsedTasks = new Set(collapsedTasks);
  savedCollapsedSections = new Set(collapsedSections);
}

// 折りたたみ状態をローカルストレージに保存
function saveCollapsedState() {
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
