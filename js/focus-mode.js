/**
 * 步履盲盒 · 沉浸漫游专注模式
 * 全屏大字计时、屏幕常亮（Wake Lock API）、一步勾选微任务与音景快捷开关。
 */
import { $, icon, escapeHtml, formatClock } from './utils.js';
import { state } from './store.js';
import { getCategoryMeta } from './matcher.js';
import { openModal, closeModal, bindModal } from './ui.js';
import { isAmbientPlaying, getAmbientScene, startAmbient, stopAmbient } from './ambient.js';
import { playClick } from './sound.js';

let wakeLock = null;
let callbacks = {
  onToggleTimer: null,
  onToggleTask: null,
  onStamp: null,
  getTimerState: null,
};

async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    // 浏览器不支持或低电量策略拒绝时静默降级
  }
}

async function releaseWakeLock() {
  if (!wakeLock) return;
  try {
    await wakeLock.release();
  } catch {
    // 忽略
  }
  wakeLock = null;
}

export function mountFocusMode(opts = {}) {
  callbacks = { ...callbacks, ...opts };
  const modal = $('#focus-modal');
  if (!modal) return;

  bindModal(modal, {
    onClose: () => {
      releaseWakeLock();
    },
  });

  $('#btn-focus-timer')?.addEventListener('click', () => {
    callbacks.onToggleTimer?.();
    syncFocusMode();
  });

  $('#btn-focus-ambient')?.addEventListener('click', () => {
    if (isAmbientPlaying()) stopAmbient();
    else startAmbient(getAmbientScene());
    playClick();
    syncFocusMode();
  });

  $('#btn-focus-stamp')?.addEventListener('click', () => {
    callbacks.onStamp?.();
    closeModal(modal);
    releaseWakeLock();
  });

  $('#focus-task-list')?.addEventListener('change', (event) => {
    const check = event.target.closest('.focus-task-check');
    if (!check) return;
    callbacks.onToggleTask?.(Number(check.dataset.focusIndex), check.checked);
    syncFocusMode();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !modal.hidden) {
      acquireWakeLock();
    } else if (document.hidden) {
      releaseWakeLock();
    }
  });
}

export function openFocusMode() {
  const modal = $('#focus-modal');
  if (!modal || !state.activeWalk) return;
  syncFocusMode();
  openModal(modal);
  acquireWakeLock();
}

export function isFocusModeOpen() {
  const modal = $('#focus-modal');
  return Boolean(modal && !modal.hidden);
}

export function syncFocusClock(sec, running) {
  const modal = $('#focus-modal');
  if (!modal || modal.hidden) return;
  const clockEl = $('#focus-clock');
  if (clockEl) clockEl.textContent = formatClock(sec);
  const btn = $('#btn-focus-timer');
  if (btn) {
    btn.innerHTML = running
      ? `${icon('pause')}<span>暂停计时</span>`
      : `${icon('play')}<span>${sec > 0 ? '继续计时' : '开始计时'}</span>`;
  }
}

export function syncFocusMode() {
  const modal = $('#focus-modal');
  const walk = state.activeWalk;
  if (!modal || !walk) return;

  const titleEl = $('#focus-title');
  const dirEl = $('#focus-directive');
  const listEl = $('#focus-task-list');
  const progEl = $('#focus-progress');
  const ambBtn = $('#btn-focus-ambient');
  const stampBtn = $('#btn-focus-stamp');

  if (titleEl) titleEl.textContent = `《${walk.title}》`;
  if (dirEl) {
    const placePart = walk.place ? ` · ${walk.place}` : '';
    dirEl.textContent = `向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米${placePart}`;
  }

  const done = walk.tasks.filter((t) => t.done).length;
  if (progEl) progEl.textContent = `${done} / ${walk.tasks.length}`;

  if (listEl) {
    listEl.innerHTML = walk.tasks
      .map((task, idx) => {
        const cat = getCategoryMeta(task.category);
        return `
          <li class="focus-task${task.done ? ' is-done' : ''}">
            <label class="focus-task-label">
              <input type="checkbox" class="focus-task-check" data-focus-index="${idx}" ${task.done ? 'checked' : ''} />
              <span class="focus-task-text">
                <small>${cat.index} · ${escapeHtml(cat.name)}</small>
                <strong>${escapeHtml(task.title)}</strong>
              </span>
            </label>
          </li>`;
      })
      .join('');
  }

  if (ambBtn) {
    const playing = isAmbientPlaying();
    ambBtn.setAttribute('aria-pressed', String(playing));
    ambBtn.innerHTML = playing ? `${icon('volume')}<span>关闭音景</span>` : `${icon('volume')}<span>开启音景</span>`;
  }

  if (stampBtn) {
    stampBtn.querySelector('span').textContent = walk.stamped ? '更新存档' : '盖章存档';
  }

  if (callbacks.getTimerState) {
    const { elapsed, running } = callbacks.getTimerState();
    syncFocusClock(elapsed, running);
  }
}
