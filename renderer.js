// ローカルストレージのキー
const STORAGE_KEY = "tasks";

// DOM要素
const taskList = document.getElementById("taskList");
const filterTabs = document.querySelectorAll(".filter-tab");

// 現在のフィルター
let currentFilter = "private";

// 現在編集中のセル
let editingCell = null;

// タスク配列
let tasks = [];

// 優先度の定義
const PRIORITIES = {
  high: { label: "重要", dot: "high" },
  medium: { label: "中", dot: "medium" },
  low: { label: "低", dot: "low" },
};

// 折りたたみ状態を管理（親タスクIDをキーとして保存）
let collapsedTasks = new Set();

// 初期化
function init() {
  loadTasks();
  renderTasks();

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
        progress: 0,
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 2,
        name: "勤務実績申請",
        dueDate: "2025/11/24",
        priority: "high",
        progress: 0,
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 3,
        name: "週報と1on1セッティング",
        dueDate: "2025/11/21",
        priority: "medium",
        progress: 0,
        completed: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: 4,
        name: "交通費申請",
        dueDate: "2025/11/03",
        priority: "high",
        progress: 0,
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
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
  };

  tasks.unshift(task);
  saveTasks();
  renderTasks();
}

// 新しいタスクを一番下に追加してすぐに編集モードにする
function addNewTaskAndEdit() {
  const task = {
    id: Date.now(),
    name: "",
    dueDate: formatDate(new Date()),
    priority: "medium",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
  };

  // 一番下に追加（ルートレベルのタスク）
  tasks.push(task);
  saveTasks();
  renderTasks();

  // 新しいタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(`.task-name[data-id="${task.id}"]`);
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
}

// タスクの完了状態を切り替え
function toggleTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (task) {
    const newCompletedState = !task.completed;
    task.completed = newCompletedState;
    task.progress = newCompletedState ? 100 : 0;

    // 下位階層のタスクも同じ状態に変更
    function updateDescendants(parentId, completed) {
      tasks
        .filter((t) => t.parentId === parentId)
        .forEach((child) => {
          child.completed = completed;
          child.progress = completed ? 100 : 0;
          updateDescendants(child.id, completed);
        });
    }
    updateDescendants(id, newCompletedState);

    // 親タスクの完了状態も更新（子タスクがすべて完了したら親も完了）
    updateParentCompletedState(task.parentId);

    saveTasks();
    renderTasks();
  }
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
  renderTasks();
}

