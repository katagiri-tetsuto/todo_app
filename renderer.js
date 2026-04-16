/**
 * Planner - タスク管理アプリケーション
 *
 * このファイルはアプリケーションのメインロジックを含みます。
 * コアの定数・状態は renderer-core.js で定義。
 */

// バージョン管理モジュールのインポート（必要に応じて）
// import * as versionManager from './js/version.js';

/* =============================================================================
   3. 初期化 (Init)
   ============================================================================= */
async function init() {
  // ストレージの初期化を待つ
  if (window.electronAPI && window.electronAPI.initializeStorage) {
    await window.electronAPI.initializeStorage();
  }

  // バージョンチェックと必要に応じてマイグレーションを実行
  try {
    const storedVersion = localStorage.getItem("app_version") || "1.0.0";
    const currentAppVersion = await window.electronAPI.getAppVersion();

    if (storedVersion !== currentAppVersion.version) {
      console.log(
        `App version changed: ${storedVersion} -> ${currentAppVersion.version}`,
      );

      // 自動バックアップを作成して、バージョン更新を記録
      localStorage.setItem("app_version", currentAppVersion.version);
    }
  } catch (error) {
    console.warn("Failed to check app version:", error);
  }

  loadBuckets();
  loadCurrentBucket();
  loadSettings();

  // バケット固有のデータを読み込み（タグセット含む）
  if (currentBucketId) {
    loadBucketData(currentBucketId);
  } else {
    loadSections();
    loadTasks();
    loadCollapsedState();
    // バケットがない場合は旧データのマイグレーション
    loadTags();
  }

  // タグUIを初期化
  renderTagSetSelector();
  renderTagList();
  renderTagFilterOptions();

  loadBucketName();
  renderFilterTabs();
  renderSections();
  setupFilterPanelClickOutside();
  setupSectionDragAndDrop();
  setupTaskDragAndDrop();
  setupBucketNameEdit();
  renderHeaderIcon();
  setupHomeIconClick();
  updateDashboard();

  // 初期ビューを設定（カンバンを非表示にする）
  switchView(currentView);
}

/* =============================================================================
   5. バケット管理 (Bucket)
   ============================================================================= */

/**
 * 新しいバケットを作成
 * @param {string} name - バケット名
 * @returns {object} 作成されたバケット
 */
function createNewBucket(name) {
  const bucket = {
    id: Date.now(),
    name: name || "新しいバケット",
    createdAt: new Date().toISOString(),
    isDefault: false,
  };
  buckets.push(bucket);
  saveBuckets();

  // 新しいバケット用のデフォルトセクションを作成
  const defaultSection = {
    id: Date.now() + 1,
    name: "マイタスク",
    createdAt: new Date().toISOString(),
    isDefault: true,
  };
  localStorage.setItem(
    `sections_${bucket.id}`,
    JSON.stringify([defaultSection]),
  );
  localStorage.setItem(`tasks_${bucket.id}`, JSON.stringify([]));

  return bucket;
}

// バケットを切り替え
function switchBucket(bucketId) {
  const bucket = buckets.find((b) => b.id === bucketId);
  if (!bucket) return;

  currentBucketId = bucketId;
  saveCurrentBucket();

  const h1 = document.querySelector(".header-title h1");
  if (h1) {
    h1.textContent = bucket.name;
  }
  localStorage.setItem(BUCKET_NAME_KEY, bucket.name);

  loadBucketData(bucketId);
  closeBucketList();
  renderFilterTabs();

  // タグUIを更新
  renderTagSetSelector();
  renderTagList();
  renderTagFilterOptions();

  // タグフィルターをクリア（バケットが変わったため）
  activeFilters.tag.clear();
  updateFilterCounts();

  renderSections();
  updateDashboard();
}

// バケットを削除
function deleteBucket(bucketId) {
  const bucket = buckets.find((b) => b.id === bucketId);
  if (!bucket) return;

  // デフォルトバケットは削除できない
  if (bucket.isDefault) {
    alert("デフォルトバケットは削除できません。");
    return;
  }

  if (
    !confirm(
      `「${bucket.name}」を削除しますか？\nこのバケット内のすべてのタスクとセクションも削除されます。`,
    )
  ) {
    return;
  }

  // バケットに関連するデータを削除
  localStorage.removeItem(`tasks_${bucketId}`);
  localStorage.removeItem(`sections_${bucketId}`);
  localStorage.removeItem(`collapsedTasks_${bucketId}`);
  localStorage.removeItem(`collapsedSections_${bucketId}`);
  localStorage.removeItem(`tagSets_${bucketId}`);
  localStorage.removeItem(`currentTagSetId_${bucketId}`);

  // バケット一覧から削除
  buckets = buckets.filter((b) => b.id !== bucketId);
  saveBuckets();

  // 削除されたバケットが選択中だった場合は別のバケットを選択
  if (currentBucketId === bucketId) {
    const newBucket = buckets[0];
    if (newBucket) {
      switchBucket(newBucket.id);
    }
  }

  renderBucketList();
}

// バケット名を更新
function updateBucketName(bucketId, newName) {
  const bucket = buckets.find((b) => b.id === bucketId);
  if (!bucket) return;

  bucket.name = newName || bucket.name || "無題のバケット";
  saveBuckets();

  // 現在のバケットの場合はヘッダーも更新
  if (currentBucketId === bucketId) {
    const h1 = document.querySelector(".header-title h1");
    if (h1) {
      h1.textContent = bucket.name;
    }
    localStorage.setItem(BUCKET_NAME_KEY, bucket.name);
  }

  renderBucketList();
}

// ホームアイコンのクリックイベントを設定
function setupHomeIconClick() {
  const headerIcon = document.getElementById("headerIcon");
  if (headerIcon) {
    headerIcon.style.cursor = "pointer";
    headerIcon.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBucketList();
    });
  }
}

// バケット一覧の表示/非表示を切り替え
function toggleBucketList() {
  const existingOverlay = document.getElementById("bucketListOverlay");
  if (existingOverlay) {
    closeBucketList();
  } else {
    showBucketList();
  }
}

// バケット一覧を閉じる
function closeBucketList() {
  const overlay = document.getElementById("bucketListOverlay");
  if (overlay) {
    overlay.classList.remove("show");
    setTimeout(() => {
      overlay.remove();
    }, 200);
  }
}

// バケット一覧をレンダリング（更新）
function renderBucketList() {
  const content = document.getElementById("bucketListContent");
  if (!content) return;

  if (buckets.length === 0) {
    content.innerHTML =
      '<div class="bucket-list-empty">バケットがありません</div>';
    return;
  }

  content.innerHTML = `
    <div class="bucket-cards-grid">
      ${buckets
        .map((bucket) => {
          const isActive = currentBucketId === bucket.id;
          const taskCount = getTaskCountForBucket(bucket.id);
          const sectionCount = getSectionCountForBucket(bucket.id);
          const createdDate = new Date(bucket.createdAt).toLocaleDateString(
            "ja-JP",
          );
          return `
            <div class="bucket-card ${
              isActive ? "active" : ""
            }" data-bucket-id="${bucket.id}" onclick="switchBucket(${
              bucket.id
            })">
              <div class="bucket-card-header">
                <div class="bucket-card-icon">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/>
                    <path d="M18 14h-8"/>
                    <path d="M15 18h-5"/>
                    <path d="M10 6h8v4h-8V6Z"/>
                  </svg>
                </div>
                <div class="bucket-card-actions">
                  <button class="bucket-card-edit" onclick="event.stopPropagation(); editBucketName(${
                    bucket.id
                  })" title="名前を編集">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                  </button>
                  ${
                    !bucket.isDefault
                      ? `<button class="bucket-card-delete" onclick="event.stopPropagation(); deleteBucket(${bucket.id})" title="削除">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                      </button>`
                      : ""
                  }
                </div>
              </div>
              <div class="bucket-card-body">
                <h3 class="bucket-card-name">${escapeHtml(bucket.name)}</h3>
              </div>
              <div class="bucket-card-stats">
                <div class="bucket-stat">
                  <span class="bucket-stat-value">${taskCount}</span>
                  <span class="bucket-stat-label">タスク</span>
                </div>
                <div class="bucket-stat">
                  <span class="bucket-stat-value">${sectionCount}</span>
                  <span class="bucket-stat-label">セクション</span>
                </div>
              </div>
              <div class="bucket-card-footer">
                <span class="bucket-card-date">作成日: ${createdDate}</span>
                ${
                  isActive
                    ? '<span class="bucket-card-current">使用中</span>'
                    : ""
                }
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

// バケット一覧を表示
function showBucketList() {
  // オーバーレイを作成
  const overlay = document.createElement("div");
  overlay.className = "bucket-list-overlay";
  overlay.id = "bucketListOverlay";
  overlay.onclick = (e) => {
    if (e.target === overlay) {
      closeBucketList();
    }
  };

  overlay.innerHTML = `
    <div class="bucket-list-modal">
      <div class="bucket-list-header">
        <h2>バケット一覧</h2>
        <button class="bucket-list-close" onclick="closeBucketList()">×</button>
      </div>
      <div class="bucket-list-content" id="bucketListContent">
      </div>
      <div class="bucket-list-footer">
        <button class="bucket-add-btn" onclick="addNewBucketFromList()">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
          新しいバケットを追加
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // コンテンツをレンダリング
  renderBucketList();

  // アニメーション用に少し遅延
  setTimeout(() => {
    overlay.classList.add("show");
  }, 10);
}

// バケット内のタスク数を取得（未完了かつ子タスクを持たないタスクのみカウント）
function getTaskCountForBucket(bucketId) {
  const tasksKey = `tasks_${bucketId}`;
  const stored = localStorage.getItem(tasksKey);
  if (stored) {
    try {
      const bucketTasks = JSON.parse(stored);
      // 未完了のタスクのみを対象とする
      const incompleteTasks = bucketTasks.filter((t) => !t.completed);
      // 子タスクを持つタスクのIDを収集（未完了タスクの中で）
      const parentIds = new Set(
        incompleteTasks.filter((t) => t.parentId).map((t) => t.parentId),
      );
      // 未完了かつ子タスクを持たないタスクのみカウント
      return incompleteTasks.filter((t) => !parentIds.has(t.id)).length;
    } catch (e) {
      return 0;
    }
  }
  return 0;
}

// バケット内のセクション数を取得
function getSectionCountForBucket(bucketId) {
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

// 新しいバケットを追加（バケット一覧から）
function addNewBucketFromList() {
  const bucket = createNewBucket("新しいバケット");
  renderBucketList();

  // 新しいバケットの名前をすぐに編集モードにする
  setTimeout(() => {
    editBucketName(bucket.id);
  }, 50);
}

// バケット名を編集
function editBucketName(bucketId) {
  const bucket = buckets.find((b) => b.id === bucketId);
  if (!bucket) return;

  // カード形式を優先して検索
  let card = document.querySelector(
    `.bucket-card[data-bucket-id="${bucketId}"]`,
  );
  let nameElement = card ? card.querySelector(".bucket-card-name") : null;

  // リスト形式にフォールバック
  if (!nameElement) {
    const item = document.querySelector(
      `.bucket-list-item[data-bucket-id="${bucketId}"]`,
    );
    nameElement = item ? item.querySelector(".bucket-item-name") : null;
  }

  if (!nameElement) return;

  // 既に編集中なら何もしない
  if (nameElement.querySelector("input")) return;

  const currentName = bucket.name;
  const input = document.createElement("input");
  input.type = "text";
  input.value = currentName;
  input.className = "bucket-name-edit-input";

  nameElement.innerHTML = "";
  nameElement.appendChild(input);
  input.focus();
  input.select();

  const saveAndClose = () => {
    const newName = input.value.trim() || "無題のバケット";
    updateBucketName(bucketId, newName);
  };

  input.addEventListener("blur", saveAndClose);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      renderBucketList();
    }
  });
}

// ビュー切り替え
function switchView(view) {
  currentView = view;

  // タブのアクティブ状態を更新
  document.querySelectorAll(".view-tab").forEach((tab) => {
    if (tab.dataset.view === view) {
      tab.classList.add("active");
    } else {
      tab.classList.remove("active");
    }
  });

  // コンテナの表示を切り替え
  const sectionsContainer = document.getElementById("sectionsContainer");
  const dashboardContainer = document.getElementById("dashboardContainer");
  const kanbanContainer = document.getElementById("kanbanContainer");
  const filterBar = document.querySelector(
    ".filter-bar:not(.kanban-filter-bar):not(.dashboard-filter-bar)",
  );
  const kanbanFilterBar = document.getElementById("kanbanFilterBar");
  const dashboardFilterBar = document.getElementById("dashboardFilterBar");

  if (view === "dashboard") {
    if (sectionsContainer) sectionsContainer.style.display = "none";
    if (dashboardContainer) dashboardContainer.classList.add("active");
    if (kanbanContainer) kanbanContainer.style.display = "none";
    if (filterBar) filterBar.style.display = "none";
    if (kanbanFilterBar) kanbanFilterBar.style.display = "none";
    if (dashboardFilterBar) dashboardFilterBar.style.display = "flex";
    updateDashboard();
  } else if (view === "list") {
    if (sectionsContainer) sectionsContainer.style.display = "block";
    if (dashboardContainer) dashboardContainer.classList.remove("active");
    if (kanbanContainer) kanbanContainer.style.display = "none";
    if (filterBar) filterBar.style.display = "flex";
    if (kanbanFilterBar) kanbanFilterBar.style.display = "none";
    if (dashboardFilterBar) dashboardFilterBar.style.display = "none";
  } else if (view === "board") {
    // カンバンビュー
    if (sectionsContainer) sectionsContainer.style.display = "none";
    if (dashboardContainer) dashboardContainer.classList.remove("active");
    if (kanbanContainer) kanbanContainer.style.display = "flex";
    if (filterBar) filterBar.style.display = "none";
    if (kanbanFilterBar) kanbanFilterBar.style.display = "flex";
    if (dashboardFilterBar) dashboardFilterBar.style.display = "none";
    renderKanban();
  }
}

// ヘッダーアイコンを描画（Lucide Icons - House）
function renderHeaderIcon() {
  const headerIcon = document.getElementById("headerIcon");
  if (headerIcon) {
    headerIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
  }
}

// 完了タスク表示のトグル
function toggleShowCompletedTasks() {
  const checkbox = document.getElementById("showCompletedTasks");
  if (checkbox) {
    appSettings.showCompletedTasks = checkbox.checked;
    saveSettings();
    renderSections();
  }
}

// バケット名の編集機能をセットアップ
function setupBucketNameEdit() {
  const h1 = document.querySelector(".header-title h1");
  if (!h1) return;

  h1.addEventListener("click", () => {
    // 既に編集中なら何もしない
    if (h1.querySelector("input")) return;

    const currentName = h1.textContent;
    const input = document.createElement("input");
    input.type = "text";
    input.value = currentName;
    input.className = "bucket-name-input";

    h1.textContent = "";
    h1.appendChild(input);
    input.focus();
    input.select();

    const saveAndClose = () => {
      const newName = input.value.trim() || "マイタスク";
      h1.textContent = newName;
      localStorage.setItem(BUCKET_NAME_KEY, newName);

      // バケット一覧のデータも更新
      if (currentBucketId) {
        updateBucketName(currentBucketId, newName);
      }
    };

    input.addEventListener("blur", saveAndClose);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        h1.textContent = currentName;
        input.removeEventListener("blur", saveAndClose);
      }
    });
  });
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

  // savedの状態も初期化
  savedCollapsedTasks = new Set(collapsedTasks);
  savedCollapsedSections = new Set(collapsedSections);
}

// 折りたたみ状態をローカルストレージに保存
function saveCollapsedState() {
  if (currentBucketId) {
    localStorage.setItem(
      `collapsedTasks_${currentBucketId}`,
      JSON.stringify([...collapsedTasks]),
    );
    localStorage.setItem(
      `collapsedSections_${currentBucketId}`,
      JSON.stringify([...collapsedSections]),
    );
  }
  localStorage.setItem(
    COLLAPSED_TASKS_KEY,
    JSON.stringify([...collapsedTasks]),
  );
  localStorage.setItem(
    COLLAPSED_SECTIONS_KEY,
    JSON.stringify([...collapsedSections]),
  );
}

// フィルタータブをレンダリング
function renderFilterTabs() {
  const filterTabsContainer = document.querySelector(".filter-tabs");
  const sectionTabs = sections
    .map(
      (section) =>
        `<button class="filter-tab section-filter${
          currentSectionFilter === section.id ? " active" : ""
        }" data-section-id="${section.id}" onclick="filterBySection(${
          section.id
        })">${escapeHtml(section.name)}</button>`,
    )
    .join("");

  filterTabsContainer.innerHTML = `
    <button class="filter-tab${
      currentSectionFilter === "all" ? " active" : ""
    }" data-filter="all" onclick="filterBySection('all')">すべて</button>
    ${sectionTabs}
  `;

  // スクロールボタンの状態を更新
  updateFilterScrollButtons();

  // セクションフィルター選択時はセクション追加ボタンを無効化
  const addSectionBtn = document.getElementById("addSectionBtn");
  if (addSectionBtn) {
    if (currentSectionFilter !== "all") {
      addSectionBtn.disabled = true;
      addSectionBtn.classList.add("disabled");
    } else {
      addSectionBtn.disabled = false;
      addSectionBtn.classList.remove("disabled");
    }
  }
}

// セクションでフィルター
function filterBySection(sectionId) {
  // 「すべて」から他のフィルターに切り替える場合、現在の折りたたみ状態を保存
  if (currentSectionFilter === "all" && sectionId !== "all") {
    savedCollapsedTasks = new Set(collapsedTasks);
    savedCollapsedSections = new Set(collapsedSections);
  }

  // 「すべて」に戻る場合、保存していた折りたたみ状態を復元
  if (sectionId === "all" && currentSectionFilter !== "all") {
    collapsedTasks = new Set(savedCollapsedTasks);
    collapsedSections = new Set(savedCollapsedSections);
  }

  currentSectionFilter = sectionId;

  // 「すべて」以外のフィルターの場合、対象セクションとすべてのタスクを展開
  if (sectionId !== "all") {
    collapsedSections.delete(sectionId);
    // セクション内のすべてのタスクの折りたたみを解除
    tasks
      .filter((t) => t.sectionId === sectionId)
      .forEach((t) => collapsedTasks.delete(t.id));
  }

  renderFilterTabs();
  renderSections();
}

// セクションをローカルストレージから読み込み
function loadSections() {
  const stored = localStorage.getItem(SECTIONS_STORAGE_KEY);
  if (stored) {
    sections = JSON.parse(stored);
    // 保存されたセクションをそのまま使用（デフォルトセクションの強制追加はしない）
  } else {
    // 初回起動時のみデフォルトセクションを作成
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

/* =============================================================================
   タグ管理 (Tags)
   ============================================================================= */

// タグセットを読み込み
function loadTagSets() {
  const stored = localStorage.getItem(TAG_SETS_KEY);
  const storedCurrentId = localStorage.getItem(CURRENT_TAG_SET_KEY);

  if (stored) {
    tagSets = JSON.parse(stored);
    currentTagSetId = storedCurrentId
      ? parseInt(storedCurrentId)
      : tagSets[0]?.id;
  } else {
    // デフォルトのタグセットを作成（タグは空）
    tagSets = [
      {
        id: 1,
        name: "デフォルト",
        tags: [],
      },
    ];
    currentTagSetId = 1;
    saveTagSets();
  }

  // 現在のセットのタグをtagsに設定
  updateCurrentTags();
}

// 現在のタグセットのタグをtags変数に反映
function updateCurrentTags() {
  const currentSet = tagSets.find((s) => s.id === currentTagSetId);
  tags = currentSet ? currentSet.tags : [];
}

// タグセットを保存（バケット単位）
function saveTagSets() {
  if (currentBucketId) {
    saveBucketTagSets(currentBucketId);
  }
}

// タグを読み込み（後方互換性のため残す）
function loadTags() {
  // 旧形式のタグデータがある場合はマイグレーション
  const oldTags = localStorage.getItem(TAGS_KEY);
  if (oldTags && !localStorage.getItem(TAG_SETS_KEY)) {
    const parsedTags = JSON.parse(oldTags);
    tagSets = [
      {
        id: 1,
        name: "デフォルト",
        tags: parsedTags,
      },
    ];
    currentTagSetId = 1;
    saveTagSets();
    localStorage.removeItem(TAGS_KEY);
  }

  loadTagSets();
}

// タグを保存
function saveTags() {
  const currentSet = tagSets.find((s) => s.id === currentTagSetId);
  if (currentSet) {
    currentSet.tags = tags;
    saveTagSets();
  }
}

// タグセットを切り替え
function switchTagSet(setId) {
  currentTagSetId = parseInt(setId);
  updateCurrentTags();
  saveTagSets();
  renderTagList();
  renderTagSetSelector();

  // タグフィルターをクリア（タグセットが変わったため）
  activeFilters.tag.clear();
  renderTagFilterOptions();
  updateFilterCounts();

  renderSections();
}

// 新しいタグセットを追加
function addNewTagSet() {
  const name = prompt(
    "新しいタグセットの名前を入力してください:",
    "新しいセット",
  );
  if (!name) return;

  const newSet = {
    id: Date.now(),
    name: name,
    tags: [],
  };

  tagSets.push(newSet);
  currentTagSetId = newSet.id;
  updateCurrentTags();
  saveTagSets();
  renderTagSetSelector();
  renderTagList();
}

// 現在のタグセットを削除
function deleteCurrentTagSet() {
  if (tagSets.length <= 1) {
    alert("最後のタグセットは削除できません。");
    return;
  }

  const currentSet = tagSets.find((s) => s.id === currentTagSetId);
  if (!confirm(`タグセット「${currentSet.name}」を削除しますか？`)) return;

  // このセットのタグを使用しているタスクからタグを削除
  const tagIds = currentSet.tags.map((t) => t.id);
  tasks.forEach((task) => {
    if (tagIds.includes(task.tagId)) {
      task.tagId = null;
    }
  });
  saveTasks();

  tagSets = tagSets.filter((s) => s.id !== currentTagSetId);
  currentTagSetId = tagSets[0].id;
  updateCurrentTags();
  saveTagSets();
  renderTagSetSelector();
  renderTagList();
  renderSections();
}

// タグセットセレクターをレンダリング
function renderTagSetSelector() {
  const selectEl = document.getElementById("tagSetSelect");
  if (!selectEl) return;

  selectEl.innerHTML = tagSets
    .map(
      (set) => `
      <option value="${set.id}" ${set.id === currentTagSetId ? "selected" : ""}>
        ${escapeHtml(set.name)}
      </option>
    `,
    )
    .join("");
}

// 現在のタグセット名を変更
function renameCurrentTagSet() {
  const currentSet = tagSets.find((s) => s.id === currentTagSetId);
  if (!currentSet) return;

  const newName = prompt(
    "タグセットの新しい名前を入力してください:",
    currentSet.name,
  );
  if (!newName || newName.trim() === "") return;

  currentSet.name = newName.trim();
  saveTagSets();
  renderTagSetSelector();
}

// タグ管理モーダルを開く
function openTagManager() {
  const overlay = document.getElementById("tagManagerOverlay");
  overlay.classList.add("active");
  renderTagSetSelector();
  renderTagList();
}

// タグ管理モーダルを閉じる
function closeTagManager(event) {
  if (event && event.target !== event.currentTarget) return;
  const overlay = document.getElementById("tagManagerOverlay");
  overlay.classList.remove("active");
}

// タグリストをレンダリング
function renderTagList() {
  const listEl = document.getElementById("tagList");
  if (!listEl) return;

  listEl.innerHTML = tags
    .map(
      (tag) => `
    <div class="tag-item" data-tag-id="${tag.id}">
      <span class="tag-icon-preview" style="color: ${tag.color}">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
      </span>
      <input type="color" class="tag-color-input" value="${tag.color}" 
        onchange="updateTagColor(${tag.id}, this.value)" title="色を変更">
      <input type="text" class="tag-name-input" value="${escapeHtml(tag.name)}" 
        onchange="updateTagName(${tag.id}, this.value)" 
        onkeydown="if(event.key==='Enter'){this.blur();}" maxlength="20">
      <button class="tag-delete-btn" onclick="deleteTag(${
        tag.id
      })" title="削除">×</button>
    </div>
  `,
    )
    .join("");
}

// 新しいタグ追加を開始
function startAddingTag() {
  const defaultColors = [
    "#ef4444",
    "#f97316",
    "#eab308",
    "#22c55e",
    "#3b82f6",
    "#8b5cf6",
    "#ec4899",
  ];
  const randomColor =
    defaultColors[Math.floor(Math.random() * defaultColors.length)];

  const newTag = {
    id: Date.now(),
    name: "新しいタグ",
    color: randomColor,
  };

  tags.push(newTag);
  saveTags();
  renderTagList();

  // 追加後、新しいタグの名前入力にフォーカス
  setTimeout(() => {
    const newTagInput = document.querySelector(
      `.tag-item[data-tag-id="${newTag.id}"] .tag-name-input`,
    );
    if (newTagInput) {
      newTagInput.select();
      newTagInput.focus();
    }
  }, 50);
}

// タグ名を更新
function updateTagName(tagId, newName) {
  const tag = tags.find((t) => t.id === tagId);
  if (tag) {
    tag.name = newName.trim() || tag.name;
    saveTags();
    renderSections();
  }
}

// タグ色を更新
function updateTagColor(tagId, newColor) {
  const tag = tags.find((t) => t.id === tagId);
  if (tag) {
    tag.color = newColor;
    saveTags();
    renderTagList();
    renderSections();
  }
}

// タグを削除
function deleteTag(tagId) {
  if (!confirm("このタグを削除しますか？タスクからもタグが削除されます。"))
    return;

  tags = tags.filter((t) => t.id !== tagId);
  saveTags();

  // タスクからこのタグを削除
  tasks.forEach((task) => {
    if (task.tagId === tagId) {
      task.tagId = null;
    }
  });
  saveTasks();

  renderTagList();
  renderTagFilterOptions();
  renderSections();
}

// タグフィルターオプションをレンダリング
function renderTagFilterOptions() {
  const container = document.getElementById("tagFilterOptions");
  if (!container) return;

  const tagIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>`;

  let html = `
    <label class="filter-option">
      <input type="checkbox" value="noTag"
        ${activeFilters.tag.has("noTag") ? "checked" : ""}
        onchange="updateFilter('tag', 'noTag', this.checked)">
      <span class="tag-filter-icon" style="color: var(--text-tertiary)">${tagIcon}</span>
      <span>タグなし</span>
    </label>
  `;

  tags.forEach((tag) => {
    html += `
      <label class="filter-option">
        <input type="checkbox" value="${tag.id}"
          ${activeFilters.tag.has(String(tag.id)) ? "checked" : ""}
          onchange="updateFilter('tag', '${tag.id}', this.checked)">
        <span class="tag-filter-icon" style="color: ${
          tag.color
        }">${tagIcon}</span>
        <span>${escapeHtml(tag.name)}</span>
      </label>
    `;
  });

  container.innerHTML = html;
}

// タスク用タグセレクターを表示
function showTagSelector(taskId, buttonEl) {
  const popup = document.getElementById("tagSelectorPopup");
  const listEl = document.getElementById("tagSelectorList");

  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;

  // タグリストをレンダリング
  const tagIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>`;

  listEl.innerHTML = `
    <div class="tag-selector-item ${
      !task.tagId ? "selected" : ""
    }" onclick="setTaskTag(${taskId}, null)">
      <span class="tag-selector-icon" style="color: var(--text-tertiary)">${tagIcon}</span>
      <span>なし</span>
    </div>
    ${tags
      .map(
        (tag) => `
      <div class="tag-selector-item ${
        task.tagId === tag.id ? "selected" : ""
      }" onclick="setTaskTag(${taskId}, ${tag.id})">
        <span class="tag-selector-icon" style="color: ${
          tag.color
        }">${tagIcon}</span>
        <span>${escapeHtml(tag.name)}</span>
      </div>
    `,
      )
      .join("")}
  `;

  // ポップアップを表示（初期位置設定）
  const rect = buttonEl.getBoundingClientRect();
  popup.classList.add("active");
  popup.dataset.taskId = taskId;

  // 画面外に見切れないよう位置を調整
  requestAnimationFrame(() => {
    const popupRect = popup.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // 左位置を計算（右側に見切れる場合は左にずらす）
    let left = rect.left;
    if (left + popupRect.width > viewportWidth - 8) {
      left = rect.right - popupRect.width;
    }
    if (left < 8) {
      left = 8;
    }
    popup.style.left = `${left}px`;

    // 上位置を計算（下側に見切れる場合は上に表示）
    let top = rect.bottom + 4;
    if (top + popupRect.height > viewportHeight - 8) {
      top = rect.top - popupRect.height - 4;
    }
    if (top < 8) {
      top = 8;
    }
    popup.style.top = `${top}px`;
  });

  // 外側クリックで閉じる
  setTimeout(() => {
    document.addEventListener("click", closeTagSelectorOnOutsideClick);
  }, 0);
}

// タグセレクターを閉じる
function closeTagSelector() {
  const popup = document.getElementById("tagSelectorPopup");
  popup.classList.remove("active");
  document.removeEventListener("click", closeTagSelectorOnOutsideClick);
}

