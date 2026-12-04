/**
 * 步履盲盒 · City Walk Blind Box
 * Core Application Logic: Configurator, Smart Matcher, Compass, Check-in,
 * Retro Ticket Canvas Export, Custom Task Pool & Archive (localStorage)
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

// ============================================================================
// Storage Keys & State
// ============================================================================
const STORAGE_KEYS = {
  CUSTOM_TASKS: 'citywalk_custom_tasks_v1',
  ARCHIVE: 'citywalk_archive_v1',
  ACTIVE_WALK: 'citywalk_active_walk_v1',
  SEQUENCE: 'citywalk_seq_v1',
};

const state = {
  currentView: 'generator',
  config: {
    duration: '30m',
    weather: 'sunny',
    mood: 'blank',
    budget: '20',
  },
  customTasks: [],
  archive: [],
  activeWalk: null,
  ticketTargetWalk: null,
  compassVisualAngle: 0,
  isUnboxing: false,
};

// ============================================================================
// Safe Storage Helpers
// ============================================================================
function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode restrictions gracefully
  }
}

function nextWalkCode() {
  const year = new Date().getFullYear();
  const currentSeq = Number(readStorage(STORAGE_KEYS.SEQUENCE, 0)) || 0;
  const nextSeq = currentSeq + 1;
  writeStorage(STORAGE_KEYS.SEQUENCE, nextSeq);
  return `WALK-${year}-${String(nextSeq).padStart(3, '0')}`;
}

// ============================================================================
// Utility Helpers
// ============================================================================
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(list) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function formatChineseDate(dateObj = new Date()) {
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const y = dateObj.getFullYear();
  const m = dateObj.getMonth() + 1;
  const d = dateObj.getDate();
  const w = weekdays[dateObj.getDay()];
  return `${y}年${m}月${d}日 · ${w}`;
}

function formatStampDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

function getDirectionName(degree) {
  const normalized = ((degree % 360) + 360) % 360;
  const found = COMPASS_DIRECTIONS.find(
    (item) => normalized >= item.min && normalized <= item.max
  );
  return found ? found.name : '正北';
}

function getOptionMeta(groupKey, id) {
  const list = CONFIG_OPTIONS[groupKey] || [];
  return list.find((item) => item.id === id) || list[0];
}

function getCategoryMeta(categoryId) {
  return TASK_CATEGORIES.find((c) => c.id === categoryId) || TASK_CATEGORIES[0];
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast-item';
  toast.textContent = message;
  container.appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    window.setTimeout(() => toast.remove(), 260);
  }, 2400);
}

// ============================================================================
// Smart Task Matching & Walk Script Generation
// ============================================================================
function getBudgetAllowedTiers(selectedBudget) {
  if (selectedBudget === '0') return ['0'];
  if (selectedBudget === '20') return ['0', '20'];
  return ['0', '20', '50'];
}

function scoreTaskForConfig(task, config) {
  let score = 10;

  // Weather match
  if (task.weathers.includes('any')) {
    score += 4;
  } else if (task.weathers.includes(config.weather)) {
    score += 12;
  } else {
    score -= 4;
  }

  // Mood match
  if (task.moods.includes('any')) {
    score += 4;
  } else if (task.moods.includes(config.mood)) {
    score += 11;
  }

  // Duration match
  if (task.durations.includes(config.duration)) {
    score += 6;
  }

  // In 'interact' category, strongly reward tasks matching the exact selected budget tier
  if (task.category === 'interact') {
    if (config.budget === '50' && task.budgets.includes('50') && !task.budgets.includes('0')) {
      score += task.budgets.includes('20') ? 5 : 14;
    } else if (config.budget === '20' && task.budgets.includes('20') && !task.budgets.includes('0')) {
      score += 12;
    } else if (config.budget === '0' && task.budgets.includes('0')) {
      score += 12;
    }
  }

  // Give user's custom tasks a warm priority boost so they appear naturally in blind boxes
  if (task.isCustom) {
    score += 16;
  }

  // Small randomness jitter for fresh variety every draw
  score += Math.random() * 14;
  return score;
}

function getAllTasksPool() {
  const customNormalized = state.customTasks.map((ct) => ({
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

function pickTaskForCategory(categoryId, config, excludeIds = new Set()) {
  const allowedBudgets = getBudgetAllowedTiers(config.budget);
  const allTasks = getAllTasksPool();

  let candidates = allTasks.filter((task) => {
    if (task.category !== categoryId) return false;
    if (excludeIds.has(task.id)) return false;

    // Strictly enforce budget ceiling
    const budgetOk = task.budgets.some((b) => allowedBudgets.includes(b));
    if (!budgetOk) return false;

    // Protect introverted walks from high-social prompts
    if (config.mood === 'introvert' && task.socialLevel === 'light') {
      return false;
    }
    return true;
  });

  // Fallback if exclusions narrowed candidates to zero
  if (candidates.length === 0) {
    candidates = allTasks.filter((task) => {
      if (task.category !== categoryId) return false;
      const budgetOk = task.budgets.some((b) => allowedBudgets.includes(b));
      return budgetOk && !excludeIds.has(task.id);
    });
  }

  if (candidates.length === 0) {
    candidates = allTasks.filter((task) => task.category === categoryId);
  }

  const scored = candidates
    .map((task) => ({ task, score: scoreTaskForConfig(task, config) }))
    .sort((a, b) => b.score - a.score);

  // Pick randomly from top 4 candidates to keep matching smart yet serendipitous
  const topSlice = scored.slice(0, Math.min(4, scored.length));
  const chosen = pickRandom(topSlice).task;

  return {
    id: chosen.id,
    category: chosen.category,
    title: chosen.title,
    desc: chosen.desc,
    isCustom: Boolean(chosen.isCustom),
    done: false,
  };
}

function generateCompassData(durationId, prevDegree = null) {
  const durationMeta = getOptionMeta('duration', durationId);
  const [minDist, maxDist] = durationMeta.distanceRange;

  let degree = randomInt(0, 359);
  if (prevDegree !== null) {
    // Ensure a visibly meaningful new direction (at least 40 degrees away)
    let attempts = 0;
    while (attempts < 12) {
      const diff = Math.abs(((degree - prevDegree + 540) % 360) - 180);
      if (diff >= 40) break;
      degree = randomInt(0, 359);
      attempts += 1;
    }
  }

  // Round distance to nearest 10 meters for clean editorial readability
  const rawDist = randomInt(minDist, maxDist);
  const distance = Math.round(rawDist / 10) * 10;

  return {
    degree,
    directionName: getDirectionName(degree),
    distance,
  };
}

function createWalkScript(config) {
  const now = new Date();
  const durationMeta = getOptionMeta('duration', config.duration);
  const [minSteps, maxSteps] = durationMeta.stepsRange;
  const estimatedSteps = Math.round(randomInt(minSteps, maxSteps) / 50) * 50;

  const excludeIds = new Set();
  const tasks = TASK_CATEGORIES.map((cat) => {
    const picked = pickTaskForCategory(cat.id, config, excludeIds);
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
    title: pickRandom(titlePool),
    compass: generateCompassData(config.duration),
    bgm: pickRandom(bgmPool),
    estimatedSteps,
    startTip: START_TIPS[config.mood] || START_TIPS.blank,
    tasks,
    note: '',
    stamped: false,
  };
}

// ============================================================================
// DOM Rendering: Masthead, Configurator, Walk Script, Custom Pool, Archive
// ============================================================================
function renderMasthead() {
  const dateEl = document.getElementById('masthead-date');
  if (dateEl) {
    dateEl.textContent = formatChineseDate(new Date());
  }
  updateNavCounters();
}

function updateNavCounters() {
  const customCountEl = document.getElementById('nav-custom-count');
  const archiveCountEl = document.getElementById('nav-archive-count');
  if (customCountEl) customCountEl.textContent = String(state.customTasks.length);
  if (archiveCountEl) archiveCountEl.textContent = String(state.archive.length);
}

function renderConfigurator() {
  Object.keys(CONFIG_OPTIONS).forEach((groupKey) => {
    const container = document.getElementById(`opt-${groupKey}`);
    if (!container) return;

    container.innerHTML = CONFIG_OPTIONS[groupKey]
      .map((opt) => {
        const isSelected = state.config[groupKey] === opt.id;
        return `
          <button
            type="button"
            id="opt-${groupKey}-${opt.id}"
            class="option-btn ${isSelected ? 'is-selected' : ''}"
            role="radio"
            aria-checked="${isSelected}"
            data-group="${groupKey}"
            data-value="${opt.id}"
          >
            <span class="option-btn-title">${escapeHtml(opt.label)}</span>
            ${opt.sub ? `<span class="option-btn-sub">${escapeHtml(opt.sub)}</span>` : ''}
          </button>
        `;
      })
      .join('');
  });
}

function spinCompassTo(targetDegree, animateSweep = true) {
  const needle = document.getElementById('compass-needle-group');
  if (!needle) return;

  if (!animateSweep || prefersReducedMotion()) {
    state.compassVisualAngle = targetDegree;
    needle.style.transform = `rotate(${targetDegree}deg)`;
    return;
  }

  // Always sweep smoothly forward by at least 180deg for tactile compass inertia
  const currentMod = ((state.compassVisualAngle % 360) + 360) % 360;
  let delta = targetDegree - currentMod;
  if (delta <= 0) delta += 360;
  state.compassVisualAngle += delta + 360;
  needle.style.transform = `rotate(${state.compassVisualAngle}deg)`;
}

function renderWalkScript({ animateCompass = false, animateStamp = false } = {}) {
  const scriptSection = document.getElementById('script-section');
  const walk = state.activeWalk;
  if (!scriptSection) return;

  if (!walk) {
    scriptSection.hidden = true;
    return;
  }

  scriptSection.hidden = false;

  // Header fields
  document.getElementById('walk-code').textContent = walk.code;
  document.getElementById('walk-date-label').textContent = walk.dateStr;
  document.getElementById('walk-title').textContent = `《${walk.title}》`;

  // Condition tags
  const durLabel = getOptionMeta('duration', walk.config.duration).label;
  const weatherLabel = getOptionMeta('weather', walk.config.weather).label;
  const moodLabel = getOptionMeta('mood', walk.config.mood).label;
  const budgetLabel = getOptionMeta('budget', walk.config.budget).label;

  document.getElementById('walk-condition-tags').innerHTML = [
    durLabel,
    weatherLabel,
    moodLabel,
    budgetLabel,
  ]
    .map((label) => `<span class="condition-tag">${escapeHtml(label)}</span>`)
    .join('');

  // Compass & atmosphere
  document.getElementById(
    'compass-directive'
  ).textContent = `先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米`;
  document.getElementById('compass-degree-text').textContent = `方位角 ${walk.compass.degree}°`;
  document.getElementById('walk-bgm').textContent = walk.bgm;
  document.getElementById(
    'walk-steps'
  ).textContent = `约 ${walk.estimatedSteps.toLocaleString('zh-CN')} 步`;
  document.getElementById('walk-start-tip').textContent = walk.startTip;

  // Animate compass needle after paint
  window.requestAnimationFrame(() => {
    spinCompassTo(walk.compass.degree, animateCompass);
  });

  // Render 4 tasks
  const taskListEl = document.getElementById('task-list');
  taskListEl.innerHTML = walk.tasks
    .map((task, idx) => {
      const cat = getCategoryMeta(task.category);
      const checkboxId = `task-check-${idx}`;
      return `
        <li class="task-item ${task.done ? 'is-done' : ''}" data-task-index="${idx}">
          <div class="task-check-wrap">
            <input
              type="checkbox"
              id="${checkboxId}"
              class="task-checkbox"
              data-task-index="${idx}"
              ${task.done ? 'checked' : ''}
            />
          </div>
          <div class="task-body">
            <div class="task-meta-line">
              <span class="task-category-tag">${cat.index} · ${escapeHtml(cat.name)}</span>
              ${task.isCustom ? '<span class="task-custom-badge">我的私藏</span>' : ''}
            </div>
            <label for="${checkboxId}" class="task-title-label">${escapeHtml(task.title)}</label>
            <p class="task-desc">${escapeHtml(task.desc)}</p>
          </div>
          <button
            type="button"
            id="btn-reroll-task-${idx}"
            class="btn-reroll-task"
            data-reroll-index="${idx}"
            title="单独换一条同维度任务"
          >
            <span aria-hidden="true">↻</span> 换一条
          </button>
        </li>
      `;
    })
    .join('');

  // Progress bar
  updateProgressUI();

  // Field Note
  const noteInput = document.getElementById('walk-note-input');
  if (noteInput && noteInput.value !== walk.note) {
    noteInput.value = walk.note || '';
  }

  // Stamp Seal State
  const stampEl = document.getElementById('walk-stamp-seal');
  const stampDateSvg = document.getElementById('stamp-date-svg');
  const finishBtn = document.getElementById('btn-finish-walk');

  if (stampDateSvg) {
    stampDateSvg.textContent = walk.stampDateStr;
  }

  if (stampEl) {
    stampEl.classList.remove('is-stamping', 'is-visible');
    if (walk.stamped) {
      if (animateStamp) {
        // Force reflow so animation replays cleanly
        void stampEl.offsetWidth;
        stampEl.classList.add('is-visible', 'is-stamping');
      } else {
        stampEl.classList.add('is-visible');
      }
      stampEl.setAttribute('aria-hidden', 'false');
    } else {
      stampEl.setAttribute('aria-hidden', 'true');
    }
  }

  if (finishBtn) {
    if (walk.stamped) {
      finishBtn.textContent = '已盖章存档 · 更新足迹记录';
      finishBtn.classList.add('is-completed');
    } else {
      finishBtn.textContent = '结束这次漫游 · 盖章存档';
      finishBtn.classList.remove('is-completed');
    }
  }
}

function updateProgressUI() {
  const walk = state.activeWalk;
  if (!walk) return;
  const doneCount = walk.tasks.filter((t) => t.done).length;
  const total = walk.tasks.length;
  const pct = Math.round((doneCount / total) * 100);

  const labelEl = document.getElementById('progress-label');
  const fillEl = document.getElementById('progress-fill');
  if (labelEl) labelEl.textContent = `已完成 ${doneCount} / ${total}`;
  if (fillEl) fillEl.style.width = `${pct}%`;
}

function renderCustomPool() {
  const listEl = document.getElementById('custom-task-list');
  const summaryEl = document.getElementById('pool-summary-text');

  if (summaryEl) {
    summaryEl.textContent = `内置 ${TASK_LIBRARY.length} 条 · 私藏 ${state.customTasks.length} 条`;
  }

  if (!listEl) return;

  if (state.customTasks.length === 0) {
    listEl.innerHTML = `
      <li class="empty-editorial">
        <p class="empty-editorial-title">还没有私藏漫游任务</p>
        <p class="empty-editorial-desc">在左侧写下你偏爱的街头小事，下次拆盲盒时它就会悄悄出现。</p>
      </li>
    `;
    return;
  }

  const budgetLabels = {
    '0': '0 元白嫖',
    '20': '20 元小确幸',
    '50': '50 元微奢',
  };

  listEl.innerHTML = state.customTasks
    .map((task) => {
      const cat = getCategoryMeta(task.category);
      return `
        <li class="custom-task-card">
          <div>
            <div class="custom-task-meta">
              <span class="tag-editorial is-terracotta">${cat.index} · ${escapeHtml(cat.name)}</span>
              <span class="tag-editorial">${escapeHtml(budgetLabels[task.budget] || '0 元白嫖')}</span>
            </div>
            <p class="custom-task-title">${escapeHtml(task.title)}</p>
            ${task.desc ? `<p class="custom-task-desc">${escapeHtml(task.desc)}</p>` : ''}
          </div>
          <button
            type="button"
            class="btn-delete-subtle"
            data-delete-custom="${escapeHtml(task.id)}"
            aria-label="删除私藏任务：${escapeHtml(task.title)}"
          >
            删除
          </button>
        </li>
      `;
    })
    .join('');
}

function renderArchive() {
  const listEl = document.getElementById('archive-list');
  const totalWalks = state.archive.length;
  const totalTasks = state.archive.reduce(
    (sum, walk) => sum + walk.tasks.filter((t) => t.done).length,
    0
  );
  const totalSteps = state.archive.reduce((sum, walk) => sum + (walk.estimatedSteps || 0), 0);
  const totalNotes = state.archive.filter((walk) => walk.note && walk.note.trim().length > 0).length;

  document.getElementById('stat-total-walks').textContent = String(totalWalks);
  document.getElementById('stat-total-tasks').textContent = String(totalTasks);
  document.getElementById('stat-total-steps').textContent = totalSteps.toLocaleString('zh-CN');
  document.getElementById('stat-total-notes').textContent = String(totalNotes);

  if (!listEl) return;

  if (state.archive.length === 0) {
    listEl.innerHTML = `
      <div class="empty-editorial">
        <p class="empty-editorial-title">尚未留下漫游足迹</p>
        <p class="empty-editorial-desc">拆开今日散步盲盒并完成盖章存档后，你的每一趟街头漫游都会珍藏在这里。</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = state.archive
    .map((walk) => {
      const doneCount = walk.tasks.filter((t) => t.done).length;
      const durLabel = getOptionMeta('duration', walk.config.duration).label;
      const weatherLabel = getOptionMeta('weather', walk.config.weather).label;
      const moodLabel = getOptionMeta('mood', walk.config.mood).label;
      const budgetLabel = getOptionMeta('budget', walk.config.budget).label;

      return `
        <article class="archive-card">
          <div class="archive-card-top">
            <div class="archive-id-meta">
              <span class="walk-code">${escapeHtml(walk.code)}</span>
              <span class="walk-date-label">${escapeHtml(walk.dateStr)}</span>
            </div>
            <span class="archive-seal-pill">漫游达成 · ${doneCount}/${walk.tasks.length}</span>
          </div>

          <h3 class="archive-title">《${escapeHtml(walk.title)}》</h3>
          <p class="archive-subline">
            先向 ${escapeHtml(walk.compass.directionName)} ${walk.compass.degree}° 走 ${walk.compass.distance} 米 · ${escapeHtml(durLabel)} · ${escapeHtml(weatherLabel)} · ${escapeHtml(moodLabel)} · ${escapeHtml(budgetLabel)}
          </p>

          <ul class="archive-tasks-summary">
            ${walk.tasks
              .map(
                (t) => `
                <li class="archive-task-row ${t.done ? 'is-done' : ''}">
                  <span class="archive-task-mark">${t.done ? '✓' : '○'}</span>
                  <span>${escapeHtml(t.title)}</span>
                </li>
              `
              )
              .join('')}
          </ul>

          ${
            walk.note && walk.note.trim()
              ? `<blockquote class="archive-note-quote">“${escapeHtml(walk.note.trim())}”</blockquote>`
              : ''
          }

          <div class="archive-actions">
            <button
              type="button"
              class="btn-subtle-inline"
              data-export-archive="${escapeHtml(walk.id)}"
            >
              导出复古车票 PNG
            </button>
            <button
              type="button"
              class="btn-delete-subtle"
              data-delete-archive="${escapeHtml(walk.id)}"
            >
              删除记录
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

// ============================================================================
// Actions & Interactions
// ============================================================================
function switchView(viewName) {
  state.currentView = viewName;
  const views = ['generator', 'custom', 'archive'];

  views.forEach((name) => {
    const panel = document.getElementById(`view-${name}`);
    const tab = document.getElementById(`nav-tab-${name}`);
    const isActive = name === viewName;

    if (panel) {
      panel.hidden = !isActive;
      panel.classList.toggle('is-active', isActive);
    }
    if (tab) {
      tab.classList.toggle('is-active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    }
  });

  if (viewName === 'custom') renderCustomPool();
  if (viewName === 'archive') renderArchive();
}

function handleUnboxWalk() {
  if (state.isUnboxing) return;
  state.isUnboxing = true;

  const stageEl = document.getElementById('unboxing-stage');
  const scriptEl = document.getElementById('script-section');
  const newWalk = createWalkScript(state.config);

  const finishReveal = () => {
    if (stageEl) stageEl.hidden = true;
    state.activeWalk = newWalk;
    writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);
    renderWalkScript({ animateCompass: true, animateStamp: false });
    state.isUnboxing = false;

    if (scriptEl) {
      scriptEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
    showToast(`已拆开 ${newWalk.code}，出发吧！`);
  };

  if (prefersReducedMotion()) {
    finishReveal();
    return;
  }

  if (scriptEl) scriptEl.hidden = true;
  if (stageEl) {
    stageEl.hidden = false;
    // Reset CSS animations cleanly on replay
    const env = stageEl.querySelector('.sealed-envelope');
    if (env) {
      env.style.animation = 'none';
      void env.offsetWidth;
      env.style.animation = '';
    }
    stageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  window.setTimeout(finishReveal, 620);
}

function handleRandomizeConfig() {
  Object.keys(CONFIG_OPTIONS).forEach((groupKey) => {
    const picked = pickRandom(CONFIG_OPTIONS[groupKey]);
    if (picked) state.config[groupKey] = picked.id;
  });
  renderConfigurator();
  showToast('已为你随机搭配漫游条件');
}

function handleRespinCompass() {
  if (!state.activeWalk) return;
  const nextCompass = generateCompassData(
    state.activeWalk.config.duration,
    state.activeWalk.compass.degree
  );
  state.activeWalk.compass = nextCompass;
  writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);
  syncActiveWalkToArchiveIfStamped();

  document.getElementById(
    'compass-directive'
  ).textContent = `先向 ${nextCompass.directionName} ${nextCompass.degree}° 走 ${nextCompass.distance} 米`;
  document.getElementById('compass-degree-text').textContent = `方位角 ${nextCompass.degree}°`;
  spinCompassTo(nextCompass.degree, true);
  showToast(`罗盘已转向 ${nextCompass.directionName} ${nextCompass.degree}°`);
}

function handleRerollSingleTask(index) {
  if (!state.activeWalk) return;
  const currentTask = state.activeWalk.tasks[index];
  if (!currentTask) return;

  const excludeIds = new Set(state.activeWalk.tasks.map((t) => t.id));
  const replacement = pickTaskForCategory(currentTask.category, state.activeWalk.config, excludeIds);

  state.activeWalk.tasks[index] = replacement;
  writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);
  syncActiveWalkToArchiveIfStamped();
  renderWalkScript({ animateCompass: false, animateStamp: false });

  // Highlight swapped task row gently
  const itemEl = document.querySelector(`.task-item[data-task-index="${index}"]`);
  if (itemEl) {
    itemEl.classList.add('is-swapping');
    window.setTimeout(() => itemEl.classList.remove('is-swapping'), 380);
  }
  showToast('已为你换上一条新的微任务');
}

function handleToggleTask(index, checked) {
  if (!state.activeWalk || !state.activeWalk.tasks[index]) return;
  state.activeWalk.tasks[index].done = checked;
  writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);

  const itemEl = document.querySelector(`.task-item[data-task-index="${index}"]`);
  if (itemEl) {
    itemEl.classList.toggle('is-done', checked);
  }
  updateProgressUI();

  const allDone = state.activeWalk.tasks.every((t) => t.done);
  if (allDone && !state.activeWalk.stamped) {
    sealAndArchiveWalk({ animateStamp: true, autoTriggered: true });
  } else {
    syncActiveWalkToArchiveIfStamped();
  }
}

function syncActiveWalkToArchiveIfStamped() {
  if (!state.activeWalk || !state.activeWalk.stamped) return;
  const idx = state.archive.findIndex((item) => item.id === state.activeWalk.id);
  const snapshot = JSON.parse(JSON.stringify(state.activeWalk));
  if (idx >= 0) {
    state.archive[idx] = snapshot;
  } else {
    state.archive.unshift(snapshot);
  }
  writeStorage(STORAGE_KEYS.ARCHIVE, state.archive);
  updateNavCounters();
}

function sealAndArchiveWalk({ animateStamp = true, autoTriggered = false } = {}) {
  if (!state.activeWalk) return;
  const wasStamped = state.activeWalk.stamped;
  state.activeWalk.stamped = true;
  writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);

  syncActiveWalkToArchiveIfStamped();
  renderWalkScript({ animateCompass: false, animateStamp: animateStamp && !wasStamped });

  if (autoTriggered) {
    showToast('四项任务全部完成！已盖下「漫游达成」印章并存入足迹');
  } else if (!wasStamped) {
    showToast('已盖下「漫游达成」印章，存入漫游足迹');
  } else {
    showToast('已将最新打卡与路遇笔记同步至漫游足迹');
  }
}

function handleNoteInput(value) {
  if (!state.activeWalk) return;
  state.activeWalk.note = value;
  writeStorage(STORAGE_KEYS.ACTIVE_WALK, state.activeWalk);
  syncActiveWalkToArchiveIfStamped();

  const statusEl = document.getElementById('note-save-status');
  if (statusEl) {
    statusEl.textContent = '已自动保存';
    window.clearTimeout(handleNoteInput._timer);
    handleNoteInput._timer = window.setTimeout(() => {
      statusEl.textContent = '自动暂存';
    }, 1500);
  }
}

function handleAddCustomTask(event) {
  event.preventDefault();
  const titleInput = document.getElementById('custom-task-title');
  const detailInput = document.getElementById('custom-task-detail');
  const categorySelect = document.getElementById('custom-task-category');
  const budgetSelect = document.getElementById('custom-task-budget');

  const title = titleInput.value.trim();
  const desc = detailInput.value.trim();

  if (!title) {
    titleInput.focus();
    showToast('请先写下任务标题');
    return;
  }

  const newTask = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    desc,
    category: categorySelect.value,
    budget: budgetSelect.value,
    createdAt: new Date().toISOString(),
  };

  state.customTasks.unshift(newTask);
  writeStorage(STORAGE_KEYS.CUSTOM_TASKS, state.customTasks);

  titleInput.value = '';
  detailInput.value = '';
  updateNavCounters();
  renderCustomPool();
  showToast('已放进你的散步盲盒，下次抽取时可能会遇见它');
}

function handleDeleteCustomTask(id) {
  state.customTasks = state.customTasks.filter((t) => t.id !== id);
  writeStorage(STORAGE_KEYS.CUSTOM_TASKS, state.customTasks);
  updateNavCounters();
  renderCustomPool();
  showToast('已从私藏任务池移除');
}

function handleDeleteArchiveWalk(id) {
  state.archive = state.archive.filter((w) => w.id !== id);
  writeStorage(STORAGE_KEYS.ARCHIVE, state.archive);
  updateNavCounters();
  renderArchive();
  showToast('已删除该条漫游足迹');
}

// ============================================================================
// Retro Souvenir Ticket Canvas PNG Renderer (880 x 1280)
// ============================================================================
function wrapChineseText(ctx, text, maxWidth, maxLines = 4) {
  const lines = [];
  const paragraphs = String(text || '').split(/\n+/);

  for (const para of paragraphs) {
    let line = '';
    for (const ch of para) {
      const testLine = line + ch;
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
        if (lines.length >= maxLines) break;
      } else {
        line = testLine;
      }
    }
    if (line && lines.length < maxLines) {
      lines.push(line);
    }
    if (lines.length >= maxLines) break;
  }

  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth - 20) {
      lines[maxLines - 1] = `${last.slice(0, -1)}…`;
    }
  }
  return lines;
}

function drawTicketShapePath(ctx, x, y, w, h, perfY) {
  const scallopRadius = 11;
  const scallopStep = 32;
  const notchRadius = 22;

  ctx.beginPath();
  ctx.moveTo(x, y);

  // Top serrated/scalloped edge
  for (let cx = x + 28; cx <= x + w - 28; cx += scallopStep) {
    ctx.lineTo(cx - scallopRadius, y);
    ctx.arc(cx, y, scallopRadius, Math.PI, 0, true);
  }
  ctx.lineTo(x + w, y);

  // Right edge down to perforation notch
  ctx.lineTo(x + w, perfY - notchRadius);
  ctx.arc(x + w, perfY, notchRadius, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h);

  // Bottom serrated/scalloped edge
  for (let cx = x + w - 28; cx >= x + 28; cx -= scallopStep) {
    ctx.lineTo(cx + scallopRadius, y + h);
    ctx.arc(cx, y + h, scallopRadius, 0, Math.PI, true);
  }
  ctx.lineTo(x, y + h);

  // Left edge up to perforation notch
  ctx.lineTo(x, perfY + notchRadius);
  ctx.arc(x, perfY, notchRadius, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
}

function drawMiniCompass(ctx, cx, cy, r, degree) {
  ctx.save();
  ctx.translate(cx, cy);

  // Rings
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#F6F2E9';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#C5BBA8';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r - 7, 0, Math.PI * 2);
  ctx.setLineDash([2, 4]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#DDD6C7';
  ctx.stroke();
  ctx.setLineDash([]);

  // Cardinal labels
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#C85A32';
  ctx.fillText('N', 0, -r + 17);
  ctx.fillStyle = '#8A8276';
  ctx.fillText('E', r - 17, 1);
  ctx.fillText('S', 0, r - 16);
  ctx.fillText('W', -r + 17, 1);

  // Needle rotated to heading
  ctx.rotate((degree * Math.PI) / 180);

  // Terracotta tip
  ctx.beginPath();
  ctx.moveTo(0, -(r - 22));
  ctx.lineTo(6, 0);
  ctx.lineTo(0, -6);
  ctx.lineTo(-6, 0);
  ctx.closePath();
  ctx.fillStyle = '#C85A32';
  ctx.fill();

  // Ink tail
  ctx.beginPath();
  ctx.moveTo(0, r - 24);
  ctx.lineTo(5, 0);
  ctx.lineTo(0, 6);
  ctx.lineTo(-5, 0);
  ctx.closePath();
  ctx.fillStyle = '#645E55';
  ctx.fill();

  // Center pin
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#FBF9F4';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#1E1D1A';
  ctx.stroke();

  ctx.restore();
}

function drawVermilionStamp(ctx, cx, cy, dateStr, isCompleted) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-11 * Math.PI) / 180);
  ctx.globalAlpha = 0.88;

  const size = 122;
  const half = size / 2;

  // Outer seal border
  ctx.strokeStyle = '#B93A26';
  ctx.lineWidth = 4.5;
  ctx.strokeRect(-half, -half, size, size);

  // Inner dashed frame
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(-half + 9, -half + 9, size - 18, size - 18);
  ctx.setLineDash([]);

  // Seal text
  ctx.fillStyle = '#B93A26';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('漫 游', 0, -21);
  ctx.fillText(isCompleted ? '达 成' : '纪 念', 0, 14);

  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillText(dateStr, 0, 42);

  // Subtle vintage paper distress dots over ink
  ctx.fillStyle = '#FBF9F4';
  for (let i = 0; i < 24; i += 1) {
    const rx = ((i * 37) % size) - half;
    const ry = ((i * 53) % size) - half;
    ctx.fillRect(rx, ry, 2, 1.5);
  }

  ctx.restore();
}

function drawDecorativeBarcode(ctx, x, y, width, height, seedStr) {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let cursor = x;
  ctx.fillStyle = '#1E1D1A';
  while (cursor < x + width - 4) {
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    const barW = (Math.abs(hash) % 4) + 1.5;
    const gapW = (Math.abs(hash >>> 4) % 4) + 2;
    if (cursor + barW <= x + width) {
      ctx.fillRect(cursor, y, barW, height);
    }
    cursor += barW + gapW;
  }
}

async function renderTicketCanvas(walk) {
  const canvas = document.getElementById('ticket-canvas');
  if (!canvas || !walk) return;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const ctx = canvas.getContext('2d');
  const W = canvas.width; // 880
  const H = canvas.height; // 1280
  const padX = 44;
  const padY = 28;
  const ticketW = W - padX * 2;
  const ticketH = H - padY * 2;
  const perfY = 1072;

  // Clear transparent canvas backdrop
  ctx.clearRect(0, 0, W, H);

  // Ticket silhouette with warm paper fill
  ctx.save();
  drawTicketShapePath(ctx, padX, padY, ticketW, ticketH, perfY);
  ctx.fillStyle = '#FBF9F4';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#C5BBA8';
  ctx.stroke();
  ctx.clip();

  // Procedural subtle cotton paper grain specks
  ctx.fillStyle = 'rgba(100, 94, 85, 0.035)';
  for (let i = 0; i < 600; i += 1) {
    const gx = padX + ((i * 197) % ticketW);
    const gy = padY + ((i * 313) % ticketH);
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Editorial inner double border
  const innerX = padX + 26;
  const innerW = ticketW - 52;
  ctx.strokeStyle = '#1E1D1A';
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, padY + 26, innerW, perfY - padY - 50);

  ctx.strokeStyle = '#DDD6C7';
  ctx.lineWidth = 1;
  ctx.strokeRect(innerX + 6, padY + 32, innerW - 12, perfY - padY - 62);

  // Header band inside ticket
  const contentX = innerX + 32;
  const contentW = innerW - 64;
  let cursorY = padY + 72;

  ctx.fillStyle = '#C85A32';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('CITY WALK SOUVENIR TICKET · 都市漫游车票', contentX, cursorY);

  // Walk code badge on top right
  ctx.fillStyle = '#1E1D1A';
  ctx.fillRect(contentX + contentW - 178, cursorY - 21, 178, 29);
  ctx.fillStyle = '#FBF9F4';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(walk.code, contentX + contentW - 89, cursorY - 1);

  cursorY += 30;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#645E55';
  ctx.font = '400 17px "Noto Sans SC", sans-serif';
  ctx.fillText(walk.dateStr, contentX, cursorY);

  // Divider line
  cursorY += 18;
  ctx.strokeStyle = '#DDD6C7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentX, cursorY);
  ctx.lineTo(contentX + contentW, cursorY);
  ctx.stroke();

  // Poetic Walk Title
  cursorY += 46;
  ctx.fillStyle = '#1E1D1A';
  ctx.font = '700 33px "Noto Serif SC", "Songti SC", serif';
  const titleLines = wrapChineseText(ctx, `《${walk.title}》`, contentW, 2);
  titleLines.forEach((line) => {
    ctx.fillText(line, contentX, cursorY);
    cursorY += 42;
  });

  // Condition editorial tags
  cursorY += 4;
  const tags = [
    getOptionMeta('duration', walk.config.duration).label,
    getOptionMeta('weather', walk.config.weather).label,
    getOptionMeta('mood', walk.config.mood).label,
    getOptionMeta('budget', walk.config.budget).label,
  ];
  let tagX = contentX;
  ctx.font = '500 15px "Noto Sans SC", sans-serif';
  tags.forEach((tag) => {
    const tw = ctx.measureText(tag).width + 22;
    ctx.fillStyle = '#F6F2E9';
    ctx.fillRect(tagX, cursorY - 20, tw, 30);
    ctx.strokeStyle = '#C5BBA8';
    ctx.lineWidth = 1;
    ctx.strokeRect(tagX, cursorY - 20, tw, 30);
    ctx.fillStyle = '#645E55';
    ctx.fillText(tag, tagX + 11, cursorY - 1);
    tagX += tw + 10;
  });

  // Compass & Specs Box
  cursorY += 26;
  const boxH = 136;
  ctx.fillStyle = '#F6F2E9';
  ctx.fillRect(contentX, cursorY, contentW, boxH);
  ctx.strokeStyle = '#DDD6C7';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(contentX, cursorY, contentW, boxH);

  // Mini Vector Compass on left of box
  drawMiniCompass(ctx, contentX + 74, cursorY + boxH / 2, 50, walk.compass.degree);

  // Direction & BGM text on right of compass
  const textColX = contentX + 148;
  const textColW = contentW - 166;
  ctx.fillStyle = '#8A8276';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText('DEPARTURE BEARING · 起步航向', textColX, cursorY + 32);

  ctx.fillStyle = '#1E1D1A';
  ctx.font = '700 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(
    `先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米`,
    textColX,
    cursorY + 64
  );

  ctx.fillStyle = '#645E55';
  ctx.font = '400 15px "Noto Sans SC", sans-serif';
  const bgmLines = wrapChineseText(ctx, `BGM：${walk.bgm}`, textColW, 1);
  ctx.fillText(bgmLines[0] || '', textColX, cursorY + 95);

  ctx.fillStyle = '#4A6B53';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText(
    `EST. ${walk.estimatedSteps.toLocaleString('zh-CN')} STEPS`,
    textColX,
    cursorY + 120
  );

  // Mission Checklist Section
  cursorY += boxH + 34;
  const doneCount = walk.tasks.filter((t) => t.done).length;
  ctx.fillStyle = '#8A8276';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText(`WALK CHECKLIST · 漫游任务 (${doneCount}/${walk.tasks.length})`, contentX, cursorY);

  cursorY += 20;
  walk.tasks.forEach((task) => {
    const cat = getCategoryMeta(task.category);
    const boxY = cursorY;

    // Checkbox icon
    if (task.done) {
      ctx.fillStyle = '#4A6B53';
      ctx.fillRect(contentX, boxY, 21, 21);
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(contentX + 4.5, boxY + 10.5);
      ctx.lineTo(contentX + 9, boxY + 15.5);
      ctx.lineTo(contentX + 16.5, boxY + 6);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#C5BBA8';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(contentX, boxY, 21, 21);
    }

    // Category tag + title
    ctx.fillStyle = '#C85A32';
    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.fillText(`${cat.index} ${cat.name}`, contentX + 32, boxY + 15);

    ctx.fillStyle = task.done ? '#1E1D1A' : '#645E55';
    ctx.font = '600 18px "Noto Serif SC", "Songti SC", serif';
    const taskTitleLines = wrapChineseText(ctx, task.title, contentW - 34, 2);
    let innerY = boxY + 39;
    taskTitleLines.forEach((line) => {
      ctx.fillText(line, contentX + 32, innerY);
      innerY += 25;
    });

    cursorY = Math.max(boxY + 56, innerY + 6);
  });

  // Field Note Section (clamped cleanly above perforation line)
  const noteTopY = Math.min(Math.max(cursorY + 10, 796), 838);
  ctx.strokeStyle = '#DDD6C7';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX, noteTopY);
  ctx.lineTo(contentX + contentW, noteTopY);
  ctx.stroke();

  ctx.fillStyle = '#8A8276';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText('STREET FIELD NOTE · 今日路遇笔记', contentX, noteTopY + 28);

  const noteText =
    walk.note && walk.note.trim()
      ? walk.note.trim()
      : '有些微小的城市风景，留在了今天的步履与微风里。';
  ctx.fillStyle = '#1E1D1A';
  ctx.font = '400 18px "Noto Serif SC", "Songti SC", serif';
  const noteLines = wrapChineseText(ctx, `“${noteText}”`, contentW - 156, 4);
  let noteLineY = noteTopY + 60;
  noteLines.forEach((line) => {
    ctx.fillText(line, contentX, noteLineY);
    noteLineY += 30;
  });

  // Draw Retro Vermilion Stamp at bottom-right of main body
  drawVermilionStamp(
    ctx,
    contentX + contentW - 72,
    noteTopY + 102,
    walk.stampDateStr,
    Boolean(walk.stamped || doneCount === walk.tasks.length)
  );

  // Dashed Perforation Tear Line
  ctx.save();
  ctx.strokeStyle = '#B8AD99';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(padX + 26, perfY);
  ctx.lineTo(padX + ticketW - 26, perfY);
  ctx.stroke();
  ctx.restore();

  // Bottom Stub Content
  const stubY = perfY + 48;
  ctx.fillStyle = '#1E1D1A';
  ctx.font = '700 23px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('步履盲盒 · 都市漫游纪念票根', contentX, stubY);

  ctx.fillStyle = '#645E55';
  ctx.font = '400 13px "IBM Plex Mono", monospace';
  ctx.fillText('VALID FOR ONE SERENDIPITOUS CITY WALK', contentX, stubY + 28);
  ctx.fillText(`SERIAL ${walk.code}  /  ${walk.stampDateStr}`, contentX, stubY + 52);

  // Decorative Barcode on right of stub
  drawDecorativeBarcode(ctx, contentX + contentW - 210, perfY + 34, 210, 66, walk.code + walk.id);

  ctx.restore();
}

async function openTicketModal(walk) {
  if (!walk) return;
  state.ticketTargetWalk = walk;
  const modal = document.getElementById('ticket-modal');
  const titleEl = document.getElementById('ticket-modal-title');
  if (titleEl) {
    titleEl.textContent = `${walk.code} · 复古漫游车票`;
  }
  if (modal) {
    modal.hidden = false;
  }
  await renderTicketCanvas(walk);
}

function closeTicketModal() {
  const modal = document.getElementById('ticket-modal');
  if (modal) modal.hidden = true;
}

function downloadTicketPng() {
  const canvas = document.getElementById('ticket-canvas');
  const walk = state.ticketTargetWalk;
  if (!canvas || !walk) return;

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `city-walk-${walk.code}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast(`已下载复古车票 city-walk-${walk.code}.png`);
}

// ============================================================================
// Event Wiring & Bootstrap
// ============================================================================
function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      switchView(tab.dataset.view);
    });
  });

  // Configurator option buttons (delegated)
  const configSection = document.getElementById('configurator-section');
  if (configSection) {
    configSection.addEventListener('click', (event) => {
      const btn = event.target.closest('.option-btn');
      if (!btn) return;
      const { group, value } = btn.dataset;
      if (group && value) {
        state.config[group] = value;
        renderConfigurator();
      }
    });
  }

  // Randomize config & unbox buttons
  document.getElementById('btn-random-config')?.addEventListener('click', handleRandomizeConfig);
  document.getElementById('btn-unbox')?.addEventListener('click', handleUnboxWalk);
  document.getElementById('btn-redraw-all')?.addEventListener('click', handleUnboxWalk);
  document.getElementById('btn-respin-compass')?.addEventListener('click', handleRespinCompass);

  // Task checklist checkboxes & per-task reroll (delegated)
  const taskListEl = document.getElementById('task-list');
  if (taskListEl) {
    taskListEl.addEventListener('change', (event) => {
      const checkbox = event.target.closest('.task-checkbox');
      if (!checkbox) return;
      handleToggleTask(Number(checkbox.dataset.taskIndex), checkbox.checked);
    });

    taskListEl.addEventListener('click', (event) => {
      const rerollBtn = event.target.closest('.btn-reroll-task');
      if (!rerollBtn) return;
      handleRerollSingleTask(Number(rerollBtn.dataset.rerollIndex));
    });
  }

  // Field Note input
  document.getElementById('walk-note-input')?.addEventListener('input', (event) => {
    handleNoteInput(event.target.value);
  });

  // Stamp / Finish & Ticket Export buttons
  document.getElementById('btn-finish-walk')?.addEventListener('click', () => {
    sealAndArchiveWalk({ animateStamp: true, autoTriggered: false });
  });
  document.getElementById('btn-preview-ticket')?.addEventListener('click', () => {
    openTicketModal(state.activeWalk);
  });

  // Custom task pool form & delete delegation
  document.getElementById('custom-task-form')?.addEventListener('submit', handleAddCustomTask);
  document.getElementById('custom-task-list')?.addEventListener('click', (event) => {
    const delBtn = event.target.closest('[data-delete-custom]');
    if (!delBtn) return;
    handleDeleteCustomTask(delBtn.dataset.deleteCustom);
  });

  // Archive list delegation (export ticket or delete)
  document.getElementById('archive-list')?.addEventListener('click', (event) => {
    const exportBtn = event.target.closest('[data-export-archive]');
    if (exportBtn) {
      const walk = state.archive.find((w) => w.id === exportBtn.dataset.exportArchive);
      if (walk) openTicketModal(walk);
      return;
    }

    const delBtn = event.target.closest('[data-delete-archive]');
    if (delBtn) {
      handleDeleteArchiveWalk(delBtn.dataset.deleteArchive);
    }
  });

  // Ticket preview modal controls
  document.getElementById('btn-close-ticket-modal')?.addEventListener('click', closeTicketModal);
  document.getElementById('btn-download-ticket')?.addEventListener('click', downloadTicketPng);
  document.getElementById('ticket-modal')?.addEventListener('click', (event) => {
    if (event.target.id === 'ticket-modal') {
      closeTicketModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeTicketModal();
    }
  });
}

function init() {
  state.customTasks = readStorage(STORAGE_KEYS.CUSTOM_TASKS, []);
  state.archive = readStorage(STORAGE_KEYS.ARCHIVE, []);
  state.activeWalk = readStorage(STORAGE_KEYS.ACTIVE_WALK, null);

  if (state.activeWalk && state.activeWalk.config) {
    state.config = { ...state.config, ...state.activeWalk.config };
  }

  renderMasthead();
  renderConfigurator();
  renderCustomPool();
  renderArchive();

  if (state.activeWalk) {
    renderWalkScript({ animateCompass: false, animateStamp: false });
  }

  bindEvents();
}

document.addEventListener('DOMContentLoaded', init);
