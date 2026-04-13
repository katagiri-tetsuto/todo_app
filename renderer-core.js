/**
 * Planner core bootstrap
 * - 定数定義
 * - グローバル状態
 * - DOM 参照
 */

/* =============================================================================
   1. 定数定義 (Constants)
   ============================================================================= */

/** ローカルストレージのキー */
const STORAGE_KEY = "tasks";
const SECTIONS_STORAGE_KEY = "sections";
const COLLAPSED_TASKS_KEY = "collapsedTasks";
const COLLAPSED_SECTIONS_KEY = "collapsedSections";
const BUCKET_NAME_KEY = "bucketName";
const SETTINGS_KEY = "settings";
const BUCKETS_KEY = "buckets";
const CURRENT_BUCKET_KEY = "currentBucketId";
const TAGS_KEY = "tags";
const TAG_SETS_KEY = "tagSets";
const CURRENT_TAG_SET_KEY = "currentTagSetId";

/** 優先度の定義 */
const PRIORITIES = {
  urgent: { label: "緊急", dot: "urgent" },
  high: { label: "高", dot: "high" },
  medium: { label: "中", dot: "medium" },
  low: { label: "低", dot: "low" },
};

/** ステータスの定義 */
const STATUSES = {
  open: { label: "未対応", class: "status-open" },
  "in-progress": { label: "対応中", class: "status-in-progress" },
  on_hold: { label: "保留", class: "status-on-hold" },
};

/* =============================================================================
   2. 状態管理 (State)
   ============================================================================= */

/** アプリケーション設定 */
let appSettings = {
  showCompletedTasks: false,
};

/** バケット配列 */
let buckets = [];

/** 現在選択中のバケットID */
let currentBucketId = null;

/** DOM要素 */
const sectionsContainer = document.getElementById("sectionsContainer");
const filterTabs = document.querySelectorAll(".filter-tab");

/** 現在のフィルター（"all" またはセクションID） */
let currentSectionFilter = "all";

/** 現在編集中のセル */
let editingCell = null;

/** タスク配列 */
let tasks = [];

/** セクション配列 */
let sections = [];

/** タグ配列 */
let tags = [];

/** タグセット配列 */
let tagSets = [];

/** 現在選択中のタグセットID */
let currentTagSetId = null;

/** 複数選択されたタスクID */
let selectedTaskIds = new Set();

/** 折りたたみ状態を管理（親タスクIDをキーとして保存） */
let collapsedTasks = new Set();

/** セクションの折りたたみ状態を管理 */
let collapsedSections = new Set();

/** 「すべて」表示時の折りたたみ状態を保存（フィルター切り替え時に復元用） */
let savedCollapsedTasks = new Set();
let savedCollapsedSections = new Set();

/** 検索キーワード */
let searchKeyword = "";

/** ソート状態 */
let sortState = {
  column: null, // "name", "dueDate", "priority", "progress"
  direction: "asc", // "asc" or "desc"
};

/** ダッシュボード用ソート状態 */
let dashboardSortState = {
  column: null, // "name", "dueDate", "priority", "completedAt"
  direction: "asc", // "asc" or "desc"
};

/** 現在表示中のダッシュボードの期間 */
let currentDashboardPeriod = null;

/** 現在表示中のダッシュボードのタイプ（"completed" or "incomplete"） */
let currentDashboardType = null;

/** ダッシュボード用フィルター状態 */
let dashboardSearchQuery = "";
let dashboardSectionFilter = "all";
let dashboardFilterTabsScrollPosition = 0;

/** カンバン用フィルタータブスクロール位置 */
let kanbanFilterTabsScrollPosition = 0;

/** フィルター状態 */
let activeFilters = {
  dueDate: new Set(),
  priority: new Set(),
  status: new Set(),
  progress: new Set(),
  tag: new Set(),
};

/** フィルターパネルの展開状態 */
let expandedFilterSections = new Set();

/** 元に戻す機能のための状態 */
let undoState = null;
let undoTimeout = null;

/** アニメーション実行中フラグ */
let isCompletingAnimation = false;

/** 現在のビュー */
let currentView = "list";