// 外側クリックでタグセレクターを閉じる
function closeTagSelectorOnOutsideClick(e) {
  const popup = document.getElementById("tagSelectorPopup");
  if (
    !popup.contains(e.target) &&
    !e.target.closest(".tag-btn") &&
    !e.target.closest(".kanban-card-tag")
  ) {
    closeTagSelector();
  }
}

// タスクにタグを設定
function setTaskTag(taskId, tagId) {
  const task = tasks.find((t) => t.id === taskId);
  if (task) {
    task.tagId = tagId;
    saveTasks();
    renderSections();
    renderKanban();
  }
  closeTagSelector();
}

/**
 * タスクを追加
 * @param {string} name - タスク名
 * @param {number} sectionId - セクションID
 */
function addTask(name, sectionId) {
  const task = {
    id: Date.now(),
    name: name,
    dueDate: "",
    recurrence: "none",
    priority: "",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
    sectionId: sectionId || (sections.length > 0 ? sections[0].id : null),
  };

  tasks.unshift(task);
  saveTasks();
  renderSections();
}

// 新しいタスクを一番下に追加してすぐに編集モードにする
function addNewTaskAndEdit(sectionId) {
  const task = {
    id: Date.now(),
    name: "",
    dueDate: "",
    recurrence: "none",
    priority: "",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
    sectionId: sectionId || (sections.length > 0 ? sections[0].id : null),
  };

  // 一番下に追加（ルートレベルのタスク）
  tasks.push(task);
  saveTasks();
  renderSections();

  // 新しいタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(`.task-name[data-id="${task.id}"]`);
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
}

// チェックボックスのクリックハンドラー（アニメーション中はクリックを無効化）
function handleCheckboxClick(event, id) {
  // アニメーション中はクリックを無効化
  if (isCompletingAnimation) {
    event.preventDefault();
    return false;
  }

  return true;
}

// タスクの完了状態を切り替え
function toggleTask(id) {
  // アニメーション中は操作を無視
  if (isCompletingAnimation) {
    return;
  }

  const task = tasks.find((t) => t.id === id);
  if (task) {
    const newCompletedState = !task.completed;

    // 繰り返しタスクが完了した場合
    if (
      newCompletedState &&
      task.recurrence &&
      (typeof task.recurrence === "object" || task.recurrence !== "none") &&
      task.dueDate
    ) {
      const nextDate = getNextRecurrenceDate(task.dueDate, task.recurrence);

      if (nextDate) {
        // 繰り返しタスク用の元に戻す状態を保存
        saveUndoState(task, "recurrence-complete");

        // 完了履歴に記録
        const completedDate = new Date().toISOString();
        if (!task.completionHistory) {
          task.completionHistory = [];
        }
        task.completionHistory.push({
          completedAt: completedDate,
          dueDate: task.dueDate,
        });

        // 完了状態にせず、次の日付に更新
        task.dueDate = nextDate;
        task.progress = 0;

        // 子タスクも未完了にリセット
        function resetDescendants(parentId) {
          tasks
            .filter((t) => t.parentId === parentId)
            .forEach((child) => {
              // 子タスクにも繰り返しがあれば履歴に記録
              if (
                child.recurrence &&
                (typeof child.recurrence === "object" ||
                  child.recurrence !== "none") &&
                child.dueDate
              ) {
                if (!child.completionHistory) {
                  child.completionHistory = [];
                }
                child.completionHistory.push({
                  completedAt: completedDate,
                  dueDate: child.dueDate,
                });
                child.dueDate = getNextRecurrenceDate(
                  child.dueDate,
                  child.recurrence,
                );
              }
              child.completed = false;
              child.progress = 0;
              resetDescendants(child.id);
            });
        }
        resetDescendants(id);

        saveTasks();

        // 繰り返し完了時もアニメーションとUndoボタンを表示
        const taskRow = document.querySelector(`.task-row[data-id="${id}"]`);
        if (taskRow) {
          const checkbox = taskRow.querySelector(".task-checkbox input");
          if (checkbox) {
            const ripple = document.createElement("div");
            ripple.className = "complete-ripple";
            checkbox.parentElement.appendChild(ripple);
            taskRow.classList.add("completing");

            setTimeout(() => {
              renderSections();
              showUndoToast(task.name);
            }, 800);
          } else {
            renderSections();
            showUndoToast(task.name);
          }
        } else {
          renderSections();
          showUndoToast(task.name);
        }
        return;
      }
    }

    // 完了する場合、元に戻すための状態を保存
    if (newCompletedState) {
      saveUndoState(task, "complete");
    }

    task.completed = newCompletedState;
    task.progress = newCompletedState ? 100 : 0;
    // 完了日を記録（完了時）またはクリア（未完了時）
    task.completedAt = newCompletedState ? new Date().toISOString() : null;

    // 下位階層のタスクも同じ状態に変更し、IDを収集
    const completedDescendants = [];
    function updateDescendants(parentId, completed) {
      const completedTime = completed ? new Date().toISOString() : null;
      tasks
        .filter((t) => t.parentId === parentId)
        .forEach((child) => {
          // 完了時のみ子タスクのIDを収集
          if (completed && !child.completed) {
            completedDescendants.push(child.id);
          }
          child.completed = completed;
          child.progress = completed ? 100 : 0;
          child.completedAt = completedTime;
          updateDescendants(child.id, completed);
        });
    }
    updateDescendants(id, newCompletedState);

    // 親タスクのIDリストを収集
    const allParentIds = [];
    let currentParentId = task.parentId;
    while (currentParentId) {
      allParentIds.push(currentParentId);
      const parentTask = tasks.find((t) => t.id === currentParentId);
      currentParentId = parentTask ? parentTask.parentId : null;
    }

    saveTasks();

    // 完了時：アニメーション実行後にレンダリング（非表示になる前にアニメーション）
    if (newCompletedState) {
      // アニメーション対象のタスクIDリスト（自分 + 子タスク）
      const animationTargets = [id, ...completedDescendants];

      // 先に進捗バーの表示だけ更新（自分と子タスク）
      animationTargets.forEach((targetId) => {
        updateTaskRowDisplay(targetId);
      });

      // 親タスクの進捗バーも更新
      allParentIds.forEach((parentId) => {
        updateTaskRowDisplay(parentId);
      });

      // アニメーション開始時にフラグをセット
      isCompletingAnimation = true;

      // アニメーション実行後にレンダリング
      playMultipleTaskCompleteAnimation(animationTargets, () => {
        isCompletingAnimation = false;
        renderSections();
        showUndoToast(task.name);
      });
    } else {
      renderSections();
    }
  }
}

// タスク行の表示を更新（進捗バー、チェックボックス、タスク名）
function updateTaskRowDisplay(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;

  const taskRow = document.querySelector(`.task-row[data-id="${taskId}"]`);
  if (!taskRow) return;

  const progressSlider = taskRow.querySelector(".progress-slider");
  if (progressSlider) {
    const progress = task.progress || 0;
    progressSlider.value = progress;
    progressSlider.style.background = `linear-gradient(to right, var(--accent-purple) ${progress}%, var(--bg-tertiary) ${progress}%)`;
  }
  const progressValue = taskRow.querySelector(".progress-value");
  if (progressValue) {
    progressValue.textContent = (task.progress || 0) + "%";
    if (task.completed) {
      progressValue.classList.add("completed");
    } else {
      progressValue.classList.remove("completed");
    }
  }
  // チェックボックスも更新
  const checkbox = taskRow.querySelector(".task-checkbox input");
  if (checkbox) {
    checkbox.checked = task.completed;
  }
  // タスク名に完了スタイルを追加/削除
  const taskName = taskRow.querySelector(".task-name");
  if (taskName) {
    if (task.completed) {
      taskName.classList.add("completed");
    } else {
      taskName.classList.remove("completed");
    }
  }
}

// 複数タスクの完了アニメーション
function playMultipleTaskCompleteAnimation(taskIds, callback) {
  if (taskIds.length === 0) {
    callback();
    return;
  }

  // 各タスクにアニメーションを適用
  taskIds.forEach((taskId) => {
    const taskRow = document.querySelector(`.task-row[data-id="${taskId}"]`);
    if (!taskRow) return;

    const checkbox = taskRow.querySelector(".task-checkbox input");
    if (checkbox) {
      // チェックエフェクト（波紋）を作成
      const ripple = document.createElement("div");
      ripple.className = "complete-ripple";
      checkbox.parentElement.appendChild(ripple);

      // タスク行にアニメーションクラスを追加
      taskRow.classList.add("completing");
    }
  });

  // アニメーション終了後にコールバック
  setTimeout(() => {
    callback();
  }, 800);
}

// 元に戻す状態を保存
function saveUndoState(task, action) {
  // 以前のタイムアウトをクリア
  if (undoTimeout) {
    clearTimeout(undoTimeout);
  }

  // タスクと子タスクの状態を保存
  const taskState = {
    id: task.id,
    completed: task.completed,
    progress: task.progress,
    completedAt: task.completedAt,
    completionHistory: task.completionHistory
      ? [...task.completionHistory]
      : [],
    dueDate: task.dueDate,
    name: task.name,
  };

  // 子タスクの状態も保存
  const childStates = [];
  function collectChildStates(parentId) {
    tasks
      .filter((t) => t.parentId === parentId)
      .forEach((child) => {
        childStates.push({
          id: child.id,
          completed: child.completed,
          progress: child.progress,
          completedAt: child.completedAt,
          completionHistory: child.completionHistory
            ? [...child.completionHistory]
            : [],
          dueDate: child.dueDate,
        });
        collectChildStates(child.id);
      });
  }
  collectChildStates(task.id);

  undoState = {
    action: action,
    task: taskState,
    children: childStates,
  };
}

// 元に戻すトーストを表示
function showUndoToast(taskName) {
  // 既存のトーストを削除
  const existingToast = document.querySelector(".undo-toast");
  if (existingToast) {
    existingToast.remove();
  }

  // 既存のアニメーションフレームをキャンセル
  if (window.undoAnimationFrame) {
    cancelAnimationFrame(window.undoAnimationFrame);
  }

  const UNDO_DURATION = 5000; // 5秒

  const toast = document.createElement("div");
  toast.className = "undo-toast";
  toast.title = `「${taskName}」の完了を取り消す`;
  toast.innerHTML = `
    <svg class="undo-progress-ring" width="64" height="64" viewBox="0 0 64 64">
      <circle class="undo-progress-bg" cx="32" cy="32" r="30" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
      <circle class="undo-progress-bar" cx="32" cy="32" r="30" fill="none" stroke="white" stroke-width="2" stroke-linecap="round"
        stroke-dasharray="188.5" stroke-dashoffset="0" transform="rotate(-90 32 32)"/>
    </svg>
    <div class="undo-icon">
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
    </div>
  `;
  toast.addEventListener("click", undoComplete);
  document.body.appendChild(toast);

  // プログレスリングのアニメーション
  const progressBar = toast.querySelector(".undo-progress-bar");
  const circumference = 2 * Math.PI * 30; // 188.5
  const startTime = performance.now();

  function animateProgress() {
    const elapsed = performance.now() - startTime;
    const progress = Math.min(elapsed / UNDO_DURATION, 1);
    const offset = circumference * progress;
    progressBar.style.strokeDashoffset = offset;

    if (progress < 1) {
      window.undoAnimationFrame = requestAnimationFrame(animateProgress);
    }
  }

  // アニメーションのために少し遅延
  setTimeout(() => {
    toast.classList.add("show");
    animateProgress();
  }, 10);

  // 5秒後に自動で非表示
  undoTimeout = setTimeout(() => {
    hideUndoToast();
  }, UNDO_DURATION);
}

// トーストを非表示
function hideUndoToast() {
  const toast = document.querySelector(".undo-toast");
  if (toast) {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 300);
  }
  undoState = null;
  if (undoTimeout) {
    clearTimeout(undoTimeout);
    undoTimeout = null;
  }
  if (window.undoAnimationFrame) {
    cancelAnimationFrame(window.undoAnimationFrame);
    window.undoAnimationFrame = null;
  }
}

// 完了を元に戻す
function undoComplete() {
  if (!undoState) return;

  const task = tasks.find((t) => t.id === undoState.task.id);
  if (task) {
    // タスクの状態を復元
    task.completed = undoState.task.completed;
    task.progress = undoState.task.progress;
    task.completedAt = undoState.task.completedAt;

    // 繰り返しタスクの場合は完了履歴と期限日も復元
    if (undoState.action === "recurrence-complete") {
      task.completionHistory = undoState.task.completionHistory;
      task.dueDate = undoState.task.dueDate;
    }

    // 子タスクの状態も復元
    undoState.children.forEach((childState) => {
      const child = tasks.find((t) => t.id === childState.id);
      if (child) {
        child.completed = childState.completed;
        child.progress = childState.progress;
        child.completedAt = childState.completedAt;
        // 繰り返しタスクの場合は完了履歴と期限日も復元
        if (undoState.action === "recurrence-complete") {
          child.completionHistory = childState.completionHistory;
          child.dueDate = childState.dueDate;
        }
      }
    });

    saveTasks();
    renderSections();
    renderKanban();
  }

  hideUndoToast();
}

// タスクを削除
function deleteTask(id) {
  // 削除対象のIDを収集（再帰的にすべての子孫を含む）
  const idsToDelete = new Set();

  function collectDescendants(taskId) {
    idsToDelete.add(taskId);
    tasks
      .filter((t) => t.parentId === taskId)
      .forEach((child) => {
        collectDescendants(child.id);
      });
  }

  collectDescendants(id);

  // 収集したIDのタスクをすべて削除
  tasks = tasks.filter((t) => !idsToDelete.has(t.id));
  saveTasks();
  renderSections();
}

// タスクがサブタスクを持つかどうかを判定
function hasSubtasks(taskId) {
  return tasks.some((t) => t.parentId === taskId);
}

// タスクが未完了のサブタスクを持つかどうかを判定
function hasIncompleteSubtasks(taskId) {
  return tasks.some(
    (t) => t.parentId === taskId && !t.completed && getTaskProgress(t) < 100,
  );
}

// 子タスクの進捗率から親タスクの進捗を計算
function calculateParentProgress(taskId) {
  const children = tasks.filter((t) => t.parentId === taskId);
  if (children.length === 0) return null;

  let totalProgress = 0;
  children.forEach((child) => {
    // 子タスクがさらに子を持つ場合は再帰的に計算
    if (hasSubtasks(child.id)) {
      const childProgress = calculateParentProgress(child.id);
      totalProgress +=
        childProgress !== null
          ? childProgress
          : typeof child.progress === "number"
            ? child.progress
            : 0;
    } else {
      totalProgress += typeof child.progress === "number" ? child.progress : 0;
    }
  });

  return Math.round(totalProgress / children.length);
}

// タスクの進捗を取得
function getTaskProgress(task) {
  return typeof task.progress === "number" ? task.progress : 0;
}

// タスクの深さを計算（ルートは0、サブタスクは1、サブサブタスクは2...）
function getTaskDepth(task) {
  let depth = 0;
  let currentTask = task;
  while (currentTask.parentId) {
    depth++;
    currentTask = tasks.find((t) => t.id === currentTask.parentId);
    if (!currentTask) break;
  }
  return depth;
}

// ルートの親タスクIDを取得（折りたたみ判定用）
function getRootParentId(task) {
  if (!task.parentId) return null;
  let currentTask = task;
  while (currentTask.parentId) {
    const parent = tasks.find((t) => t.id === currentTask.parentId);
    if (!parent) break;
    if (!parent.parentId) return parent.id;
    currentTask = parent;
  }
  return currentTask.parentId;
}

// 任意の祖先が折りたたまれているか確認
function isAncestorCollapsed(task) {
  if (!task.parentId) return false;
  let currentParentId = task.parentId;
  while (currentParentId) {
    if (collapsedTasks.has(currentParentId)) return true;
    const parent = tasks.find((t) => t.id === currentParentId);
    if (!parent) break;
    currentParentId = parent.parentId;
  }
  return false;
}

// タスクを階層構造で並べ替える（親の直後に子を配置）
function sortTasksHierarchically(taskList) {
  const result = [];
  const taskMap = new Map();

  // タスクをIDでマップ化
  taskList.forEach((task) => taskMap.set(task.id, task));

  // ルートタスク（parentIdがないタスク）を取得
  const rootTasks = taskList.filter((t) => !t.parentId);

  // ソート関数
  const sortTasks = (tasksToSort) => {
    if (sortState.column) {
      tasksToSort.sort((a, b) => {
        let comparison = 0;

        switch (sortState.column) {
          case "name":
            comparison = (a.name || "").localeCompare(b.name || "", "ja");
            break;
          case "dueDate":
            // 空の日付は後ろに
            if (!a.dueDate && !b.dueDate) comparison = 0;
            else if (!a.dueDate) comparison = 1;
            else if (!b.dueDate) comparison = -1;
            else comparison = a.dueDate.localeCompare(b.dueDate);
            break;
          case "priority":
            const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
            const aOrder = priorityOrder[a.priority] ?? 4;
            const bOrder = priorityOrder[b.priority] ?? 4;
            comparison = aOrder - bOrder;
            break;
          case "status":
            const statusOrder = { "in-progress": 0, open: 1, on_hold: 2 };
            const aStatusOrder = statusOrder[a.status || "open"] ?? 3;
            const bStatusOrder = statusOrder[b.status || "open"] ?? 3;
            comparison = aStatusOrder - bStatusOrder;
            break;
          case "progress":
            comparison = getTaskProgress(a) - getTaskProgress(b);
            break;
        }

        return sortState.direction === "asc" ? comparison : -comparison;
      });
    } else {
      // デフォルトはorderでソート
      tasksToSort.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    return tasksToSort;
  };

  // ルートタスクをソート
  sortTasks(rootTasks);

  // 再帰的に子タスクを追加する関数
  function addTaskWithChildren(task) {
    result.push(task);
    // このタスクの子タスクを取得してソート
    const children = taskList.filter((t) => t.parentId === task.id);
    sortTasks(children);
    children.forEach((child) => addTaskWithChildren(child));
  }

  // ルートタスクから順番に追加
  rootTasks.forEach((rootTask) => addTaskWithChildren(rootTask));

  return result;
}

// 折りたたみ状態を切り替え
function toggleCollapse(taskId) {
  if (collapsedTasks.has(taskId)) {
    collapsedTasks.delete(taskId);
  } else {
    collapsedTasks.add(taskId);
  }
  saveCollapsedState();
  renderSections();
}

// サブタスクを追加
function addSubtask(parentId) {
  const parentIndex = tasks.findIndex((t) => t.id === parentId);
  if (parentIndex === -1) return;

  const parentTask = tasks[parentIndex];
  const subtask = {
    id: Date.now(),
    name: "",
    dueDate: "",
    recurrence: "none",
    priority: "",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
    parentId: parentId,
    sectionId: parentTask.sectionId,
  };

  // 親タスクの直後に挿入
  tasks.splice(parentIndex + 1, 0, subtask);

  // 折りたたみを解除
  collapsedTasks.delete(parentId);

  saveTasks();
  renderSections();

  // 新しいサブタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(
      `.task-name[data-id="${subtask.id}"]`,
    );
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
}

// 指定位置にタスクを追加（上または下）
function addTaskAt(referenceId, position, parentId, sectionId) {
  const referenceIndex = tasks.findIndex((t) => t.id === referenceId);
  if (referenceIndex === -1) return;

  const referenceTask = tasks[referenceIndex];

  const newTask = {
    id: Date.now(),
    name: "",
    dueDate: "",
    recurrence: "none",
    priority: "",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
    sectionId: sectionId || referenceTask.sectionId,
  };

  // サブタスクとして追加する場合
  if (parentId) {
    newTask.parentId = parentId;
  }

  // 挿入位置を計算
  const insertIndex =
    position === "above" ? referenceIndex : referenceIndex + 1;
  tasks.splice(insertIndex, 0, newTask);

  saveTasks();
  renderSections();

  // 新しいタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(
      `.task-name[data-id="${newTask.id}"]`,
    );
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
}

