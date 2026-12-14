/**
 * 步履盲盒 · 今日盲盒视图
 * 首屏、盲盒、条件配置器、开盒仪式与漫游剧本。
 */
import {
  $,
  icon,
  escapeHtml,
  pickRandom,
  formatClock,
  formatDurationCN,
  formatNumber,
  dateKey,
  prefersReducedMotion,
  haptic,
  sleep,
  debounce,
  on,
  emit,
} from '../utils.js';
import { state, persist } from '../store.js';
import { CONFIG_OPTIONS, TASK_CATEGORIES, TASK_LIBRARY, NOTE_PROMPTS, CONFIG_PRESETS } from '../data.js';
import {
  createWalkScript,
  createDailyWalkScript,
  rerollTask,
  generateCompassData,
  getOptionMeta,
  getCategoryMeta,
} from '../matcher.js';
import { createCompass, startLiveHeading, stopLiveHeading, isLiveHeadingActive, angleDelta } from '../compass.js';
import { createTimer } from '../timer.js';
import { detectCurrentWeather, weatherByTime } from '../weather.js';
import { boxArtSvg } from '../boxart.js';
import { computeStats, evaluateAchievements } from '../achievements.js';
import { showToast, confirmDialog, bindRadioGroupKeys } from '../ui.js';
import { playClick, playCheck, playCompass, playUnbox, playStamp, playTrophy } from '../sound.js';
import { compressPhotoFile } from '../photo.js';
import { buildShareUrl } from '../share.js';
import {
  AMBIENT_SCENES,
  isAmbientPlaying,
  getAmbientScene,
  getAmbientVolume,
  setAmbientVolume,
  startAmbient,
  stopAmbient,
  setAmbientScene,
} from '../ambient.js';
import { startRouteTracking, stopRouteTracking, isRouteTracking, renderRouteSvg, formatDistance } from '../route.js';
import { mountFocusMode, openFocusMode, syncFocusClock, syncFocusMode } from '../focus-mode.js';
import { openTicketModal } from '../ticket-modal.js';

const OPTION_ICONS = {
  duration: { '15m': 'timer', '30m': 'clock', '60m': 'clock', halfday: 'calendar' },
  weather: { sunny: 'sun', cloudy: 'cloud', rainy: 'rain', sunset: 'sunset', night: 'moon' },
  mood: { blank: 'wind', inspire: 'bulb', introvert: 'eye', curious: 'search', unwind: 'leaf' },
  budget: { '0': 'footprints', '20': 'coffee', '50': 'gift' },
};

const PLANNED_MINUTES = { '15m': 15, '30m': 30, '60m': 60, halfday: 240 };
const RING_LENGTH = 238.76;
const DEFAULT_DOC_TITLE = document.title || '步履盲盒 · 城市散步盲盒生成器';

let compass = null;
let liveHeading = null;
let wasAligned = false;
let countdownTimer = null;
let lastDateKey = dateKey();
let lastSavedSec = 0;
let noteDirty = false;

const timer = createTimer({
  onTick: (sec, targetSec) => {
    updateTimerUI(sec, targetSec);
    // 计时进行中每 10 秒落一次盘（避免 250ms tick 内重复写入）
    const whole = Math.floor(sec);
    if (timer.running && state.activeWalk && whole >= lastSavedSec + 10) {
      lastSavedSec = whole;
      state.activeWalk.elapsedSec = whole;
      persist.activeWalk();
    }
  },
  onReach: () => {
    haptic([30, 60, 30]);
    showToast('到计划的时长了，慢慢走回去就好', { iconName: 'timer', duration: 4200 });
  },
});

function flushTimerIfRunning() {
  if (!timer.running || !state.activeWalk) return;
  const whole = Math.floor(timer.elapsed);
  if (whole !== lastSavedSec) {
    lastSavedSec = whole;
    state.activeWalk.elapsedSec = whole;
    persist.activeWalk();
  }
}

function flushNoteIfDirty() {
  if (!noteDirty || !state.activeWalk) return;
  noteDirty = false;
  persist.activeWalk();
  syncToArchive();
}

