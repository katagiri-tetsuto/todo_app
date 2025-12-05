/**
 * ユーティリティモジュール
 * 共通のユーティリティ関数を提供
 */

/**
 * HTMLエスケープ
 * @param {string} text - エスケープするテキスト
 * @returns {string} エスケープされたテキスト
 */
export function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * 日付をフォーマット (YYYY/MM/DD)
 * @param {Date} date - フォーマットする日付
 * @returns {string} フォーマットされた日付文字列
 */
export function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

/**
 * 日時をフォーマット (YYYY/MM/DD HH:mm)
 * @param {Date} date - フォーマットする日時
 * @returns {string} フォーマットされた日時文字列
 */
export function formatDateTime(date) {
  if (!date) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}/${month}/${day} ${hours}:${minutes}`;
}

/**
 * 日付文字列をDateオブジェクトにパース
 * @param {string} dateStr - パースする日付文字列
 * @returns {Date|null} パースされたDateオブジェクト
 */
export function parseDate(dateStr) {
  if (!dateStr) return null;
  // YYYY/MM/DD または YYYY-MM-DD 形式に対応
  const normalized = dateStr.replace(/\//g, "-");
  const date = new Date(normalized);
  if (isNaN(date.getTime())) return null;
  return date;
}

/**
 * 期限のステータスを取得
 * @param {string} dueDate - 期限日 (YYYY/MM/DD)
 * @returns {string} ステータス ("none", "overdue", "today", "tomorrow", "normal")
 */
export function getDueStatus(dueDate) {
  if (!dueDate) return "none";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate.replace(/\//g, "-"));
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "tomorrow";
  return "normal";
}

/**
 * 繰り返しラベルを取得
 * @param {string|object} recurrence - 繰り返し設定
 * @returns {string} 繰り返しラベル
 */
export function getRecurrenceLabel(recurrence) {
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

/**
 * 次の繰り返し日付を計算
 * @param {string} currentDate - 現在の期限日
 * @param {string|object} recurrence - 繰り返し設定
 * @returns {string|null} 次の期限日
 */
export function getNextRecurrenceDate(currentDate, recurrence) {
  if (!currentDate || !recurrence || recurrence === "none") return null;

  const date = new Date(currentDate.replace(/\//g, "-"));
  date.setHours(0, 0, 0, 0);

  // オブジェクト形式の繰り返し設定
  if (typeof recurrence === "object") {
    if (recurrence.type === "periodic") {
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
          0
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

        // 次の該当曜日を探す
        for (let i = 1; i <= interval * 7 + 7; i++) {
          const nextDate = new Date(date);
          nextDate.setDate(date.getDate() + i);
          const dayOfWeek = nextDate.getDay();
          if (weekdays[dayOfWeek]) {
            return formatDate(nextDate);
          }
        }
        // 該当曜日がなければ間隔分だけ進める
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

/**
 * 進捗率のカテゴリを取得
 * @param {number} progress - 進捗率 (0-100)
 * @returns {string} カテゴリ ("0", "1-50", "51-99", "100")
 */
export function getProgressCategory(progress) {
  if (progress === 0) return "0";
  if (progress > 0 && progress <= 50) return "1-50";
  if (progress > 50 && progress < 100) return "51-99";
  return "100";
}

/**
 * 期限日のカテゴリを取得
 * @param {string} dueDate - 期限日
 * @returns {string} カテゴリ ("overdue", "today", "week", "later", "none")
 */
export function getDueDateCategory(dueDate) {
  if (!dueDate) return "none";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate.replace(/\//g, "-"));
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "today";
  if (diffDays <= 7) return "week";
  return "later";
}

/**
 * 文字列の先頭を大文字にする
 * @param {string} str - 変換する文字列
 * @returns {string} 先頭が大文字の文字列
 */
export function capitalizeFirst(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}