// 期限のステータスを取得
function getDueStatus(dueDate) {
  if (!dueDate) return "none";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate.replace(/\//g, "-"));
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "today";
  if (diffDays <= 3) return "within3days";
  if (diffDays <= 7) return "within7days";
  return "normal";
}

// 日付をフォーマット
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

// 繰り返しラベルを取得
function getRecurrenceLabel(recurrence) {
  if (typeof recurrence === "object") {
    if (recurrence.type === "periodic") {
      return `${recurrence.days}日後`;
    } else if (recurrence.type === "custom") {
      if (recurrence.unit === "month") {
        return `${recurrence.interval}か月毎 ${recurrence.dayOfMonth}日`;
      } else {
        const weekdayLabels = ["日", "月", "火", "水", "木", "金", "土"];
        const selectedDays = (recurrence.weekdays || [])
          .map((d, i) => (d ? weekdayLabels[i] : null))
          .filter(Boolean)
          .join("");
        return `${recurrence.interval}週毎 ${selectedDays}`;
      }
    }
  }
  const labels = {
    none: "なし",
    daily: "毎日",
    weekly: "毎週",
    monthly: "毎月",
    yearly: "毎年",
  };
  return labels[recurrence] || "なし";
}

// 次の繰り返し日付を計算
function getNextRecurrenceDate(currentDate, recurrence) {
  if (!currentDate || !recurrence || recurrence === "none") return null;

  const date = new Date(currentDate.replace(/\//g, "-"));
  date.setHours(0, 0, 0, 0);

  // オブジェクト形式の繰り返し設定
  if (typeof recurrence === "object") {
    if (recurrence.type === "manual") {
      // 手動：指定した日付リストから次の日付を取得
      const dates = recurrence.dates || [];
      const currentTime = date.getTime();

      // 現在日より後の最初の日付を探す
      for (const dateStr of dates) {
        const d = new Date(dateStr.replace(/\//g, "-"));
        d.setHours(0, 0, 0, 0);
        if (d.getTime() > currentTime) {
          return formatDate(d);
        }
      }
      // 次の日付がなければnullを返す（期限を空白にする）
      return null;
    } else if (recurrence.type === "periodic") {
      // 定期的：完了後X日
      date.setDate(date.getDate() + (recurrence.days || 7));
      return formatDate(date);
    } else if (recurrence.type === "custom") {
      if (recurrence.unit === "month") {
        // 月ベース：指定した間隔と日付
        const interval = recurrence.interval || 1;
        const dayOfMonth = recurrence.dayOfMonth || 1;

        // 次の該当月を探す
        let nextDate = new Date(date);
        nextDate.setMonth(nextDate.getMonth() + interval);
        nextDate.setDate(dayOfMonth);

        // 月の日数を超える場合は月末に調整
        const lastDay = new Date(
          nextDate.getFullYear(),
          nextDate.getMonth() + 1,
          0,
        ).getDate();
        if (dayOfMonth > lastDay) {
          nextDate.setDate(lastDay);
        }

        return formatDate(nextDate);
      } else {
        // 週ベース：指定した間隔と曜日
        const interval = recurrence.interval || 1;
        const weekdays = recurrence.weekdays || [
          false,
          false,
          false,
          false,
          false,
          false,
          false,
        ];

        // 選択された曜日があるか確認
        const hasSelectedWeekday = weekdays.some((w) => w);
        if (!hasSelectedWeekday) {
          // 曜日未選択の場合は間隔分だけ進める
          date.setDate(date.getDate() + interval * 7);
          return formatDate(date);
        }

        // 現在の週の開始日（日曜日）を計算
        const currentDayOfWeek = date.getDay();
        const weekStartDate = new Date(date);
        weekStartDate.setDate(date.getDate() - currentDayOfWeek);

        // まず現在の週で、現在日より後の該当曜日を探す
        for (let d = currentDayOfWeek + 1; d < 7; d++) {
          if (weekdays[d]) {
            const nextDate = new Date(weekStartDate);
            nextDate.setDate(weekStartDate.getDate() + d);
            return formatDate(nextDate);
          }
        }

        // 現在の週に該当日がなければ、interval週後の週から探す
        const nextWeekStart = new Date(weekStartDate);
        nextWeekStart.setDate(weekStartDate.getDate() + interval * 7);

        // interval週後の週で最初の該当曜日を探す
        for (let d = 0; d < 7; d++) {
          if (weekdays[d]) {
            const nextDate = new Date(nextWeekStart);
            nextDate.setDate(nextWeekStart.getDate() + d);
            return formatDate(nextDate);
          }
        }

        // フォールバック
        date.setDate(date.getDate() + interval * 7);
        return formatDate(date);
      }
    }
  }

  switch (recurrence) {
    case "daily":
      date.setDate(date.getDate() + 1);
      break;
    case "weekly":
      date.setDate(date.getDate() + 7);
      break;
    case "monthly":
      date.setMonth(date.getMonth() + 1);
      break;
    case "yearly":
      date.setFullYear(date.getFullYear() + 1);
      break;
    default:
      return null;
  }

  return formatDate(date);
}

// カレンダーピッカーを表示
function showCalendarPicker(cell, task) {
  // 既存のカレンダーを削除（同じセルをクリックした場合は閉じるだけ）
  const existingPicker = document.querySelector(".calendar-picker");
  if (existingPicker) {
    const wasOpenForSameCell =
      existingPicker.dataset.taskId === String(task.id);
    existingPicker.remove();
    if (wasOpenForSameCell) {
      editingCell = null;
      return;
    }
  }

  const currentDate = task.dueDate
    ? new Date(task.dueDate.replace(/\//g, "-"))
    : new Date();
  let displayMonth = currentDate.getMonth();
  let displayYear = currentDate.getFullYear();
  let selectedDate = task.dueDate
    ? new Date(task.dueDate.replace(/\//g, "-"))
    : null;
  if (selectedDate) {
    selectedDate.setHours(0, 0, 0, 0);
  }

  const picker = document.createElement("div");
  picker.className = "calendar-picker";
  picker.dataset.taskId = task.id;

  // 繰り返し日付を計算する関数
  function getRecurrenceDates(baseDate, recurrence, startDate, endDate) {
    const dates = new Set();
    if (!baseDate || !recurrence || recurrence === "none") return dates;

    const base = new Date(baseDate.replace(/\//g, "-"));
    base.setHours(0, 0, 0, 0);

    // 基準日を追加
    if (base >= startDate && base <= endDate) {
      dates.add(base.getTime());
    }

    // 繰り返し日付を計算（表示期間内）
    let currentDate = formatDate(base);
    const maxIterations = 100; // 無限ループ防止

    for (let i = 0; i < maxIterations; i++) {
      const nextDate = getNextRecurrenceDate(currentDate, recurrence);
      if (!nextDate) break;

      const nextDateObj = new Date(nextDate.replace(/\//g, "-"));
      nextDateObj.setHours(0, 0, 0, 0);

      if (nextDateObj > endDate) break;

      if (nextDateObj >= startDate) {
        dates.add(nextDateObj.getTime());
      }

      currentDate = nextDate;
    }

    return dates;
  }

  function renderCalendar() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const firstDay = new Date(displayYear, displayMonth, 1);
    const lastDay = new Date(displayYear, displayMonth + 1, 0);
    const startDay = firstDay.getDay(); // 0=日曜
    const daysInMonth = lastDay.getDate();

    // 前月の日数
    const prevMonthLastDay = new Date(displayYear, displayMonth, 0).getDate();

    // カレンダー表示期間を計算（前月末〜次月始め含む）
    const calendarStart = new Date(displayYear, displayMonth, 1 - startDay);
    const totalCellsTemp = startDay + daysInMonth;
    const remainingCellsTemp =
      totalCellsTemp > 35 ? 42 - totalCellsTemp : 35 - totalCellsTemp;
    const calendarEnd = new Date(
      displayYear,
      displayMonth + 1,
      remainingCellsTemp,
    );

    // 繰り返し日付を計算
    const recurrenceDates =
      task.dueDate && task.recurrence && task.recurrence !== "none"
        ? getRecurrenceDates(
            task.dueDate,
            task.recurrence,
            calendarStart,
            calendarEnd,
          )
        : new Set();

    // 手動選択日付のセットを作成
    const manualDatesSet = new Set();
    if (
      typeof task.recurrence === "object" &&
      task.recurrence.type === "manual"
    ) {
      for (const dateStr of task.recurrence.dates || []) {
        const d = new Date(dateStr.replace(/\//g, "-"));
        d.setHours(0, 0, 0, 0);
        manualDatesSet.add(d.getTime());
      }
    }

    let calendarDays = "";

    // 前月の日
    for (let i = startDay - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      const dateObj = new Date(displayYear, displayMonth - 1, day);
      dateObj.setHours(0, 0, 0, 0);
      const isRecurrence = recurrenceDates.has(dateObj.getTime());
      const isManualDate = manualDatesSet.has(dateObj.getTime());
      let classes = "calendar-day other-month";
      if (isRecurrence || isManualDate) classes += " recurrence";
      calendarDays += `<div class="${classes}" data-date="${displayYear}-${String(
        displayMonth,
      ).padStart(2, "0")}-${String(day).padStart(2, "0")}">${day}</div>`;
    }

    // 当月の日
    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(displayYear, displayMonth, day);
      dateObj.setHours(0, 0, 0, 0);
      const dateStr = `${displayYear}-${String(displayMonth + 1).padStart(
        2,
        "0",
      )}-${String(day).padStart(2, "0")}`;
      const isToday = dateObj.getTime() === today.getTime();
      const isSelected =
        selectedDate && dateObj.getTime() === selectedDate.getTime();
      const isRecurrence = recurrenceDates.has(dateObj.getTime());
      const isManualDate = manualDatesSet.has(dateObj.getTime());
      let classes = "calendar-day";
      if (isToday) classes += " today";
      if (isSelected) classes += " selected";
      if ((isRecurrence || isManualDate) && !isSelected)
        classes += " recurrence";
      calendarDays += `<div class="${classes}" data-date="${dateStr}">${day}</div>`;
    }

    // 次月の日（6行になるように）
    const totalCells = startDay + daysInMonth;
    const remainingCells = totalCells > 35 ? 42 - totalCells : 35 - totalCells;
    for (let day = 1; day <= remainingCells; day++) {
      const dateObj = new Date(displayYear, displayMonth + 1, day);
      dateObj.setHours(0, 0, 0, 0);
      const isRecurrence = recurrenceDates.has(dateObj.getTime());
      const isManualDate = manualDatesSet.has(dateObj.getTime());
      let classes = "calendar-day other-month";
      if (isRecurrence || isManualDate) classes += " recurrence";
      calendarDays += `<div class="${classes}" data-date="${displayYear}-${String(
        displayMonth + 2,
      ).padStart(2, "0")}-${String(day).padStart(2, "0")}">${day}</div>`;
    }

    const selectedDateStr = selectedDate
      ? `${String(selectedDate.getMonth() + 1).padStart(2, "0")}/${String(
          selectedDate.getDate(),
        ).padStart(2, "0")}/${String(selectedDate.getFullYear()).slice(-2)}`
      : "";

    // 現在の繰り返し設定を取得
    const currentRecurrence = task.recurrence || "none";
    const isPeriodicType =
      typeof currentRecurrence === "object" &&
      currentRecurrence.type === "periodic";
    const isCustomType =
      typeof currentRecurrence === "object" &&
      currentRecurrence.type === "custom";
    const isManualType =
      typeof currentRecurrence === "object" &&
      currentRecurrence.type === "manual";
    const isSimpleType = typeof currentRecurrence === "string";

    const periodicDays = isPeriodicType ? currentRecurrence.days : 7;
    const customInterval = isCustomType ? currentRecurrence.interval : 1;
    const customUnit = isCustomType ? currentRecurrence.unit || "week" : "week";
    const customWeekdays = isCustomType
      ? currentRecurrence.weekdays || [
          false,
          false,
          false,
          false,
          false,
          false,
          false,
        ]
      : [false, false, false, false, false, false, false];
    const customDayOfMonth = isCustomType
      ? currentRecurrence.dayOfMonth || 1
      : 1;
    const manualDates = isManualType ? currentRecurrence.dates || [] : [];

    // 繰り返しタイプを判定
    let recurrenceType = "none";
    if (isSimpleType && currentRecurrence !== "none") {
      recurrenceType = currentRecurrence;
    } else if (isPeriodicType) {
      recurrenceType = "periodic";
    } else if (isCustomType) {
      recurrenceType = "custom";
    } else if (isManualType) {
      recurrenceType = "manual";
    }

    picker.innerHTML = `
      <div class="calendar-header-top">
        <span class="calendar-start-label">+ 開始日</span>
        <div class="calendar-selected-date">
          ${
            selectedDateStr
              ? `<span class="selected-date-text">${selectedDateStr}</span><button class="clear-date-btn">×</button>`
              : ""
          }
        </div>
      </div>
      <div class="calendar-nav">
        <button class="calendar-nav-btn prev">＜</button>
        <span class="calendar-month-year">${displayYear}年 ${
          displayMonth + 1
        }月</span>
        <button class="calendar-nav-btn next">＞</button>
      </div>
      <div class="calendar-weekdays">
        <div>日</div><div>月</div><div>火</div><div>水</div><div>木</div><div>金</div><div>土</div>
      </div>
      <div class="calendar-days">
        ${calendarDays}
      </div>
      <div class="calendar-recurrence">
        <div class="recurrence-row">
          <span class="recurrence-label">繰り返し</span>
          <select class="recurrence-type-select">
            <option value="none" ${
              recurrenceType === "none" ? "selected" : ""
            }>なし</option>
            <option value="daily" ${
              recurrenceType === "daily" ? "selected" : ""
            }>毎日</option>
            <option value="weekly" ${
              recurrenceType === "weekly" ? "selected" : ""
            }>毎週</option>
            <option value="monthly" ${
              recurrenceType === "monthly" ? "selected" : ""
            }>毎月</option>
            <option value="yearly" ${
              recurrenceType === "yearly" ? "selected" : ""
            }>毎年</option>
            <option value="periodic" ${
              recurrenceType === "periodic" ? "selected" : ""
            }>定期的</option>
            <option value="custom" ${
              recurrenceType === "custom" ? "selected" : ""
            }>カスタム</option>
            <option value="manual" ${
              recurrenceType === "manual" ? "selected" : ""
            }>手動</option>
          </select>
        </div>
        <div class="recurrence-options periodic-options" style="display: ${
          recurrenceType === "periodic" ? "flex" : "none"
        }">
          <span class="recurrence-label">完了後の日数</span>
          <div class="custom-dropdown periodic-days-dropdown">
            <div class="custom-dropdown-selected" data-value="${periodicDays}">${periodicDays}</div>
            <div class="custom-dropdown-list">
              ${Array.from({ length: 30 }, (_, i) => i + 1)
                .map(
                  (d) =>
                    `<div class="custom-dropdown-item${
                      periodicDays === d ? " selected" : ""
                    }" data-value="${d}">${d}</div>`,
                )
                .join("")}
            </div>
          </div>
        </div>
        <div class="recurrence-options custom-options" style="display: ${
          recurrenceType === "custom" ? "block" : "none"
        }">
          <div class="custom-interval-row">
            <span class="recurrence-label">間隔</span>
            <div class="custom-dropdown interval-dropdown">
              <div class="custom-dropdown-selected" data-value="${customInterval}">${customInterval}</div>
              <div class="custom-dropdown-list">
                ${Array.from({ length: 12 }, (_, i) => i + 1)
                  .map(
                    (i) =>
                      `<div class="custom-dropdown-item${
                        customInterval === i ? " selected" : ""
                      }" data-value="${i}">${i}</div>`,
                  )
                  .join("")}
              </div>
            </div>
            <select class="custom-unit-select">
              <option value="week" ${
                customUnit === "week" ? "selected" : ""
              }>週</option>
              <option value="month" ${
                customUnit === "month" ? "selected" : ""
              }>か月</option>
            </select>
          </div>
          <div class="custom-weekdays-row" style="display: ${
            customUnit === "week" ? "flex" : "none"
          }">
            <span class="recurrence-label">以下の曜日</span>
            <div class="weekday-checkboxes">
              <label><input type="checkbox" class="weekday-cb" data-day="0" ${
                customWeekdays[0] ? "checked" : ""
              }><span>日</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="1" ${
                customWeekdays[1] ? "checked" : ""
              }><span>月</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="2" ${
                customWeekdays[2] ? "checked" : ""
              }><span>火</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="3" ${
                customWeekdays[3] ? "checked" : ""
              }><span>水</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="4" ${
                customWeekdays[4] ? "checked" : ""
              }><span>木</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="5" ${
                customWeekdays[5] ? "checked" : ""
              }><span>金</span></label>
              <label><input type="checkbox" class="weekday-cb" data-day="6" ${
                customWeekdays[6] ? "checked" : ""
              }><span>土</span></label>
            </div>
          </div>
          <div class="custom-dayofmonth-row" style="display: ${
            customUnit === "month" ? "flex" : "none"
          }">
            <span class="recurrence-label">日付</span>
            <div class="custom-dropdown dayofmonth-dropdown">
              <div class="custom-dropdown-selected" data-value="${customDayOfMonth}">${customDayOfMonth}</div>
              <div class="custom-dropdown-list">
                ${Array.from({ length: 31 }, (_, i) => i + 1)
                  .map(
                    (d) =>
                      `<div class="custom-dropdown-item${
                        customDayOfMonth === d ? " selected" : ""
                      }" data-value="${d}">${d}</div>`,
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="calendar-footer">
        <button class="calendar-clear-btn">クリア</button>
        <button class="calendar-today-btn">今日</button>
      </div>
    `;

    // イベントリスナーを設定
    setupCalendarEvents();
  }

  function getRecurrenceValue() {
    const typeSelect = picker.querySelector(".recurrence-type-select");
    const type = typeSelect.value;

    if (type === "periodic") {
      const daysDropdown = picker.querySelector(
        ".periodic-days-dropdown .custom-dropdown-selected",
      );
      return {
        type: "periodic",
        days: parseInt(daysDropdown.dataset.value, 10),
      };
    } else if (type === "custom") {
      const intervalDropdown = picker.querySelector(
        ".interval-dropdown .custom-dropdown-selected",
      );
      const unitSelect = picker.querySelector(".custom-unit-select");
      const unit = unitSelect.value;

      if (unit === "week") {
        const weekdayCheckboxes = picker.querySelectorAll(".weekday-cb");
        const weekdays = Array.from(weekdayCheckboxes).map((cb) => cb.checked);
        return {
          type: "custom",
          unit: "week",
          interval: parseInt(intervalDropdown.dataset.value, 10),
          weekdays: weekdays,
        };
      } else {
        const dayOfMonthDropdown = picker.querySelector(
          ".dayofmonth-dropdown .custom-dropdown-selected",
        );
        return {
          type: "custom",
          unit: "month",
          interval: parseInt(intervalDropdown.dataset.value, 10),
          dayOfMonth: parseInt(dayOfMonthDropdown.dataset.value, 10),
        };
      }
    } else if (type === "manual") {
      // 手動日付リストを取得（task.recurrenceから）
      const currentRecurrence = task.recurrence;
      const dates =
        typeof currentRecurrence === "object" &&
        currentRecurrence.type === "manual"
          ? currentRecurrence.dates || []
          : [];
      return {
        type: "manual",
        dates: dates,
      };
    }
    return type;
  }

  function setupCalendarEvents() {
    // 前月ボタン
    picker
      .querySelector(".calendar-nav-btn.prev")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        displayMonth--;
        if (displayMonth < 0) {
          displayMonth = 11;
          displayYear--;
        }
        renderCalendar();
      });

    // 次月ボタン
    picker
      .querySelector(".calendar-nav-btn.next")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        displayMonth++;
        if (displayMonth > 11) {
          displayMonth = 0;
          displayYear++;
        }
        renderCalendar();
      });

    // 繰り返しタイプ変更
    const typeSelect = picker.querySelector(".recurrence-type-select");
    typeSelect.addEventListener("change", (e) => {
      e.stopPropagation();
      const periodicOptions = picker.querySelector(".periodic-options");
      const customOptions = picker.querySelector(".custom-options");

      periodicOptions.style.display =
        e.target.value === "periodic" ? "flex" : "none";
      customOptions.style.display =
        e.target.value === "custom" ? "block" : "none";

      // 手動モードに切り替えた時は日付リストを初期化
      if (e.target.value === "manual") {
        const currentRecurrence = task.recurrence;
        if (
          typeof currentRecurrence !== "object" ||
          currentRecurrence.type !== "manual"
        ) {
          task.recurrence = { type: "manual", dates: [] };
        }
      } else {
        // 繰り返し設定を更新してカレンダーを再描画
        task.recurrence = getRecurrenceValue();
      }
      renderCalendar();

      // オプション表示変更後に位置を再調整
      setTimeout(adjustPickerPosition, 0);
    });

    // カスタム週/月の切り替え
    const unitSelect = picker.querySelector(".custom-unit-select");
    if (unitSelect) {
      unitSelect.addEventListener("change", (e) => {
        e.stopPropagation();
        const weekdaysRow = picker.querySelector(".custom-weekdays-row");
        const dayOfMonthRow = picker.querySelector(".custom-dayofmonth-row");

        if (e.target.value === "week") {
          weekdaysRow.style.display = "flex";
          dayOfMonthRow.style.display = "none";
        } else {
          weekdaysRow.style.display = "none";
          dayOfMonthRow.style.display = "flex";
        }

        // 繰り返し設定を更新してカレンダーを再描画
        task.recurrence = getRecurrenceValue();
        renderCalendar();

        // オプション表示変更後に位置を再調整
        setTimeout(adjustPickerPosition, 0);
      });
    }

    // カスタムドロップダウンのイベント
    picker.querySelectorAll(".custom-dropdown").forEach((dropdown) => {
      const selected = dropdown.querySelector(".custom-dropdown-selected");
      const list = dropdown.querySelector(".custom-dropdown-list");

      selected.addEventListener("click", (e) => {
        e.stopPropagation();
        // 他のドロップダウンを閉じる
        picker.querySelectorAll(".custom-dropdown-list.open").forEach((l) => {
          if (l !== list) l.classList.remove("open");
        });
        list.classList.toggle("open");
      });

      dropdown.querySelectorAll(".custom-dropdown-item").forEach((item) => {
        item.addEventListener("click", (e) => {
          e.stopPropagation();
          const value = item.dataset.value;
          selected.dataset.value = value;
          selected.textContent = value;
          // 選択状態を更新
          dropdown
            .querySelectorAll(".custom-dropdown-item")
            .forEach((i) => i.classList.remove("selected"));
          item.classList.add("selected");
          list.classList.remove("open");
          // 繰り返し設定を更新してカレンダーを再描画
          task.recurrence = getRecurrenceValue();
          renderCalendar();
        });
      });
    });

    // 曜日チェックボックスの変更
    picker.querySelectorAll(".weekday-cb").forEach((cb) => {
      cb.addEventListener("change", (e) => {
        e.stopPropagation();
        // 繰り返し設定を更新してカレンダーを再描画
        task.recurrence = getRecurrenceValue();
        renderCalendar();
      });
    });

    // 日付クリック
    picker.querySelectorAll(".calendar-day").forEach((dayEl) => {
      dayEl.addEventListener("click", (e) => {
        e.stopPropagation();
        const dateStr = dayEl.dataset.date;
        if (!dateStr) return;

        const typeSelect = picker.querySelector(".recurrence-type-select");

        // 手動モードの場合は日付を追加/削除
        if (typeSelect.value === "manual") {
          const currentRecurrence = task.recurrence;
          let dates =
            typeof currentRecurrence === "object" &&
            currentRecurrence.type === "manual"
              ? [...currentRecurrence.dates]
              : [];

          const formattedDate = formatDate(new Date(dateStr));
          const index = dates.indexOf(formattedDate);

          if (index >= 0) {
            // 既に選択されている場合は削除
            dates.splice(index, 1);
          } else {
            // 選択されていない場合は追加
            dates.push(formattedDate);
            // 日付順にソート
            dates.sort(
              (a, b) =>
                new Date(a.replace(/\//g, "-")) -
                new Date(b.replace(/\//g, "-")),
            );
          }

          task.recurrence = { type: "manual", dates: dates };

          // 最初の日付を期限日として設定
          if (dates.length > 0) {
            selectedDate = new Date(dates[0].replace(/\//g, "-"));
          } else {
            selectedDate = null;
          }

          renderCalendar();
        } else {
          // 通常モードの場合は保存して閉じる
          selectedDate = new Date(dateStr);
          saveAndClose(formatDate(selectedDate), getRecurrenceValue());
        }
      });
    });

    // クリアボタン（選択日付の横）
    const clearSelectedBtn = picker.querySelector(
      ".calendar-selected-date .clear-date-btn",
    );
    if (clearSelectedBtn) {
      clearSelectedBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedDate = null;
        saveAndClose("", getRecurrenceValue());
      });
    }

    // 今日ボタン
    const todayBtn = picker.querySelector(".calendar-today-btn");
    if (todayBtn) {
      todayBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedDate = new Date();
        saveAndClose(formatDate(selectedDate), getRecurrenceValue());
      });
    }

    // クリアボタン（下部）
    picker
      .querySelector(".calendar-clear-btn")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        selectedDate = null;
        saveAndClose("", getRecurrenceValue());
      });
  }

  function saveAndClose(dateValue, recurrenceValue) {
    document.removeEventListener("click", handleOutsideClick);
    document.removeEventListener("keydown", handleKeydown);
    picker.remove();

    task.dueDate = dateValue;
    task.recurrence = recurrenceValue;

    saveTasks();
    editingCell = null;
    renderSections();
  }

  function handleOutsideClick(e) {
    // 同じセルをクリックした場合は閉じる
    if (cell.contains(e.target)) {
      e.stopPropagation();
      e.preventDefault();
      const dateValue = selectedDate ? formatDate(selectedDate) : "";
      saveAndClose(dateValue, getRecurrenceValue());
      return;
    }

    if (!picker.contains(e.target)) {
      const dateValue = selectedDate ? formatDate(selectedDate) : "";
      saveAndClose(dateValue, getRecurrenceValue());
    }
  }

  function handleKeydown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      const dateValue = selectedDate ? formatDate(selectedDate) : "";
      saveAndClose(dateValue, getRecurrenceValue());
    }
  }

  function adjustPickerPosition() {
    const rect = cell.getBoundingClientRect();
    const pickerRect = picker.getBoundingClientRect();

    // 下に表示する場合の位置
    let top = rect.bottom + 4;
    let left = rect.left;

    // 右端がはみ出る場合
    if (left + pickerRect.width > window.innerWidth) {
      left = window.innerWidth - pickerRect.width - 10;
    }

    // 下端がはみ出る場合は上に表示
    if (top + pickerRect.height > window.innerHeight) {
      top = rect.top - pickerRect.height - 4;
      // 上にもはみ出る場合は画面上部に固定
      if (top < 10) {
        top = 10;
      }
    }

    picker.style.top = `${top}px`;
    picker.style.left = `${left}px`;
  }

  // 位置を計算
  const rect = cell.getBoundingClientRect();
  picker.style.position = "fixed";
  picker.style.top = `${rect.bottom + 4}px`;
  picker.style.left = `${rect.left}px`;

  document.body.appendChild(picker);
  renderCalendar();

  // 初回の位置調整
  adjustPickerPosition();

  setTimeout(() => {
    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("keydown", handleKeydown);
  }, 0);
}

/* =============================================================================
   7. セクション管理 (Section)
   ============================================================================= */

/**
 * 新しいセクションを追加
 */
function addNewSection() {
  const section = {
    id: Date.now(),
    name: "",
    createdAt: new Date().toISOString(),
  };

  sections.push(section);
  saveSections();
  renderFilterTabs();
  renderSections();

  // 新しいセクションの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(
      `.section-name[data-section-id="${section.id}"]`,
    );
    if (newCell) {
      startSectionNameEdit(newCell);
    }
  }, 50);
}

// セクションを削除
function deleteSection(sectionId) {
  // セクション内のタスクも削除するか確認
  const sectionTasks = tasks.filter((t) => t.sectionId === sectionId);
  if (sectionTasks.length > 0) {
    if (
      !confirm(
        `このセクションには ${sectionTasks.length} 個のタスクがあります。セクションとタスクをすべて削除しますか？`,
      )
    ) {
      return;
    }
    // セクション内のタスクを削除
    tasks = tasks.filter((t) => t.sectionId !== sectionId);
    saveTasks();
  }

  sections = sections.filter((s) => s.id !== sectionId);
  saveSections();

  // 削除されたセクションでフィルター中だった場合は「すべて」にリセット
  if (currentSectionFilter === sectionId) {
    currentSectionFilter = "all";
  }

  renderFilterTabs();
  renderSections();
}

// セクションの折りたたみを切り替え
function toggleSectionCollapse(sectionId) {
  if (collapsedSections.has(sectionId)) {
    collapsedSections.delete(sectionId);
  } else {
    collapsedSections.add(sectionId);
  }
  saveCollapsedState();
  renderSections();
}

// セクション名の編集を開始
function startSectionNameEdit(cell) {
  const sectionId = parseInt(cell.dataset.sectionId);
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return;

  cell.classList.add("editing");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "inline-input";
  input.value = section.name;
  input.placeholder = "セクション名を入力";
  cell.innerHTML = "";
  cell.appendChild(input);
  input.focus();
  input.select();

  const saveEdit = () => {
    const newName = input.value.trim();
    if (newName === "" && section.name === "") {
      // 新規セクションで名前が空の場合は削除
      sections = sections.filter((s) => s.id !== sectionId);
    } else {
      section.name = newName || section.name || "無題のセクション";
    }
    saveSections();
    renderFilterTabs();
    renderSections();
  };

  input.addEventListener("blur", saveEdit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (section.name === "") {
        sections = sections.filter((s) => s.id !== sectionId);
        saveSections();
      }
      renderSections();
    }
  });
}

// セクションをレンダリング
function renderSections() {
  pruneTaskSelection();

  // フィルターを適用
  const filteredSections =
    currentSectionFilter === "all"
      ? sections
      : sections.filter((s) => s.id === currentSectionFilter);

  sectionsContainer.innerHTML = filteredSections
    .map((section) => {
      const sectionTasks = tasks.filter(
        (t) => t.sectionId === section.id && !t.parentId,
      );
      const allSectionTasks = tasks.filter((t) => t.sectionId === section.id);
      const isCollapsed = collapsedSections.has(section.id);

      // 未完了かつ子タスクを持たないタスクのみカウント
      const incompleteSectionTasks = allSectionTasks.filter(
        (t) => !t.completed,
      );
      const sectionParentIds = new Set(
        incompleteSectionTasks.filter((t) => t.parentId).map((t) => t.parentId),
      );
      const sectionTaskCount = incompleteSectionTasks.filter(
        (t) => !sectionParentIds.has(t.id),
      ).length;

      return `
        <div class="section" data-section-id="${section.id}">
          <div class="section-header" draggable="true" onclick="toggleSectionCollapse(${
            section.id
          })">
            <button class="section-collapse-btn ${
              isCollapsed ? "collapsed" : ""
            }" onclick="event.stopPropagation(); toggleSectionCollapse(${
              section.id
            })">▼</button>
            <span class="section-name editable" data-section-id="${
              section.id
            }" onclick="event.stopPropagation(); startSectionNameEdit(this)">${
              escapeHtml(section.name) || "無題のセクション"
            }</span>
            <span class="section-task-count">${sectionTaskCount}</span>
            <div class="section-actions">
              <button class="section-action-btn delete" onclick="event.stopPropagation(); deleteSection(${
                section.id
              })" title="セクションを削除">×</button>
            </div>
          </div>
          <div class="section-content ${
            isCollapsed ? "collapsed" : ""
          }" style="max-height: ${isCollapsed ? "0" : "none"};">
            ${renderTaskGrid(section.id, sectionTasks)}
          </div>
        </div>
      `;
    })
    .join("");

  // インライン編集のイベントリスナーを設定
  document.querySelectorAll(".task-row .editable").forEach((cell) => {
    cell.addEventListener("mousedown", (e) => {
      if (editingCell && editingCell.cell !== cell) {
        e.preventDefault();
        pendingEditCell = {
          field: cell.dataset.field,
          id: parseInt(cell.dataset.id),
        };
        saveInlineEdit();
      }
    });
    cell.addEventListener("click", (e) => {
      e.stopPropagation();
      const field = cell.dataset.field;
      // dueDateの場合は常にstartInlineEditを呼ぶ（トグル処理のため）
      if (!editingCell || field === "dueDate") {
        startInlineEdit(cell);
      }
    });
  });

  // スライダーの初期表示を更新
  document.querySelectorAll(".progress-slider").forEach((slider) => {
    const percentage = slider.value;
    slider.style.background = `linear-gradient(to right, var(--accent-purple) ${percentage}%, var(--bg-tertiary) ${percentage}%)`;
  });

  // ダッシュボードを更新
  updateDashboard();
}

// タスクグリッドをレンダリング（セクションごと）
function renderTaskGrid(sectionId, sectionRootTasks) {
  // このセクションのすべてのタスク（サブタスク含む）を取得
  const allSectionTasks = tasks.filter((t) => t.sectionId === sectionId);

  // ソートアイコンを生成（Lucide Icons SVG）
  const getSortIcon = (column) => {
    if (sortState.column === column) {
      if (sortState.direction === "asc") {
        // 昇順: ArrowUp
        return `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
      } else {
        // 降順: ArrowDown
        return `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>`;
      }
    }
    return ""; // ソートされていない場合は空
  };

  // ソート可能なヘッダーを生成
  const getSortableHeader = (column, label) => {
    const isActive = sortState.column === column;
    const icon = getSortIcon(column);
    return `<div class="col-${
      column === "name" ? "name" : column === "dueDate" ? "due" : column
    } sortable-header" 
      onclick="handleSort('${column}')">
      ${label}${icon ? ` <span class="sort-icon active">${icon}</span>` : ""}
    </div>`;
  };

  const gridHeader = `
    <div class="grid-header">
      <div class="col-checkbox"></div>
      ${getSortableHeader("name", "タスクの名前")}
      ${getSortableHeader("dueDate", "期限")}
      ${getSortableHeader("priority", "優先度")}
      ${getSortableHeader("status", "ステータス")}
      ${getSortableHeader("progress", "進捗")}
      <div class="col-link">リンク</div>
      <div class="col-actions"></div>
    </div>
  `;

  if (allSectionTasks.length === 0) {
    return `
      <div class="task-grid">
        ${gridHeader}
        <div class="task-list">
        </div>
        <div class="add-task-row" onclick="addNewTaskAndEdit(${sectionId})">
          <span class="add-icon">＋</span>
          <span class="add-task-text">新しいタスクの追加</span>
        </div>
      </div>
    `;
  }

  // タスクを階層構造で並べ替える
  const sortedTasks = sortTasksHierarchically(allSectionTasks);

  // 折りたたまれた親タスクのサブタスクをフィルタリング
  let visibleTasks = sortedTasks.filter((task) => {
    if (!task.parentId) return true;
    return !isAncestorCollapsed(task);
  });

  // 検索フィルタを適用
  if (searchKeyword) {
    visibleTasks = visibleTasks.filter((task) => {
      // 自分自身がマッチ
      if (taskMatchesSearch(task)) return true;
      // 子孫がマッチ（親タスクを表示するため）
      if (taskOrDescendantsMatchSearch(task.id)) return true;
      // 祖先がマッチ（子タスクを表示するため）
      if (anyAncestorMatchesSearch(task)) return true;
      return false;
    });
  }

  // 完了タスクのフィルタリング（設定または進捗フィルターで「完了」が選択されている場合のみ表示）
  const showCompletedByFilter = activeFilters.progress.has("completed");
  const showCompletedBySetting = appSettings.showCompletedTasks;
  if (!showCompletedByFilter && !showCompletedBySetting) {
    visibleTasks = visibleTasks.filter((task) => {
      const progress = getTaskProgress(task);
      // 進捗100%でも、未完了の子タスクを持つ親タスクは表示し続ける
      if (progress >= 100) {
        // 未完了の子タスクがあるかチェック
        const hasIncompleteChildren = tasks.some(
          (t) => t.parentId === task.id && getTaskProgress(t) < 100,
        );
        if (hasIncompleteChildren) return true;

        return false;
      }
      return true;
    });
  }

  // 詳細フィルターを適用
  const hasActiveFilters =
    activeFilters.dueDate.size > 0 ||
    activeFilters.priority.size > 0 ||
    activeFilters.status.size > 0 ||
    activeFilters.progress.size > 0 ||
    activeFilters.tag.size > 0;
  if (hasActiveFilters) {
    visibleTasks = visibleTasks.filter((task) => {
      // 自分自身がマッチ
      if (matchesFilters(task)) return true;
      // 子孫がマッチ（親タスクを表示するため）
      if (taskOrDescendantsMatchFilters(task.id)) return true;
      // 祖先がマッチ（子タスクを表示するため）
      if (anyAncestorMatchesFilters(task)) return true;
      return false;
    });
  }

  // 完了タスク表示時は未完了タスクを上に表示（最優先ソート）
  if (showCompletedByFilter || showCompletedBySetting) {
    // 元のvisibleTasksのコピーを保持
    const originalVisibleTasks = [...visibleTasks];

    // タスクとその子孫に未完了タスクが含まれるかチェック
    const hasIncompleteDescendant = (taskId) => {
      const children = originalVisibleTasks.filter(
        (t) => t.parentId === taskId,
      );
      for (const child of children) {
        const progress = getTaskProgress(child);
        if (progress < 100) return true;
        if (hasIncompleteDescendant(child.id)) return true;
      }
      return false;
    };

    // タスクの完了状態を取得（自身と子孫を含む）
    const getTaskCompletionStatus = (task) => {
      const progress = getTaskProgress(task);
      // 自身が未完了なら0
      if (progress < 100) return 0;
      // 子孫に未完了があれば0
      if (hasIncompleteDescendant(task.id)) return 0;
      // 全て完了なら1
      return 1;
    };

    // 再帰的に階層をソートしながら構築
    const buildSortedHierarchy = (parentId) => {
      const children = originalVisibleTasks.filter(
        (t) => t.parentId === parentId,
      );
      // 子タスクを完了状態でソート（未完了が先）
      children.sort((a, b) => {
        return getTaskCompletionStatus(a) - getTaskCompletionStatus(b);
      });

      let result = [];
      children.forEach((child) => {
        result.push(child);
        result = result.concat(buildSortedHierarchy(child.id));
      });
      return result;
    };

    // ルートタスクを取得してソート
    const rootTasks = originalVisibleTasks.filter((t) => !t.parentId);
    rootTasks.sort((a, b) => {
      return getTaskCompletionStatus(a) - getTaskCompletionStatus(b);
    });

    // ソート済みの階層構造を再構築
    visibleTasks = [];
    rootTasks.forEach((root) => {
      visibleTasks.push(root);
      visibleTasks = visibleTasks.concat(buildSortedHierarchy(root.id));
    });
  }

  // 親タスクまでの行数を計算する関数
  function getRowsToParent(task, index) {
    if (!task.parentId) return 0;
    for (let i = index - 1; i >= 0; i--) {
      if (visibleTasks[i].id === task.parentId) {
        return index - i;
      }
    }
    return 1;
  }

  // 各タスクに表示される子タスクがあるかを事前に計算
  const tasksWithVisibleChildren = new Set();
  visibleTasks.forEach((task) => {
    if (task.parentId) {
      tasksWithVisibleChildren.add(task.parentId);
    }
  });

  // 各タスクに未完了の子タスクがあるかを事前に計算
  const tasksWithIncompleteChildren = new Set();
  tasks.forEach((task) => {
    if (task.parentId && !task.completed) {
      tasksWithIncompleteChildren.add(task.parentId);
    }
  });

  const taskRowsHtml = visibleTasks
    .map((task, index) => {
      const dueStatus = getDueStatus(task.dueDate);
      const priority = PRIORITIES[task.priority];
      const isSubtask = task.parentId ? true : false;
      const taskDepth = getTaskDepth(task);
      // 未完了の子タスクがあるかどうか
      const hasIncompleteChildren = tasksWithIncompleteChildren.has(task.id);
      const isCollapsed = collapsedTasks.has(task.id);
      const rowsToParent = getRowsToParent(task, index);
      const progressValue = getTaskProgress(task);

      let buttonHtml;
      if (hasIncompleteChildren) {
        buttonHtml = `<button class="collapse-btn ${
          isCollapsed ? "collapsed" : ""
        }" onclick="toggleCollapse(${task.id})" title="${
          isCollapsed ? "サブタスクを表示" : "サブタスクを非表示"
        }">▼</button>`;
      } else {
        buttonHtml = `<button class="subtask-btn" onclick="addSubtask(${task.id})" title="サブタスクを追加">＋</button>`;
      }

      return `
        <div class="task-row-wrapper${
          selectedTaskIds.has(task.id) ? " task-selected" : ""
        }" data-id="${task.id}" data-depth="${taskDepth}" data-parent-id="${
          task.parentId || ""
        }" data-section-id="${sectionId}">
          <div class="add-task-above" style="left: ${-2 + taskDepth * 22}px;">
            <button class="add-row-btn" onclick="addTaskAt(${
              task.id
            }, 'above', ${
              isSubtask ? task.parentId : "null"
            }, ${sectionId})" title="上にタスクを追加">＋</button>
          </div>
          <div class="task-row" data-id="${task.id}" style="padding-left: ${
            taskDepth * 22
          }px;">
            <div class="subtask-marker ${
              taskDepth > 0 ? "has-parent" : ""
            }" style="--rows-to-parent: ${rowsToParent};"></div>
            <div class="task-checkbox">
              <input type="checkbox" ${
                task.completed ? "checked" : ""
              } onclick="return handleCheckboxClick(event, ${
                task.id
              })" onchange="toggleTask(${task.id})">
              <span class="custom-checkbox"></span>
            </div>
            <div class="subtask-btn-container">
              ${buttonHtml}
            </div>
            <div class="task-name editable ${
              task.completed ? "completed" : ""
            }" data-field="name" data-id="${
              task.id
            }" draggable="true">${escapeHtml(task.name)}</div>
            <div class="task-memo">
              <button class="memo-btn${
                task.memo ? " has-memo" : ""
              }" onclick="openMemoModal(${task.id})" title="${
                task.memo ? "メモを編集" : "メモを追加"
              }">
                ${
                  task.memo
                    ? `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/><path d="M10 13H8"/><path d="M16 17H8"/><path d="M16 13h-2"/></svg>`
                    : `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>`
                }
              </button>
            </div>
            <div class="task-due editable" data-field="dueDate" data-id="${
              task.id
            }">
              ${
                task.dueDate
                  ? `<span class="due-badge ${dueStatus}">${
                      task.dueDate
                    }</span>${
                      task.recurrence &&
                      task.recurrence !== "none" &&
                      (typeof task.recurrence === "object" ||
                        task.recurrence !== "none")
                        ? `<span class="recurrence-icon" title="${getRecurrenceLabel(
                            task.recurrence,
                          )}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></span>`
                        : ""
                    }`
                  : `<span class="due-badge none">-</span>`
              }
            </div>
            <div class="task-priority editable" data-field="priority" data-id="${
              task.id
            }">
              ${
                task.priority && priority
                  ? `<span class="priority-dot ${priority.dot}"></span><span>${priority.label}</span>`
                  : `<span class="priority-badge none">-</span>`
              }
            </div>
            <div class="task-status editable" data-field="status" data-id="${
              task.id
            }">
              ${(() => {
                const statusKey = task.status || "open";
                const statusObj = STATUSES[statusKey];
                return statusObj
                  ? `<span class="status-badge ${statusObj.class}">${statusObj.label}</span>`
                  : `<span class="status-badge status-open">未対応</span>`;
              })()}
            </div>
            <div class="task-progress" data-field="progress" data-id="${
              task.id
            }">
              <div class="progress-bar-container">
                <input type="range" class="progress-slider" min="0" max="100" value="${progressValue}" data-id="${
                  task.id
                }" onchange="updateProgress(${
                  task.id
                }, this.value)" oninput="updateProgressDisplay(this)">
                <span class="progress-value${
                  progressValue === 100 ? " completed" : ""
                }">${progressValue}%</span>
              </div>
            </div>
            <div class="task-link" data-field="link" data-id="${task.id}">
              ${
                task.link
                  ? `<a href="${escapeHtml(
                      task.link,
                    )}" target="_blank" class="link-icon" onclick="event.stopPropagation()" title="${escapeHtml(
                      task.link,
                    )}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></a><span class="link-edit editable" data-field="link" data-id="${
                      task.id
                    }">${escapeHtml(task.link)}</span>`
                  : `<span class="link-edit editable link-empty" data-field="link" data-id="${task.id}">+ リンク追加</span>`
              }
            </div>
            <div class="task-tag">
              ${(() => {
                const taskTag = task.tagId
                  ? tags.find((t) => t.id === task.tagId)
                  : null;
                return `<button class="tag-btn${
                  taskTag ? " has-tag" : ""
                }" onclick="event.stopPropagation(); showTagSelector(${
                  task.id
                }, this)" title="${
                  taskTag ? escapeHtml(taskTag.name) : "タグを設定"
                }"${taskTag ? ` style="color: ${taskTag.color}"` : ""}>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                </button>`;
              })()}
            </div>
            <div class="task-actions">
              <button class="action-btn delete" onclick="deleteTask(${
                task.id
              })" title="削除">×</button>
            </div>
          </div>
          <div class="add-task-below" style="left: ${-2 + taskDepth * 22}px;">
            <button class="add-row-btn" onclick="addTaskAt(${
              task.id
            }, 'below', ${
              isSubtask ? task.parentId : "null"
            }, ${sectionId})" title="下にタスクを追加">＋</button>
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <div class="task-grid">
      ${gridHeader}
      <div class="task-list">
        ${taskRowsHtml}
      </div>
      <div class="add-task-row" onclick="addNewTaskAndEdit(${sectionId})">
        <span class="add-icon">＋</span>
        <span class="add-task-text">新しいタスクの追加</span>
      </div>
    </div>
  `;
}

// ソート処理
function handleSort(column) {
  if (sortState.column === column) {
    // 同じ列をクリックした場合
    if (sortState.direction === "asc") {
      // 昇順 → 降順
      sortState.direction = "desc";
    } else {
      // 降順 → 解除
      sortState.column = null;
      sortState.direction = "asc";
    }
  } else {
    // 別の列をクリックした場合
    sortState.column = column;
    sortState.direction = "asc";
  }
  renderSections();
}

// タスクリストをレンダリング（互換性のため残す）
function renderTasks() {
  renderSections();
}

// インライン編集を開始
let pendingEditCell = null;

function startInlineEdit(cell) {
  const field = cell.dataset.field;
  const id = parseInt(cell.dataset.id);

  // dueDateフィールドでカレンダーが既に開いている場合は閉じる
  if (field === "dueDate") {
    const existingPicker = document.querySelector(".calendar-picker");
    if (existingPicker && existingPicker.dataset.taskId === String(id)) {
      // 同じタスクのカレンダーが開いている場合は閉じる
      existingPicker.remove();
      editingCell = null;
      return;
    }
  }

  // 既に同じセルを編集中の場合は何もしない
  if (editingCell && editingCell.id === id && editingCell.field === field) {
    return;
  }

  if (editingCell) {
    // 別のセルの情報を保存して、保存後に編集を開始する
    pendingEditCell = {
      field: field,
      id: id,
    };
    saveInlineEdit();
    return;
  }

  const task = tasks.find((t) => t.id === id);
  if (!task) return;

  editingCell = { cell, field, id, originalValue: task[field] };
  cell.classList.add("editing");

  if (field === "name") {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "inline-input";
    input.value = task.name;
    cell.innerHTML = "";
    cell.appendChild(input);
    input.focus();
    input.select();

    input.addEventListener("blur", saveInlineEdit);
    input.addEventListener("keydown", handleInlineKeydown);
  } else if (field === "dueDate") {
    // カスタムカレンダーUIを表示
    showCalendarPicker(cell, task);
  } else if (field === "priority") {
    const select = document.createElement("select");
    select.className = "inline-select";
    select.innerHTML = `
      <option value="" ${!task.priority ? "selected" : ""}>-</option>
      <option value="urgent" ${
        task.priority === "urgent" ? "selected" : ""
      }>緊急</option>
      <option value="high" ${
        task.priority === "high" ? "selected" : ""
      }>高</option>
      <option value="medium" ${
        task.priority === "medium" ? "selected" : ""
      }>中</option>
      <option value="low" ${
        task.priority === "low" ? "selected" : ""
      }>低</option>
    `;
    cell.innerHTML = "";
    cell.appendChild(select);
    select.focus();
    // ドロップダウンを自動で開く
    setTimeout(() => {
      try {
        select.showPicker();
      } catch (e) {
        // showPickerがサポートされていない場合はクリックをシミュレート
        const event = new MouseEvent("mousedown", { bubbles: true });
        select.dispatchEvent(event);
      }
    }, 0);

    select.addEventListener("change", saveInlineEdit);
    select.addEventListener("blur", saveInlineEdit);
    select.addEventListener("keydown", handleInlineKeydown);
  } else if (field === "status") {
    const select = document.createElement("select");
    select.className = "inline-select";
    select.innerHTML = `
      <option value="open" ${
        (task.status || "open") === "open" ? "selected" : ""
      }>未対応</option>
      <option value="in-progress" ${
        task.status === "in-progress" ? "selected" : ""
      }>対応中</option>
      <option value="on_hold" ${
        task.status === "on_hold" ? "selected" : ""
      }>保留</option>
    `;
    cell.innerHTML = "";
    cell.appendChild(select);
    select.focus();
    setTimeout(() => {
      try {
        select.showPicker();
      } catch (e) {
        const event = new MouseEvent("mousedown", { bubbles: true });
        select.dispatchEvent(event);
      }
    }, 0);

    select.addEventListener("change", saveInlineEdit);
    select.addEventListener("blur", saveInlineEdit);
    select.addEventListener("keydown", handleInlineKeydown);
  } else if (field === "link") {
    const input = document.createElement("input");
    input.type = "url";
    input.className = "inline-input";
    input.value = task.link || "";
    input.placeholder = "URLを入力";
    cell.innerHTML = "";
    cell.appendChild(input);
    input.focus();
    input.select();

    input.addEventListener("blur", saveInlineEdit);
    input.addEventListener("keydown", handleInlineKeydown);
  }
}

// キーボードイベント処理
function handleInlineKeydown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    saveInlineEdit(true);
  } else if (e.key === "Escape") {
    e.preventDefault();
    cancelInlineEdit();
  }
}

// インライン編集を保存
let isSaving = false;
function saveInlineEdit(triggeredByEnter = false) {
  if (!editingCell || isSaving) return;
  isSaving = true;

  const { cell, field, id } = editingCell;
  const task = tasks.find((t) => t.id === id);
  const savedSectionId = task ? task.sectionId : null;
  const savedParentId = task ? task.parentId : null;
  const wasNewTask = field === "name" && editingCell.originalValue === "";

  // イベントリスナーを削除
  const input = cell.querySelector("input, select");
  if (input) {
    input.removeEventListener("blur", saveInlineEdit);
    input.removeEventListener("change", saveInlineEdit);
    input.removeEventListener("keydown", handleInlineKeydown);
  }

  if (!task) {
    editingCell = null;
    isSaving = false;
    pendingEditCell = null;
    return;
  }

  if (input) {
    let newValue = input.value;

    if (field === "dueDate") {
      newValue = newValue.replace(/-/g, "/");
    }

    if (field === "name" && newValue.trim() === "") {
      // 元の値も空白の場合（新規タスク）は削除する
      if (editingCell.originalValue.trim() === "") {
        tasks = tasks.filter((t) => t.id !== id);
        saveTasks();
        editingCell = null;
        renderTasks();
        isSaving = false;
        pendingEditCell = null;
        return;
      }
      newValue = editingCell.originalValue;
    }

    task[field] = newValue;

    saveTasks();
  }

  editingCell = null;
  renderTasks();
  isSaving = false;

  // Enterキーで名前を保存した場合、続けて新しいタスクを作成
  if (
    triggeredByEnter === true &&
    field === "name" &&
    task &&
    task.name.trim() !== ""
  ) {
    setTimeout(() => {
      addTaskAt(id, "below", savedParentId || null, savedSectionId);
    }, 50);
    return;
  }

  // 保留中の編集があれば開始
  if (pendingEditCell) {
    const { field: pendingField, id: pendingId } = pendingEditCell;
    pendingEditCell = null;
    const newCell = document.querySelector(
      `.editable[data-field="${pendingField}"][data-id="${pendingId}"]`,
    );
    if (newCell) {
      startInlineEdit(newCell);
    }
  }
}

// インライン編集をキャンセル
function cancelInlineEdit() {
  if (!editingCell || isSaving) return;
  isSaving = true;

  const { cell } = editingCell;
  const input = cell.querySelector("input, select");
  if (input) {
    input.removeEventListener("blur", saveInlineEdit);
    input.removeEventListener("change", saveInlineEdit);
    input.removeEventListener("keydown", handleInlineKeydown);
  }

  editingCell = null;
  renderTasks();
  isSaving = false;
}

// HTMLエスケープ
function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

// 進捗を更新
function updateProgress(id, value) {
  const task = tasks.find((t) => t.id === id);
  if (task) {
    const prevCompleted = task.completed;
    const newProgress = parseInt(value);
    const newCompleted = newProgress === 100;

    // 進捗100%で完了状態に変わる場合は、toggleTaskと同じ処理を行う
    if (!prevCompleted && newCompleted) {
      // チェックボックスと同じ動作にするため、toggleTaskを呼び出す
      toggleTask(id);
      return;
    }

    // 完了状態から未完了に戻る場合も、toggleTaskと同じ処理を行う
    if (prevCompleted && !newCompleted) {
      // まず進捗を更新
      task.progress = newProgress;
      task.completed = false;
      task.completedAt = null;
      task.updatedAt = new Date().toISOString();

      // 子タスクも未完了にする
      function updateDescendants(parentId) {
        tasks
          .filter((t) => t.parentId === parentId)
          .forEach((child) => {
            child.completed = false;
            child.progress = 0;
            child.completedAt = null;
            updateDescendants(child.id);
          });
      }
      updateDescendants(id);

      saveTasks();
      renderSections();
      return;
    }

    // 通常の進捗更新（完了状態の変化なし）
    task.progress = newProgress;
    task.updatedAt = new Date().toISOString();

    saveTasks();
    renderSections();
  }
}

/**
 * スライダー操作中の表示更新（リアルタイム）
 * @param {HTMLInputElement} slider - 進捗スライダー
 */
function updateProgressDisplay(slider) {
  const valueSpan = slider.parentElement.querySelector(".progress-value");
  if (valueSpan) {
    valueSpan.textContent = slider.value + "%";
    // 100%のときは緑色に
    if (parseInt(slider.value) === 100) {
      valueSpan.classList.add("completed");
    } else {
      valueSpan.classList.remove("completed");
    }
  }
  // スライダーの塗りつぶしを更新
  const percentage = slider.value;
  slider.style.background = `linear-gradient(to right, var(--accent-purple) ${percentage}%, var(--bg-tertiary) ${percentage}%)`;
}

/* =============================================================================
   8. フィルター・検索 (Filter/Search)
   ============================================================================= */

/**
 * 検索ボックスの表示/非表示を切り替え
 */
function toggleSearch() {
  const searchBox = document.getElementById("searchBox");
  const searchBtn = document.querySelector(".search-btn");
  const searchInput = document.getElementById("searchInput");

  if (searchBox.classList.contains("visible")) {
    closeSearch();
  } else {
    searchBox.classList.add("visible");
    searchBtn.classList.add("active");
    searchInput.focus();
    // 検索窓展開後にスクロールボタンの状態を更新
    setTimeout(() => {
      updateFilterScrollButtons();
    }, 50);
  }
}

// 検索ボックスを閉じる
function closeSearch() {
  const searchBox = document.getElementById("searchBox");
  const searchBtn = document.querySelector(".search-btn");

  searchBox.classList.remove("visible");
  searchBtn.classList.remove("active");
  clearSearch();
  // 検索窓を閉じた後にスクロールボタンの状態を更新
  setTimeout(() => {
    updateFilterScrollButtons();
  }, 50);
}

// 検索ボックス外クリックで閉じる
document.addEventListener("click", (e) => {
  const searchContainer = document.querySelector(".search-container");
  const searchBox = document.getElementById("searchBox");
  const searchInput = document.getElementById("searchInput");

  if (searchBox && searchBox.classList.contains("visible")) {
    // キーワードが入力されている場合は自動折り畳みしない
    if (searchInput && searchInput.value.trim() !== "") {
      return;
    }
    if (!searchContainer.contains(e.target)) {
      closeSearch();
    }
  }
});

// 検索処理
function handleSearch(keyword) {
  searchKeyword = keyword.trim().toLowerCase();
  renderSections();
}

// 検索をクリア
function clearSearch() {
  const searchInput = document.getElementById("searchInput");
  searchInput.value = "";
  searchKeyword = "";
  renderSections();
}

// タスクが検索キーワードにマッチするか判定
function taskMatchesSearch(task) {
  if (!searchKeyword) return true;
  return task.name.toLowerCase().includes(searchKeyword);
}

// タスクまたはその子孫が検索にマッチするか判定
function taskOrDescendantsMatchSearch(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return false;

  // 自分自身がマッチ
  if (taskMatchesSearch(task)) return true;

  // 子タスクを確認
  const children = tasks.filter((t) => t.parentId === taskId);
  for (const child of children) {
    if (taskOrDescendantsMatchSearch(child.id)) return true;
  }

  return false;
}

// タスクの祖先のいずれかが検索にマッチするか判定
function anyAncestorMatchesSearch(task) {
  if (!task.parentId) return false;

  let currentParentId = task.parentId;
  while (currentParentId) {
    const parent = tasks.find((t) => t.id === currentParentId);
    if (!parent) break;
    if (taskMatchesSearch(parent)) return true;
    currentParentId = parent.parentId;
  }

  return false;
}

// フィルタータブのスクロール位置
let filterTabsScrollPosition = 0;

// フィルタータブをスクロール
function scrollFilterTabs(direction) {
  const container = document.querySelector(".filter-tabs-container");
  const filterTabs = document.querySelector(".filter-tabs");

  if (!container || !filterTabs) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const scrollAmount = 140; // 1ボタン分程度のスクロール量

  if (direction === "left") {
    filterTabsScrollPosition = Math.max(
      0,
      filterTabsScrollPosition - scrollAmount,
    );
  } else {
    const maxScroll = Math.max(0, tabsWidth - containerWidth);
    filterTabsScrollPosition = Math.min(
      maxScroll,
      filterTabsScrollPosition + scrollAmount,
    );
  }

  filterTabs.style.transform = `translateX(-${filterTabsScrollPosition}px)`;
  updateFilterScrollButtons();
}

// スクロールボタンの有効/無効を更新
function updateFilterScrollButtons() {
  const wrapper = document.querySelector(".filter-tabs-wrapper");
  const container = document.querySelector(".filter-tabs-container");
  const filterTabs = document.querySelector(".filter-tabs");
  const leftBtn = document.querySelector(".filter-scroll-left");
  const rightBtn = document.querySelector(".filter-scroll-right");

  if (!container || !filterTabs || !leftBtn || !rightBtn) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const maxScroll = Math.max(0, tabsWidth - containerWidth);

  // スクロールが必要かどうかを判定
  const needsScroll = tabsWidth > containerWidth;

  // スクロールが必要な場合のみボタンを表示
  if (needsScroll) {
    leftBtn.classList.add("visible");
    rightBtn.classList.add("visible");
  } else {
    leftBtn.classList.remove("visible");
    rightBtn.classList.remove("visible");
    // スクロールが不要になった場合は位置をリセット
    filterTabsScrollPosition = 0;
    filterTabs.style.transform = "translateX(0)";
  }

  leftBtn.disabled = filterTabsScrollPosition <= 0;
  rightBtn.disabled = filterTabsScrollPosition >= maxScroll;
}

// ウィンドウリサイズ時にラッパーサイズを再計算
window.addEventListener("resize", () => {
  updateFilterScrollButtons();
  updateKanbanFilterScrollButtons();
  updateDashboardFilterScrollButtons();
});

// フィルターパネルの表示/非表示を切り替え
function toggleFilterPanel() {
  const panel = document.getElementById("filterPanel");
  const button = document.querySelector(".filter-dropdown");

  if (panel.classList.contains("visible")) {
    panel.classList.remove("visible");
    button.classList.remove("active");
  } else {
    panel.classList.add("visible");
    button.classList.add("active");
    renderTagFilterOptions();
  }
}

// フィルターパネル外クリックで閉じる
function setupFilterPanelClickOutside() {
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("filterPanel");
    const container = document.querySelector(".filter-panel-container");

    if (panel && container && !container.contains(e.target)) {
      panel.classList.remove("visible");
      document.querySelector(".filter-dropdown")?.classList.remove("active");
    }
  });
}

// フィルターセクションの展開/折りたたみ
function toggleFilterSection(sectionName) {
  // タグセクションは特別なID形式
  const optionsId =
    sectionName === "tag" ? "tagFilterOptions" : `${sectionName}Options`;
  const options = document.getElementById(optionsId);
  const arrow = document.getElementById(`${sectionName}Arrow`);
  const section = options?.closest(".filter-section");

  // すべてのセクションを閉じる
  const allSections = ["dueDate", "priority", "progress", "tag"];
  allSections.forEach((name) => {
    if (name !== sectionName) {
      const otherId = name === "tag" ? "tagFilterOptions" : `${name}Options`;
      const otherOptions = document.getElementById(otherId);
      const otherArrow = document.getElementById(`${name}Arrow`);
      const otherSection = otherOptions?.closest(".filter-section");
      if (otherOptions) {
        otherOptions.classList.remove("visible");
        otherArrow?.classList.remove("expanded");
        otherSection?.classList.remove("active");
        expandedFilterSections.delete(name);
      }
    }
  });

  if (expandedFilterSections.has(sectionName)) {
    expandedFilterSections.delete(sectionName);
    options?.classList.remove("visible");
    arrow?.classList.remove("expanded");
    section?.classList.remove("active");
  } else {
    expandedFilterSections.add(sectionName);
    options?.classList.add("visible");
    arrow?.classList.add("expanded");
    section?.classList.add("active");

    // タグセクションを展開するときはオプションを再レンダリング
    if (sectionName === "tag") {
      renderTagFilterOptions();
    }
  }
}

// フィルター更新
function updateFilter(filterType, value, checked) {
  if (checked) {
    activeFilters[filterType].add(value);
  } else {
    activeFilters[filterType].delete(value);
  }

  updateFilterCounts();
  renderSections();
}

// フィルターカウントの更新
function updateFilterCounts() {
  const totalCount =
    activeFilters.dueDate.size +
    activeFilters.priority.size +
    activeFilters.status.size +
    activeFilters.progress.size +
    activeFilters.tag.size;

  // メインボタンのカウント
  const filterCountEl = document.getElementById("filterCount");
  if (filterCountEl) {
    filterCountEl.textContent = totalCount > 0 ? `(${totalCount})` : "";
  }

  // 各セクションのカウント
  const dueDateCount = document.getElementById("dueDateFilterCount");
  if (dueDateCount) {
    dueDateCount.textContent =
      activeFilters.dueDate.size > 0 ? `(${activeFilters.dueDate.size})` : "";
  }

  const priorityCount = document.getElementById("priorityFilterCount");
  if (priorityCount) {
    priorityCount.textContent =
      activeFilters.priority.size > 0 ? `(${activeFilters.priority.size})` : "";
  }

  const statusCount = document.getElementById("statusFilterCount");
  if (statusCount) {
    statusCount.textContent =
      activeFilters.status.size > 0 ? `(${activeFilters.status.size})` : "";
  }

  const progressCount = document.getElementById("progressFilterCount");
  if (progressCount) {
    progressCount.textContent =
      activeFilters.progress.size > 0 ? `(${activeFilters.progress.size})` : "";
  }

  const tagCount = document.getElementById("tagFilterCount");
  if (tagCount) {
    tagCount.textContent =
      activeFilters.tag.size > 0 ? `(${activeFilters.tag.size})` : "";
  }
}

// すべてのフィルターをクリア
function clearAllFilters() {
  activeFilters.dueDate.clear();
  activeFilters.priority.clear();
  activeFilters.status.clear();
  activeFilters.progress.clear();
  activeFilters.tag.clear();

  // チェックボックスをすべてオフに
  document
    .querySelectorAll(".filter-panel input[type='checkbox']")
    .forEach((cb) => {
      cb.checked = false;
    });

  updateFilterCounts();
  renderSections();
}

// タスクがフィルター条件に一致するかチェック
function matchesFilters(task) {
  // フィルターが設定されていない場合はすべて表示
  if (
    activeFilters.dueDate.size === 0 &&
    activeFilters.priority.size === 0 &&
    activeFilters.status.size === 0 &&
    activeFilters.progress.size === 0 &&
    activeFilters.tag.size === 0
  ) {
    return true;
  }

  let matchesDueDate = activeFilters.dueDate.size === 0;
  let matchesPriority = activeFilters.priority.size === 0;
  let matchesStatus = activeFilters.status.size === 0;
  let matchesProgress = activeFilters.progress.size === 0;
  let matchesTag = activeFilters.tag.size === 0;

  // 期限フィルターチェック
  if (activeFilters.dueDate.size > 0) {
    const dueDateCategory = getDueDateCategory(task.dueDate);
    matchesDueDate = activeFilters.dueDate.has(dueDateCategory);
  }

  // 優先度フィルターチェック
  if (activeFilters.priority.size > 0) {
    const priorityValue = task.priority || "none";
    matchesPriority = activeFilters.priority.has(priorityValue);
  }

  // ステータスフィルターチェック
  if (activeFilters.status.size > 0) {
    const statusValue = task.status || "open";
    matchesStatus = activeFilters.status.has(statusValue);
  }

  // 進捗フィルターチェック
  if (activeFilters.progress.size > 0) {
    const progressValue = getTaskProgress(task);
    const progressCategory = getProgressCategory(progressValue);
    matchesProgress = activeFilters.progress.has(progressCategory);
  }

  // タグフィルターチェック
  if (activeFilters.tag.size > 0) {
    if (activeFilters.tag.has("noTag")) {
      matchesTag = !task.tagId || activeFilters.tag.has(String(task.tagId));
    } else {
      matchesTag = task.tagId && activeFilters.tag.has(String(task.tagId));
    }
  }

  return (
    matchesDueDate &&
    matchesPriority &&
    matchesStatus &&
    matchesProgress &&
    matchesTag
  );
}

// 期限のカテゴリを取得
function getDueDateCategory(dueDate) {
  if (!dueDate) return "noDueDate";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dueDateObj = new Date(dueDate.replace(/\//g, "-"));
  dueDateObj.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((dueDateObj - today) / (1000 * 60 * 60 * 24));

  // 今週の終わり（日曜日）を計算
  const endOfWeek = new Date(today);
  const dayOfWeek = today.getDay();
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  endOfWeek.setDate(endOfWeek.getDate() + daysUntilSunday);

  // 来週の終わりを計算
  const endOfNextWeek = new Date(endOfWeek);
  endOfNextWeek.setDate(endOfNextWeek.getDate() + 7);

  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "today";
  if (diffDays <= 3) return "within3days";
  if (dueDateObj <= endOfWeek) return "thisWeek";
  if (dueDateObj <= endOfNextWeek) return "nextWeek";
  return "later";
}

// 進捗のカテゴリを取得
function getProgressCategory(progress) {
  if (progress === 0) return "notStarted";
  if (progress >= 1 && progress <= 33) return "bochibochi";
  if (progress >= 34 && progress <= 66) return "sokosoko";
  if (progress >= 67 && progress <= 99) return "hobobobo";
  return "completed";
}

// タスクまたはその子孫がフィルターにマッチするかチェック
function taskOrDescendantsMatchFilters(taskId) {
  const children = tasks.filter((t) => t.parentId === taskId);
  for (const child of children) {
    if (matchesFilters(child)) return true;
    if (taskOrDescendantsMatchFilters(child.id)) return true;
  }
  return false;
}

/**
 * 祖先のいずれかがフィルターにマッチするかチェック
 * @param {object} task - タスク
 * @returns {boolean} マッチするかどうか
 */
function anyAncestorMatchesFilters(task) {
  if (!task.parentId) return false;
  const parent = tasks.find((t) => t.id === task.parentId);
  if (!parent) return false;
  if (matchesFilters(parent)) return true;
  return anyAncestorMatchesFilters(parent);
}

/* =============================================================================
   9. ドラッグ&ドロップ (DragDrop)
   ============================================================================= */

/** セクションドラッグ＆ドロップ */
let draggingSectionId = null;

/**
 * セクションのドラッグ&ドロップを設定
 */
function setupSectionDragAndDrop() {
  const container = document.getElementById("sectionsContainer");
  if (!container) return;

  container.addEventListener("dragstart", (e) => {
    // タスクのドラッグの場合は無視
    if (e.target.closest(".task-row-wrapper")) return;

    // セクションヘッダーからのドラッグのみ許可
    const sectionHeader = e.target.closest(".section-header");
    if (!sectionHeader) return;

    const section = e.target.closest(".section");
    if (!section) return;

    draggingSectionId = parseInt(section.dataset.sectionId);
    section.classList.add("section-dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", draggingSectionId);

    // ドラッグ中はすべてのセクションを折りたたんで見やすくする
    setTimeout(() => {
      document.querySelectorAll(".section").forEach((s) => {
        s.classList.add("section-drag-collapsed");
      });
    }, 0);
  });

  container.addEventListener("dragend", (e) => {
    // タスクのドラッグの場合は無視
    if (e.target.closest(".task-row-wrapper")) return;
    if (e.target.closest(".task-name")) return;

    const section = e.target.closest(".section");
    if (section) {
      section.classList.remove("section-dragging");
    }

    // すべてのドラッグスタイルを解除
    document.querySelectorAll(".section").forEach((s) => {
      s.classList.remove(
        "section-dragging",
        "section-drag-collapsed",
        "section-drop-target",
        "section-drop-above",
        "section-drop-below",
      );
    });

    draggingSectionId = null;
  });

  container.addEventListener("dragover", (e) => {
    // タスクをドラッグ中の場合はセクションのドロップUIを表示しない
    if (draggingTaskId !== null) return;

    e.preventDefault();
    e.dataTransfer.dropEffect = "move";

    const section = e.target.closest(".section");
    if (!section) return;

    const sectionId = parseInt(section.dataset.sectionId);
    if (sectionId === draggingSectionId) return;

    // ドロップ位置を計算（上半分か下半分か）
    const rect = section.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const isAbove = e.clientY < midY;

    // 他のセクションのドロップスタイルを解除
    document.querySelectorAll(".section").forEach((s) => {
      if (s !== section) {
        s.classList.remove(
          "section-drop-target",
          "section-drop-above",
          "section-drop-below",
        );
      }
    });

    section.classList.add("section-drop-target");
    section.classList.toggle("section-drop-above", isAbove);
    section.classList.toggle("section-drop-below", !isAbove);
  });

  container.addEventListener("dragleave", (e) => {
    // タスクをドラッグ中の場合は無視
    if (draggingTaskId !== null) return;

    const section = e.target.closest(".section");
    if (section && !section.contains(e.relatedTarget)) {
      section.classList.remove(
        "section-drop-target",
        "section-drop-above",
        "section-drop-below",
      );
    }
  });

  container.addEventListener("drop", (e) => {
    // タスクをドラッグ中の場合は無視
    if (draggingTaskId !== null) return;

    e.preventDefault();

    const section = e.target.closest(".section");
    if (!section) return;

    const targetSectionId = parseInt(section.dataset.sectionId);
    if (targetSectionId === draggingSectionId) return;

    // ドロップ位置を計算
    const rect = section.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const isAbove = e.clientY < midY;

    // セクションの位置を入れ替え
    const dragIndex = sections.findIndex((s) => s.id === draggingSectionId);
    let targetIndex = sections.findIndex((s) => s.id === targetSectionId);

    if (dragIndex === -1 || targetIndex === -1) return;

    // 移動対象を取り除く（targetIndexを前倒し）
    const [movedSection] = sections.splice(dragIndex, 1);
    if (dragIndex < targetIndex) {
      targetIndex -= 1;
    }

    // 挿入位置を決定（必ず0以上になるように調整）
    const insertIndex = Math.max(0, isAbove ? targetIndex : targetIndex + 1);

    sections.splice(insertIndex, 0, movedSection);

    // 保存して再レンダリング
    saveSections();
    renderFilterTabs();
    renderSections();
  });
}

// タスクドラッグ＆ドロップ
let draggingTaskId = null;
let draggingTaskIds = [];
let draggingTaskSectionId = null;

function addTaskToSelection(taskId) {
  selectedTaskIds.add(taskId);
  const wrapper = document.querySelector(
    `.task-row-wrapper[data-id="${taskId}"]`,
  );
  if (wrapper) {
    wrapper.classList.add("task-selected");
  }
}

function removeTaskFromSelection(taskId) {
  selectedTaskIds.delete(taskId);
  const wrapper = document.querySelector(
    `.task-row-wrapper[data-id="${taskId}"]`,
  );
  if (wrapper) {
    wrapper.classList.remove("task-selected");
  }
}

function clearTaskSelection() {
  if (selectedTaskIds.size === 0) return;
  document
    .querySelectorAll(".task-row-wrapper.task-selected")
    .forEach((wrapper) => wrapper.classList.remove("task-selected"));
  selectedTaskIds.clear();
}

function ensureTaskSelection(taskId) {
  if (!selectedTaskIds.has(taskId)) {
    clearTaskSelection();
    addTaskToSelection(taskId);
  }
}

function pruneTaskSelection() {
  const existingIds = new Set(tasks.map((task) => task.id));
  selectedTaskIds.forEach((taskId) => {
    if (!existingIds.has(taskId)) {
      selectedTaskIds.delete(taskId);
    }
  });
}

function getSelectedTaskIdsInRenderOrder() {
  if (selectedTaskIds.size <= 1) {
    return selectedTaskIds.size === 1 ? [Array.from(selectedTaskIds)[0]] : [];
  }

  const wrappers = Array.from(
    document.querySelectorAll(".task-row-wrapper[data-id]"),
  );
  return wrappers
    .map((wrapper) => parseInt(wrapper.dataset.id, 10))
    .filter((id) => selectedTaskIds.has(id));
}

function setupTaskDragAndDrop() {
  const container = document.getElementById("sectionsContainer");
  if (!container) return;

  container.addEventListener(
    "click",
    (e) => {
      const wrapper = e.target.closest(".task-row-wrapper");
      const isSelectionKey = e.ctrlKey || e.metaKey;

      if (!wrapper) {
        if (!isSelectionKey) {
          clearTaskSelection();
        }
        return;
      }

      const interactiveTarget = e.target.closest(
        "button, input, select, textarea, a, .task-checkbox, .progress-bar-container",
      );
      if (interactiveTarget) {
        return;
      }

      const taskId = parseInt(wrapper.dataset.id, 10);
      if (Number.isNaN(taskId)) return;

      if (isSelectionKey) {
        if (selectedTaskIds.has(taskId)) {
          removeTaskFromSelection(taskId);
        } else {
          addTaskToSelection(taskId);
        }
        e.preventDefault();
        e.stopPropagation();
      } else {
        ensureTaskSelection(taskId);
      }
    },
    true,
  );

  container.addEventListener(
    "dragstart",
    (e) => {
      // タスク名部分からのドラッグのみ許可
      const taskName = e.target.closest(".task-name");
      if (!taskName) return;

      const taskWrapper = e.target.closest(".task-row-wrapper");
      if (!taskWrapper) return;

      e.stopPropagation();

      draggingTaskId = parseInt(taskWrapper.dataset.id);
      draggingTaskSectionId = parseInt(taskWrapper.dataset.sectionId);

      if (selectedTaskIds.has(draggingTaskId)) {
        draggingTaskIds = getSelectedTaskIdsInRenderOrder();
      } else {
        clearTaskSelection();
        addTaskToSelection(draggingTaskId);
        draggingTaskIds = [draggingTaskId];
      }

      taskWrapper.classList.add("task-dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/task", draggingTaskId);
    },
    true,
  );

  container.addEventListener(
    "dragend",
    (e) => {
      const taskWrapper = e.target.closest(".task-row-wrapper");
      if (!taskWrapper) return;

      taskWrapper.classList.remove("task-dragging");

      // すべてのドラッグスタイルを解除
      document.querySelectorAll(".task-row-wrapper").forEach((tw) => {
        tw.classList.remove(
          "task-dragging",
          "task-drop-target",
          "task-drop-above",
          "task-drop-below",
        );
        tw.style.removeProperty("--drop-indent");
      });

      draggingTaskId = null;
      draggingTaskIds = [];
      draggingTaskSectionId = null;
    },
    true,
  );

  container.addEventListener(
    "dragover",
    (e) => {
      const taskWrapper = e.target.closest(".task-row-wrapper");
      if (!taskWrapper) return;

      const taskId = parseInt(taskWrapper.dataset.id);
      if (draggingTaskIds.includes(taskId)) return;

      // 自分の子孫にはドロップできない
      if (draggingTaskIds.some((dragId) => isDescendantOf(taskId, dragId)))
        return;

      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";

      // ドロップ位置を計算
      const rect = taskWrapper.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const isAbove = e.clientY < midY;

      // ターゲットの深さを取得
      const targetDepth = parseInt(taskWrapper.dataset.depth) || 0;

      // 他のタスクのドロップスタイルを解除
      document.querySelectorAll(".task-row-wrapper").forEach((tw) => {
        if (tw !== taskWrapper) {
          tw.classList.remove(
            "task-drop-target",
            "task-drop-above",
            "task-drop-below",
          );
          tw.style.removeProperty("--drop-indent");
        }
      });

      taskWrapper.classList.add("task-drop-target");
      taskWrapper.classList.toggle("task-drop-above", isAbove);
      taskWrapper.classList.toggle("task-drop-below", !isAbove);
      taskWrapper.style.setProperty("--drop-indent", targetDepth);
    },
    true,
  );

  container.addEventListener(
    "dragleave",
    (e) => {
      const taskWrapper = e.target.closest(".task-row-wrapper");
      if (taskWrapper && !taskWrapper.contains(e.relatedTarget)) {
        taskWrapper.classList.remove(
          "task-drop-target",
          "task-drop-above",
          "task-drop-below",
        );
        taskWrapper.style.removeProperty("--drop-indent");
      }
    },
    true,
  );

  container.addEventListener(
    "drop",
    (e) => {
      const taskWrapper = e.target.closest(".task-row-wrapper");
      if (!taskWrapper) return;

      const targetTaskId = parseInt(taskWrapper.dataset.id);
      if (draggingTaskIds.includes(targetTaskId)) return;

      // 自分の子孫にはドロップできない
      if (
        draggingTaskIds.some((dragId) => isDescendantOf(targetTaskId, dragId))
      )
        return;

      e.preventDefault();
      e.stopPropagation();

      const dragTaskList = draggingTaskIds
        .map((id) => tasks.find((t) => t.id === id))
        .filter(Boolean);
      const targetTask = tasks.find((t) => t.id === targetTaskId);

      if (dragTaskList.length === 0 || !targetTask) return;

      // ドロップ位置を計算
      const rect = taskWrapper.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const isAbove = e.clientY < midY;

      // ターゲットタスクの深さに合わせる（同じparentIdとsectionIdに変更）
      const newParentId = targetTask.parentId;
      const newSectionId = targetTask.sectionId;

      // 移動元の兄弟タスクのorderを再計算（元の親ごとに）
      const originGroups = new Map();
      dragTaskList.forEach((dragTask) => {
        const key = `${dragTask.sectionId || ""}__${dragTask.parentId || ""}`;
        if (!originGroups.has(key)) {
          originGroups.set(key, {
            sectionId: dragTask.sectionId,
            parentId: dragTask.parentId,
          });
        }
      });

      originGroups.forEach(({ sectionId, parentId }) => {
        const siblings = tasks
          .filter(
            (t) =>
              t.sectionId === sectionId &&
              t.parentId === parentId &&
              !draggingTaskIds.includes(t.id),
          )
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        siblings.forEach((sibling, index) => {
          sibling.order = index;
        });
      });

      const sortedDragTasks = draggingTaskIds
        .map((id) => dragTaskList.find((task) => task.id === id))
        .filter(Boolean);

      // タスクの親とセクションを更新
      sortedDragTasks.forEach((dragTask) => {
        dragTask.parentId = newParentId;
        dragTask.sectionId = newSectionId;
        updateDescendantsSectionId(dragTask.id, newSectionId);
      });

      // 移動先の兄弟タスクを取得
      const newSiblings = tasks.filter(
        (t) =>
          t.sectionId === newSectionId &&
          t.parentId === newParentId &&
          !draggingTaskIds.includes(t.id),
      );
      newSiblings.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      newSiblings.forEach((t, i) => {
        t.order = i;
      });

      // ターゲットのインデックスを取得
      const targetIndex = newSiblings.findIndex((t) => t.id === targetTaskId);

      // 新しい順序を計算
      let insertIndex;
      if (isAbove) {
        insertIndex = targetIndex;
      } else {
        insertIndex = targetIndex + 1;
      }

      const combinedSiblings = [...newSiblings];
      combinedSiblings.splice(insertIndex, 0, ...sortedDragTasks);
      combinedSiblings.forEach((task, index) => {
        task.order = index;
      });

      // 保存して再レンダリング
      saveTasks();
      renderSections();
    },
    true,
  );
}

// タスクがdraggedTaskIdの子孫かどうかチェック
function isDescendantOf(taskId, potentialAncestorId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return false;
  if (task.parentId === potentialAncestorId) return true;
  if (task.parentId) {
    return isDescendantOf(task.parentId, potentialAncestorId);
  }
  return false;
}

// 子孫タスクのsectionIdを更新
function updateDescendantsSectionId(parentId, newSectionId) {
  const children = tasks.filter((t) => t.parentId === parentId);
  children.forEach((child) => {
    child.sectionId = newSectionId;
    updateDescendantsSectionId(child.id, newSectionId);
  });
}

// 作成者情報モーダルを開く
function toggleAuthorInfo() {
  const overlay = document.getElementById("authorModalOverlay");
  overlay.classList.add("show");
}

// 作成者情報モーダルを閉じる
function closeAuthorInfo(event) {
  const overlay = document.getElementById("authorModalOverlay");
  // オーバーレイクリック時のみ閉じる（モーダル内クリックは除く）
  if (!event || event.target === overlay) {
    overlay.classList.remove("show");
  }
}

// 外部リンクを開く
function openExternal(url) {
  if (window.electron && window.electron.openExternal) {
    window.electron.openExternal(url);
  } else {
    window.open(url, "_blank");
  }
}

// 設定モーダルの表示切り替え
let storageUpdateInterval = null;

function toggleSettings() {
  const overlay = document.getElementById("settingsModalOverlay");
  if (overlay) {
    overlay.classList.toggle("show");
    // モーダルが開いたときにストレージ使用量を更新
    if (overlay.classList.contains("show")) {
      updateStorageUsage();
      // 設定パネルが開いている間、1秒ごとに更新
      storageUpdateInterval = setInterval(updateStorageUsage, 1000);
    } else {
      // 設定パネルを閉じたらインターバルをクリア
      if (storageUpdateInterval) {
        clearInterval(storageUpdateInterval);
        storageUpdateInterval = null;
      }
    }
  }
}

// 設定モーダルを閉じる
function closeSettings(event) {
  const overlay = document.getElementById("settingsModalOverlay");
  if (overlay) {
    // オーバーレイ自体がクリックされた場合のみ閉じる
    if (!event || event.target === overlay) {
      overlay.classList.remove("show");
      // インターバルをクリア
      if (storageUpdateInterval) {
        clearInterval(storageUpdateInterval);
        storageUpdateInterval = null;
      }
    }
  }
}

// ストレージ使用量を計算・更新
function updateStorageUsage() {
  const storageUsageEl = document.getElementById("storageUsage");
  const storageBarEl = document.getElementById("storageBar");
  if (!storageUsageEl) return;

  // localStorageの使用量を計算
  let totalSize = 0;
  let taskDataSize = 0;

  for (let key in localStorage) {
    if (localStorage.hasOwnProperty(key)) {
      const itemSize = (localStorage[key].length + key.length) * 2; // UTF-16のため2倍
      totalSize += itemSize;
      if (
        key.startsWith("tasks_") ||
        key.startsWith("sections_") ||
        key.startsWith("collapsedTasks_") ||
        key.startsWith("collapsedSections_") ||
        key === "buckets"
      ) {
        taskDataSize += itemSize;
      }
    }
  }

  // タスク数をカウント（現在のバケットのタスク）
  let taskCount = tasks.length;
  let completedCount = tasks.filter((t) => t.completed).length;

  // サイズをKBでフォーマット
  const formatSizeKB = (bytes) => {
    return (bytes / 1024).toFixed(1) + " KB";
  };

  // 5MBを上限として使用率を計算
  const maxSize = 5 * 1024 * 1024;
  const maxSizeKB = 5 * 1024; // 5120 KB
  const usagePercent = Math.min((totalSize / maxSize) * 100, 100);

  // 表示を更新
  storageUsageEl.innerHTML = `
    <div class="storage-info">
      <div class="storage-stats">
        <span>使用量: <strong>${formatSizeKB(
          totalSize,
        )}</strong> / ${maxSizeKB} KB</span>
        <span>タスク: <strong>${taskCount}</strong>件 (完了: ${completedCount}件)</span>
      </div>
      <div class="storage-bar-container">
        <div class="storage-bar" style="width: ${usagePercent}%"></div>
      </div>
      <span class="storage-percent">${usagePercent.toFixed(1)}% 使用中</span>
    </div>
  `;
}

// 完了済みタスクを削除
function deleteCompletedTasks() {
  const selectEl = document.getElementById("deleteCompletedPeriod");
  const period = selectEl ? selectEl.value : "all";

  const now = new Date();
  let cutoffDate = null;

  // 期間に応じたカットオフ日を設定
  if (period === "week") {
    cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (period === "month") {
    cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (period === "year") {
    cutoffDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
  }
  // period === 'all' の場合は cutoffDate = null (すべて削除)

  // 確認メッセージ
  let confirmMessage = "";
  if (period === "all") {
    confirmMessage =
      "すべての完了済みタスクを削除しますか？\nこの操作は取り消せません。";
  } else if (period === "week") {
    confirmMessage =
      "1週間以上前に完了したタスクを削除しますか？\nこの操作は取り消せません。";
  } else if (period === "month") {
    confirmMessage =
      "1ヶ月以上前に完了したタスクを削除しますか？\nこの操作は取り消せません。";
  } else if (period === "year") {
    confirmMessage =
      "1年以上前に完了したタスクを削除しますか？\nこの操作は取り消せません。";
  }

  if (!confirm(confirmMessage)) {
    return;
  }

  let deletedCount = 0;

  // タスクをフィルタリング（tasks配列を直接操作）
  const shouldDeleteTask = (task) => {
    // 未完了のタスクは削除しない
    if (!task.completed) return false;

    // completedAtがない完了済みタスクは削除しない（古いデータ互換性）
    if (!task.completedAt) return false;

    const completedDate = new Date(task.completedAt);

    // すべて削除の場合
    if (cutoffDate === null) return true;

    // カットオフ日より古い場合は削除
    return completedDate < cutoffDate;
  };

  // 子タスクを処理
  tasks.forEach((task) => {
    if (task.children && task.children.length > 0) {
      const originalCount = task.children.length;
      task.children = task.children.filter((child) => {
        if (shouldDeleteTask(child)) {
          deletedCount++;
          return false;
        }
        return true;
      });
    }
  });

  // 親タスクを処理
  const originalTaskCount = tasks.length;
  tasks = tasks.filter((task) => {
    if (shouldDeleteTask(task)) {
      deletedCount++;
      return false;
    }
    return true;
  });

  // データを保存して再描画
  saveTasks();
  renderSections();

  // 結果を表示
  if (deletedCount > 0) {
    alert(`${deletedCount}件のタスクを削除しました。`);
  } else {
    alert("削除対象のタスクはありませんでした。");
  }

  // ストレージ使用量を更新
  updateStorageUsage();
}

// ================== カンバンビュー ==================

// カンバン列の定義
const KANBAN_COLUMNS = {
  unassigned: { id: "unassigned", name: "未割当" },
  today: { id: "today", name: "今日の作業" },
  thisWeek: { id: "thisWeek", name: "今週の作業" },
  nextWeek: { id: "nextWeek", name: "来週の作業" },
  later: { id: "later", name: "後回し" },
};

// カンバン用フィルター状態
let kanbanSearchQuery = "";
let kanbanSectionFilter = "all";

// カンバン用ソート状態
let kanbanSortKey = null; // null, name, dueDate, priority, progress, tag
let kanbanSortAsc = true; // true: 昇順, false: 降順

// カンバンソート処理
function sortKanban(sortKey) {
  // 同じキーをクリックした場合
  if (kanbanSortKey === sortKey) {
    if (kanbanSortAsc) {
      // 1回目→2回目: 昇順→降順
      kanbanSortAsc = false;
    } else {
      // 2回目→3回目: 降順→ソート解除
      kanbanSortKey = null;
      kanbanSortAsc = true;
    }
  } else {
    // 別のキーをクリック: そのキーで昇順ソート
    kanbanSortKey = sortKey;
    kanbanSortAsc = true;
  }

  // ボタンのアクティブ状態を更新
  document.querySelectorAll(".kanban-sort-btn").forEach((btn) => {
    if (btn.dataset.sort === kanbanSortKey) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  // ソート方向のアイコンを更新
  document.querySelectorAll(".sort-direction").forEach((el) => {
    el.innerHTML = "";
  });
  if (kanbanSortKey) {
    const dirEl = document.getElementById(
      `sortDir${capitalizeFirst(kanbanSortKey)}`,
    );
    if (dirEl) {
      if (kanbanSortAsc) {
        // 昇順: ArrowUp
        dirEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
      } else {
        // 降順: ArrowDown
        dirEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>`;
      }
    }
  }

  renderKanban();
}