// ============================================================================
// 挂载
// ============================================================================
export function mountGenerator() {
  $$boxArt();
  renderPresets();
  renderConfigurator();
  renderNotePrompts();
  renderAmbientControls();
  renderDailyState();
  bindConfigurator();
  bindScript();
  bindDaily();
  mountFocusMode({
    onToggleTimer: () => $('#btn-timer-toggle')?.click(),
    onToggleTask: (idx, checked) => toggleTask(idx, checked),
    onStamp: () => {
      flushNoteIfDirty();
      sealWalk();
    },
    getTimerState: () => ({ elapsed: timer.elapsed, running: timer.running }),
  });

  $('#btn-jump-script')?.addEventListener('click', () => {
    $('#script-section')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushTimerIfRunning();
      flushNoteIfDirty();
      if (isLiveHeadingActive()) stopLive();
    }
  });
  window.addEventListener('pagehide', () => {
    flushTimerIfRunning();
    flushNoteIfDirty();
    stopAmbient();
    stopRouteTracking();
  });
  on('view:changed', ({ to }) => {
    if (to !== 'generator' && isLiveHeadingActive()) stopLive();
    if (to === 'generator' && state.activeWalk) {
      renderNote();
      renderRouteCard();
    }
  });
  on('config:apply', (cfg) => {
    if (!cfg || typeof cfg !== 'object') return;
    ['duration', 'weather', 'mood', 'budget'].forEach((key) => {
      if (cfg[key] && CONFIG_OPTIONS[key]?.some((o) => o.id === cfg[key])) {
        state.config[key] = cfg[key];
      }
    });
    renderConfigurator();
    window.setTimeout(() => {
      $('#configurator')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }, 60);
    showToast('已载入上次漫游条件，点一下即可再出发', { iconName: 'refresh' });
  });
  on('walk:load-shared', (sharedWalk) => {
    if (!sharedWalk) return;
    stopRouteTracking();
    state.activeWalk = sharedWalk;
    if (sharedWalk.config) state.config = { ...state.config, ...sharedWalk.config };
    persist.activeWalk();
    renderConfigurator();
    renderWalkScript({ animateCompass: true, animateStamp: false });
    playUnbox();
    $('#script-section')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    showToast(`已拆开好友分享的 ${sharedWalk.code}，出发吧！`, { iconName: 'box' });
  });
  on('shortcut:random', () => {
    randomizeConfig();
    playClick();
  });
  on('shortcut:focus', () => {
    if (state.activeWalk) openFocusMode();
  });
  on('shortcut:timer', () => {
    $('#btn-timer-toggle')?.click();
  });

  const countEl = $('#hero-task-count');
  if (countEl) countEl.textContent = String(TASK_LIBRARY.length);

  if (state.activeWalk) {
    renderWalkScript({ animateCompass: false, animateStamp: false });
  } else {
    $('#script-section').hidden = true;
    renderActiveBanner();
  }

  startDailyCountdown();
}

/** 外部数据变更（导入备份、清空数据）后刷新整个视图 */
export function refreshGenerator() {
  renderConfigurator();
  renderDailyState();
  if (state.activeWalk) {
    renderWalkScript({ animateCompass: false, animateStamp: false });
  } else {
    timer.pause();
    stopLive();
    $('#script-section').hidden = true;
    renderActiveBanner();
  }
}

function renderActiveBanner() {
  const banner = $('#active-walk-banner');
  if (!banner) return;
  const walk = state.activeWalk;
  if (!walk) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.classList.toggle('is-stamped', Boolean(walk.stamped));
  const done = walk.tasks.filter((t) => t.done).length;
  const codeEl = $('#banner-walk-code');
  const titleEl = $('#banner-walk-title');
  const progressEl = $('#banner-walk-progress');
  if (codeEl) codeEl.textContent = walk.code;
  if (titleEl) titleEl.textContent = `《${walk.title}》`;
  if (progressEl) progressEl.textContent = walk.stamped ? `已盖章 · ${done}/${walk.tasks.length}` : `${done} / ${walk.tasks.length}`;
}

function $$boxArt() {
  document.querySelectorAll('.js-box-art').forEach((node, index) => {
    node.innerHTML = boxArtSvg(`box${index}`);
  });
}

// ============================================================================
// 配置器
// ============================================================================
function renderConfigurator() {
  Object.keys(CONFIG_OPTIONS).forEach((groupKey) => {
    const container = $(`#opt-${groupKey}`);
    if (!container) return;
    container.innerHTML = CONFIG_OPTIONS[groupKey]
      .map((opt) => {
        const selected = state.config[groupKey] === opt.id;
        const iconName = (OPTION_ICONS[groupKey] && OPTION_ICONS[groupKey][opt.id]) || 'sparkles';
        return `
          <button
            type="button"
            id="opt-${groupKey}-${opt.id}"
            class="option-btn${selected ? ' is-selected' : ''}"
            role="radio"
            aria-checked="${selected}"
            data-group="${groupKey}"
            data-value="${opt.id}"
          >
            <span class="option-btn-title">${icon(iconName)}${escapeHtml(opt.label)}</span>
            ${opt.sub ? `<span class="option-btn-sub">${escapeHtml(opt.sub)}</span>` : ''}
          </button>`;
      })
      .join('');
  });
  renderSummary();
}

function renderSummary() {
  const el = $('#config-summary');
  if (!el) return;
  const labels = ['duration', 'weather', 'mood', 'budget'].map((key) => getOptionMeta(key, state.config[key]).label);
  // 每项单独包一层不折行，窄屏时只在分隔点换行
  el.innerHTML = `已选：<strong>${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join(' · ')}</strong>`;
}

function randomizeConfig({ silent = false } = {}) {
  Object.keys(CONFIG_OPTIONS).forEach((groupKey) => {
    const picked = pickRandom(CONFIG_OPTIONS[groupKey]);
    if (picked) state.config[groupKey] = picked.id;
  });
  renderConfigurator();
  if (!silent) showToast('已为你随机搭配漫游条件', { iconName: 'dice' });
}

function renderPresets() {
  const container = $('#config-presets');
  if (!container) return;
  container.innerHTML = CONFIG_PRESETS.map(
    (preset) =>
      `<button type="button" class="preset-chip" data-preset="${escapeHtml(preset.id)}">${icon(preset.icon)}<span>${escapeHtml(preset.label)}</span></button>`
  ).join('');
}

function renderNotePrompts() {
  const container = $('#note-prompts');
  if (!container) return;
  container.innerHTML = NOTE_PROMPTS.map(
    (item, idx) =>
      `<button type="button" class="note-prompt-chip" data-note-prompt="${idx}">${escapeHtml(item.label)}</button>`
  ).join('');
}

