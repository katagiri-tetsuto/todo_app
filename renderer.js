// ローカルストレージのキー
const STORAGE_KEY = "todos";

// DOM要素
const todoInput = document.getElementById("todoInput");
const addBtn = document.getElementById("addBtn");
const todoList = document.getElementById("todoList");
const totalCount = document.getElementById("totalCount");
const clearCompleted = document.getElementById("clearCompleted");
const filterBtns = document.querySelectorAll(".filter-btn");

// 現在のフィルター
let currentFilter = "all";

// Todo配列
let todos = [];

// 初期化
function init() {
  loadTodos();
  renderTodos();
  updateStats();

  // イベントリスナー
  addBtn.addEventListener("click", addTodo);
  todoInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") addTodo();
  });
  clearCompleted.addEventListener("click", clearCompletedTodos);

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      filterBtns.forEach((b) => b.classList.remove("active"));
      e.target.classList.add("active");
      currentFilter = e.target.dataset.filter;
      renderTodos();
    });
  });
}

// ローカルストレージから読み込み
function loadTodos() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    todos = JSON.parse(stored);
  }
}

// ローカルストレージに保存
function saveTodos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

// Todoを追加
function addTodo() {
  const text = todoInput.value.trim();

  if (text === "") {
    todoInput.focus();
    return;
  }

  const todo = {
    id: Date.now(),
    text: text,
    completed: false,
    createdAt: new Date().toISOString(),
  };

  todos.unshift(todo);
  saveTodos();
  renderTodos();
  updateStats();

  todoInput.value = "";
  todoInput.focus();
}

// Todoの完了状態を切り替え
function toggleTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (todo) {
    todo.completed = !todo.completed;
    saveTodos();
    renderTodos();
    updateStats();
  }
}

// Todoを削除
function deleteTodo(id) {
  todos = todos.filter((t) => t.id !== id);
  saveTodos();
  renderTodos();
  updateStats();
}

// 完了済みTodoをすべて削除
function clearCompletedTodos() {
  todos = todos.filter((t) => !t.completed);
  saveTodos();
  renderTodos();
  updateStats();
}

// フィルター適用
function getFilteredTodos() {
  switch (currentFilter) {
    case "active":
      return todos.filter((t) => !t.completed);
    case "completed":
      return todos.filter((t) => t.completed);
    default:
      return todos;
  }
}

// Todoリストをレンダリング
function renderTodos() {
  const filteredTodos = getFilteredTodos();

  if (filteredTodos.length === 0) {
    todoList.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📭</div>
        <div class="empty-state-text">タスクがありません</div>
      </div>
    `;
    return;
  }

  todoList.innerHTML = filteredTodos
    .map((todo) => {
      const date = new Date(todo.createdAt);
      const dateStr = `${
        date.getMonth() + 1
      }/${date.getDate()} ${date.getHours()}:${String(
        date.getMinutes()
      ).padStart(2, "0")}`;

      return `
      <li class="todo-item ${todo.completed ? "completed" : ""}" data-id="${
        todo.id
      }">
        <input 
          type="checkbox" 
          class="todo-checkbox" 
          ${todo.completed ? "checked" : ""}
          onchange="toggleTodo(${todo.id})"
        >
        <span class="todo-text">${escapeHtml(todo.text)}</span>
        <span class="todo-date">${dateStr}</span>
        <button class="delete-btn" onclick="deleteTodo(${
          todo.id
        })">削除</button>
      </li>
    `;
    })
    .join("");
}

// 統計を更新
function updateStats() {
  const total = todos.length;
  const completed = todos.filter((t) => t.completed).length;

  totalCount.textContent = total;
  clearCompleted.disabled = completed === 0;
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
