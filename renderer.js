// ローカルストレージのキー
const STORAGE_KEY = "tasks";

// DOM要素
const taskList = document.getElementById("taskList");
const newTaskInput = document.getElementById("newTaskInput");
const filterTabs = document.querySelectorAll(".filter-tab");

// 現在のフィルター
let currentFilter = "private";

// タスク配列
let tasks = [];

// 優先度の定義
const PRIORITIES = {
  high: { label: "重要", dot: "high" },
  medium: { label: "中", dot: "medium" },
  low: { label: "低", dot: "low" },
};

// 進捗の定義
const PROGRESS = {
  notStarted: "開始前",
  inProgress: "進行中",
  completed: "完了",
};

// 初期化
function init() {
  loadTasks();
  renderTasks();

  // 新しいタスク追加
  newTaskInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter" && newTaskInput.value.trim()) {
      addTask(newTaskInput.value.trim());
      newTaskInput.value = "";
    }
  });

  // フィルタータブ
  filterTabs.forEach((tab) => {
    tab.addEventListener("click", (e) => {
      filterTabs.forEach((t) => t.classList.remove("active"));
      e.target.classList.add("active");
      currentFilter = e.target.dataset.filter;
      renderTasks();
    });
  });
}

// ローカルストレージから読み込み
function loadTasks() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    tasks = JSON.parse(stored);
  } else {
    // デモデータ
    tasks = [
      {
        id: 1,
        name: "タイムシート",
        dueDate: "2025/11/25",
        priority: "high",
        progress: "notStarted",
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 2,
        name: "勤務実績申請",
        dueDate: "2025/11/24",
        priority: "high",
        progress: "notStarted",
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 3,
        name: "週報と1on1セッティング",
        dueDate: "2025/11/21",
        priority: "medium",
        progress: "notStarted",
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 4,
        name: "交通費申請",
        dueDate: "2025/11/03",
        priority: "high",
        progress: "notStarted",
        completed: false,
        createdAt: new Date().toISOString(),
      },
    ];
    saveTasks();
  }
}

// ローカルストレージに保存
function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// タスクを追加
function addTask(name) {
  const task = {
    id: Date.now(),
    name: name,
    dueDate: formatDate(new Date()),
    priority: "medium",
    progress: "notStarted",
    completed: false,
    createdAt: new Date().toISOString(),
  };

  tasks.unshift(task);
  saveTasks();
  renderTasks();
}

// タスクの完了状態を切り替え
function toggleTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (task) {
    task.completed = !task.completed;
    task.progress = task.completed ? "completed" : "notStarted";
    saveTasks();
    renderTasks();
  }
}

// タスクを削除
function deleteTask(id) {
  tasks = tasks.filter((t) => t.id !== id);
  saveTasks();
  renderTasks();
}

// タスクを編集
function editTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;

  showEditModal(task);
}

// 編集モーダルを表示
function showEditModal(task) {
  const modal = document.createElement("div");
  modal.className = "modal-overlay";
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h2 class="modal-title">タスクを編集</h2>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="form-group">
        <label>タスク名</label>
        <input type="text" id="editName" value="${escapeHtml(task.name)}">
      </div>
      <div class="form-group">
        <label>期限</label>
        <input type="date" id="editDueDate" value="${task.dueDate.replace(
          /\//g,
          "-"
        )}">
      </div>
      <div class="form-group">
        <label>優先度</label>
        <select id="editPriority">
          <option value="high" ${
            task.priority === "high" ? "selected" : ""
          }>重要</option>
          <option value="medium" ${
            task.priority === "medium" ? "selected" : ""
          }>中</option>
          <option value="low" ${
            task.priority === "low" ? "selected" : ""
          }>低</option>
        </select>
      </div>
      <div class="form-group">
        <label>進捗</label>
        <select id="editProgress">
          <option value="notStarted" ${
            task.progress === "notStarted" ? "selected" : ""
          }>開始前</option>
          <option value="inProgress" ${
            task.progress === "inProgress" ? "selected" : ""
          }>進行中</option>
          <option value="completed" ${
            task.progress === "completed" ? "selected" : ""
          }>完了</option>
        </select>
      </div>
      <div class="modal-actions">
        <button class="btn btn-secondary" onclick="closeModal()">キャンセル</button>
        <button class="btn btn-primary" onclick="saveTask(${
          task.id
        })">保存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // モーダル外クリックで閉じる
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

// モーダルを閉じる
function closeModal() {
  const modal = document.querySelector(".modal-overlay");
  if (modal) modal.remove();
}

// タスクを保存
function saveTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (task) {
    task.name = document.getElementById("editName").value;
    task.dueDate = document
      .getElementById("editDueDate")
      .value.replace(/-/g, "/");
    task.priority = document.getElementById("editPriority").value;
    task.progress = document.getElementById("editProgress").value;
    task.completed = task.progress === "completed";

    saveTasks();
    renderTasks();
    closeModal();
  }
}

// 期限のステータスを取得
function getDueStatus(dueDate) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate.replace(/\//g, "-"));
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "overdue";
  if (diffDays <= 7) return "soon";
  return "normal";
}

// 日付をフォーマット
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

// タスクリストをレンダリング
function renderTasks() {
  const filteredTasks = tasks; // フィルターは将来拡張用

  if (filteredTasks.length === 0) {
    taskList.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-text">タスクがありません</div>
      </div>
    `;
    return;
  }

  taskList.innerHTML = filteredTasks
    .map((task) => {
      const dueStatus = getDueStatus(task.dueDate);
      const priority = PRIORITIES[task.priority];
      const progress = PROGRESS[task.progress];

      return `
      <div class="task-row" data-id="${task.id}">
        <div class="task-checkbox">
          <input type="checkbox" ${
            task.completed ? "checked" : ""
          } onchange="toggleTask(${task.id})">
        </div>
        <div class="task-name ${
          task.completed ? "completed" : ""
        }">${escapeHtml(task.name)}</div>
        <div class="task-due">
          <span class="due-badge ${dueStatus}">${task.dueDate}</span>
          <span class="refresh-icon">🔄</span>
        </div>
        <div class="task-priority">
          <span class="priority-dot ${priority.dot}"></span>
          <span>${priority.label}</span>
        </div>
        <div class="task-progress">
          <span>○ ${progress}</span>
        </div>
        <div class="task-actions">
          <button class="action-btn" onclick="editTask(${
            task.id
          })">編集</button>
          <button class="action-btn delete" onclick="deleteTask(${
            task.id
          })">削除</button>
        </div>
      </div>
    `;
    })
    .join("");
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

// アプリを初期化
init();