function renderAmbientControls() {
  const list = $('#ambient-scenes');
  const toggleBtn = $('#btn-ambient-toggle');
  const volInput = $('#ambient-volume');
  const active = getAmbientScene();
  const playing = isAmbientPlaying();

  if (list) {
    list.innerHTML = AMBIENT_SCENES.map(
      (scene) =>
        `<button type="button" class="ambient-chip${scene.id === active ? ' is-active' : ''}" data-ambient-scene="${scene.id}" aria-pressed="${scene.id === active}">${escapeHtml(scene.label)}</button>`
    ).join('');
  }
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(playing));
    toggleBtn.innerHTML = playing ? `${icon('pause')}<span>停止音景</span>` : `${icon('play')}<span>开启音景</span>`;
  }
  if (volInput) volInput.value = String(Math.round(getAmbientVolume() * 100));
}

function bindConfigurator() {
  const section = $('#configurator');
  bindRadioGroupKeys(section, '.option-btn');
  section?.addEventListener('click', (event) => {
    const presetBtn = event.target.closest('[data-preset]');
    if (presetBtn) {
      const preset = CONFIG_PRESETS.find((p) => p.id === presetBtn.dataset.preset);
      if (preset) {
        state.config = { ...state.config, ...preset.config };
        haptic(8);
        playClick();
        renderConfigurator();
        showToast(`已切换至「${preset.label}」场景`, { iconName: preset.icon, duration: 2200 });
      }
      return;
    }
    const btn = event.target.closest('.option-btn');
    if (!btn) return;
    const { group, value } = btn.dataset;
    if (!group || !value || state.config[group] === value) return;
    state.config[group] = value;
    haptic(8);
    playClick();
    renderConfigurator();
  });

  $('#btn-random-config')?.addEventListener('click', () => randomizeConfig());
  $('#btn-auto-weather')?.addEventListener('click', handleAutoWeather);

  const safeUnbox = async () => {
    if (state.isUnboxing) return;
    if (!(await confirmDiscardProgress())) return;
    unbox();
  };

  $('#btn-unbox')?.addEventListener('click', safeUnbox);
  $('#btn-unbox-footer')?.addEventListener('click', safeUnbox);
  $('#blind-box')?.addEventListener('click', safeUnbox);
  $('#btn-quick-random')?.addEventListener('click', async () => {
    if (state.isUnboxing) return;
    if (!(await confirmDiscardProgress())) return;
    randomizeConfig({ silent: true });
    unbox();
  });
}

async function handleAutoWeather() {
  const btn = $('#btn-auto-weather');
  if (!btn || btn.classList.contains('is-loading')) return;
  btn.classList.add('is-loading');

  try {
    const result = await detectCurrentWeather({ force: Boolean(state.weatherInfo) });
    state.config.weather = result.id;
    state.weatherInfo = result;
    renderConfigurator();
    const meta = getOptionMeta('weather', result.id);
    const temp = result.tempC !== null ? ` · ${result.tempC}°C` : '';
    const labelEl = btn.querySelector('span');
    if (labelEl) labelEl.textContent = result.tempC !== null ? `${meta.label} · ${result.tempC}°C` : meta.label;
    showToast(`已按此刻天气选择：${meta.label}${temp}`, { iconName: OPTION_ICONS.weather[result.id], duration: 3600 });
  } catch {
    const byTime = weatherByTime();
    if (byTime.id && byTime.id !== state.config.weather) {
      state.config.weather = byTime.id;
      renderConfigurator();
      showToast(`拿不到定位，已按时间选择：${getOptionMeta('weather', byTime.id).label}`, { iconName: 'info' });
    } else {
      showToast('拿不到定位和实时天气，手动选一个吧', { iconName: 'info' });
    }
  } finally {
    btn.classList.remove('is-loading');
  }
}

// ============================================================================
// 每日限定盒
// ============================================================================
function renderDailyState() {
  const btn = $('#btn-daily-box');
  if (!btn) return;
  const opened = state.daily.lastOpenedKey === dateKey();
  btn.querySelector('span').textContent = opened ? '重温今日限定' : '拆今日限定';
}

function updateCountdown() {
  const now = new Date();
  const currentKey = dateKey(now);
  if (currentKey !== lastDateKey) {
    lastDateKey = currentKey;
    renderDailyState();
    emit('date:changed');
  }
  const el = $('#daily-countdown');
  if (!el) return;
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diff = Math.max(0, Math.floor((next - now) / 1000));
  const h = String(Math.floor(diff / 3600)).padStart(2, '0');
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
  const s = String(diff % 60).padStart(2, '0');
  el.textContent = `距下一盒 ${h}:${m}:${s}`;
}

function startDailyCountdown() {
  window.clearInterval(countdownTimer);
  updateCountdown();
  countdownTimer = window.setInterval(updateCountdown, 1000);
}

function bindDaily() {
  $('#btn-daily-box')?.addEventListener('click', async () => {
    if (state.isUnboxing) return;
    const key = dateKey();
    if (state.activeWalk && state.activeWalk.daily && state.activeWalk.dailyKey === key) {
      $('#script-section')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      showToast('你已经在今天的限定剧本里啦', { iconName: 'gift' });
      return;
    }
    const archivedDaily = state.archive.find((w) => w.daily && w.dailyKey === key);
    if (archivedDaily) {
      if (!(await confirmDiscardProgress())) return;
      state.activeWalk = JSON.parse(JSON.stringify(archivedDaily));
      persist.activeWalk();
      renderWalkScript({ animateCompass: false, animateStamp: false });
      $('#script-section')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      showToast('已调出今天已存档的限定剧本', { iconName: 'gift' });
      return;
    }
    if (!(await confirmDiscardProgress())) return;
    unbox({ daily: true });
  });
}

