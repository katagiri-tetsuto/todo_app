/**
 * 定数定義モジュール
 * アプリケーション全体で使用する定数を一元管理
 */

// ローカルストレージのキー
export const STORAGE_KEY = "tasks";
export const SECTIONS_STORAGE_KEY = "sections";
export const COLLAPSED_TASKS_KEY = "collapsedTasks";
export const COLLAPSED_SECTIONS_KEY = "collapsedSections";
export const BUCKET_NAME_KEY = "bucketName";
export const SETTINGS_KEY = "settings";
export const BUCKETS_KEY = "buckets";
export const CURRENT_BUCKET_KEY = "currentBucketId";

// 優先度の定義
export const PRIORITIES = {
  urgent: { label: "緊急", dot: "urgent" },
  high: { label: "高", dot: "high" },
  medium: { label: "中", dot: "medium" },
  low: { label: "低", dot: "low" },
};