// タスクをソートする関数
function sortKanbanTasks(tasksToSort) {
  // ソートが解除されている場合はそのまま返す
  if (!kanbanSortKey) {
    return [...tasksToSort];
  }

  return [...tasksToSort].sort((a, b) => {
    let comparison = 0;

    switch (kanbanSortKey) {
      case "name":
        comparison = (a.name || "").localeCompare(b.name || "", "ja");
        break;

      case "dueDate":
        const dateA = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const dateB = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        comparison = dateA - dateB;
        break;

      case "priority":
        const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
        const prioA = priorityOrder[a.priority] ?? 4;
        const prioB = priorityOrder[b.priority] ?? 4;
        comparison = prioA - prioB;
        break;

      case "progress":
        const progressA = getTaskProgress(a);
        const progressB = getTaskProgress(b);
        comparison = progressA - progressB;
        break;

      case "tag":
        const tagA = a.tagId ? tags.find((t) => t.id === a.tagId) : null;
        const tagB = b.tagId ? tags.find((t) => t.id === b.tagId) : null;
        const tagNameA = tagA ? tagA.name : "";
        const tagNameB = tagB ? tagB.name : "";
        // タグなしは最後に
        if (!tagNameA && !tagNameB) comparison = 0;
        else if (!tagNameA) comparison = 1;
        else if (!tagNameB) comparison = -1;
        else comparison = tagNameA.localeCompare(tagNameB, "ja");
        break;

      default:
        comparison = 0;
    }

    return kanbanSortAsc ? comparison : -comparison;
  });
}