// ============================================================================
// 开盒
// ============================================================================
function hasUnsavedProgress() {
  const walk = state.activeWalk;
  if (!walk || walk.stamped) return false;
  return walk.tasks.some((t) => t.done) || Boolean(walk.note && walk.note.trim());
}

async function confirmDiscardProgress() {
  if (!hasUnsavedProgress()) return true;
  return confirmDialog({
    title: '换一盒新剧本？',
    message: '当前这盒还有没盖章存档的进度（已勾选的任务或笔记），换盒后会被覆盖。',
    confirmText: '换一盒',
    danger: true,
  });
}

async function unbox({ daily = false, lockedByCategory = null } = {}) {
  if (state.isUnboxing) return;
  state.isUnboxing = true;

  const key = dateKey();
  const walk = daily ? createDailyWalkScript(key) : createWalkScript(state.config, { lockedByCategory });
  if (daily) {
    state.daily.lastOpenedKey = key;
    persist.daily();
    renderDailyState();
  }

  const keptCount = !daily && lockedByCategory ? lockedByCategory.size : 0;
  const reveal = () => {
    stopRouteTracking();
    state.activeWalk = walk;
    persist.activeWalk();
    renderWalkScript({ animateCompass: true, animateStamp: false });
    const section = $('#script-section');
    section?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    const msg = keptCount > 0 ? `已拆开 ${walk.code}（保留了 ${keptCount} 条锁定任务）` : `已拆开 ${walk.code}，出发吧！`;
    showToast(msg, { iconName: 'box' });
  };

  const overlay = $('#unbox-overlay');
  const stage = overlay ? overlay.querySelector('.blind-box--stage') : null;

  if (!overlay || !stage || prefersReducedMotion()) {
    playUnbox();
    reveal();
    state.isUnboxing = false;
    return;
  }

  overlay.hidden = false;
  stage.classList.remove('is-open', 'is-shaking');
  await sleep(80);
  stage.classList.add('is-shaking');
  haptic([12, 40, 12, 40, 12]);
  await sleep(640);
  stage.classList.remove('is-shaking');
  stage.classList.add('is-open');
  playUnbox();
  await sleep(900);

  reveal();
  overlay.classList.add('is-leaving');
  await sleep(360);
  overlay.hidden = true;
  overlay.classList.remove('is-leaving');
  stage.classList.remove('is-open');
  state.isUnboxing = false;
}

// ============================================================================
// 剧本渲染
// ============================================================================
function plannedSec(durationId) {
  return (PLANNED_MINUTES[durationId] || 30) * 60;
}

function plannedLabel(durationId) {
  return getOptionMeta('duration', durationId).label;
}

function renderWalkScript({ animateCompass = false, animateStamp = false } = {}) {
  const section = $('#script-section');
  const walk = state.activeWalk;
  if (!section) return;
  if (!walk) {
    section.hidden = true;
    return;
  }
  section.hidden = false;

  $('#walk-code').textContent = walk.code;
  $('#walk-date').textContent = walk.dateStr;
  $('#walk-title').textContent = `《${walk.title}》`;
  $('#walk-daily-badge').hidden = !walk.daily;

  $('#walk-tags').innerHTML = ['duration', 'weather', 'mood', 'budget']
    .map((key) => {
      const meta = getOptionMeta(key, walk.config[key]);
      const iconName = (OPTION_ICONS[key] && OPTION_ICONS[key][meta.id]) || 'sparkles';
      return `<span class="tag">${icon(iconName)}${escapeHtml(meta.label)}</span>`;
    })
    .join('');

  if (!compass) compass = createCompass($('#compass-mount'));
  compass.setTarget(walk.compass.degree, animateCompass);
  updateCompassCopy();

  $('#walk-bgm').textContent = walk.bgm;
  $('#walk-steps').textContent = `约 ${formatNumber(walk.estimatedSteps)} 步`;
  $('#walk-tip').textContent = walk.startTip;

  timer.pause();
  lastSavedSec = Math.floor(walk.elapsedSec || 0);
  timer.setTarget(plannedSec(walk.config.duration));
  timer.setElapsed(lastSavedSec);
  updateTimerButton();

  renderTasks();
  renderNote();
  renderRouteCard();
  renderStamp({ animate: animateStamp });
  updateFinishButton();
  renderActiveBanner();
  syncFocusMode();

  if (liveHeading !== null) updateLiveHint();
}

function updateCompassCopy() {
  const walk = state.activeWalk;
  if (!walk) return;
  $('#compass-directive').textContent = `先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米`;
}

