/**
 * 步履盲盒 · City Walk Blind Box
 * 智能匹配与漫游剧本生成：按天气 / 心情 / 时长 / 预算为四个维度各抽一条微任务
 */
import {
  CONFIG_OPTIONS,
  TASK_CATEGORIES,
  COMPASS_DIRECTIONS,
  WALK_TITLES,
  BGM_RECOMMENDATIONS,
  START_TIPS,
  TASK_LIBRARY,
} from './data.js';
import { randomInt, pickRandom, mulberry32, hashString, formatChineseDate, formatStampDate } from './utils.js';
import { state, nextWalkCode } from './store.js';

// ============================================================================
// 元数据查询
// ============================================================================
export function getOptionMeta(groupKey, id) {
  const list = CONFIG_OPTIONS[groupKey] || [];
  return list.find((item) => item.id === id) || list[0];
}

export function getCategoryMeta(categoryId) {
  return TASK_CATEGORIES.find((c) => c.id === categoryId) || TASK_CATEGORIES[0];
}

export function getDirectionName(degree) {
  const normalized = ((degree % 360) + 360) % 360;
  const found = COMPASS_DIRECTIONS.find((item) => normalized >= item.min && normalized <= item.max);
  return found ? found.name : '正北';
}

export function getConfigSummary(config) {
  return ['duration', 'weather', 'mood', 'budget'].map((key) => getOptionMeta(key, config[key]).label);
}

/** 预算只允许「不高于所选档位」的任务 */
export function getBudgetAllowedTiers(selectedBudget) {
  if (selectedBudget === '0') return ['0'];
  if (selectedBudget === '20') return ['0', '20'];
  return ['0', '20', '50'];
}

/** 距离上次完成该任务过去了多少分钟（没有记录则视为很久以前） */
function minutesSince(taskId) {
  let latest = -Infinity;
  for (let i = 0; i < state.archive.length; i += 1) {
    const walk = state.archive[i];
    if (!walk.tasks.some((t) => t.id === taskId && t.done)) continue;
    const ts = new Date(walk.createdAt).getTime();
    if (!Number.isNaN(ts) && ts > latest) latest = ts;
  }
  if (latest === -Infinity) return Infinity;
  return Math.max(0, (Date.now() - latest) / 60000);
}

// ============================================================================
// 任务打分
// ============================================================================
export function scoreTaskForConfig(task, config, rng = Math.random, { ignoreHistory = false } = {}) {
  let score = 10;

  // 天气
  if (task.weathers.includes('any')) {
    score += 4;
  } else if (task.weathers.includes(config.weather)) {
    score += 12;
  } else {
    score -= 4;
  }

  // 心情
  if (task.moods.includes('any')) {
    score += 4;
  } else if (task.moods.includes(config.mood)) {
    score += 11;
  }

  // 时长
  if (task.durations.includes(config.duration)) {
    score += 6;
  }

  // 微消费维度：优先贴近所选预算档位
  if (task.category === 'interact') {
    if (config.budget === '50' && task.budgets.includes('50') && !task.budgets.includes('0')) {
      score += task.budgets.includes('20') ? 5 : 14;
    } else if (config.budget === '20' && task.budgets.includes('20') && !task.budgets.includes('0')) {
      score += 12;
    } else if (config.budget === '0' && task.budgets.includes('0')) {
      score += 12;
    }
  }

  // 私藏任务加权，让它们更自然地出现在盲盒里
  if (task.isCustom) score += 16;

  // 最近做过的事降权，避免连续几盒抽到同一条（每日限定盒跳过，确保所有人一致）
  if (!ignoreHistory) {
    const since = minutesSince(task.id);
    if (since < 60 * 24) score -= 14;
    else if (since < 60 * 24 * 7) score -= 6;
  }

  // 随机抖动，保证每一盒都有新鲜感
  score += rng() * 14;
  return score;
}

// ============================================================================
// 任务池
// ============================================================================
export function getAllTasksPool(customTasks = state.customTasks) {
  const customNormalized = customTasks.map((ct) => ({
    id: ct.id,
    category: ct.category,
    title: ct.title,
    desc: ct.desc || '来自你的私藏任务池——按此刻最舒服的节奏完成它。',
    weathers: ['any'],
    moods: ['any'],
    budgets: ct.budget === '0' ? ['0', '20', '50'] : ct.budget === '20' ? ['20', '50'] : ['50'],
    durations: ['15m', '30m', '60m', 'halfday'],
    socialLevel: 'solo',
    isCustom: true,
  }));
  return [...TASK_LIBRARY, ...customNormalized];
}

export function pickTaskForCategory(categoryId, config, excludeIds = new Set(), opts = {}) {
  const { rng = Math.random, customTasks = state.customTasks, ignoreHistory = false } = opts;
  const allowedBudgets = getBudgetAllowedTiers(config.budget);
  const allTasks = getAllTasksPool(customTasks);

  const passesBudget = (task) => task.budgets.some((b) => allowedBudgets.includes(b));

  let candidates = allTasks.filter((task) => {
    if (task.category !== categoryId) return false;
    if (excludeIds.has(task.id)) return false;
    if (!passesBudget(task)) return false;
    // 社恐模式：避开需要轻度社交的任务
    if (config.mood === 'introvert' && task.socialLevel === 'light') return false;
    return true;
  });

  // 排除项把候选清空时放宽（仍严格遵守预算）
  if (candidates.length === 0) {
    candidates = allTasks.filter(
      (task) => task.category === categoryId && passesBudget(task) && !excludeIds.has(task.id)
    );
  }
  if (candidates.length === 0) {
    candidates = allTasks.filter((task) => task.category === categoryId);
  }

  const scored = candidates
    .map((task) => ({ task, score: scoreTaskForConfig(task, config, rng, { ignoreHistory }) }))
    .sort((a, b) => b.score - a.score);

  // 从得分最高的 4 条里随机挑，兼顾「聪明」与「偶然」
  const topSlice = scored.slice(0, Math.min(4, scored.length));
  const chosen = pickRandom(topSlice, rng).task;

  return {
    id: chosen.id,
    category: chosen.category,
    title: chosen.title,
    desc: chosen.desc,
    isCustom: Boolean(chosen.isCustom),
    done: false,
    doneAt: null,
    locked: false,
  };
}