// カンバン用検索トグル
function toggleKanbanSearch() {
  const searchBox = document.getElementById("kanbanSearchBox");
  const searchBtn = document.querySelector("#kanbanFilterBar .search-btn");
  const searchInput = document.getElementById("kanbanSearchInput");
  if (searchBox) {
    searchBox.classList.toggle("visible");
    if (searchBtn)
      searchBtn.classList.toggle(
        "active",
        searchBox.classList.contains("visible"),
      );
    if (searchBox.classList.contains("visible")) {
      searchInput.focus();
    }
  }
}

// カンバン用検索処理
function handleKanbanSearch(query) {
  kanbanSearchQuery = query.toLowerCase().trim();
  renderKanban();
}

// カンバン用検索クリア
function clearKanbanSearch() {
  const searchInput = document.getElementById("kanbanSearchInput");
  if (searchInput) {
    searchInput.value = "";
  }
  kanbanSearchQuery = "";
  renderKanban();
}

// カンバン用セクションフィルター
function filterKanbanBySection(sectionId) {
  kanbanSectionFilter = sectionId;

  // タブのアクティブ状態を更新
  document.querySelectorAll("#kanbanFilterTabs .filter-tab").forEach((tab) => {
    if (tab.dataset.filter === String(sectionId)) {
      tab.classList.add("active");
    } else {
      tab.classList.remove("active");
    }
  });

  renderKanban();
}

// カンバン用フィルタータブをスクロール
function scrollKanbanFilterTabs(direction) {
  const container = document.querySelector(
    "#kanbanFilterBar .filter-tabs-container",
  );
  const filterTabs = document.querySelector("#kanbanFilterBar .filter-tabs");
  if (!container || !filterTabs) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const scrollAmount = 100;
  const maxScroll = Math.max(0, tabsWidth - containerWidth);

  if (direction === "left") {
    kanbanFilterTabsScrollPosition = Math.max(
      0,
      kanbanFilterTabsScrollPosition - scrollAmount,
    );
  } else {
    kanbanFilterTabsScrollPosition = Math.min(
      maxScroll,
      kanbanFilterTabsScrollPosition + scrollAmount,
    );
  }

  filterTabs.style.transform = `translateX(-${kanbanFilterTabsScrollPosition}px)`;
  updateKanbanFilterScrollButtons();
}

// カンバンのスクロールボタンの有効/無効を更新
function updateKanbanFilterScrollButtons() {
  const container = document.querySelector(
    "#kanbanFilterBar .filter-tabs-container",
  );
  const filterTabs = document.querySelector("#kanbanFilterBar .filter-tabs");
  const leftBtn = document.querySelector(
    "#kanbanFilterBar .filter-scroll-left",
  );
  const rightBtn = document.querySelector(
    "#kanbanFilterBar .filter-scroll-right",
  );

  if (!container || !filterTabs || !leftBtn || !rightBtn) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const maxScroll = Math.max(0, tabsWidth - containerWidth);

  // スクロールが必要かどうかを判定
  const needsScroll = tabsWidth > containerWidth;

  // スクロールが必要な場合のみボタンを表示
  if (needsScroll) {
    leftBtn.classList.add("visible");
    rightBtn.classList.add("visible");
  } else {
    leftBtn.classList.remove("visible");
    rightBtn.classList.remove("visible");
    // スクロールが不要になった場合は位置をリセット
    kanbanFilterTabsScrollPosition = 0;
    filterTabs.style.transform = "translateX(0)";
  }

  leftBtn.disabled = kanbanFilterTabsScrollPosition <= 0;
  rightBtn.disabled = kanbanFilterTabsScrollPosition >= maxScroll;
}

// カンバン用フィルタータブをレンダリング
function renderKanbanFilterTabs() {
  const filterTabsContainer = document.getElementById("kanbanFilterTabs");
  if (!filterTabsContainer) return;

  let html = `<button class="filter-tab ${
    kanbanSectionFilter === "all" ? "active" : ""
  }" data-filter="all" onclick="filterKanbanBySection('all')">すべて</button>`;

  sections.forEach((section) => {
    const isActive = kanbanSectionFilter === section.id;
    html += `<button class="filter-tab ${
      isActive ? "active" : ""
    }" data-filter="${section.id}" onclick="filterKanbanBySection(${
      section.id
    })">${escapeHtml(section.name)}</button>`;
  });

  filterTabsContainer.innerHTML = html;

  // スクロールボタンの表示を更新
  updateKanbanFilterScrollButtons();
}

/* =============================================================================
   10. カンバンビュー (Kanban)
   ============================================================================= */

/**
 * カンバンをレンダリング
 */
// カンバン列のイベントリスナーキャッシュ
const kanbanColumnListenersCache = new Map();