function renderTasks() {
  const walk = state.activeWalk;
  const list = $('#task-list');
  if (!walk || !list) return;

  list.innerHTML = walk.tasks
    .map((task, idx) => {
      const cat = getCategoryMeta(task.category);
      const checkId = `task-check-${idx}`;
      const locked = Boolean(task.locked);
      return `
        <li class="task-item${task.done ? ' is-done' : ''}${locked ? ' is-locked' : ''}" data-task-index="${idx}">
          <input
            type="checkbox"
            id="${checkId}"
            class="task-check"
            data-task-index="${idx}"
            ${task.done ? 'checked' : ''}
            aria-label="完成任务：${escapeHtml(task.title)}"
          />
          <div class="task-body">
            <div class="task-meta-line">
              <span class="task-category-tag">${cat.index} · ${escapeHtml(cat.name)}</span>
              ${task.isCustom ? '<span class="task-custom-badge">我的私藏</span>' : ''}
              ${locked ? '<span class="task-locked-badge">已锁定</span>' : ''}
            </div>
            <label for="${checkId}" class="task-title">${escapeHtml(task.title)}</label>
            <p class="task-desc">${escapeHtml(task.desc)}</p>
          </div>
          <div class="task-actions">
            <button
              type="button"
              class="btn btn-quiet btn-sm task-lock${locked ? ' is-active' : ''}"
              data-lock-index="${idx}"
              aria-pressed="${locked}"
              aria-label="${locked ? '解锁' : '锁定'}${escapeHtml(cat.name)}任务（换一盒时保留）"
              title="${locked ? '取消锁定' : '锁定此任务，换一盒时保留'}"
            >
              ${icon(locked ? 'lock' : 'unlock')}
            </button>
            <button
              type="button"
              class="btn btn-quiet btn-sm task-reroll"
              data-reroll-index="${idx}"
              aria-label="换一条${escapeHtml(cat.name)}任务"
              ${locked ? 'disabled' : ''}
            >
              ${icon('refresh')}<span>换一条</span>
            </button>
          </div>
        </li>`;
    })
    .join('');

  updateProgress();
}

function updateProgress() {
  const walk = state.activeWalk;
  if (!walk) return;
  const done = walk.tasks.filter((t) => t.done).length;
  const total = walk.tasks.length || 1;
  $('#progress-label').textContent = `已完成 ${done} / ${walk.tasks.length}`;
  $('#progress-fill').style.width = `${Math.round((done / total) * 100)}%`;
  renderActiveBanner();
}

function updateNoteCount(length = 0) {
  const el = $('#note-count');
  if (el) el.textContent = `${length} / 240`;
}

function renderNote() {
  const walk = state.activeWalk;
  const input = $('#walk-note');
  if (!walk || !input) return;
  const text = walk.note || '';
  if (input.value !== text) input.value = text;
  const placeInput = $('#walk-place');
  if (placeInput && placeInput.value !== (walk.place || '')) {
    placeInput.value = walk.place || '';
  }
  updateNoteCount(text.length);
  renderPhotoPreview();
}

function renderRouteCard() {
  const walk = state.activeWalk;
  const preview = $('#route-preview');
  const meta = $('#route-meta');
  const toggleBtn = $('#btn-route-toggle');
  const clearBtn = $('#btn-route-clear');
  if (!walk || !preview) return;

  const tracking = isRouteTracking();
  const hasPoints = Boolean(walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 0);

  if (hasPoints) {
    preview.innerHTML = renderRouteSvg(walk.route, { width: 220, height: 88 });
    preview.classList.add('has-route');
  } else {
    preview.innerHTML = `<span class="route-empty">${tracking ? '正在等待 GPS 定位信号…' : '开启后仅在本地绘制极简路线，不保存经纬度'}</span>`;
    preview.classList.remove('has-route');
  }

  if (meta) {
    meta.textContent = hasPoints
      ? `已记录 ${formatDistance(walk.route.distanceM)} · ${walk.route.points.length} 个折点`
      : tracking
        ? '轨迹记录中…'
        : '未开启轨迹记录';
  }

  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(tracking));
    toggleBtn.innerHTML = tracking
      ? `${icon('pause')}<span>停止记录</span>`
      : `${icon('route')}<span>${hasPoints ? '继续记录' : '记录轨迹'}</span>`;
  }

  if (clearBtn) clearBtn.hidden = !hasPoints;
}

function renderPhotoPreview() {
  const walk = state.activeWalk;
  const wrap = $('#walk-photo-preview');
  const img = $('#walk-photo-img');
  const addBtn = $('#btn-add-photo');
  if (!wrap || !img || !walk) return;
  const hasPhoto = Boolean(walk.photo);
  wrap.hidden = !hasPhoto;
  if (hasPhoto) img.src = walk.photo;
  else img.removeAttribute('src');
  if (addBtn) {
    const span = addBtn.querySelector('span');
    if (span) span.textContent = hasPhoto ? '更换照片' : '附一张路遇照';
  }
}

function renderStamp({ animate = false } = {}) {
  const walk = state.activeWalk;
  const stamp = $('#walk-stamp');
  const slot = $('#stamp-slot');
  if (!walk || !stamp || !slot) return;

  $('#stamp-date-svg').textContent = walk.stampDateStr;
  stamp.classList.remove('is-visible', 'is-stamping');
  void stamp.offsetWidth; // 重排以便重新播放动画

  if (walk.stamped) {
    stamp.classList.add('is-visible');
    slot.classList.add('is-stamped');
    if (animate) stamp.classList.add('is-stamping');
  } else {
    slot.classList.remove('is-stamped');
  }
}

function updateFinishButton() {
  const walk = state.activeWalk;
  const btn = $('#btn-finish-walk');
  if (!walk || !btn) return;
  btn.querySelector('span').textContent = walk.stamped ? '已盖章存档 · 更新足迹记录' : '结束这次漫游 · 盖章存档';
}

function updateTimerUI(sec, targetSec) {
  const clock = formatClock(sec);
  const text = $('#timer-text');
  if (text) text.textContent = clock;
  if (timer.running) document.title = `${clock} · 步履盲盒`;
  syncFocusClock(sec, timer.running);

  const ratio = targetSec > 0 ? Math.min(1, sec / targetSec) : 0;
  const ring = $('#timer-ring-fill');
  if (ring) ring.style.strokeDashoffset = String(RING_LENGTH * (1 - ratio));

  const walk = state.activeWalk;
  const caption = $('#timer-caption');
  const card = $('.timer-card');
  if (!walk || !caption || !card) return;

  const reached = targetSec > 0 && sec >= targetSec;
  card.classList.toggle('is-done', reached);
  caption.textContent = reached
    ? `已到计划的 ${plannedLabel(walk.config.duration)}，慢慢走回去就好`
    : sec < 1
      ? `计划 ${plannedLabel(walk.config.duration)} · 走到哪算哪`
      : `计划 ${plannedLabel(walk.config.duration)} · 已走 ${formatDurationCN(sec)}`;
}

