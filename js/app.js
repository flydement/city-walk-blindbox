/**
 * 步履盲盒 · City Walk Blind Box
 * 应用入口：载入状态、挂载各视图、导航与主题、Service Worker 注册
 */
import { $, $$, formatChineseDate, formatShortDate, on, emit, prefersReducedMotion } from './utils.js';
import { state, loadState, persist } from './store.js';
import { applySettings, resolveDark, openModal, bindModal, confirmDialog } from './ui.js';
import { parseSharedWalkFromUrl, clearSharedWalkQuery } from './share.js';
import { mountGenerator, refreshGenerator } from './views/generator.js';
import { mountCustom, renderCustom } from './views/custom.js';
import { mountArchive, renderArchive } from './views/archive.js';
import { mountProfile, renderProfile } from './views/profile.js';
import { mountTicketModal } from './ticket-modal.js';

const VIEWS = ['generator', 'custom', 'archive', 'profile'];

function renderMastheadDate(now = new Date()) {
  const dateEl = $('#masthead-date');
  if (!dateEl) return;
  dateEl.innerHTML =
    `<span class="date-full">${formatChineseDate(now)}</span>` +
    `<span class="date-short">${formatShortDate(now)}</span>`;
}

// ============================================================================
// 导航
// ============================================================================
function switchView(name, { updateHash = true, scroll = true } = {}) {
  const target = VIEWS.includes(name) ? name : 'generator';
  const prev = state.currentView;
  state.currentView = target;

  VIEWS.forEach((view) => {
    const panel = $(`#view-${view}`);
    if (!panel) return;
    panel.hidden = view !== target;
    panel.classList.toggle('is-active', view === target);
  });

  $$('.tab[data-view]').forEach((tab) => {
    const active = tab.dataset.view === target;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });

  if (target === 'custom') renderCustom();
  if (target === 'archive') renderArchive();
  if (target === 'profile') renderProfile();

  if (prev !== target) emit('view:changed', { from: prev, to: target });
  if (updateHash) window.history.replaceState(null, '', `#${target}`);
  if (scroll) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function viewFromHash() {
  const hash = window.location.hash.replace('#', '').trim();
  return VIEWS.includes(hash) ? hash : 'generator';
}

function updateCounters() {
  const custom = $('#nav-custom-count');
  const archive = $('#nav-archive-count');
  if (custom) custom.textContent = String(state.customTasks.length);
  if (archive) archive.textContent = String(state.archive.length);
}

function bindNavigation() {
  document.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab[data-view]');
    if (tab) {
      switchView(tab.dataset.view);
      return;
    }
    const link = event.target.closest('[data-view-link]');
    if (link) {
      event.preventDefault();
      switchView(link.dataset.viewLink);
    }
  });

  window.addEventListener('hashchange', () => {
    const target = viewFromHash();
    if (target !== state.currentView) switchView(target, { updateHash: false });
  });

  on('archive:changed', updateCounters);
  on('custom:changed', updateCounters);
  on('date:changed', () => renderMastheadDate(new Date()));
  on('nav:goto', (viewName) => {
    if (viewName) switchView(viewName);
  });
  on('app:refresh', () => {
    updateCounters();
    refreshGenerator();
    renderCustom();
    renderArchive();
    renderProfile();
  });
}

// ============================================================================
// 外观
// ============================================================================
function bindTheme() {
  $('#btn-theme-toggle')?.addEventListener('click', () => {
    state.settings.theme = resolveDark(state.settings.theme) ? 'light' : 'dark';
    persist.settings();
  });

  on('settings:changed', () => applySettings(state.settings));

  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (media && typeof media.addEventListener === 'function') {
    media.addEventListener('change', () => {
      if (state.settings.theme === 'system') applySettings(state.settings);
    });
  }
}

// ============================================================================
// PWA
// ============================================================================
function setupPwa() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // 离线缓存不可用不影响使用
      });
    });
  }

  let deferredPrompt = null;
  const installBtn = $('#btn-install-app');

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    if (installBtn) installBtn.hidden = false;
  });

  installBtn?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // 忽略
    }
    deferredPrompt = null;
    installBtn.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });
}

// ============================================================================
// 启动
// ============================================================================
function bindShortcuts() {
  const modal = $('#shortcuts-modal');
  bindModal(modal);
  $('#btn-shortcuts-help')?.addEventListener('click', () => openModal(modal));

  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.body.classList.contains('modal-open')) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

    if (event.key >= '1' && event.key <= '4') {
      switchView(VIEWS[Number(event.key) - 1]);
      return;
    }
    if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
      event.preventDefault();
      openModal(modal);
      return;
    }
    if (state.currentView === 'generator') {
      if (event.key === 'r' || event.key === 'R') {
        emit('shortcut:random');
      } else if ((event.key === 'f' || event.key === 'F') && state.activeWalk) {
        event.preventDefault();
        emit('shortcut:focus');
      } else if (event.key === ' ' && state.activeWalk) {
        event.preventDefault();
        emit('shortcut:timer');
      }
    }
  });
}

function bindPhotoLightbox() {
  const modal = $('#photo-modal');
  const img = $('#photo-modal-img');
  const caption = $('#photo-modal-caption');
  if (!modal || !img) return;
  bindModal(modal);
  on('photo:open', ({ src, caption: text }) => {
    if (!src) return;
    img.src = src;
    if (caption) caption.textContent = text || '';
    openModal(modal);
  });
}

async function checkSharedWalk() {
  const shared = parseSharedWalkFromUrl();
  if (!shared) return;
  clearSharedWalkQuery();
  const ok = await confirmDialog({
    title: '收到一份漫游盲盒邀请',
    message: `好友分享了一盒《${shared.title}》（含 ${shared.tasks.length} 条街头微任务）。要立刻载入并一起出发吗？`,
    confirmText: '拆开同款盲盒',
    danger: false,
  });
  if (ok) {
    switchView('generator', { scroll: false });
    emit('walk:load-shared', shared);
  }
}

function init() {
  loadState();
  applySettings(state.settings);
  renderMastheadDate(new Date());

  mountGenerator();
  mountCustom();
  mountArchive();
  mountProfile();
  mountTicketModal();

  bindNavigation();
  bindTheme();
  bindShortcuts();
  bindPhotoLightbox();
  updateCounters();
  switchView(viewFromHash(), { updateHash: false, scroll: false });
  setupPwa();
  checkSharedWalk();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