function renderKanban() {
  // フィルタータブを更新
  renderKanbanFilterTabs();

  let incompleteTasks = tasks.filter(
    (t) =>
      !t.completed && getTaskProgress(t) < 100 && !hasIncompleteSubtasks(t.id),
  );

  // セクションフィルター適用
  if (kanbanSectionFilter !== "all") {
    incompleteTasks = incompleteTasks.filter(
      (t) => t.sectionId === kanbanSectionFilter,
    );
  }

  // 検索フィルター適用
  if (kanbanSearchQuery) {
    incompleteTasks = incompleteTasks.filter((t) =>
      t.name.toLowerCase().includes(kanbanSearchQuery),
    );
  }

  // 各列のタスクを分類
  const columns = {
    unassigned: [],
    today: [],
    thisWeek: [],
    nextWeek: [],
    later: [],
  };

  incompleteTasks.forEach((task) => {
    const column = task.kanbanColumn || "unassigned";
    if (columns[column]) {
      columns[column].push(task);
    } else {
      columns.unassigned.push(task);
    }
  });

  // 各列のタスクをソート
  Object.keys(columns).forEach((columnId) => {
    columns[columnId] = sortKanbanTasks(columns[columnId]);
  });

  // 各列をレンダリング
  Object.keys(columns).forEach((columnId) => {
    const columnContent = document.getElementById(
      `kanbanColumn${capitalizeFirst(columnId)}`,
    );
    const columnCount = document.getElementById(
      `kanbanCount${capitalizeFirst(columnId)}`,
    );

    if (columnContent) {
      // 既存のイベントリスナーを一度だけ設定（キャッシュで重複を防止）
      if (!kanbanColumnListenersCache.has(columnId)) {
        setupKanbanColumnDragEvents(columnContent, columnId);
        kanbanColumnListenersCache.set(columnId, true);
      }

      if (columns[columnId].length === 0) {
        columnContent.innerHTML =
          '<div class="kanban-empty">タスクがありません</div>';
      } else {
        columnContent.innerHTML = columns[columnId]
          .map((task) => renderKanbanCard(task))
          .join("");
      }
    }

    if (columnCount) {
      columnCount.textContent = columns[columnId].length;
    }
  });

  // カードにドラッグイベントを設定（イベント委譲を使用して最適化）
  setupKanbanCardDragEventsOptimized();
}

// 文字列の最初の文字を大文字にする
function capitalizeFirst(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// カンバンカードをレンダリング
function renderKanbanCard(task) {
  const section = sections.find((s) => s.id === task.sectionId);
  const sectionName = section ? section.name : "";
  const progress = getTaskProgress(task);
  const progressClass = getProgressClass(progress);
  const priority = PRIORITIES[task.priority];

  // 期限情報
  let dueHtml = "";
  if (task.dueDate) {
    const dueDate = new Date(task.dueDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    dueDate.setHours(0, 0, 0, 0);

    const diffDays = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));
    let dueClass = "";
    let dueText = "";

    if (diffDays < 0) {
      dueClass = "overdue";
      dueText = `${Math.abs(diffDays)}日超過`;
    } else if (diffDays === 0) {
      dueClass = "today";
      dueText = "今日";
    } else if (diffDays <= 3) {
      dueClass = "within3days";
      dueText = `${diffDays}日後`;
    } else if (diffDays <= 7) {
      dueClass = "within7days";
      dueText = `${diffDays}日後`;
    } else {
      dueText = `${diffDays}日後`;
    }

    dueHtml = `<span class="kanban-card-due ${dueClass}">${dueText}</span>`;
  } else {
    dueHtml = `<span class="kanban-card-due empty">&nbsp;</span>`;
  }

  // 優先度
  const priorityHtml = priority
    ? `<span class="kanban-card-priority ${priority.dot}"><span class="priority-dot ${priority.dot}"></span>${priority.label}</span>`
    : `<span class="kanban-card-priority empty">&nbsp;</span>`;

  // リンクアイコン
  const linkHtml = task.link
    ? `<a href="${escapeHtml(
        task.link,
      )}" target="_blank" class="kanban-card-link" onclick="event.stopPropagation()" title="${escapeHtml(
        task.link,
      )}">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
      </a>`
    : "";

  // メモアイコン（リストビューと同様のロジック）
  const memoHtml = `<button class="kanban-card-memo${
    task.memo ? " has-memo" : ""
  }" onclick="event.stopPropagation(); openMemoModal(${task.id})" title="${
    task.memo ? "メモを編集" : "メモを追加"
  }">
    ${
      task.memo
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <line x1="10" y1="9" x2="8" y2="9"/>
        </svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/>
        </svg>`
    }
  </button>`;

  // タグアイコン（リストビューと同様のロジック）
  const taskTag = task.tagId ? tags.find((t) => t.id === task.tagId) : null;
  const tagHtml = `<button class="kanban-card-tag${
    taskTag ? " has-tag" : ""
  }" onclick="event.stopPropagation(); showTagSelector(${
    task.id
  }, this)" title="${taskTag ? escapeHtml(taskTag.name) : "タグを設定"}"${
    taskTag ? ` style="color: ${taskTag.color}"` : ""
  }>
    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>
      <circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>
    </svg>
  </button>`;

  return `
    <div class="kanban-card" draggable="true" data-task-id="${task.id}">
      <div class="kanban-card-body">
        <div class="kanban-card-left">
          <div class="kanban-card-header">
            <div class="kanban-card-checkbox">
              <input type="checkbox" ${
                task.completed ? "checked" : ""
              } onclick="event.stopPropagation()" onchange="toggleKanbanTask(${
                task.id
              })">
              <span class="custom-checkbox"></span>
            </div>
            <div class="kanban-card-title ${
              task.completed ? "completed" : ""
            }">${escapeHtml(task.name)}</div>
          </div>
          ${
            sectionName
              ? `<div class="kanban-card-section">${escapeHtml(
                  sectionName,
                )}</div>`
              : ""
          }
          <div class="kanban-card-progress-text">${progress}%</div>
        </div>
        <div class="kanban-card-right">
          ${linkHtml}
          ${memoHtml}
          ${tagHtml}
        </div>
      </div>
      <div class="kanban-card-footer">
        <div class="kanban-card-footer-left">
          <input type="range" class="kanban-progress-slider" min="0" max="100" value="${progress}" 
            style="background: linear-gradient(to right, var(--accent-purple) ${progress}%, var(--bg-tertiary) ${progress}%)"
            onclick="event.stopPropagation()" 
            onmousedown="disableCardDrag(this, event)"
            onmouseup="enableCardDrag(this)"
            ontouchstart="disableCardDrag(this, event)"
            ontouchend="enableCardDrag(this)"
            oninput="updateKanbanProgress(${task.id}, this.value, this)"
            onchange="saveKanbanProgress(${task.id}, this.value)">
        </div>
        <div class="kanban-card-footer-right">
          ${dueHtml}
          ${priorityHtml}
        </div>
      </div>
    </div>
  `;
}

// カンバンからタスクの完了状態を切り替え
function toggleKanbanTask(taskId) {
  // アニメーション中は操作を無視
  if (isCompletingAnimation) {
    return;
  }

  const task = tasks.find((t) => t.id === taskId);
  if (task) {
    const newCompletedState = !task.completed;

    // 繰り返しタスクが完了した場合
    if (
      newCompletedState &&
      task.recurrence &&
      (typeof task.recurrence === "object" || task.recurrence !== "none") &&
      task.dueDate
    ) {
      const nextDate = getNextRecurrenceDate(task.dueDate, task.recurrence);

      if (nextDate) {
        // 繰り返しタスク用の元に戻す状態を保存
        saveUndoState(task, "recurrence-complete");

        // 完了履歴に記録
        const completedDate = new Date().toISOString();
        if (!task.completionHistory) {
          task.completionHistory = [];
        }
        task.completionHistory.push({
          completedAt: completedDate,
          dueDate: task.dueDate,
        });

        // 完了状態にせず、次の日付に更新
        task.dueDate = nextDate;
        task.progress = 0;

        // 子タスクも未完了にリセット
        function resetDescendants(parentId) {
          tasks
            .filter((t) => t.parentId === parentId)
            .forEach((child) => {
              if (
                child.recurrence &&
                (typeof child.recurrence === "object" ||
                  child.recurrence !== "none") &&
                child.dueDate
              ) {
                if (!child.completionHistory) {
                  child.completionHistory = [];
                }
                child.completionHistory.push({
                  completedAt: completedDate,
                  dueDate: child.dueDate,
                });
                child.dueDate = getNextRecurrenceDate(
                  child.dueDate,
                  child.recurrence,
                );
              }
              child.completed = false;
              child.progress = 0;
              resetDescendants(child.id);
            });
        }
        resetDescendants(taskId);

        // アニメーションフラグをセット
        isCompletingAnimation = true;

        // アニメーションを実行
        playKanbanCompleteAnimation(taskId, () => {
          isCompletingAnimation = false;
          saveTasks();
          renderKanban();
          renderSections();
          showUndoToast(task.name);
        });
        return;
      }
    }

    // 完了する場合はundo用に状態を保存
    if (newCompletedState) {
      saveUndoState(task, "complete");
    }

    task.completed = newCompletedState;
    task.progress = newCompletedState ? 100 : 0;
    task.completedAt = newCompletedState ? new Date().toISOString() : null;

    // 下位階層のタスクも同じ状態に変更
    function updateDescendants(parentId, completed) {
      const completedTime = completed ? new Date().toISOString() : null;
      tasks
        .filter((t) => t.parentId === parentId)
        .forEach((child) => {
          child.completed = completed;
          child.progress = completed ? 100 : 0;
          child.completedAt = completedTime;
          updateDescendants(child.id, completed);
        });
    }
    updateDescendants(taskId, newCompletedState);

    if (newCompletedState) {
      // アニメーションフラグをセット
      isCompletingAnimation = true;

      // アニメーションを実行
      playKanbanCompleteAnimation(taskId, () => {
        isCompletingAnimation = false;
        saveTasks();
        renderKanban();
        renderSections();
        showUndoToast(task.name);
      });
    } else {
      saveTasks();
      updateKanbanTaskUnCompleted(taskId);
      renderSections();
    }
  }
}

// タスクを未完了に変更（部分更新）
function updateKanbanTaskUnCompleted(taskId) {
  const card = document.querySelector(`[data-task-id="${taskId}"]`);
  if (card) {
    // チェックボックスを更新
    const checkbox = card.querySelector(".kanban-card-checkbox input");
    if (checkbox) {
      checkbox.checked = false;
    }

    // タイトルから完了クラスを削除
    const title = card.querySelector(".kanban-card-title");
    if (title) {
      title.classList.remove("completed");
    }
  }
}

// カンバンカードの完了アニメーション
function playKanbanCompleteAnimation(taskId, callback) {
  const card = document.querySelector(`.kanban-card[data-task-id="${taskId}"]`);
  if (!card) {
    callback();
    return;
  }

  // チェックボックスの波紋エフェクト
  const checkbox = card.querySelector(".kanban-card-checkbox");
  if (checkbox) {
    const ripple = document.createElement("div");
    ripple.className = "kanban-complete-ripple";
    checkbox.appendChild(ripple);
  }

  // カードにアニメーションクラスを追加
  card.classList.add("completing");

  // アニメーション終了後にコールバック
  setTimeout(() => {
    callback();
  }, 900);
}

// カンバンから進捗を更新（リアルタイム表示用）
function updateKanbanProgress(taskId, value, slider) {
  const progress = parseInt(value);
  // スライダーの背景を更新
  slider.style.background = `linear-gradient(to right, var(--accent-purple) ${progress}%, var(--bg-tertiary) ${progress}%)`;
  // 進捗テキストを更新
  const card = slider.closest(".kanban-card");
  const progressText = card.querySelector(".kanban-card-progress-text");
  if (progressText) {
    progressText.textContent = `${progress}%`;
  }
}

// スライダー操作中はカードのドラッグを無効化
function disableCardDrag(slider, event) {
  event.stopPropagation();
  const card = slider.closest(".kanban-card");
  if (card) {
    card.setAttribute("draggable", "false");
  }
}

// スライダー操作終了後にカードのドラッグを有効化
function enableCardDrag(slider) {
  const card = slider.closest(".kanban-card");
  if (card) {
    card.setAttribute("draggable", "true");
  }
}

// カンバンから進捗を保存
function saveKanbanProgress(taskId, value) {
  // アニメーション中は操作を無視
  if (isCompletingAnimation) {
    return;
  }

  const task = tasks.find((t) => t.id === taskId);
  if (task) {
    const wasCompleted = task.completed;
    const newProgress = parseInt(value);
    task.progress = newProgress;
    const isNowCompleted = newProgress === 100;
    task.completed = isNowCompleted;

    // 進捗100%で完了になった場合
    if (!wasCompleted && isNowCompleted) {
      task.completedAt = new Date().toISOString();
      saveUndoState(task, "complete");

      // 下位階層のタスクも完了状態に変更
      function updateDescendants(parentId) {
        const completedTime = new Date().toISOString();
        tasks
          .filter((t) => t.parentId === parentId)
          .forEach((child) => {
            child.completed = true;
            child.progress = 100;
            child.completedAt = completedTime;
            updateDescendants(child.id);
          });
      }
      updateDescendants(taskId);

      // アニメーションフラグをセット
      isCompletingAnimation = true;

      // アニメーションを実行
      playKanbanCompleteAnimation(taskId, () => {
        isCompletingAnimation = false;
        saveTasks();
        // 完了時のみフルレンダー
        renderKanban();
        renderSections();
        showUndoToast(task.name);
      });
    } else {
      if (!isNowCompleted) {
        task.completedAt = null;
        // 未完了になった場合、子タスクも未完了にする
        function updateDescendantsUncompleted(parentId) {
          tasks
            .filter((t) => t.parentId === parentId)
            .forEach((child) => {
              child.completed = false;
              child.progress = 0;
              child.completedAt = null;
              updateDescendantsUncompleted(child.id);
            });
        }
        updateDescendantsUncompleted(taskId);
      }
      saveTasks();
      // 進捗更新時は部分更新のみ
      updateKanbanCardProgress(taskId, newProgress);
      renderSections();
    }
  }
}

// カンバンカードの進捗を部分更新
function updateKanbanCardProgress(taskId, newProgress) {
  const card = document.querySelector(`[data-task-id="${taskId}"]`);
  if (!card) return;

  // 進捗テキストを更新
  const progressText = card.querySelector(".kanban-card-progress-text");
  if (progressText) {
    progressText.textContent = `${newProgress}%`;
  }

  // スライダーの背景を更新
  const slider = card.querySelector(".kanban-progress-slider");
  if (slider) {
    slider.value = newProgress;
    slider.style.background = `linear-gradient(to right, var(--accent-purple) ${newProgress}%, var(--bg-tertiary) ${newProgress}%)`;
  }
}

// 進捗のクラスを取得
function getProgressClass(progress) {
  if (progress === 100) return "completed";
  if (progress >= 67) return "hobobobo";
  if (progress >= 34) return "sokosoko";
  if (progress > 0) return "bochibochi";
  return "not-started";
}

// 進捗のラベルを取得
function getProgressLabel(progress) {
  if (progress === 100) return "完了";
  if (progress >= 67) return "ほぼほぼ";
  if (progress >= 34) return "そこそこ";
  if (progress > 0) return "ぼちぼち";
  return "未着手";
}

// カンバン列のドラッグイベントを設定
function setupKanbanColumnDragEvents(columnContent, columnId) {
  columnContent.addEventListener("dragover", (e) => {
    e.preventDefault();
    columnContent.classList.add("drag-over");
  });

  columnContent.addEventListener("dragleave", (e) => {
    if (!columnContent.contains(e.relatedTarget)) {
      columnContent.classList.remove("drag-over");
    }
  });

  columnContent.addEventListener("drop", (e) => {
    e.preventDefault();
    columnContent.classList.remove("drag-over");

    const taskId = parseInt(e.dataTransfer.getData("text/plain"), 10);
    if (taskId) {
      moveTaskToKanbanColumn(taskId, columnId);
    }
  });
}

// カンバンカードのドラッグイベントを設定（イベント委譲で最適化）
function setupKanbanCardDragEventsOptimized() {
  const kanbanContainer = document.getElementById("kanbanContainer");
  if (!kanbanContainer) return;

  // イベント委譲を使用（各カードに個別にリスナーを追加しない）
  kanbanContainer.addEventListener(
    "dragstart",
    (e) => {
      const card = e.target.closest(".kanban-card");
      if (card) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", card.dataset.taskId);
        card.classList.add("dragging");
      }
    },
    true,
  );

  kanbanContainer.addEventListener(
    "dragend",
    (e) => {
      const card = e.target.closest(".kanban-card");
      if (card) {
        card.classList.remove("dragging");
      }
    },
    true,
  );

  kanbanContainer.addEventListener("click", (e) => {
    const card = e.target.closest(".kanban-card");
    if (!card) return;

    // クリックの対象がボタンやInput以外の場合のみ詳細を開く
    if (
      !e.target.closest(".kanban-card-checkbox") &&
      !e.target.closest(".kanban-progress-slider") &&
      !e.target.closest(".kanban-card-link")
    ) {
      const taskId = parseInt(card.dataset.taskId, 10);
      const task = findTaskById(taskId);
      if (task) {
        openTaskDetail(task);
      }
    }
  });
}

// タスクをカンバン列に移動
function moveTaskToKanbanColumn(taskId, columnId) {
  const task = findTaskById(taskId);
  if (!task) return;

  task.kanbanColumn = columnId;
  saveTasks();

  // 最適化：フルレンダーの代わりに部分更新
  updateKanbanTaskPosition(taskId, columnId);
}

// タスクの位置を効率的に更新（フルレンダーを避ける）
function updateKanbanTaskPosition(taskId, newColumnId) {
  const card = document.querySelector(`[data-task-id="${taskId}"]`);
  if (!card) {
    // カードが見つからない場合はフルレンダー
    renderKanban();
    return;
  }

  // 古い列を取得
  const oldColumn = card.closest(".kanban-column-content");

  // 古い列から削除
  card.remove();

  // 古い列が空になった場合、空メッセージを追加
  if (oldColumn && oldColumn.querySelectorAll(".kanban-card").length === 0) {
    if (!oldColumn.querySelector(".kanban-empty")) {
      oldColumn.innerHTML =
        '<div class="kanban-empty">タスクがありません</div>';
    }
  }

  // 新しい列に追加
  const newColumnContent = document.getElementById(
    `kanbanColumn${capitalizeFirst(newColumnId)}`,
  );
  if (newColumnContent) {
    // 空のメッセージを削除（あれば）
    const emptyMessage = newColumnContent.querySelector(".kanban-empty");
    if (emptyMessage) {
      emptyMessage.remove();
    }
    newColumnContent.appendChild(card);
  }

  // カウントを更新
  updateKanbanColumnCounts();
}

// カンバン列のカウントを更新
function updateKanbanColumnCounts() {
  const columns = ["unassigned", "today", "thisWeek", "nextWeek", "later"];
  columns.forEach((columnId) => {
    const columnContent = document.getElementById(
      `kanbanColumn${capitalizeFirst(columnId)}`,
    );
    const columnCount = document.getElementById(
      `kanbanCount${capitalizeFirst(columnId)}`,
    );
    if (columnContent && columnCount) {
      const count = columnContent.querySelectorAll(".kanban-card").length;
      columnCount.textContent = count;
    }
  });
}

// タスクIDからタスクを検索（サブタスクも含む）
function findTaskById(taskId) {
  for (const task of tasks) {
    if (task.id === taskId) return task;
    if (task.subtasks) {
      for (const subtask of task.subtasks) {
        if (subtask.id === taskId) return subtask;
      }
    }
  }
  return null;
}

// ダッシュボード検索の表示/非表示
function toggleDashboardSearch() {
  const searchBox = document.getElementById("dashboardSearchBox");
  const searchBtn = document.querySelector("#dashboardFilterBar .search-btn");
  if (searchBox) {
    searchBox.classList.toggle("visible");
    if (searchBtn)
      searchBtn.classList.toggle(
        "active",
        searchBox.classList.contains("visible"),
      );
    if (searchBox.classList.contains("visible")) {
      const searchInput = document.getElementById("dashboardSearchInput");
      if (searchInput) searchInput.focus();
    }
  }
}

// ダッシュボード検索
function handleDashboardSearch(query) {
  dashboardSearchQuery = query.toLowerCase().trim();
  updateDashboard();
}

// ダッシュボード検索クリア
function clearDashboardSearch() {
  dashboardSearchQuery = "";
  const searchInput = document.getElementById("dashboardSearchInput");
  if (searchInput) searchInput.value = "";
  updateDashboard();
}

// ダッシュボードのセクションフィルター
function filterDashboardBySection(sectionId) {
  dashboardSectionFilter = sectionId;
  renderDashboardFilterTabs();
  updateDashboard();
}

// ダッシュボードのフィルタータブをレンダリング
function renderDashboardFilterTabs() {
  const container = document.getElementById("dashboardFilterTabs");
  if (!container) return;

  const allTab = `<button class="filter-tab ${
    dashboardSectionFilter === "all" ? "active" : ""
  }" data-filter="all" onclick="filterDashboardBySection('all')">すべて</button>`;

  const sectionTabs = sections
    .map(
      (section) =>
        `<button class="filter-tab ${
          dashboardSectionFilter === section.id ? "active" : ""
        }" data-filter="${section.id}" onclick="filterDashboardBySection(${
          section.id
        })">${escapeHtml(section.name)}</button>`,
    )
    .join("");

  container.innerHTML = allTab + sectionTabs;

  // スクロールボタンの表示を更新
  updateDashboardFilterScrollButtons();
}

// ダッシュボードのフィルタータブスクロール
function scrollDashboardFilterTabs(direction) {
  const container = document.querySelector(
    "#dashboardFilterBar .filter-tabs-container",
  );
  const filterTabs = document.querySelector("#dashboardFilterBar .filter-tabs");
  if (!container || !filterTabs) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const scrollAmount = 100;
  const maxScroll = Math.max(0, tabsWidth - containerWidth);

  if (direction === "left") {
    dashboardFilterTabsScrollPosition = Math.max(
      0,
      dashboardFilterTabsScrollPosition - scrollAmount,
    );
  } else {
    dashboardFilterTabsScrollPosition = Math.min(
      maxScroll,
      dashboardFilterTabsScrollPosition + scrollAmount,
    );
  }

  filterTabs.style.transform = `translateX(-${dashboardFilterTabsScrollPosition}px)`;
  updateDashboardFilterScrollButtons();
}

// ダッシュボードのスクロールボタンの有効/無効を更新
function updateDashboardFilterScrollButtons() {
  const container = document.querySelector(
    "#dashboardFilterBar .filter-tabs-container",
  );
  const filterTabs = document.querySelector("#dashboardFilterBar .filter-tabs");
  const leftBtn = document.querySelector(
    "#dashboardFilterBar .filter-scroll-left",
  );
  const rightBtn = document.querySelector(
    "#dashboardFilterBar .filter-scroll-right",
  );

  if (!container || !filterTabs || !leftBtn || !rightBtn) return;

  const containerWidth = container.offsetWidth;
  const tabsWidth = filterTabs.scrollWidth;
  const maxScroll = Math.max(0, tabsWidth - containerWidth);

  // スクロールが必要かどうかを判定
  const needsScroll = tabsWidth > containerWidth;

  // スクロールが必要な場合のみボタンを表示
  if (needsScroll) {
    leftBtn.classList.add("visible");
    rightBtn.classList.add("visible");
  } else {
    leftBtn.classList.remove("visible");
    rightBtn.classList.remove("visible");
    // スクロールが不要になった場合は位置をリセット
    dashboardFilterTabsScrollPosition = 0;
    filterTabs.style.transform = "translateX(0)";
  }

  leftBtn.disabled = dashboardFilterTabsScrollPosition <= 0;
  rightBtn.disabled = dashboardFilterTabsScrollPosition >= maxScroll;
}

/* =============================================================================
   11. ダッシュボード (Dashboard)
   ============================================================================= */

/**
 * ダッシュボード用のタスクフィルタリング
 * @returns {Array} フィルタリングされたタスク配列
 */
function getFilteredTasksForDashboard() {
  let filteredTasks = [...tasks];

  // セクションフィルター
  if (dashboardSectionFilter !== "all") {
    filteredTasks = filteredTasks.filter(
      (t) => t.sectionId === dashboardSectionFilter,
    );
  }

  // 検索フィルター
  if (dashboardSearchQuery) {
    filteredTasks = filteredTasks.filter((t) =>
      t.name.toLowerCase().includes(dashboardSearchQuery),
    );
  }

  return filteredTasks;
}

function updateDashboard() {
  // フィルタータブを更新
  renderDashboardFilterTabs();

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // フィルタリングされたタスクを取得
  const filteredTasks = getFilteredTasksForDashboard();

  let notStartedCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let overdueCount = 0;

  // 着手中の詳細カウント
  let bochibochiCount = 0; // 1-33%
  let sokosokoCount = 0; // 34-66%
  let hoboboboCount = 0; // 67-99%

  // 子タスクを持たないタスクのみをカウント
  const countTask = (task) => {
    // 子タスクがある場合は再帰的に処理するが、親タスク自体はカウントしない
    if (hasSubtasks(task.id)) {
      const children = tasks.filter((t) => t.parentId === task.id);
      children.forEach(countTask);
      return;
    }

    // 子タスクを持たないタスクのみカウント
    const progress = getTaskProgress(task);

    if (progress === 100 || task.completed) {
      completedCount++;
    } else if (progress > 0) {
      inProgressCount++;

      // 着手中の詳細分類
      if (progress >= 67) {
        hoboboboCount++;
      } else if (progress >= 34) {
        sokosokoCount++;
      } else {
        bochibochiCount++;
      }

      // 着手中でも期限超過ならカウント
      if (task.dueDate) {
        const dueDate = parseDate(task.dueDate);
        if (dueDate && dueDate < today) {
          overdueCount++;
        }
      }
    } else {
      notStartedCount++;
      // 未着手でも期限超過ならカウント
      if (task.dueDate) {
        const dueDate = parseDate(task.dueDate);
        if (dueDate && dueDate < today) {
          overdueCount++;
        }
      }
    }
  };

  // ルートタスク（parentIdがないタスク）のみを対象にして再帰的にカウント
  filteredTasks.filter((t) => !t.parentId).forEach(countTask);

  // DOMを更新
  const notStartedEl = document.getElementById("notStartedCount");
  const inProgressEl = document.getElementById("inProgressCount");
  const completedEl = document.getElementById("completedCount");
  const overdueEl = document.getElementById("overdueCount");
  const bochibochiEl = document.getElementById("bochibochiCount");
  const sokosokoEl = document.getElementById("sokosokoCount");
  const hoboboboEl = document.getElementById("hoboboboCount");

  if (notStartedEl) notStartedEl.textContent = notStartedCount;
  if (inProgressEl) inProgressEl.textContent = inProgressCount;
  if (completedEl) completedEl.textContent = completedCount;
  if (overdueEl) overdueEl.textContent = overdueCount;
  if (bochibochiEl) bochibochiEl.textContent = bochibochiCount;
  if (sokosokoEl) sokosokoEl.textContent = sokosokoCount;
  if (hoboboboEl) hoboboboEl.textContent = hoboboboCount;

  // 完了タスクグラフを更新
  updateCompletedChart();

  // 未完了タスクグラフを更新
  updateIncompleteChart();
}

// 完了タスクの棒グラフを更新
function updateCompletedChart() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const oneWeekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const oneMonthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const threeMonthsAgo = new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000);

  let todayCount = 0;
  let weekCount = 0;
  let monthCount = 0;
  let threeMonthsCount = 0;
  let allCount = 0;

  // 子タスクを持たない完了タスクのみをカウント
  const countCompletedTask = (task) => {
    // 子タスクがある場合は再帰的に処理するが、親タスク自体はカウントしない
    if (hasSubtasks(task.id)) {
      const children = tasks.filter((t) => t.parentId === task.id);
      children.forEach(countCompletedTask);
      return;
    }

    // 子タスクを持たないタスクのみカウント
    const progress = getTaskProgress(task);
    const isCompleted = progress === 100 || task.completed;

    if (isCompleted) {
      allCount++;

      // completedAtがある場合は期間別にカウント
      if (task.completedAt) {
        const completedDate = new Date(task.completedAt);
        const completedDay = new Date(
          completedDate.getFullYear(),
          completedDate.getMonth(),
          completedDate.getDate(),
        );

        if (completedDay >= today) {
          todayCount++;
        }
        if (completedDay >= oneWeekAgo) {
          weekCount++;
        }
        if (completedDay >= oneMonthAgo) {
          monthCount++;
        }
        if (completedDay >= threeMonthsAgo) {
          threeMonthsCount++;
        }
      }
    }
  };

  const filteredTasks = getFilteredTasksForDashboard();
  // ルートタスク（parentIdがないタスク）のみを対象にして再帰的にカウント
  filteredTasks.filter((t) => !t.parentId).forEach(countCompletedTask);

  // 最大値を取得
  const maxValue = Math.max(
    todayCount,
    weekCount,
    monthCount,
    threeMonthsCount,
    allCount,
    1,
  );

  // Y軸の目盛りを計算
  const step = Math.ceil(maxValue / 4);
  const yAxisMax = step * 4; // Y軸の実際の最大値

  // バーの高さを計算して更新（Y軸の最大値に対するパーセンテージ）
  const updateBar = (id, value) => {
    const bar = document.getElementById(id);
    if (bar) {
      const heightPercent = (value / yAxisMax) * 100;
      bar.style.height = `${Math.max(heightPercent, 2)}%`;
      bar.setAttribute("data-value", value);
    }
  };

  updateBar("barToday", todayCount);
  updateBar("barWeek", weekCount);
  updateBar("barMonth", monthCount);
  updateBar("bar3Months", threeMonthsCount);
  updateBar("barAll", allCount);

  // カスタム期間のバーも更新
  updateCustomBar(yAxisMax, step);

  // Y軸の目盛りを更新
  const yAxis = document.getElementById("chartYAxis");
  if (yAxis) {
    yAxis.innerHTML = "";
    for (let i = 4; i >= 0; i--) {
      const label = document.createElement("span");
      label.className = "chart-y-label";
      label.textContent = step * i;
      yAxis.appendChild(label);
    }
  }
}

