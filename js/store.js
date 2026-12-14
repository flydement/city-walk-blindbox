/**
 * 步履盲盒 · City Walk Blind Box
 * 状态与本地持久化（localStorage）。沿用旧版存储键，老用户数据可直接升级。
 */
import { emit } from './utils.js';
import { normalizeRoute } from './route.js';

export const STORAGE_KEYS = {
  CUSTOM_TASKS: 'citywalk_custom_tasks_v1',
  ARCHIVE: 'citywalk_archive_v1',
  ACTIVE_WALK: 'citywalk_active_walk_v1',
  SEQUENCE: 'citywalk_seq_v1',
  SETTINGS: 'citywalk_settings_v2',
  DAILY: 'citywalk_daily_v2',
};

export const DEFAULT_SETTINGS = {
  theme: 'system', // system | light | dark
  motion: 'auto', // auto | reduce
  sound: 'on', // on | off
  ticketTheme: 'paper', // paper | night | rain | sunset | forest
};

export const DEFAULT_CONFIG = {
  duration: '30m',
  weather: 'sunny',
  mood: 'blank',
  budget: '20',
};

export const state = {
  currentView: 'generator',
  config: { ...DEFAULT_CONFIG },
  customTasks: [],
  archive: [],
  activeWalk: null,
  settings: { ...DEFAULT_SETTINGS },
  daily: { lastOpenedKey: null },
  weatherInfo: null,
  ticketTargetWalk: null,
  isUnboxing: false,
};

// ============================================================================
// 安全读写
// ============================================================================
export function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // 隐私模式或配额不足时静默降级
    return false;
  }
}

// ============================================================================
// 数据规范化（兼容旧版本记录）
// ============================================================================
function normalizeWalk(walk) {
  if (!walk || typeof walk !== 'object' || !Array.isArray(walk.tasks)) return null;
  return {
    ...walk,
    config: { ...DEFAULT_CONFIG, ...(walk.config && typeof walk.config === 'object' ? walk.config : {}) },
    note: typeof walk.note === 'string' ? walk.note : '',
    place: typeof walk.place === 'string' ? walk.place.trim().slice(0, 24) : '',
    photo: typeof walk.photo === 'string' && walk.photo.startsWith('data:image/') ? walk.photo : null,
    route: normalizeRoute(walk.route),
    stamped: Boolean(walk.stamped),
    stampedAt: walk.stampedAt || null,
    favorite: Boolean(walk.favorite),
    elapsedSec: Number(walk.elapsedSec) > 0 ? Math.floor(Number(walk.elapsedSec)) : 0,
    daily: Boolean(walk.daily),
    dailyKey: walk.dailyKey || null,
    estimatedSteps: Number(walk.estimatedSteps) || 0,
    compass: walk.compass || { degree: 0, directionName: '正北', distance: 300 },
    tasks: walk.tasks.map((task) => ({
      ...task,
      done: Boolean(task.done),
      doneAt: task.doneAt || null,
      locked: Boolean(task.locked),
    })),
  };
}

function normalizeCustomTask(task) {
  if (!task || typeof task !== 'object' || !task.title) return null;
  return {
    id: String(task.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    title: String(task.title).slice(0, 60),
    desc: String(task.desc || '').slice(0, 140),
    category: ['observe', 'sensory', 'interact', 'ritual'].includes(task.category)
      ? task.category
      : 'observe',
    budget: ['0', '20', '50'].includes(String(task.budget)) ? String(task.budget) : '0',
    createdAt: task.createdAt || new Date().toISOString(),
  };
}

// ============================================================================
// 载入与保存
// ============================================================================
export function loadState() {
  const custom = readStorage(STORAGE_KEYS.CUSTOM_TASKS, []);
  const archive = readStorage(STORAGE_KEYS.ARCHIVE, []);
  const active = readStorage(STORAGE_KEYS.ACTIVE_WALK, null);
  const settings = readStorage(STORAGE_KEYS.SETTINGS, {});
  const daily = readStorage(STORAGE_KEYS.DAILY, {});

  state.customTasks = (Array.isArray(custom) ? custom : []).map(normalizeCustomTask).filter(Boolean);
  state.archive = (Array.isArray(archive) ? archive : []).map(normalizeWalk).filter(Boolean);
  state.activeWalk = normalizeWalk(active);
  state.settings = { ...DEFAULT_SETTINGS, ...(settings && typeof settings === 'object' ? settings : {}) };
  state.daily = { lastOpenedKey: null, ...(daily && typeof daily === 'object' ? daily : {}) };

  if (state.activeWalk && state.activeWalk.config) {
    state.config = { ...DEFAULT_CONFIG, ...state.activeWalk.config };
  }
  return state;
}

export const persist = {
  customTasks() {
    writeStorage(STORAGE_KEYS.CUSTOM_TASKS, state.customTasks);
    emit('custom:changed');
  },
  archive() {
    writeStorage(STORAGE_KEYS.ARCHIVE, state.archive);
    emit('archive:changed');
  },
  activeWalk() {
    writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);
    emit('walk:changed');
  },
  settings() {
    writeStorage(STORAGE_KEYS.SETTINGS, state.settings);
    emit('settings:changed');
  },
  daily() {
    writeStorage(STORAGE_KEYS.DAILY, state.daily);
    emit('daily:changed');
  },
};