function updateTimerButton() {
  if (!timer.running && document.title !== DEFAULT_DOC_TITLE) {
    document.title = DEFAULT_DOC_TITLE;
  }
  const btn = $('#btn-timer-toggle');
  if (!btn) return;
  btn.innerHTML = timer.running
    ? `${icon('pause')}<span>暂停</span>`
    : `${icon('play')}<span>${timer.elapsed > 0 ? '继续计时' : '开始计时'}</span>`;
}

function saveElapsed() {
  const walk = state.activeWalk;
  if (!walk) return;
  const whole = Math.floor(timer.elapsed);
  lastSavedSec = whole;
  walk.elapsedSec = whole;
  persist.activeWalk();
}

// ============================================================================
// 剧本交互
// ============================================================================
function syncToArchive() {
  const walk = state.activeWalk;
  if (!walk || !walk.stamped) return;
  const idx = state.archive.findIndex((item) => item.id === walk.id);
  const snapshot = JSON.parse(JSON.stringify(walk));
  if (idx >= 0) state.archive[idx] = snapshot;
  else state.archive.unshift(snapshot);
  persist.archive();
}

function sealWalk({ auto = false } = {}) {
  const walk = state.activeWalk;
  if (!walk) return;
  const wasStamped = walk.stamped;

  const beforeUnlocked = new Set(
    evaluateAchievements(computeStats(state.archive, state.customTasks))
      .filter((b) => b.unlocked)
      .map((b) => b.id)
  );

  timer.pause();
  stopRouteTracking();
  lastSavedSec = Math.floor(timer.elapsed);
  walk.elapsedSec = lastSavedSec;
  updateTimerButton();
  renderRouteCard();

  walk.stamped = true;
  walk.stampedAt = walk.stampedAt || new Date().toISOString();
  persist.activeWalk();
  syncToArchive();

  renderStamp({ animate: !wasStamped });
  updateFinishButton();
  renderActiveBanner();

  const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
    (b) => b.unlocked && !beforeUnlocked.has(b.id)
  );

  if (!wasStamped) {
    haptic([24, 50, 24]);
    playStamp();
    showToast(
      auto ? '四项任务全部完成！已盖下「漫游达成」印章并存入足迹' : '已盖下「漫游达成」印章，存入漫游足迹',
      { iconName: 'stamp', duration: 3600 }
    );
  } else {
    playClick();
    showToast('已将最新打卡与路遇笔记同步至漫游足迹', { iconName: 'check' });
  }

  if (newlyUnlocked.length > 0) {
    const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
    window.setTimeout(() => {
      playTrophy();
      showToast(`解锁新徽章 ${names}`, {
        iconName: 'trophy',
        actionLabel: '去看看',
        duration: 5200,
        onAction: () => emit('nav:goto', 'profile'),
      });
    }, 320);
  }
}

function toggleTask(index, checked) {
  const walk = state.activeWalk;
  const task = walk && walk.tasks[index];
  if (!task) return;

  task.done = checked;
  task.doneAt = checked ? new Date().toISOString() : null;
  persist.activeWalk();

  const item = document.querySelector(`.task-item[data-task-index="${index}"]`);
  item?.classList.toggle('is-done', checked);
  updateProgress();
  haptic(checked ? 14 : 6);
  playCheck(checked);

  if (walk.tasks.every((t) => t.done) && !walk.stamped) {
    sealWalk({ auto: true });
  } else {
    syncToArchive();
  }
}

function toggleTaskLock(index) {
  const walk = state.activeWalk;
  const task = walk && walk.tasks[index];
  if (!task) return;
  task.locked = !task.locked;
  persist.activeWalk();
  syncToArchive();
  renderTasks();
  haptic(8);
  playClick();
  showToast(task.locked ? '已锁定这条任务，换一盒时会为你保留' : '已解锁任务', {
    iconName: task.locked ? 'lock' : 'unlock',
    duration: 2400,
  });
}

function handleReroll(index) {
  const walk = state.activeWalk;
  if (!walk || walk.tasks[index]?.locked) return;
  const replacement = rerollTask(walk, index);
  if (!replacement) return;

  walk.tasks[index] = replacement;
  persist.activeWalk();
  syncToArchive();
  renderTasks();

  const item = document.querySelector(`.task-item[data-task-index="${index}"]`);
  if (item) {
    item.classList.add('is-swapping');
    window.setTimeout(() => item.classList.remove('is-swapping'), 420);
  }
  haptic(10);
  playClick();
  showToast('已为你换上一条新的微任务', { iconName: 'refresh' });
}

function handleRespin() {
  const walk = state.activeWalk;
  if (!walk) return;
  walk.compass = generateCompassData(walk.config.duration, walk.compass.degree);
  persist.activeWalk();
  syncToArchive();

  compass?.setTarget(walk.compass.degree, true);
  updateCompassCopy();
  if (liveHeading !== null) updateLiveHint();
  haptic(12);
  playCompass();
  showToast(`罗盘已转向 ${walk.compass.directionName} ${walk.compass.degree}°`, { iconName: 'compass' });
}