// カスタム期間のバーを更新
function updateCustomBar(yAxisMax, step) {
  const startDateInput = document.getElementById("customStartDate");
  const endDateInput = document.getElementById("customEndDate");

  if (!startDateInput || !endDateInput) return;

  const startDate = startDateInput.value
    ? new Date(startDateInput.value)
    : null;
  const endDate = endDateInput.value ? new Date(endDateInput.value) : null;

  let customCount = 0;

  if (startDate && endDate && startDate <= endDate) {
    // 開始日の00:00:00と終了日の23:59:59を設定
    const startDay = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );
    const endDay = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate(),
      23,
      59,
      59,
      999,
    );

    // カスタム期間の完了タスクをカウント（子タスクを持たないタスクのみ）
    const countCustomTask = (task) => {
      // 子タスクがある場合は再帰的に処理するが、親タスク自体はカウントしない
      if (hasSubtasks(task.id)) {
        const children = tasks.filter((t) => t.parentId === task.id);
        children.forEach(countCustomTask);
        return;
      }

      // 子タスクを持たないタスクのみカウント
      const progress = getTaskProgress(task);
      const isCompleted = progress === 100 || task.completed;

      if (isCompleted && task.completedAt) {
        const completedDate = new Date(task.completedAt);
        if (completedDate >= startDay && completedDate <= endDay) {
          customCount++;
        }
      }
    };

    // ルートタスク（parentIdがないタスク）のみを対象にして再帰的にカウント
    const filteredTasks = getFilteredTasksForDashboard();
    filteredTasks.filter((t) => !t.parentId).forEach(countCustomTask);
  }

  // バーの高さを更新
  const bar = document.getElementById("barCustom");
  if (bar) {
    // yAxisMaxが渡されていない場合は再計算
    if (!yAxisMax) {
      const bars = ["barToday", "barWeek", "barMonth", "bar3Months", "barAll"];
      let maxValue = customCount;
      bars.forEach((id) => {
        const b = document.getElementById(id);
        if (b) {
          maxValue = Math.max(
            maxValue,
            parseInt(b.getAttribute("data-value") || "0", 10),
          );
        }
      });
      step = Math.ceil(maxValue / 4) || 1;
      yAxisMax = step * 4;
    }

    const heightPercent = yAxisMax > 0 ? (customCount / yAxisMax) * 100 : 0;
    bar.style.height = `${Math.max(heightPercent, customCount > 0 ? 2 : 0)}%`;
    bar.setAttribute("data-value", customCount);
  }
}

// カスタム日付ピッカーを表示
function showCustomDatePicker(type, element) {
  // 既存のピッカーを削除
  const existingPicker = document.querySelector(".custom-calendar-picker");
  if (existingPicker) {
    existingPicker.remove();
  }

  // タイプに応じてinputとdisplayのIDを決定
  let inputId, displayId, updateCallback;
  if (type === "start") {
    inputId = "customStartDate";
    displayId = "customStartDateDisplay";
    updateCallback = updateCustomCompletedBar;
  } else if (type === "end") {
    inputId = "customEndDate";
    displayId = "customEndDateDisplay";
    updateCallback = updateCustomCompletedBar;
  } else if (type === "incompleteStart") {
    inputId = "incompleteStartDate";
    displayId = "incompleteStartDateDisplay";
    updateCallback = updateCustomIncompleteBar;
  } else if (type === "incompleteEnd") {
    inputId = "incompleteEndDate";
    displayId = "incompleteEndDateDisplay";
    updateCallback = updateCustomIncompleteBar;
  }

  const input = document.getElementById(inputId);
  const display = document.getElementById(displayId);

  const currentValue = input.value;
  const currentDate = currentValue ? new Date(currentValue) : new Date();
  let displayMonth = currentDate.getMonth();
  let displayYear = currentDate.getFullYear();
  let selectedDate = currentValue ? new Date(currentValue) : null;

  const picker = document.createElement("div");
  picker.className = "custom-calendar-picker calendar-picker";

  function renderCalendar() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const firstDay = new Date(displayYear, displayMonth, 1);
    const lastDay = new Date(displayYear, displayMonth + 1, 0);
    const startDay = firstDay.getDay();
    const daysInMonth = lastDay.getDate();
    const prevMonthLastDay = new Date(displayYear, displayMonth, 0).getDate();

    let calendarDays = "";

    // 前月の日
    for (let i = startDay - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      calendarDays += `<div class="calendar-day other-month">${day}</div>`;
    }

    // 当月の日
    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(displayYear, displayMonth, day);
      const dateStr = `${displayYear}-${String(displayMonth + 1).padStart(
        2,
        "0",
      )}-${String(day).padStart(2, "0")}`;
      const isToday = dateObj.getTime() === today.getTime();
      const isSelected =
        selectedDate && dateObj.getTime() === selectedDate.getTime();
      let classes = "calendar-day";
      if (isToday) classes += " today";
      if (isSelected) classes += " selected";
      calendarDays += `<div class="${classes}" data-date="${dateStr}">${day}</div>`;
    }

    // 次月の日
    const totalCells = startDay + daysInMonth;
    const remainingCells = totalCells > 35 ? 42 - totalCells : 35 - totalCells;
    for (let day = 1; day <= remainingCells; day++) {
      calendarDays += `<div class="calendar-day other-month">${day}</div>`;
    }

    const labelText = type === "start" ? "開始日を選択" : "終了日を選択";

    picker.innerHTML = `
      <div class="calendar-header-top">
        <span class="calendar-start-label">${labelText}</span>
        <div class="calendar-selected-date">
          ${
            selectedDate
              ? `<span class="selected-date-text">${formatDateDisplay(
                  selectedDate,
                )}</span><button class="clear-date-btn">×</button>`
              : ""
          }
        </div>
      </div>
      <div class="calendar-nav">
        <button class="calendar-nav-btn prev">＜</button>
        <span class="calendar-month-year">${displayYear}年 ${
          displayMonth + 1
        }月</span>
        <button class="calendar-nav-btn next">＞</button>
      </div>
      <div class="calendar-weekdays">
        <div>日</div><div>月</div><div>火</div><div>水</div><div>木</div><div>金</div><div>土</div>
      </div>
      <div class="calendar-days">
        ${calendarDays}
      </div>
      <div class="calendar-footer">
        <button class="calendar-clear-btn">クリア</button>
        <button class="calendar-today-btn">今日</button>
      </div>
    `;

    // イベントリスナーを設定
    picker.querySelector(".prev").addEventListener("click", (e) => {
      e.stopPropagation();
      displayMonth--;
      if (displayMonth < 0) {
        displayMonth = 11;
        displayYear--;
      }
      renderCalendar();
    });

    picker.querySelector(".next").addEventListener("click", (e) => {
      e.stopPropagation();
      displayMonth++;
      if (displayMonth > 11) {
        displayMonth = 0;
        displayYear++;
      }
      renderCalendar();
    });

    picker
      .querySelector(".calendar-today-btn")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        const today = new Date();
        const dateStr = `${today.getFullYear()}-${String(
          today.getMonth() + 1,
        ).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        input.value = dateStr;
        display.textContent = formatDateDisplay(today);
        picker.remove();
        updateCallback();
      });

    picker
      .querySelector(".calendar-clear-btn")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        input.value = "";
        display.textContent = "-";
        picker.remove();
        updateCallback();
      });

    const clearBtn = picker.querySelector(".clear-date-btn");
    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        input.value = "";
        display.textContent = "-";
        picker.remove();
        updateCallback();
      });
    }

    picker
      .querySelectorAll(".calendar-day:not(.other-month)")
      .forEach((dayEl) => {
        dayEl.addEventListener("click", (e) => {
          e.stopPropagation();
          const dateStr = dayEl.dataset.date;
          if (dateStr) {
            input.value = dateStr;
            const date = new Date(dateStr);
            display.textContent = formatDateDisplay(date);
            picker.remove();
            updateCallback();
          }
        });
      });
  }

  function formatDateDisplay(date) {
    return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(
      2,
      "0",
    )}/${String(date.getDate()).padStart(2, "0")}`;
  }

  renderCalendar();

  // 位置を設定
  const rect = element.getBoundingClientRect();
  picker.style.position = "fixed";
  picker.style.top = `${rect.bottom + 4}px`;
  picker.style.zIndex = "10000";

  document.body.appendChild(picker);

  // カレンダーの幅を取得して右側にはみ出さないように調整
  const pickerWidth = picker.offsetWidth || 280;
  const windowWidth = window.innerWidth;
  let left = rect.left;

  // 右端に収まらない場合は左にずらす
  if (left + pickerWidth > windowWidth - 10) {
    left = windowWidth - pickerWidth - 10;
  }
  picker.style.left = `${Math.max(10, left)}px`;

  // 外側クリックで閉じる
  const closeHandler = (e) => {
    if (!picker.contains(e.target) && !element.contains(e.target)) {
      picker.remove();
      document.removeEventListener("click", closeHandler);
    }
  };
  setTimeout(() => document.addEventListener("click", closeHandler), 0);
}

// カスタム期間の棒グラフを更新（日付選択時に呼ばれる）
function updateCustomCompletedBar() {
  updateCustomBar();
}

// 未完了タスクの棒グラフを更新
function updateIncompleteChart() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const threeDaysLater = new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000);
  const oneWeekLater = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
  const oneMonthLater = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  let allCount = 0;
  let overdueCount = 0;
  let todayCount = 0;
  let threeDaysCount = 0;
  let weekCount = 0;
  let monthCount = 0;

  // 未完了タスクをカウント（累積）- 子タスクを持たないタスクのみ
  const countIncompleteTask = (task) => {
    // 子タスクがある場合は再帰的に処理するが、親タスク自体はカウントしない
    if (hasSubtasks(task.id)) {
      const children = tasks.filter((t) => t.parentId === task.id);
      children.forEach(countIncompleteTask);
      return;
    }

    // 子タスクを持たないタスクのみカウント
    const progress = getTaskProgress(task);
    const isCompleted = progress === 100 || task.completed;

    if (!isCompleted) {
      allCount++;

      if (task.dueDate) {
        const dueDate = parseDate(task.dueDate);
        if (dueDate) {
          const dueDateOnly = new Date(
            dueDate.getFullYear(),
            dueDate.getMonth(),
            dueDate.getDate(),
          );

          if (dueDateOnly < today) {
            // 期限超過
            overdueCount++;
          }
          if (dueDateOnly.getTime() === today.getTime()) {
            // 今日が期限
            todayCount++;
          }
          if (dueDateOnly >= today && dueDateOnly < threeDaysLater) {
            // 3日間以内（累積：今日〜3日後）
            threeDaysCount++;
          }
          if (dueDateOnly >= today && dueDateOnly < oneWeekLater) {
            // 1週間以内（累積）
            weekCount++;
          }
          if (dueDateOnly >= today && dueDateOnly < oneMonthLater) {
            // 1ヶ月以内（累積）
            monthCount++;
          }
        }
      }
    }
  };

  const filteredTasks = getFilteredTasksForDashboard();
  // ルートタスク（parentIdがないタスク）のみを対象にして再帰的にカウント
  filteredTasks.filter((t) => !t.parentId).forEach(countIncompleteTask);

  // 最大値を取得
  const maxValue = Math.max(
    allCount,
    overdueCount,
    todayCount,
    threeDaysCount,
    weekCount,
    monthCount,
    1,
  );

  // Y軸の目盛りを計算
  const step = Math.ceil(maxValue / 4);
  const yAxisMax = step * 4;

  // バーの高さを計算して更新
  const updateBar = (id, value) => {
    const bar = document.getElementById(id);
    if (bar) {
      const heightPercent = (value / yAxisMax) * 100;
      bar.style.height = `${Math.max(heightPercent, 2)}%`;
      bar.setAttribute("data-value", value);
    }
  };

  updateBar("incompleteBarOverdue", overdueCount);
  updateBar("incompleteBarToday", todayCount);
  updateBar("incompleteBar3Days", threeDaysCount);
  updateBar("incompleteBarWeek", weekCount);
  updateBar("incompleteBarMonth", monthCount);
  updateBar("incompleteBarAll", allCount);

  // カスタム期間のバーも更新
  updateCustomIncompleteBar(yAxisMax, step);

  // Y軸の目盛りを更新
  const yAxis = document.getElementById("incompleteChartYAxis");
  if (yAxis) {
    yAxis.innerHTML = "";
    for (let i = 4; i >= 0; i--) {
      const label = document.createElement("span");
      label.className = "chart-y-label";
      label.textContent = step * i;
      yAxis.appendChild(label);
    }
  }
}

// カスタム期間の未完了タスクバーを更新
function updateCustomIncompleteBar(yAxisMax, step) {
  const startDateInput = document.getElementById("incompleteStartDate");
  const endDateInput = document.getElementById("incompleteEndDate");

  if (!startDateInput || !endDateInput) return;

  const startDate = startDateInput.value
    ? new Date(startDateInput.value)
    : null;
  const endDate = endDateInput.value ? new Date(endDateInput.value) : null;

  let customCount = 0;

  if (startDate && endDate && startDate <= endDate) {
    const startDay = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );
    const endDay = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate(),
      23,
      59,
      59,
      999,
    );

    // カスタム期間の未完了タスクをカウント（期限がカスタム期間内のもの）- 子タスクを持たないタスクのみ
    const countCustomIncompleteTask = (task) => {
      // 子タスクがある場合は再帰的に処理するが、親タスク自体はカウントしない
      if (hasSubtasks(task.id)) {
        const children = tasks.filter((t) => t.parentId === task.id);
        children.forEach(countCustomIncompleteTask);
        return;
      }

      // 子タスクを持たないタスクのみカウント
      const progress = getTaskProgress(task);
      const isCompleted = progress === 100 || task.completed;

      if (!isCompleted && task.dueDate) {
        const dueDate = parseDate(task.dueDate);
        if (dueDate && dueDate >= startDay && dueDate <= endDay) {
          customCount++;
        }
      }
    };

    // ルートタスク（parentIdがないタスク）のみを対象にして再帰的にカウント
    const filteredTasks = getFilteredTasksForDashboard();
    filteredTasks.filter((t) => !t.parentId).forEach(countCustomIncompleteTask);
  }

  // バーの高さを更新
  const bar = document.getElementById("incompleteBarCustom");
  if (bar) {
    if (!yAxisMax) {
      const bars = [
        "incompleteBarOverdue",
        "incompleteBarToday",
        "incompleteBar3Days",
        "incompleteBarWeek",
        "incompleteBarMonth",
        "incompleteBarAll",
      ];
      let maxValue = customCount;
      bars.forEach((id) => {
        const b = document.getElementById(id);
        if (b) {
          maxValue = Math.max(
            maxValue,
            parseInt(b.getAttribute("data-value") || "0", 10),
          );
        }
      });
      step = Math.ceil(maxValue / 4) || 1;
      yAxisMax = step * 4;
    }

    const heightPercent = yAxisMax > 0 ? (customCount / yAxisMax) * 100 : 0;
    bar.style.height = `${Math.max(heightPercent, customCount > 0 ? 2 : 0)}%`;
    bar.setAttribute("data-value", customCount);
  }
}

// 日付文字列をDateオブジェクトに変換
function parseDate(dateStr) {
  if (!dateStr) return null;
  // YYYY/MM/DD 形式
  const parts = dateStr.split("/");
  if (parts.length === 3) {
    return new Date(
      parseInt(parts[0]),
      parseInt(parts[1]) - 1,
      parseInt(parts[2]),
    );
  }
  return null;
}

// 完了タスク一覧を表示
function showCompletedTaskList(period) {
  // 棒グラフのハイライトを更新
  const barIds = {
    today: "barToday",
    week: "barWeek",
    month: "barMonth",
    "3months": "bar3Months",
    all: "barAll",
    custom: "barCustom",
  };

  // すべてのバーからハイライトを削除
  document.querySelectorAll(".chart-bar-wrapper").forEach((wrapper) => {
    wrapper.classList.remove("active");
  });

  // 選択されたバーにハイライトを追加
  const selectedBarId = barIds[period];
  if (selectedBarId) {
    const selectedBar = document.getElementById(selectedBarId);
    if (selectedBar && selectedBar.parentElement) {
      selectedBar.parentElement.classList.add("active");
    }
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const oneWeekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const oneMonthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const threeMonthsAgo = new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000);

  // カスタム期間用の日付を取得
  let customStartDay = null;
  let customEndDay = null;
  if (period === "custom") {
    const startDateInput = document.getElementById("customStartDate");
    const endDateInput = document.getElementById("customEndDate");
    if (startDateInput && startDateInput.value) {
      const sd = new Date(startDateInput.value);
      customStartDay = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate());
    }
    if (endDateInput && endDateInput.value) {
      const ed = new Date(endDateInput.value);
      customEndDay = new Date(
        ed.getFullYear(),
        ed.getMonth(),
        ed.getDate(),
        23,
        59,
        59,
        999,
      );
    }
  }

  // タイトルを設定
  const titleEl = document.getElementById("completedTaskListTitle");
  if (titleEl) {
    titleEl.textContent = "チャートデータ";
  }

  // 該当期間の完了タスクを収集
  const completedTasks = [];

  const collectCompletedTasks = (task, parentName = null) => {
    const progress = getTaskProgress(task);
    const isCompleted = progress === 100 || task.completed;

    if (isCompleted) {
      let includeTask = false;

      if (period === "all") {
        includeTask = true;
      } else if (period === "custom") {
        // カスタム期間
        if (customStartDay && customEndDay && task.completedAt) {
          const completedDate = new Date(task.completedAt);
          includeTask =
            completedDate >= customStartDay && completedDate <= customEndDay;
        }
      } else if (task.completedAt) {
        const completedDate = new Date(task.completedAt);
        const completedDay = new Date(
          completedDate.getFullYear(),
          completedDate.getMonth(),
          completedDate.getDate(),
        );

        switch (period) {
          case "today":
            includeTask = completedDay >= today;
            break;
          case "week":
            includeTask = completedDay >= oneWeekAgo;
            break;
          case "month":
            includeTask = completedDay >= oneMonthAgo;
            break;
          case "3months":
            includeTask = completedDay >= threeMonthsAgo;
            break;
        }
      }

      if (includeTask) {
        completedTasks.push({
          id: task.id,
          title: task.title,
          completedAt: task.completedAt,
          parentName: parentName,
          sectionId: task.sectionId,
        });
      }
    }

    // 子タスクも収集
    if (task.children && task.children.length > 0) {
      task.children.forEach((child) =>
        collectCompletedTasks(child, task.title),
      );
    }
  };

  tasks.forEach((task) => collectCompletedTasks(task));

  // セクション順序でグループ化（リストタブと同じ順序）
  const tasksBySection = new Map();
  sections.forEach((section) => {
    tasksBySection.set(section.id, []);
  });

  // 各タスクをセクションに振り分け
  completedTasks.forEach((task) => {
    if (tasksBySection.has(task.sectionId)) {
      tasksBySection.get(task.sectionId).push(task);
    }
  });

  // 各セクション内でソート（ダッシュボードソート状態に基づく）
  tasksBySection.forEach((sectionTasks) => {
    sortDashboardTasks(sectionTasks);
  });

  // 現在の期間を保存
  currentDashboardPeriod = period;
  currentDashboardType = "completed";

  // ダッシュボード内のタイトルを更新
  const dashboardTitleEl = document.getElementById("dashboardTaskListTitle");
  if (dashboardTitleEl) {
    dashboardTitleEl.textContent = "チャートデータ";
  }

  // グリッド形式でタスクを生成（リストタブと同じUI）
  const dashboardListEl = document.getElementById("dashboardTaskListContent");
  if (dashboardListEl) {
    if (completedTasks.length === 0) {
      dashboardListEl.innerHTML =
        '<div class="dashboard-task-empty">該当する完了タスクはありません</div>';
    } else {
      // セクション別にグリッド形式で表示
      dashboardListEl.innerHTML =
        renderDashboardTaskGridBySection(tasksBySection);
    }
  }

  // ダッシュボード内のリストセクションを表示
  const dashboardListSection = document.getElementById(
    "dashboardTaskListSection",
  );
  if (dashboardListSection) {
    dashboardListSection.style.display = "block";
    // スクロールしてリストを表示
    dashboardListSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

// 未完了タスク一覧を表示
function showIncompleteTaskList(period) {
  // 棒グラフのハイライトを更新（完了タスク側をクリア、未完了タスク側を更新）
  document.querySelectorAll(".chart-bar-wrapper").forEach((wrapper) => {
    wrapper.classList.remove("active");
  });

  const barIds = {
    overdue: "incompleteBarOverdue",
    today: "incompleteBarToday",
    "3days": "incompleteBar3Days",
    week: "incompleteBarWeek",
    month: "incompleteBarMonth",
    all: "incompleteBarAll",
    custom: "incompleteBarCustom",
  };

  const selectedBarId = barIds[period];
  if (selectedBarId) {
    const selectedBar = document.getElementById(selectedBarId);
    if (selectedBar && selectedBar.parentElement) {
      selectedBar.parentElement.classList.add("active");
    }
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const threeDaysLater = new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000);
  const oneWeekLater = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
  const oneMonthLater = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  // カスタム期間用の日付を取得
  let customStartDay = null;
  let customEndDay = null;
  if (period === "custom") {
    const startDateInput = document.getElementById("incompleteStartDate");
    const endDateInput = document.getElementById("incompleteEndDate");
    if (startDateInput && startDateInput.value) {
      const sd = new Date(startDateInput.value);
      customStartDay = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate());
    }
    if (endDateInput && endDateInput.value) {
      const ed = new Date(endDateInput.value);
      customEndDay = new Date(
        ed.getFullYear(),
        ed.getMonth(),
        ed.getDate(),
        23,
        59,
        59,
        999,
      );
    }
  }

  // タイトルを設定
  const titleEl = document.getElementById("completedTaskListTitle");
  if (titleEl) {
    titleEl.textContent = "チャートデータ";
  }

  // 該当期間の未完了タスクを収集
  const incompleteTasks = [];

  const collectIncompleteTasks = (task, parentName = null) => {
    const progress = getTaskProgress(task);
    const isCompleted = progress === 100 || task.completed;

    if (!isCompleted) {
      let includeTask = false;

      if (period === "all") {
        includeTask = true;
      } else if (period === "custom") {
        // カスタム期間
        if (customStartDay && customEndDay && task.dueDate) {
          const dueDate = parseDate(task.dueDate);
          if (dueDate) {
            includeTask = dueDate >= customStartDay && dueDate <= customEndDay;
          }
        }
      } else if (task.dueDate) {
        const dueDate = parseDate(task.dueDate);
        if (dueDate) {
          const dueDateOnly = new Date(
            dueDate.getFullYear(),
            dueDate.getMonth(),
            dueDate.getDate(),
          );

          switch (period) {
            case "overdue":
              includeTask = dueDateOnly < today;
              break;
            case "today":
              includeTask = dueDateOnly.getTime() === today.getTime();
              break;
            case "3days":
              // 3日間以内（累積：今日〜3日後）
              includeTask =
                dueDateOnly >= today && dueDateOnly < threeDaysLater;
              break;
            case "week":
              // 1週間以内（累積）
              includeTask = dueDateOnly >= today && dueDateOnly < oneWeekLater;
              break;
            case "month":
              // 1ヶ月以内（累積）
              includeTask = dueDateOnly >= today && dueDateOnly < oneMonthLater;
              break;
          }
        }
      }

      if (includeTask) {
        incompleteTasks.push({
          id: task.id,
          title: task.title,
          dueDate: task.dueDate,
          parentName: parentName,
          sectionId: task.sectionId,
        });
      }
    }

    // 子タスクも収集
    if (task.children && task.children.length > 0) {
      task.children.forEach((child) =>
        collectIncompleteTasks(child, task.title),
      );
    }
  };

  tasks.forEach((task) => collectIncompleteTasks(task));

  // セクション順序でグループ化
  const tasksBySection = new Map();
  sections.forEach((section) => {
    tasksBySection.set(section.id, []);
  });

  incompleteTasks.forEach((task) => {
    if (tasksBySection.has(task.sectionId)) {
      tasksBySection.get(task.sectionId).push(task);
    }
  });

  // 各セクション内でソート
  tasksBySection.forEach((sectionTasks) => {
    sortDashboardIncompleteTasks(sectionTasks);
  });

  // 現在の期間を保存
  currentDashboardPeriod = period;
  currentDashboardType = "incomplete";

  // ダッシュボード内のタイトルを更新
  const dashboardTitleEl = document.getElementById("dashboardTaskListTitle");
  if (dashboardTitleEl) {
    dashboardTitleEl.textContent = "チャートデータ";
  }

  // グリッド形式でタスクを生成
  const dashboardListEl = document.getElementById("dashboardTaskListContent");
  if (dashboardListEl) {
    if (incompleteTasks.length === 0) {
      dashboardListEl.innerHTML =
        '<div class="dashboard-task-empty">該当する未完了タスクはありません</div>';
    } else {
      dashboardListEl.innerHTML =
        renderDashboardIncompleteTaskGridBySection(tasksBySection);
    }
  }

  // ダッシュボード内のリストセクションを表示
  const dashboardListSection = document.getElementById(
    "dashboardTaskListSection",
  );
  if (dashboardListSection) {
    dashboardListSection.style.display = "block";
    dashboardListSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

// ダッシュボード用タスクグリッドをレンダリング
function renderDashboardTaskGrid(taskList) {
  // 階層構造で並べ替え
  const buildHierarchicalList = (taskInfoList) => {
    const taskIdSet = new Set(taskInfoList.map((t) => t.id));
    const taskInfoMap = new Map();
    taskInfoList.forEach((t) => taskInfoMap.set(t.id, t));
    const result = [];
    const visited = new Set();

    const addWithChildren = (taskId) => {
      if (visited.has(taskId)) return;
      visited.add(taskId);
      if (taskInfoMap.has(taskId)) {
        result.push(taskInfoMap.get(taskId));
      }
      taskInfoList.forEach((t) => {
        const task = tasks.find((tt) => tt.id === t.id);
        if (task && task.parentId === taskId) {
          addWithChildren(t.id);
        }
      });
    };

    taskInfoList.forEach((t) => {
      const task = tasks.find((tt) => tt.id === t.id);
      if (!task) return;
      const isRoot = !task.parentId || !taskIdSet.has(task.parentId);
      if (isRoot) addWithChildren(t.id);
    });

    taskInfoList.forEach((t) => {
      if (!visited.has(t.id)) result.push(t);
    });

    return result;
  };

  const hierarchicalTasks = dashboardSortState.column
    ? taskList
    : buildHierarchicalList(taskList);

  // ヘッダー行
  let html = `
    <div class="task-grid dashboard-grid">
      <div class="task-header">
        <div class="task-header-cell name-cell">タスク名</div>
        <div class="task-header-cell memo-cell">メモ</div>
        <div class="task-header-cell duedate-cell">期限</div>
        <div class="task-header-cell priority-cell">優先度</div>
        <div class="task-header-cell status-cell">ステータス</div>
        <div class="task-header-cell completed-cell">完了日</div>
        <div class="task-header-cell link-cell">リンク</div>
        <div class="task-header-cell tag-cell">タグ</div>
      </div>
  `;

  // タスク行を生成
  hierarchicalTasks.forEach((taskInfo) => {
    const task = tasks.find((t) => t.id === taskInfo.id);
    if (!task) return;

    const completedDate = taskInfo.completedAt
      ? formatDateTime(new Date(taskInfo.completedAt))
      : "-";

    const priority = PRIORITIES[task.priority];
    const taskDepth = getTaskDepth(task);

    // リンクの表示
    const linkHtml = task.link
      ? `<a href="${escapeHtml(
          task.link,
        )}" target="_blank" class="link-icon" title="${escapeHtml(
          task.link,
        )}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></a>`
      : "-";

    // メモの表示（ダッシュボードでは読み取り専用で表示）
    const memoHtml = task.memo
      ? `<button class="memo-btn has-memo" onclick="event.stopPropagation(); openMemoModal(${
          task.id
        }, true)" title="${escapeHtml(task.memo)}">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
            <line x1="10" y1="9" x2="8" y2="9"/>
          </svg>
        </button>`
      : "-";

    // タグの表示
    const taskTag = task.tagId ? tags.find((t) => t.id === task.tagId) : null;
    const tagHtml = taskTag
      ? `<span class="dashboard-tag" style="color: ${
          taskTag.color
        }" title="${escapeHtml(taskTag.name)}">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>
            <circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>
          </svg>
        </span>`
      : "-";

    html += `
      <div class="task-row completed-task-row" data-task-id="${task.id}">
        <div class="task-cell name-cell" style="padding-left: ${taskDepth * 18}px;">
          ${taskDepth > 0 ? '<span class="dashboard-subtask-indicator">└</span>' : ""}
          <span class="task-name">${escapeHtml(
            task.title || task.name || "",
          )}</span>
        </div>
        <div class="task-cell memo-cell">${memoHtml}</div>
        <div class="task-cell duedate-cell">${task.dueDate || "-"}</div>
        <div class="task-cell priority-cell">
          ${
            task.priority && priority
              ? `<span class="priority-dot ${priority.dot}"></span><span>${priority.label}</span>`
              : `<span>-</span>`
          }
        </div>
        <div class="task-cell status-cell">
          ${(() => {
            const sk = task.status || "open";
            const so = STATUSES[sk];
            return so
              ? `<span class="status-badge ${so.class}">${so.label}</span>`
              : `<span class="status-badge status-open">未対応</span>`;
          })()}
        </div>
        <div class="task-cell completed-cell">${completedDate}</div>
        <div class="task-cell link-cell">${linkHtml}</div>
        <div class="task-cell tag-cell">${tagHtml}</div>
      </div>
    `;
  });

  html += "</div>";
  return html;
}

// セクション別にダッシュボード用タスクグリッドをレンダリング
function renderDashboardTaskGridBySection(tasksBySection) {
  let html = "";

  // ソートアイコンを取得
  const getDashboardSortIcon = (column) => {
    if (dashboardSortState.column === column) {
      return dashboardSortState.direction === "asc" ? "▲" : "▼";
    }
    return "";
  };

  // ソート可能なヘッダーを生成
  const getDashboardSortableHeader = (column, label, cellClass) => {
    const isActive = dashboardSortState.column === column;
    const icon = getDashboardSortIcon(column);
    return `<div class="task-header-cell ${cellClass} sortable-header${
      isActive ? " active" : ""
    }" 
      onclick="handleDashboardSort('${column}')">
      ${label}${icon ? ` <span class="sort-icon active">${icon}</span>` : ""}
    </div>`;
  };

  // 階層構造で並べ替え
  const buildHierarchicalList = (sectionTasks) => {
    const taskIdSet = new Set(sectionTasks.map((t) => t.id));
    const taskInfoMap = new Map();
    sectionTasks.forEach((t) => taskInfoMap.set(t.id, t));
    const result = [];
    const visited = new Set();

    const addWithChildren = (taskId) => {
      if (visited.has(taskId)) return;
      visited.add(taskId);
      if (taskInfoMap.has(taskId)) {
        result.push(taskInfoMap.get(taskId));
      }
      sectionTasks.forEach((t) => {
        const task = tasks.find((tt) => tt.id === t.id);
        if (task && task.parentId === taskId) {
          addWithChildren(t.id);
        }
      });
    };

    sectionTasks.forEach((t) => {
      const task = tasks.find((tt) => tt.id === t.id);
      if (!task) return;
      const isRoot = !task.parentId || !taskIdSet.has(task.parentId);
      if (isRoot) addWithChildren(t.id);
    });

    sectionTasks.forEach((t) => {
      if (!visited.has(t.id)) result.push(t);
    });

    return result;
  };

  // sections配列の順序でセクションを表示
  sections.forEach((section) => {
    const sectionTasks = tasksBySection.get(section.id);
    if (!sectionTasks || sectionTasks.length === 0) return;

    html += `
      <div class="dashboard-section" data-section-id="${section.id}">
        <div class="dashboard-section-header">
          <span class="dashboard-section-name">${
            escapeHtml(section.name) || "無題のセクション"
          }</span>
          <span class="dashboard-section-count">${sectionTasks.length}</span>
        </div>
        <div class="dashboard-section-content">
    `;

    // ヘッダー行（ソート可能）
    html += `
      <div class="task-grid dashboard-grid">
        <div class="task-header">
          ${getDashboardSortableHeader("name", "タスク名", "name-cell")}
          <div class="task-header-cell memo-cell">メモ</div>
          ${getDashboardSortableHeader("dueDate", "期限", "duedate-cell")}
          ${getDashboardSortableHeader("priority", "優先度", "priority-cell")}
          <div class="task-header-cell status-cell">ステータス</div>
          ${getDashboardSortableHeader(
            "completedAt",
            "完了日",
            "completed-cell",
          )}
          <div class="task-header-cell link-cell">リンク</div>
          <div class="task-header-cell tag-cell">タグ</div>
        </div>
    `;

    // 階層順にタスクを並べ替え
    const hierarchicalTasks = dashboardSortState.column
      ? sectionTasks
      : buildHierarchicalList(sectionTasks);

    // タスク行を生成
    hierarchicalTasks.forEach((taskInfo) => {
      const task = tasks.find((t) => t.id === taskInfo.id);
      if (!task) return;

      const completedDate = taskInfo.completedAt
        ? formatDateTime(new Date(taskInfo.completedAt))
        : "-";

      const priority = PRIORITIES[task.priority];
      const taskDepth = getTaskDepth(task);

      // リンクの表示
      const linkHtml = task.link
        ? `<a href="${escapeHtml(
            task.link,
          )}" target="_blank" class="link-icon" title="${escapeHtml(
            task.link,
          )}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></a>`
        : "-";

      // メモの表示（ダッシュボードでは読み取り専用で表示）
      const memoHtml = task.memo
        ? `<button class="memo-btn has-memo" onclick="event.stopPropagation(); openMemoModal(${
            task.id
          }, true)" title="${escapeHtml(task.memo)}">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
              <line x1="10" y1="9" x2="8" y2="9"/>
            </svg>
          </button>`
        : "-";

      // タグの表示
      const taskTag = task.tagId ? tags.find((t) => t.id === task.tagId) : null;
      const tagHtml = taskTag
        ? `<span class="dashboard-tag" style="color: ${
            taskTag.color
          }" title="${escapeHtml(taskTag.name)}">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>
              <circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>
            </svg>
          </span>`
        : "-";

      html += `
        <div class="task-row completed-task-row" data-task-id="${task.id}">
          <div class="task-cell name-cell" style="padding-left: ${taskDepth * 18}px;">
            ${taskDepth > 0 ? '<span class="dashboard-subtask-indicator">└</span>' : ""}
            <span class="task-name">${escapeHtml(
              task.title || task.name || "",
            )}</span>
          </div>
          <div class="task-cell memo-cell">${memoHtml}</div>
          <div class="task-cell duedate-cell">${task.dueDate || "-"}</div>
          <div class="task-cell priority-cell">
            ${
              task.priority && priority
                ? `<span class="priority-dot ${priority.dot}"></span><span>${priority.label}</span>`
                : `<span>-</span>`
            }
          </div>
          <div class="task-cell status-cell">
            ${(() => {
              const sk = task.status || "open";
              const so = STATUSES[sk];
              return so
                ? `<span class="status-badge ${so.class}">${so.label}</span>`
                : `<span class="status-badge status-open">未対応</span>`;
            })()}
          </div>
          <div class="task-cell completed-cell">${completedDate}</div>
          <div class="task-cell link-cell">${linkHtml}</div>
          <div class="task-cell tag-cell">${tagHtml}</div>
        </div>
      `;
    });

    html += "</div></div></div>";
  });

  return html;
}

// ダッシュボード内タスク一覧を閉じる
function closeDashboardTaskList() {
  const section = document.getElementById("dashboardTaskListSection");
  if (section) {
    section.style.display = "none";
  }
  // ソート状態をリセット
  dashboardSortState.column = null;
  dashboardSortState.direction = "asc";
  currentDashboardPeriod = null;
  currentDashboardType = null;

  // 棒グラフのハイライトを解除
  document.querySelectorAll(".chart-bar-wrapper").forEach((wrapper) => {
    wrapper.classList.remove("active");
  });
}

// ダッシュボード用ソート処理
function handleDashboardSort(column) {
  if (dashboardSortState.column === column) {
    // 同じ列をクリックした場合
    if (dashboardSortState.direction === "asc") {
      // 昇順 → 降順
      dashboardSortState.direction = "desc";
    } else {
      // 降順 → 解除
      dashboardSortState.column = null;
      dashboardSortState.direction = "asc";
    }
  } else {
    // 別の列をクリックした場合
    dashboardSortState.column = column;
    dashboardSortState.direction = "asc";
  }
  // 現在の期間でリストを再表示
  if (currentDashboardPeriod) {
    if (currentDashboardType === "incomplete") {
      showIncompleteTaskList(currentDashboardPeriod);
    } else {
      showCompletedTaskList(currentDashboardPeriod);
    }
  }
}

// ダッシュボード用タスクソート関数
function sortDashboardTasks(taskList) {
  const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };

  if (!dashboardSortState.column) {
    // デフォルト: 完了日時の新しい順
    taskList.sort((a, b) => {
      if (!a.completedAt && !b.completedAt) return 0;
      if (!a.completedAt) return 1;
      if (!b.completedAt) return -1;
      return new Date(b.completedAt) - new Date(a.completedAt);
    });
    return;
  }

  const dir = dashboardSortState.direction === "asc" ? 1 : -1;

  taskList.sort((a, b) => {
    const taskA = tasks.find((t) => t.id === a.id);
    const taskB = tasks.find((t) => t.id === b.id);

    switch (dashboardSortState.column) {
      case "name":
        const nameA = (taskA?.title || taskA?.name || "").toLowerCase();
        const nameB = (taskB?.title || taskB?.name || "").toLowerCase();
        return nameA.localeCompare(nameB, "ja") * dir;

      case "dueDate":
        const dateA = taskA?.dueDate ? new Date(taskA.dueDate) : null;
        const dateB = taskB?.dueDate ? new Date(taskB.dueDate) : null;
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1 * dir;
        if (!dateB) return -1 * dir;
        return (dateA - dateB) * dir;

      case "priority":
        const prioA = priorityOrder[taskA?.priority] ?? 4;
        const prioB = priorityOrder[taskB?.priority] ?? 4;
        return (prioA - prioB) * dir;

      case "completedAt":
        const compA = a.completedAt ? new Date(a.completedAt) : null;
        const compB = b.completedAt ? new Date(b.completedAt) : null;
        if (!compA && !compB) return 0;
        if (!compA) return 1 * dir;
        if (!compB) return -1 * dir;
        return (compA - compB) * dir;

      default:
        return 0;
    }
  });
}

// ダッシュボード用未完了タスクソート関数
function sortDashboardIncompleteTasks(taskList) {
  const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };

  if (!dashboardSortState.column) {
    // デフォルト: 期限の近い順
    taskList.sort((a, b) => {
      const taskA = tasks.find((t) => t.id === a.id);
      const taskB = tasks.find((t) => t.id === b.id);
      const dateA = taskA?.dueDate ? parseDate(taskA.dueDate) : null;
      const dateB = taskB?.dueDate ? parseDate(taskB.dueDate) : null;
      if (!dateA && !dateB) return 0;
      if (!dateA) return 1;
      if (!dateB) return -1;
      return dateA - dateB;
    });
    return;
  }

  const dir = dashboardSortState.direction === "asc" ? 1 : -1;

  taskList.sort((a, b) => {
    const taskA = tasks.find((t) => t.id === a.id);
    const taskB = tasks.find((t) => t.id === b.id);

    switch (dashboardSortState.column) {
      case "name":
        const nameA = (taskA?.title || taskA?.name || "").toLowerCase();
        const nameB = (taskB?.title || taskB?.name || "").toLowerCase();
        return nameA.localeCompare(nameB, "ja") * dir;

      case "dueDate":
        const dateA = taskA?.dueDate ? parseDate(taskA.dueDate) : null;
        const dateB = taskB?.dueDate ? parseDate(taskB.dueDate) : null;
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1 * dir;
        if (!dateB) return -1 * dir;
        return (dateA - dateB) * dir;

      case "priority":
        const prioA = priorityOrder[taskA?.priority] ?? 4;
        const prioB = priorityOrder[taskB?.priority] ?? 4;
        return (prioA - prioB) * dir;

      case "progress":
        const progA = taskA ? getTaskProgress(taskA) : 0;
        const progB = taskB ? getTaskProgress(taskB) : 0;
        return (progA - progB) * dir;

      default:
        return 0;
    }
  });
}