// タスクがサブタスクを持つかどうかを判定
function hasSubtasks(taskId) {
  return tasks.some((t) => t.parentId === taskId);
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

// タスクの進捗を取得（子タスクがある場合は計算値を返す）
function getTaskProgress(task) {
  if (hasSubtasks(task.id)) {
    return calculateParentProgress(task.id);
  }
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

  // 再帰的に子タスクを追加する関数
  function addTaskWithChildren(task) {
    result.push(task);
    // このタスクの子タスクを取得
    const children = taskList.filter((t) => t.parentId === task.id);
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
  renderTasks();
}

// サブタスクを追加
function addSubtask(parentId) {
  const parentIndex = tasks.findIndex((t) => t.id === parentId);
  if (parentIndex === -1) return;

  const parentTask = tasks[parentIndex];
  const subtask = {
    id: Date.now(),
    name: "",
    dueDate: parentTask.dueDate,
    priority: parentTask.priority,
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
    parentId: parentId,
  };

  // 親タスクの直後に挿入
  tasks.splice(parentIndex + 1, 0, subtask);

  // 折りたたみを解除
  collapsedTasks.delete(parentId);

  saveTasks();
  renderTasks();

  // 新しいサブタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(
      `.task-name[data-id="${subtask.id}"]`
    );
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
}

// 指定位置にタスクを追加（上または下）
function addTaskAt(referenceId, position, parentId) {
  const referenceIndex = tasks.findIndex((t) => t.id === referenceId);
  if (referenceIndex === -1) return;

  const referenceTask = tasks[referenceIndex];

  const newTask = {
    id: Date.now(),
    name: "",
    dueDate: formatDate(new Date()),
    priority: "medium",
    progress: 0,
    link: "",
    completed: false,
    createdAt: new Date().toISOString(),
  };

  // サブタスクとして追加する場合
  if (parentId) {
    newTask.parentId = parentId;
    newTask.dueDate = referenceTask.dueDate;
    newTask.priority = referenceTask.priority;
  }

  // 挿入位置を計算
  const insertIndex =
    position === "above" ? referenceIndex : referenceIndex + 1;
  tasks.splice(insertIndex, 0, newTask);

  saveTasks();
  renderTasks();

  // 新しいタスクの名前をすぐに編集モードにする
  setTimeout(() => {
    const newCell = document.querySelector(
      `.task-name[data-id="${newTask.id}"]`
    );
    if (newCell) {
      startInlineEdit(newCell);
    }
  }, 50);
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

  // タスクを階層構造で並べ替える
  const sortedTasks = sortTasksHierarchically(filteredTasks);

  // 折りたたまれた親タスクのサブタスクをフィルタリング
  const visibleTasks = sortedTasks.filter((task) => {
    if (!task.parentId) return true; // 親タスクは常に表示
    return !isAncestorCollapsed(task); // 祖先が折りたたまれていなければ表示
  });

  // 親タスクまでの行数を計算する関数
  function getRowsToParent(task, index) {
    if (!task.parentId) return 0;
    // 親タスクを見つける
    for (let i = index - 1; i >= 0; i--) {
      if (visibleTasks[i].id === task.parentId) {
        return index - i;
      }
    }
    return 1;
  }

  taskList.innerHTML = visibleTasks
    .map((task, index) => {
      const dueStatus = getDueStatus(task.dueDate);
      const priority = PRIORITIES[task.priority];
      const isSubtask = task.parentId ? true : false;
      const taskDepth = getTaskDepth(task);
      const taskHasSubtasks = hasSubtasks(task.id);
      const isCollapsed = collapsedTasks.has(task.id);
      const rowsToParent = getRowsToParent(task, index);
      // 子タスクがある場合は計算値、ない場合は自身の値を使用
      const progressValue = getTaskProgress(task);

      // ボタンの種類を決定
      let buttonHtml;
      if (taskHasSubtasks) {
        // サブタスクがある場合は折りたたみボタン
        buttonHtml = `<button class="collapse-btn ${
          isCollapsed ? "collapsed" : ""
        }" onclick="toggleCollapse(${task.id})" title="${
          isCollapsed ? "サブタスクを表示" : "サブタスクを非表示"
        }">▼</button>`;
      } else {
        // サブタスクがない場合は追加ボタン（親タスクもサブタスクも表示）
        buttonHtml = `<button class="subtask-btn" onclick="addSubtask(${task.id})" title="サブタスクを追加">＋</button>`;
      }

      return `
      <div class="task-row-wrapper" data-id="${
        task.id
      }" data-depth="${taskDepth}">
        <div class="add-task-above" style="left: ${-2 + taskDepth * 22}px;">
          <button class="add-row-btn" onclick="addTaskAt(${task.id}, 'above', ${
        isSubtask ? task.parentId : "null"
      })" title="上にタスクを追加">＋</button>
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
            } onchange="toggleTask(${task.id})">
          </div>
          <div class="subtask-btn-container">
            ${buttonHtml}
          </div>
          <div class="task-name editable ${
            task.completed ? "completed" : ""
          }" data-field="name" data-id="${task.id}">${escapeHtml(
        task.name
      )}</div>
          <div class="task-due editable" data-field="dueDate" data-id="${
            task.id
          }">
            <span class="due-badge ${dueStatus}">${task.dueDate}</span>
          </div>
          <div class="task-priority editable" data-field="priority" data-id="${
            task.id
          }">
            <span class="priority-dot ${priority.dot}"></span>
            <span>${priority.label}</span>
          </div>
          <div class="task-progress" data-field="progress" data-id="${task.id}">
            <div class="progress-bar-container">
              <input type="range" class="progress-slider${
                taskHasSubtasks ? " readonly" : ""
              }" min="0" max="100" value="${progressValue}" data-id="${
        task.id
      }"${
        taskHasSubtasks
          ? " disabled"
          : ` onchange="updateProgress(${task.id}, this.value)" oninput="updateProgressDisplay(this)"`
      }>
              <span class="progress-value${
                progressValue === 100 ? " completed" : ""
              }">${progressValue}%</span>
            </div>
          </div>
          <div class="task-link" data-field="link" data-id="${task.id}">
            ${
              task.link
                ? `<a href="${escapeHtml(
                    task.link
                  )}" target="_blank" class="link-icon" onclick="event.stopPropagation()" title="${escapeHtml(
                    task.link
                  )}">🔗</a><span class="link-edit editable" data-field="link" data-id="${
                    task.id
                  }">${escapeHtml(task.link)}</span>`
                : `<span class="link-edit editable link-empty" data-field="link" data-id="${task.id}">+ リンク追加</span>`
            }
          </div>
          <div class="task-actions">
            <button class="action-btn delete" onclick="deleteTask(${
              task.id
            })" title="削除">×</button>
          </div>
        </div>
        <div class="add-task-below" style="left: ${-2 + taskDepth * 22}px;">
          <button class="add-row-btn" onclick="addTaskAt(${task.id}, 'below', ${
        isSubtask ? task.parentId : "null"
      })" title="下にタスクを追加">＋</button>
        </div>
      </div>
    `;
    })
    .join("");

  // インライン編集のイベントリスナーを設定
  document.querySelectorAll(".task-row .editable").forEach((cell) => {
    // mousedownでblurより先に次の編集セルを記録
    cell.addEventListener("mousedown", (e) => {
      if (editingCell && editingCell.cell !== cell) {
        e.preventDefault(); // blurを防ぐ
        pendingEditCell = {
          field: cell.dataset.field,
          id: parseInt(cell.dataset.id),
        };
        saveInlineEdit();
      }
    });
    cell.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!editingCell) {
        startInlineEdit(cell);
      }
    });
  });

  // スライダーの初期表示を更新
  document.querySelectorAll(".progress-slider").forEach((slider) => {
    const percentage = slider.value;
    slider.style.background = `linear-gradient(to right, var(--accent-purple) ${percentage}%, var(--bg-tertiary) ${percentage}%)`;
  });
}

// インライン編集を開始
let pendingEditCell = null;

function startInlineEdit(cell) {
  // 既に同じセルを編集中の場合は何もしない
  if (editingCell && editingCell.cell === cell) {
    return;
  }

  if (editingCell) {
    // 別のセルの情報を保存して、保存後に編集を開始する
    pendingEditCell = {
      field: cell.dataset.field,
      id: parseInt(cell.dataset.id),
    };
    saveInlineEdit();
    return;
  }

  const field = cell.dataset.field;
  const id = parseInt(cell.dataset.id);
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
    const input = document.createElement("input");
    input.type = "date";
    input.className = "inline-input";
    input.value = task.dueDate.replace(/\//g, "-");
    cell.innerHTML = "";
    cell.appendChild(input);
    input.focus();
    // カレンダーピッカーを自動で表示
    setTimeout(() => {
      try {
        input.showPicker();
      } catch (e) {
        // showPickerがサポートされていない場合は無視
      }
    }, 0);

    input.addEventListener("blur", saveInlineEdit);
    input.addEventListener("keydown", handleInlineKeydown);
  } else if (field === "priority") {
    const select = document.createElement("select");
    select.className = "inline-select";
    select.innerHTML = `
      <option value="high" ${
        task.priority === "high" ? "selected" : ""
      }>重要</option>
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
    saveInlineEdit();
  } else if (e.key === "Escape") {
    e.preventDefault();
    cancelInlineEdit();
  }
}