/** 生成递增的漫游编号，例如 WALK-2026-001 */
export function nextWalkCode() {
  const year = new Date().getFullYear();
  const currentSeq = Number(readStorage(STORAGE_KEYS.SEQUENCE, 0)) || 0;
  const nextSeq = currentSeq + 1;
  writeStorage(STORAGE_KEYS.SEQUENCE, nextSeq);
  return `WALK-${year}-${String(nextSeq).padStart(3, '0')}`;
}

// ============================================================================
// 备份导出 / 导入
// ============================================================================
export const BACKUP_VERSION = 2;

export function exportBackup() {
  return {
    app: 'city-walk-blindbox',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    sequence: Number(readStorage(STORAGE_KEYS.SEQUENCE, 0)) || 0,
    settings: { ...state.settings },
    customTasks: state.customTasks,
    archive: state.archive,
    activeWalk: state.activeWalk,
  };
}

function maxSequenceFromArchive(walks) {
  let maxSeq = 0;
  walks.forEach((walk) => {
    const match = typeof walk.code === 'string' && walk.code.match(/-(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]) || 0);
  });
  return maxSeq;
}

/**
 * 导入备份。返回 { ok, message, counts }。
 * mode = 'replace' 覆盖全部；'merge' 按 id 合并（保留现有数据）。
 */
export function importBackup(payload, mode = 'replace') {
  if (!payload || typeof payload !== 'object' || payload.app !== 'city-walk-blindbox') {
    return { ok: false, message: '这不是步履盲盒的备份文件' };
  }

  const incomingCustom = (Array.isArray(payload.customTasks) ? payload.customTasks : [])
    .map(normalizeCustomTask)
    .filter(Boolean);
  const incomingArchive = (Array.isArray(payload.archive) ? payload.archive : [])
    .map(normalizeWalk)
    .filter(Boolean);

  let addedCustom = incomingCustom.length;
  let addedArchive = incomingArchive.length;

  if (mode === 'merge') {
    const customIds = new Set(state.customTasks.map((t) => t.id));
    addedCustom = 0;
    incomingCustom.forEach((task) => {
      if (!customIds.has(task.id)) {
        state.customTasks.push(task);
        addedCustom += 1;
      }
    });
    const archiveIds = new Set(state.archive.map((w) => w.id));
    addedArchive = 0;
    incomingArchive.forEach((walk) => {
      if (!archiveIds.has(walk.id)) {
        state.archive.push(walk);
        addedArchive += 1;
      }
    });
    state.archive.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const currentSeq = Number(readStorage(STORAGE_KEYS.SEQUENCE, 0)) || 0;
    const nextSeq = Math.max(currentSeq, Number(payload.sequence) || 0, maxSequenceFromArchive(state.archive));
    if (nextSeq > currentSeq) writeStorage(STORAGE_KEYS.SEQUENCE, nextSeq);
  } else {
    state.customTasks = incomingCustom;
    state.archive = incomingArchive.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    state.activeWalk = normalizeWalk(payload.activeWalk);
    if (payload.settings && typeof payload.settings === 'object') {
      state.settings = { ...DEFAULT_SETTINGS, ...payload.settings };
    }
    const nextSeq = Math.max(Number(payload.sequence) || 0, maxSequenceFromArchive(state.archive));
    if (nextSeq > 0) {
      writeStorage(STORAGE_KEYS.SEQUENCE, nextSeq);
    }
  }

  persist.customTasks();
  persist.archive();
  persist.activeWalk();
  persist.settings();

  return {
    ok: true,
    counts: { customTasks: addedCustom, archive: addedArchive },
    message: mode === 'merge' ? '已合并备份数据' : '已恢复备份数据',
  };
}

/** 清空全部本地数据（保留设置） */
export function clearAllData() {
  state.customTasks = [];
  state.archive = [];
  state.activeWalk = null;
  persist.customTasks();
  persist.archive();
  persist.activeWalk();
}
