/**
 * 步履盲盒 · City Walk Blind Box
 * 通用工具：DOM、随机数、日期、格式化、图标与轻量事件总线
 */

// ============================================================================
// DOM
// ============================================================================
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// 随机数（支持可复现的种子随机，用于「每日限定盒」）
// ============================================================================
export function randomInt(min, max, rng = Math.random) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function pickRandom(list, rng = Math.random) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(rng() * list.length)];
}

/** mulberry32：小而快的可复现伪随机数发生器 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 字符串哈希 */
export function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// ============================================================================
// 数学与小工具
// ============================================================================
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function debounce(fn, wait = 200) {
  let timer = null;
  return function debounced(...args) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn.apply(this, args), wait);
  };
}

export function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// ============================================================================
// 日期与时间
// ============================================================================
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function formatChineseDate(date = new Date()) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${WEEKDAYS[date.getDay()]}`;
}

/** 紧凑日期，例如「12月4日 周五」（小屏报头用） */
export function formatShortDate(date = new Date()) {
  const short = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${date.getMonth() + 1}月${date.getDate()}日 ${short[date.getDay()]}`;
}

export function formatStampDate(date = new Date()) {
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

/** 本地日期键，例如 2026-12-04（用于每日限定盒与日历热力图） */
export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function walkDateKey(walk) {
  if (!walk) return '';
  if (walk.dailyKey) return walk.dailyKey;
  const date = walk.createdAt ? new Date(walk.createdAt) : new Date();
  return Number.isNaN(date.getTime()) ? '' : dateKey(date);
}

/** 秒 → mm:ss 或 h:mm:ss */
export function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

/** 秒 → 中文时长，例如「1 小时 5 分」「12 分钟」 */
export function formatDurationCN(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  if (sec < 60) return sec > 0 ? `${sec} 秒` : '0 分钟';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h === 0) return `${Math.max(1, m)} 分钟`;
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('zh-CN');
}

// ============================================================================
// 图标（引用 index.html 中的 SVG sprite）
// ============================================================================
export function icon(name, className = '') {
  return `<svg class="icon ${className}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}

// ============================================================================
// 动效与设备能力
// ============================================================================
export function prefersReducedMotion() {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}

/** 轻微触觉反馈（仅支持的移动设备） */
export function haptic(pattern = 12) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // 忽略不支持的设备
  }
}

// ============================================================================
// 轻量事件总线（跨模块通信）
// ============================================================================
const listeners = new Map();

export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function emit(event, payload) {
  const handlers = listeners.get(event);
  if (!handlers) return;
  handlers.forEach((handler) => {
    try {
      handler(payload);
    } catch (err) {
      console.error(`[bus] ${event} 处理出错`, err);
    }
  });
}