// ============================================================================
// 罗盘
// ============================================================================
export function generateCompassData(durationId, prevDegree = null, rng = Math.random) {
  const durationMeta = getOptionMeta('duration', durationId);
  const [minDist, maxDist] = durationMeta.distanceRange;

  let degree = randomInt(0, 359, rng);
  if (prevDegree !== null) {
    // 重新拨盘时保证方向有明显变化（至少偏转 40°）
    let attempts = 0;
    while (attempts < 12) {
      const diff = Math.abs(((degree - prevDegree + 540) % 360) - 180);
      if (diff >= 40) break;
      degree = randomInt(0, 359, rng);
      attempts += 1;
    }
  }

  const distance = Math.round(randomInt(minDist, maxDist, rng) / 10) * 10;
  return { degree, directionName: getDirectionName(degree), distance };
}

// ============================================================================
// 剧本生成
// ============================================================================
function buildWalk(config, { rng = Math.random, customTasks = state.customTasks, dailyKey = null, lockedByCategory = null } = {}) {
  const now = new Date();
  const durationMeta = getOptionMeta('duration', config.duration);
  const [minSteps, maxSteps] = durationMeta.stepsRange;
  const estimatedSteps = Math.round(randomInt(minSteps, maxSteps, rng) / 50) * 50;

  const excludeIds = new Set();
  if (lockedByCategory) {
    lockedByCategory.forEach((task) => excludeIds.add(task.id));
  }
  const ignoreHistory = Boolean(dailyKey);
  const tasks = TASK_CATEGORIES.map((cat) => {
    const kept = lockedByCategory && lockedByCategory.get(cat.id);
    if (kept) {
      return { ...kept, done: false, doneAt: null, locked: true };
    }
    const picked = pickTaskForCategory(cat.id, config, excludeIds, { rng, customTasks, ignoreHistory });
    excludeIds.add(picked.id);
    return picked;
  });

  const titlePool = WALK_TITLES[config.weather] || WALK_TITLES.sunny;
  const bgmPool = BGM_RECOMMENDATIONS[config.weather] || BGM_RECOMMENDATIONS.sunny;

  return {
    id: `walk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    code: nextWalkCode(),
    createdAt: now.toISOString(),
    dateStr: formatChineseDate(now),
    stampDateStr: formatStampDate(now),
    config: { ...config },
    title: pickRandom(titlePool, rng),
    compass: generateCompassData(config.duration, null, rng),
    bgm: pickRandom(bgmPool, rng),
    estimatedSteps,
    startTip: START_TIPS[config.mood] || START_TIPS.blank,
    tasks,
    note: '',
    stamped: false,
    stampedAt: null,
    elapsedSec: 0,
    daily: Boolean(dailyKey),
    dailyKey: dailyKey || null,
  };
}

/** 按当前条件生成一盒随机剧本 */
export function createWalkScript(config, opts = {}) {
  return buildWalk(config, opts);
}

/**
 * 每日限定盒：同一天、所有人拆到的都是同一份剧本。
 * 使用日期作为随机种子，只抽取内置任务库，保证可复现。
 */
export function createDailyWalkScript(key) {
  const rng = mulberry32(hashString(`city-walk-daily:${key}`));
  const config = {};
  Object.keys(CONFIG_OPTIONS).forEach((groupKey) => {
    config[groupKey] = pickRandom(CONFIG_OPTIONS[groupKey], rng).id;
  });
  return buildWalk(config, { rng, customTasks: [], dailyKey: key });
}

const rerollHistory = new WeakMap();

/** 单独重抽某一条任务（同一盒内连续重抽尽量不重复已跳过的条目） */
export function rerollTask(walk, index) {
  const current = walk.tasks[index];
  if (!current) return null;

  let byCategory = rerollHistory.get(walk);
  if (!byCategory) {
    byCategory = new Map();
    rerollHistory.set(walk, byCategory);
  }
  let skipped = byCategory.get(current.category);
  if (!skipped) {
    skipped = new Set();
    byCategory.set(current.category, skipped);
  }
  skipped.add(current.id);

  const customTasks = walk.daily ? [] : state.customTasks;
  const activeIds = new Set(walk.tasks.map((t) => t.id));
  const excludeIds = new Set([...activeIds, ...skipped]);
  let picked = pickTaskForCategory(current.category, walk.config, excludeIds, { customTasks });

  // 候选池已全部轮询过一遍时清空跳过记录，仅排除当前任务重新抽取
  if (!picked || excludeIds.has(picked.id)) {
    skipped.clear();
    skipped.add(current.id);
    picked = pickTaskForCategory(current.category, walk.config, activeIds, { customTasks });
  }
  return picked;
}