function bindScript() {
  const list = $('#task-list');
  list?.addEventListener('change', (event) => {
    const check = event.target.closest('.task-check');
    if (!check) return;
    toggleTask(Number(check.dataset.taskIndex), check.checked);
  });
  list?.addEventListener('click', (event) => {
    const lockBtn = event.target.closest('.task-lock');
    if (lockBtn) {
      toggleTaskLock(Number(lockBtn.dataset.lockIndex));
      return;
    }
    const btn = event.target.closest('.task-reroll');
    if (!btn || btn.disabled) return;
    handleReroll(Number(btn.dataset.rerollIndex));
  });

  $('#btn-respin-compass')?.addEventListener('click', handleRespin);
  $('#btn-live-compass')?.addEventListener('click', toggleLiveCompass);

  $('#btn-timer-toggle')?.addEventListener('click', () => {
    if (!state.activeWalk) return;
    if (timer.running) {
      timer.pause();
      saveElapsed();
      syncToArchive();
    } else {
      timer.start();
    }
    playClick();
    updateTimerButton();
  });
  $('#btn-timer-reset')?.addEventListener('click', () => {
    if (!state.activeWalk) return;
    timer.reset(0);
    saveElapsed();
    syncToArchive();
    updateTimerButton();
    showToast('计时已重置', { iconName: 'timer' });
  });

  let noteTimer = null;
  const debouncedSaveNote = debounce(() => {
    flushNoteIfDirty();
    const status = $('#note-status');
    if (status) {
      status.textContent = '已自动保存';
      status.classList.add('is-saved');
      window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout(() => {
        status.textContent = '自动暂存';
        status.classList.remove('is-saved');
      }, 1600);
    }
  }, 300);

  const noteEl = $('#walk-note');
  noteEl?.addEventListener('input', (event) => {
    const walk = state.activeWalk;
    if (!walk) return;
    walk.note = event.target.value;
    noteDirty = true;
    updateNoteCount(walk.note.length);
    debouncedSaveNote();
  });
  noteEl?.addEventListener('blur', flushNoteIfDirty);

  $('#note-prompts')?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-note-prompt]');
    const walk = state.activeWalk;
    if (!chip || !walk || !noteEl) return;
    const prompt = NOTE_PROMPTS[Number(chip.dataset.notePrompt)];
    if (!prompt) return;
    const current = noteEl.value;
    const sep = current && !current.endsWith('\n') && !current.endsWith(' ') ? '\n' : '';
    const next = (current + sep + prompt.prefix).slice(0, 240);
    noteEl.value = next;
    walk.note = next;
    noteDirty = true;
    updateNoteCount(next.length);
    debouncedSaveNote();
    playClick();
    noteEl.focus();
    noteEl.setSelectionRange(next.length, next.length);
  });

  $('#btn-add-photo')?.addEventListener('click', () => {
    $('#walk-photo-input')?.click();
  });
  $('#walk-photo-input')?.addEventListener('change', async (event) => {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    const walk = state.activeWalk;
    if (!file || !walk) return;
    try {
      const beforeUnlocked = new Set(
        evaluateAchievements(computeStats(state.archive, state.customTasks))
          .filter((b) => b.unlocked)
          .map((b) => b.id)
      );
      const dataUrl = await compressPhotoFile(file);
      walk.photo = dataUrl;
      persist.activeWalk();
      syncToArchive();
      renderPhotoPreview();
      const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
        (b) => b.unlocked && !beforeUnlocked.has(b.id)
      );
      if (newlyUnlocked.length > 0) {
        playTrophy();
        const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
        showToast(`已附上路遇照片 · 解锁新徽章 ${names}`, {
          iconName: 'trophy',
          actionLabel: '去看看',
          duration: 5200,
          onAction: () => emit('nav:goto', 'profile'),
        });
      } else {
        playClick();
        showToast('已附上路遇照片，纪念车票也会一起冲印它', { iconName: 'camera' });
      }
    } catch {
      showToast('无法读取这张图片，换一张试试吧', { iconName: 'info' });
    }
  });
  $('#btn-remove-photo')?.addEventListener('click', () => {
    const walk = state.activeWalk;
    if (!walk || !walk.photo) return;
    walk.photo = null;
    persist.activeWalk();
    syncToArchive();
    renderPhotoPreview();
    playClick();
    showToast('已移除路遇照片', { iconName: 'trash', duration: 2200 });
  });
  $('#walk-photo-img')?.addEventListener('click', () => {
    const walk = state.activeWalk;
    if (!walk || !walk.photo) return;
    const caption = [walk.code, `《${walk.title}》`, walk.place].filter(Boolean).join(' · ');
    emit('photo:open', { src: walk.photo, caption });
  });

  const debouncedSavePlace = debounce(() => {
    if (!state.activeWalk) return;
    persist.activeWalk();
    syncToArchive();
  }, 300);
  $('#walk-place')?.addEventListener('input', (event) => {
    const walk = state.activeWalk;
    if (!walk) return;
    walk.place = event.target.value.trim().slice(0, 24);
    debouncedSavePlace();
  });

  $('#btn-route-toggle')?.addEventListener('click', () => {
    const walk = state.activeWalk;
    if (!walk) return;
    if (isRouteTracking()) {
      stopRouteTracking();
      playClick();
      renderRouteCard();
      showToast('已暂停步履轨迹记录', { iconName: 'route', duration: 2200 });
      return;
    }
    const ok = startRouteTracking({
      existingRoute: walk.route,
      onUpdate: (routeData) => {
        if (!state.activeWalk || state.activeWalk.id !== walk.id) return;
        state.activeWalk.route = routeData;
        persist.activeWalk();
        syncToArchive();
        renderRouteCard();
      },
      onError: (code) => {
        renderRouteCard();
        const msg =
          code === 'denied'
            ? '未获得定位权限，无法记录步履轨迹'
            : code === 'unsupported'
              ? '当前浏览器不支持定位功能'
              : '暂时无法获取定位信号，请在室外重试';
        showToast(msg, { iconName: 'info' });
      },
    });
    if (ok) {
      playClick();
      renderRouteCard();
      showToast('已开启本地轨迹记录（仅保存相对路径）', { iconName: 'route', duration: 3000 });
    }
  });

  $('#btn-route-clear')?.addEventListener('click', () => {
    const walk = state.activeWalk;
    if (!walk || !walk.route) return;
    stopRouteTracking();
    walk.route = null;
    persist.activeWalk();
    syncToArchive();
    renderRouteCard();
    playClick();
    showToast('已清除本次轨迹记录', { iconName: 'trash', duration: 2200 });
  });

  $('#btn-focus-mode')?.addEventListener('click', () => {
    if (!state.activeWalk) return;
    playClick();
    openFocusMode();
  });

  $('#ambient-scenes')?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-ambient-scene]');
    if (!btn) return;
    setAmbientScene(btn.dataset.ambientScene);
    if (!isAmbientPlaying()) startAmbient(btn.dataset.ambientScene);
    playClick();
    renderAmbientControls();
  });
  $('#btn-ambient-toggle')?.addEventListener('click', () => {
    if (isAmbientPlaying()) stopAmbient();
    else startAmbient(getAmbientScene());
    renderAmbientControls();
  });
  $('#ambient-volume')?.addEventListener('input', (event) => {
    setAmbientVolume(Number(event.target.value) / 100);
  });

  $('#btn-finish-walk')?.addEventListener('click', () => {
    flushNoteIfDirty();
    sealWalk();
  });
  $('#btn-preview-ticket')?.addEventListener('click', () => {
    flushNoteIfDirty();
    openTicketModal(state.activeWalk);
  });
  $('#btn-share-walk-link')?.addEventListener('click', async () => {
    if (!state.activeWalk) return;
    const url = buildShareUrl(state.activeWalk);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        playClick();
        showToast('已复制剧本链接，朋友打开就能拆同款盲盒', { iconName: 'link' });
        return;
      }
    } catch {
      // 退回到 fallback
    }
    showToast('当前环境限制自动复制，可在车票弹窗内复制', { iconName: 'info' });
  });
  $('#btn-redraw-all')?.addEventListener('click', async () => {
    if (state.isUnboxing) return;
    if (!(await confirmDiscardProgress())) return;
    const lockedByCategory = new Map();
    const currentWalk = state.activeWalk;
    if (currentWalk && !currentWalk.daily) {
      currentWalk.tasks.forEach((task) => {
        if (task.locked) lockedByCategory.set(task.category, task);
      });
    }
    unbox({ lockedByCategory: lockedByCategory.size > 0 ? lockedByCategory : null });
  });
}

