/**
 * 状態管理モジュール
 * アプリケーションのグローバル状態を一元管理
 */

// 設定
export let appSettings = {
  showCompletedTasks: false,
};

// バケット配列
export let buckets = [];

// 現在選択中のバケットID
export let currentBucketId = null;

// タスク配列
export let tasks = [];

// セクション配列
export let sections = [];

// 現在のフィルター（"all" またはセクションID）
export let currentSectionFilter = "all";

// 現在編集中のセル
export let editingCell = null;

// 折りたたみ状態を管理（親タスクIDをキーとして保存）
export let collapsedTasks = new Set();

// セクションの折りたたみ状態を管理
export let collapsedSections = new Set();

// 「すべて」表示時の折りたたみ状態を保存（フィルター切り替え時に復元用）
export let savedCollapsedTasks = new Set();
export let savedCollapsedSections = new Set();

// 検索キーワード
export let searchKeyword = "";

// ソート状態
export let sortState = {
  column: null, // "name", "dueDate", "priority", "progress"
  direction: "asc", // "asc" or "desc"
};

// ダッシュボード用ソート状態
export let dashboardSortState = {
  column: null, // "name", "dueDate", "priority", "completedAt"
  direction: "asc", // "asc" or "desc"
};

// 現在表示中のダッシュボードの期間
export let currentDashboardPeriod = null;

// 現在表示中のダッシュボードのタイプ（"completed" or "incomplete"）
export let currentDashboardType = null;

// ダッシュボード用フィルター状態
export let dashboardSearchQuery = "";
export let dashboardSectionFilter = "all";
export let dashboardFilterTabsScrollPosition = 0;

// カンバン用フィルタータブスクロール位置
export let kanbanFilterTabsScrollPosition = 0;

// フィルター状態
export let activeFilters = {
  dueDate: new Set(),
  priority: new Set(),
  progress: new Set(),
};

// フィルターパネルの展開状態
export let expandedFilterSections = new Set();

// 元に戻す機能のための状態
export let undoState = null;
export let undoTimeout = null;

// アニメーション実行中フラグ
export let isCompletingAnimation = false;

// 現在のビュー
export let currentView = "list";

// 状態更新関数（直接代入ができないため）
export function setAppSettings(value) {
  appSettings = { ...appSettings, ...value };
}

export function setBuckets(value) {
  buckets = value;
}

export function setCurrentBucketId(value) {
  currentBucketId = value;
}

export function setTasks(value) {
  tasks = value;
}

export function setSections(value) {
  sections = value;
}

export function setCurrentSectionFilter(value) {
  currentSectionFilter = value;
}

export function setEditingCell(value) {
  editingCell = value;
}

export function setCollapsedTasks(value) {
  collapsedTasks = value;
}

export function setCollapsedSections(value) {
  collapsedSections = value;
}

export function setSavedCollapsedTasks(value) {
  savedCollapsedTasks = value;
}

export function setSavedCollapsedSections(value) {
  savedCollapsedSections = value;
}

export function setSearchKeyword(value) {
  searchKeyword = value;
}

export function setSortState(value) {
  sortState = { ...sortState, ...value };
}

export function setDashboardSortState(value) {
  dashboardSortState = { ...dashboardSortState, ...value };
}

export function setCurrentDashboardPeriod(value) {
  currentDashboardPeriod = value;
}

export function setCurrentDashboardType(value) {
  currentDashboardType = value;
}

export function setDashboardSearchQuery(value) {
  dashboardSearchQuery = value;
}

export function setDashboardSectionFilter(value) {
  dashboardSectionFilter = value;
}

export function setDashboardFilterTabsScrollPosition(value) {
  dashboardFilterTabsScrollPosition = value;
}

export function setKanbanFilterTabsScrollPosition(value) {
  kanbanFilterTabsScrollPosition = value;
}

export function setActiveFilters(value) {
  activeFilters = value;
}

export function setExpandedFilterSections(value) {
  expandedFilterSections = value;
}

export function setUndoState(value) {
  undoState = value;
}

export function setUndoTimeout(value) {
  undoTimeout = value;
}

export function setIsCompletingAnimation(value) {
  isCompletingAnimation = value;
}

export function setCurrentView(value) {
  currentView = value;
}

// 状態の初期化・リセット
export function resetCollapsedState() {
  collapsedTasks = new Set();
  collapsedSections = new Set();
  savedCollapsedTasks = new Set();
  savedCollapsedSections = new Set();
}

export function resetFilters() {
  activeFilters = {
    dueDate: new Set(),
    priority: new Set(),
    progress: new Set(),
  };
}