// インライン編集を保存
let isSaving = false;
function saveInlineEdit() {
  if (!editingCell || isSaving) return;
  isSaving = true;

  const { cell, field, id } = editingCell;
  const task = tasks.find((t) => t.id === id);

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

  // 保留中の編集があれば開始
  if (pendingEditCell) {
    const { field: pendingField, id: pendingId } = pendingEditCell;
    pendingEditCell = null;
    const newCell = document.querySelector(
      `.editable[data-field="${pendingField}"][data-id="${pendingId}"]`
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
    task.progress = parseInt(value);
    // 100%の場合は完了状態にする
    task.completed = task.progress === 100;

    // 親タスクの完了状態も更新
    updateParentCompletedState(task.parentId);

    saveTasks();
    renderTasks();
  }
}

// 親タスクの完了状態を子タスクの進捗から更新
function updateParentCompletedState(parentId) {
  if (!parentId) return;

  const parent = tasks.find((t) => t.id === parentId);
  if (!parent) return;

  // 親の進捗を計算
  const parentProgress = calculateParentProgress(parentId);
  parent.completed = parentProgress === 100;

  // さらに上の親も更新
  updateParentCompletedState(parent.parentId);
}

// スライダー操作中の表示更新（リアルタイム）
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

// アプリを初期化
init();