// ============================================================================
// 实景罗盘
// ============================================================================
function toggleLiveCompass() {
  if (isLiveHeadingActive()) {
    stopLive();
    return;
  }
  const btn = $('#btn-live-compass');
  if (btn) {
    btn.setAttribute('aria-pressed', 'true');
    btn.querySelector('span').textContent = '关闭实景';
  }

  startLiveHeading({
    onHeading: (deg) => {
      if (liveHeading === null) {
        compass?.setLive(true);
        showToast('实景罗盘已开启：转动身体，让 ▲ 对准红色指针', { iconName: 'target', duration: 4200 });
      }
      liveHeading = deg;
      compass?.setHeading(deg);
      updateLiveHint();
    },
    onError: (code) => {
      stopLive();
      const message =
        code === 'denied'
          ? '没有获得方向传感器的权限'
          : code === 'unsupported'
            ? '当前设备不支持方向传感器'
            : '没有检测到方向传感器，试试在手机上打开';
      showToast(message, { iconName: 'info' });
    },
  });
}

function stopLive() {
  stopLiveHeading();
  liveHeading = null;
  wasAligned = false;
  compass?.setLive(false);
  const btn = $('#btn-live-compass');
  if (btn) {
    btn.setAttribute('aria-pressed', 'false');
    btn.querySelector('span').textContent = '实景罗盘';
  }
  const hint = $('#compass-live-hint');
  if (hint) hint.hidden = true;
}

function updateLiveHint() {
  const walk = state.activeWalk;
  const hint = $('#compass-live-hint');
  if (!walk || !hint || liveHeading === null) return;

  const delta = angleDelta(liveHeading, walk.compass.degree);
  const aligned = delta <= 12;
  if (aligned && !wasAligned) haptic(20);
  wasAligned = aligned;
  compass?.setAligned(aligned);

  hint.hidden = false;
  hint.classList.toggle('is-aligned', aligned);
  if (aligned) {
    hint.textContent = '✓ 就是这个方向，出发';
  } else {
    const diff = ((walk.compass.degree - liveHeading + 540) % 360) - 180;
    hint.textContent = `你正朝向 ${Math.round(liveHeading)}° · 目标在${diff > 0 ? '右' : '左'}边 ${Math.round(delta)}°`;
  }
}