// 未完了タスク用グリッドをセクション別にレンダリング
function renderDashboardIncompleteTaskGridBySection(tasksBySection) {
  let html = "";

  // ソートアイコンを取得
  const getDashboardSortIcon = (column) => {
    if (dashboardSortState.column === column) {
      return dashboardSortState.direction === "asc" ? "▲" : "▼";
    }
    return "";
  };

  // ソート可能なヘッダーを生成
  const getDashboardSortableHeader = (column, label, cellClass) => {
    const isActive = dashboardSortState.column === column;
    const icon = getDashboardSortIcon(column);
    return `<div class="task-header-cell ${cellClass} sortable-header${
      isActive ? " active" : ""
    }" 
      onclick="handleDashboardSort('${column}')">
      ${label}${icon ? ` <span class="sort-icon active">${icon}</span>` : ""}
    </div>`;
  };

  // タスクIDのセットを作成（現在表示対象のタスク）
  const buildTaskIdSet = (sectionTasks) => {
    const idSet = new Set();
    sectionTasks.forEach((t) => idSet.add(t.id));
    return idSet;
  };

  // 階層構造でタスクを並べ替え
  const buildHierarchicalList = (sectionTasks) => {
    const taskIdSet = buildTaskIdSet(sectionTasks);
    const taskInfoMap = new Map();
    sectionTasks.forEach((t) => taskInfoMap.set(t.id, t));

    // 表示対象タスクの親をたどり、表示対象内のルートを見つける
    const result = [];
    const visited = new Set();

    const addWithChildren = (taskId) => {
      if (visited.has(taskId)) return;
      visited.add(taskId);
      if (taskInfoMap.has(taskId)) {
        result.push(taskInfoMap.get(taskId));
      }
      // 子タスクを探して追加
      sectionTasks.forEach((t) => {
        const task = tasks.find((tt) => tt.id === t.id);
        if (task && task.parentId === taskId) {
          addWithChildren(t.id);
        }
      });
    };

    // ルートタスク（親がいないか、親が表示対象にないもの）を最初に
    sectionTasks.forEach((t) => {
      const task = tasks.find((tt) => tt.id === t.id);
      if (!task) return;
      const isRoot = !task.parentId || !taskIdSet.has(task.parentId);
      if (isRoot) {
        addWithChildren(t.id);
      }
    });

    // 残り（孤立タスク）
    sectionTasks.forEach((t) => {
      if (!visited.has(t.id)) {
        result.push(t);
      }
    });

    return result;
  };

  // sections配列の順序でセクションを表示
  sections.forEach((section) => {
    const sectionTasks = tasksBySection.get(section.id);
    if (!sectionTasks || sectionTasks.length === 0) return;

    html += `
      <div class="dashboard-section" data-section-id="${section.id}">
        <div class="dashboard-section-header">
          <span class="dashboard-section-name">${
            escapeHtml(section.name) || "無題のセクション"
          }</span>
          <span class="dashboard-section-count">${sectionTasks.length}</span>
        </div>
        <div class="dashboard-section-content">
    `;

    // ヘッダー行（ソート可能、進捗あり）
    html += `
      <div class="task-grid dashboard-grid incomplete-grid">
        <div class="task-header">
          ${getDashboardSortableHeader("name", "タスク名", "name-cell")}
          <div class="task-header-cell memo-cell">メモ</div>
          ${getDashboardSortableHeader("dueDate", "期限", "duedate-cell")}
          ${getDashboardSortableHeader("priority", "優先度", "priority-cell")}
          <div class="task-header-cell status-cell">ステータス</div>
          ${getDashboardSortableHeader("progress", "進捗", "progress-cell")}
          <div class="task-header-cell link-cell">リンク</div>
          <div class="task-header-cell tag-cell">タグ</div>
        </div>
    `;

    // 階層順にタスクを並べ替え
    const hierarchicalTasks = dashboardSortState.column
      ? sectionTasks
      : buildHierarchicalList(sectionTasks);

    // タスク行を生成
    hierarchicalTasks.forEach((taskInfo) => {
      const task = tasks.find((t) => t.id === taskInfo.id);
      if (!task) return;

      const priority = PRIORITIES[task.priority];
      const progressValue = getTaskProgress(task);
      const taskDepth = getTaskDepth(task);

      // リンクの表示
      const linkHtml = task.link
        ? `<a href="${escapeHtml(
            task.link,
          )}" target="_blank" class="link-icon" title="${escapeHtml(
            task.link,
          )}"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></a>`
        : "-";

      // メモの表示（ダッシュボードでは読み取り専用で表示）
      const memoHtml = task.memo
        ? `<button class="memo-btn has-memo" onclick="event.stopPropagation(); openMemoModal(${
            task.id
          }, true)" title="${escapeHtml(task.memo)}">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
              <line x1="10" y1="9" x2="8" y2="9"/>
            </svg>
          </button>`
        : "-";

      // タグの表示
      const taskTag = task.tagId ? tags.find((t) => t.id === task.tagId) : null;
      const tagHtml = taskTag
        ? `<span class="dashboard-tag" style="color: ${
            taskTag.color
          }" title="${escapeHtml(taskTag.name)}">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>
              <circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>
            </svg>
          </span>`
        : "-";

      html += `
        <div class="task-row" data-task-id="${task.id}">
          <div class="task-cell name-cell" style="padding-left: ${taskDepth * 18}px;">
            ${taskDepth > 0 ? '<span class="dashboard-subtask-indicator">└</span>' : ""}
            <span class="task-name">${escapeHtml(
              task.title || task.name || "",
            )}</span>
          </div>
          <div class="task-cell memo-cell">${memoHtml}</div>
          <div class="task-cell duedate-cell">${task.dueDate || "-"}</div>
          <div class="task-cell priority-cell">
            ${
              task.priority && priority
                ? `<span class="priority-dot ${priority.dot}"></span><span>${priority.label}</span>`
                : `<span>-</span>`
            }
          </div>
          <div class="task-cell status-cell">
            ${(() => {
              const sk = task.status || "open";
              const so = STATUSES[sk];
              return so
                ? `<span class="status-badge ${so.class}">${so.label}</span>`
                : `<span class="status-badge status-open">未対応</span>`;
            })()}
          </div>
          <div class="task-cell progress-cell">
            <div class="dashboard-progress-bar">
              <div class="dashboard-progress-fill" style="width: ${progressValue}%"></div>
            </div>
            <span class="dashboard-progress-value">${progressValue}%</span>
          </div>
          <div class="task-cell link-cell">${linkHtml}</div>
          <div class="task-cell tag-cell">${tagHtml}</div>
        </div>
      `;
    });

    html += "</div></div></div>";
  });

  return html;
}

/* =============================================================================
   12. ユーティリティ関数 (Utilities)
   ============================================================================= */

/**
 * 日時をフォーマット
 * @param {Date} date - フォーマットする日時
 * @returns {string} フォーマットされた日時文字列
 */
function formatDateTime(date) {
  if (!date) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}/${month}/${day} ${hours}:${minutes}`;
}

/* =============================================================================
   メモ機能 (Memo)
   ============================================================================= */

/** 現在編集中のメモのタスクID */
let currentMemoTaskId = null;

/**
 * メモのHTMLをサニタイズ（許可されたタグのみ残す）
 */
function sanitizeMemoHtml(html) {
  const allowedTags = [
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "S",
    "STRIKE",
    "DEL",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "A",
    "BR",
    "P",
    "DIV",
    "SPAN",
    "FONT",
  ];
  const allowedAttrs = {
    A: ["href", "target", "rel"],
    SPAN: ["style"],
    FONT: ["color"],
  };
  const allowedStyleProps = ["color", "background-color", "background"];

  const tempDiv = document.createElement("div");
  tempDiv.innerHTML = html;

  // script, iframe 等の危険なタグを除去
  const dangerousTags = tempDiv.querySelectorAll(
    "script, iframe, object, embed, form, input, style",
  );
  dangerousTags.forEach((el) => el.remove());

  // イベントハンドラ属性を除去
  const allElements = tempDiv.querySelectorAll("*");
  allElements.forEach((el) => {
    const tagName = el.tagName;
    if (!allowedTags.includes(tagName)) {
      // 許可されていないタグはテキストに置換
      el.replaceWith(...el.childNodes);
      return;
    }
    // 許可されていない属性を除去
    const attrs = Array.from(el.attributes);
    attrs.forEach((attr) => {
      const name = attr.name.toLowerCase();
      // on* イベントハンドラは常に除去
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
        return;
      }
      const tagAllowed = allowedAttrs[tagName] || [];
      if (!tagAllowed.includes(name)) {
        el.removeAttribute(attr.name);
        return;
      }
      // style属性のフィルタリング
      if (name === "style") {
        const style = el.style;
        const cleanStyles = [];
        allowedStyleProps.forEach((prop) => {
          if (style.getPropertyValue(prop)) {
            cleanStyles.push(`${prop}: ${style.getPropertyValue(prop)}`);
          }
        });
        if (cleanStyles.length > 0) {
          el.setAttribute("style", cleanStyles.join("; "));
        } else {
          el.removeAttribute("style");
        }
      }
      // href属性のjavascript:チェック
      if (name === "href") {
        const href = attr.value.trim().toLowerCase();
        if (href.startsWith("javascript:") || href.startsWith("data:")) {
          el.removeAttribute("href");
        }
      }
    });

    // Aタグにrel=noopener target=_blankを強制
    if (tagName === "A") {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  });

  return tempDiv.innerHTML;
}

/**
 * メモモーダルを開く
 * @param {number} taskId - タスクID
 */
function openMemoModal(taskId, readOnly = false) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;

  currentMemoTaskId = taskId;

  const overlay = document.getElementById("memoModalOverlay");
  const title = document.getElementById("memoModalTitle");
  const editor = document.getElementById("memoEditor");
  const saveBtn = document.getElementById("memoSaveBtn");
  const toolbar = document.getElementById("memoToolbar");

  title.textContent = task.name || "メモ";
  editor.innerHTML = task.memo || "";

  // 読み取り専用モードの設定
  if (readOnly) {
    editor.contentEditable = "false";
    editor.classList.add("readonly");
    if (saveBtn) saveBtn.style.display = "none";
    if (toolbar) toolbar.style.display = "none";
  } else {
    editor.contentEditable = "true";
    editor.classList.remove("readonly");
    if (saveBtn) saveBtn.style.display = "";
    if (toolbar) toolbar.style.display = "";
  }

  overlay.classList.add("visible");
  if (!readOnly) {
    editor.focus();
  }
}

/**
 * メモモーダルを閉じる
 * @param {Event} [event] - クリックイベント
 */
function closeMemoModal(event) {
  if (event && event.target !== event.currentTarget) {
    return;
  }

  const overlay = document.getElementById("memoModalOverlay");
  overlay.classList.remove("visible");
  currentMemoTaskId = null;

  // カラーパレットを閉じる
  document
    .querySelectorAll(".memo-color-palette.visible")
    .forEach((p) => p.classList.remove("visible"));
}

/**
 * メモを保存
 */
function saveMemo() {
  if (currentMemoTaskId === null) return;

  const task = tasks.find((t) => t.id === currentMemoTaskId);
  if (!task) return;

  const editor = document.getElementById("memoEditor");
  const memoHtml = editor.innerHTML.trim();

  // サニタイズしてから保存
  const sanitized = sanitizeMemoHtml(memoHtml);
  // 空チェック: タグだけで中身がない場合はnull
  const textContent = editor.textContent.trim();
  task.memo = textContent ? sanitized : null;
  task.updatedAt = new Date().toISOString();

  saveTasks();
  closeMemoModal();
  renderSections();
  renderKanban();
}

/**
 * メモツールバーの初期化
 */
function initMemoToolbar() {
  // 基本フォーマットボタン
  document
    .querySelectorAll(".memo-toolbar-btn[data-command]")
    .forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault(); // フォーカスを奪わない
        const command = btn.dataset.command;
        const value = btn.dataset.value || null;
        document.execCommand(command, false, value);
      });
    });

  // ハイライトカラー
  const highlightBtn = document.getElementById("highlightColorBtn");
  const highlightPalette = document.getElementById("highlightPalette");
  if (highlightBtn && highlightPalette) {
    highlightBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      // 他のパレットを閉じる
      document.querySelectorAll(".memo-color-palette.visible").forEach((p) => {
        if (p !== highlightPalette) p.classList.remove("visible");
      });
      highlightPalette.classList.toggle("visible");
    });

    highlightPalette
      .querySelectorAll(".memo-color-swatch")
      .forEach((swatch) => {
        swatch.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const color = swatch.dataset.color;
          if (color === "transparent") {
            document.execCommand("removeFormat", false, null);
          } else {
            document.execCommand("hiliteColor", false, color);
          }
          highlightPalette.classList.remove("visible");
        });
      });
  }

  // フォントカラー
  const fontColorBtn = document.getElementById("fontColorBtn");
  const fontColorPalette = document.getElementById("fontColorPalette");
  if (fontColorBtn && fontColorPalette) {
    fontColorBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      document.querySelectorAll(".memo-color-palette.visible").forEach((p) => {
        if (p !== fontColorPalette) p.classList.remove("visible");
      });
      fontColorPalette.classList.toggle("visible");
    });

    fontColorPalette
      .querySelectorAll(".memo-color-swatch")
      .forEach((swatch) => {
        swatch.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const color = swatch.dataset.color;
          document.execCommand("foreColor", false, color);
          fontColorPalette.classList.remove("visible");
        });
      });
  }

  // リンク挿入
  const insertLinkBtn = document.getElementById("insertLinkBtn");
  if (insertLinkBtn) {
    insertLinkBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const selection = window.getSelection();
      const selectedText = selection.toString();

      const url = prompt("URLを入力してください:", "https://");
      if (url && url !== "https://") {
        // URLのバリデーション
        try {
          const parsed = new URL(url);
          if (!["http:", "https:"].includes(parsed.protocol)) {
            alert("http://またはhttps://で始まるURLを入力してください。");
            return;
          }
        } catch {
          alert("有効なURLを入力してください。");
          return;
        }

        if (selectedText) {
          document.execCommand("createLink", false, url);
          // target, rel属性を付与
          const editor = document.getElementById("memoEditor");
          const links = editor.querySelectorAll("a");
          links.forEach((link) => {
            if (link.href === url) {
              link.target = "_blank";
              link.rel = "noopener noreferrer";
            }
          });
        } else {
          const linkHtml = `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`;
          document.execCommand("insertHTML", false, linkHtml);
        }
      }
    });
  }

  // エディタ外クリックでパレットを閉じる
  document.addEventListener("mousedown", (e) => {
    if (!e.target.closest(".memo-toolbar-dropdown")) {
      document
        .querySelectorAll(".memo-color-palette.visible")
        .forEach((p) => p.classList.remove("visible"));
    }
  });
}

// メモツールバーの初期化実行
initMemoToolbar();

// メモエディタのキーボードショートカット（Teams準拠）
document.addEventListener("keydown", (e) => {
  const memoOverlay = document.getElementById("memoModalOverlay");
  if (!memoOverlay || !memoOverlay.classList.contains("visible")) return;

  // Escキーでモーダルを閉じる
  if (e.key === "Escape") {
    closeMemoModal();
    return;
  }

  // Ctrl+Enterでメモを保存
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    saveMemo();
    return;
  }

  const editor = document.getElementById("memoEditor");
  if (!editor || document.activeElement !== editor) return;

  // Ctrl+B: 太字
  if ((e.ctrlKey || e.metaKey) && e.key === "b") {
    e.preventDefault();
    document.execCommand("bold", false, null);
    return;
  }

  // Ctrl+I: 斜体
  if ((e.ctrlKey || e.metaKey) && e.key === "i") {
    e.preventDefault();
    document.execCommand("italic", false, null);
    return;
  }

  // Ctrl+U: 下線
  if ((e.ctrlKey || e.metaKey) && e.key === "u") {
    e.preventDefault();
    document.execCommand("underline", false, null);
    return;
  }

  // Ctrl+Shift+X: 取り消し線
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "X") {
    e.preventDefault();
    document.execCommand("strikeThrough", false, null);
    return;
  }

  // Ctrl+Shift+7: 番号付きリスト
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "7") {
    e.preventDefault();
    document.execCommand("insertOrderedList", false, null);
    return;
  }

  // Ctrl+Shift+8: 箇条書き
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "8") {
    e.preventDefault();
    document.execCommand("insertUnorderedList", false, null);
    return;
  }

  // Ctrl+Shift+9: 引用
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "9") {
    e.preventDefault();
    document.execCommand("formatBlock", false, "blockquote");
    return;
  }

  // Tab: リストのインデント（入れ子）
  if (e.key === "Tab" && !e.ctrlKey && !e.metaKey) {
    const sel = window.getSelection();
    const li =
      sel.anchorNode && sel.anchorNode.closest
        ? sel.anchorNode.closest("li")
        : sel.anchorNode.parentElement &&
          sel.anchorNode.parentElement.closest("li");
    if (li) {
      e.preventDefault();
      if (e.shiftKey) {
        document.execCommand("outdent", false, null);
      } else {
        document.execCommand("indent", false, null);
      }
      return;
    }
  }

  // Ctrl+K: リンクの挿入
  if ((e.ctrlKey || e.metaKey) && e.key === "k") {
    e.preventDefault();
    const selection = window.getSelection();
    const selectedText = selection.toString();

    const url = prompt("URLを入力してください:", "https://");
    if (url && url !== "https://") {
      try {
        const parsed = new URL(url);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          alert("http://またはhttps://で始まるURLを入力してください。");
          return;
        }
      } catch {
        alert("有効なURLを入力してください。");
        return;
      }

      if (selectedText) {
        document.execCommand("createLink", false, url);
        const links = editor.querySelectorAll("a");
        links.forEach((link) => {
          if (link.href === url) {
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          }
        });
      } else {
        const linkHtml = `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`;
        document.execCommand("insertHTML", false, linkHtml);
      }
    }
    return;
  }
});

/* =============================================================================
   アプリケーション起動
   ============================================================================= */

// アプリを初期化
init().catch((error) => {
  console.error("Failed to initialize application:", error);
  // ローカルストレージキャッシュで続行
  init();
});
