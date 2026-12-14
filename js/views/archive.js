/**
 * 步履盲盒 · 漫游足迹视图（搜索、多维筛选、收藏、同条件再走、行内补写笔记、导出、删除）
 */
import { $, icon, escapeHtml, on, emit, formatDurationCN, debounce, walkDateKey } from '../utils.js';
import { state, persist } from '../store.js';
import { CONFIG_OPTIONS } from '../data.js';
import { getOptionMeta } from '../matcher.js';
import { computeStats, evaluateAchievements } from '../achievements.js';
import { showToast, bindRadioGroupKeys } from '../ui.js';
import { openTicketModal } from '../ticket-modal.js';
import { playClick, playTrophy } from '../sound.js';
import { renderRouteSvg, formatDistance } from '../route.js';

let query = '';
let weatherFilter = 'all';
let onlyFavorites = false;
let onlyDaily = false;
let onlyPhoto = false;
let onlyRoute = false;
let dateFilter = null;
let sortOrder = 'desc';
let editingNoteId = null;

export function mountArchive() {
  const search = $('#archive-search');
  const clearBtn = $('#btn-archive-search-clear');

  const syncClearBtn = () => {
    if (clearBtn) clearBtn.hidden = !(search && search.value.length > 0);
  };

  search?.addEventListener(
    'input',
    debounce(() => {
      query = search.value.trim().toLowerCase();
      syncClearBtn();
      render();
    }, 160)
  );
  search?.addEventListener('input', syncClearBtn);

  clearBtn?.addEventListener('click', () => {
    if (!search) return;
    search.value = '';
    query = '';
    syncClearBtn();
    render();
    search.focus();
  });

  const filters = $('#archive-filters');
  bindRadioGroupKeys(filters, '[role="tab"]');
  filters?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-filter]');
    if (!chip) return;
    weatherFilter = chip.dataset.filter;
    render();
  });

  $('#archive-quick-filters')?.addEventListener('click', (event) => {
    const clearDate = event.target.closest('[data-clear-date-filter]');
    if (clearDate) {
      dateFilter = null;
      render();
      return;
    }
    const btn = event.target.closest('[data-quick-filter]');
    if (!btn) return;
    if (btn.dataset.quickFilter === 'favorites') onlyFavorites = !onlyFavorites;
    if (btn.dataset.quickFilter === 'daily') onlyDaily = !onlyDaily;
    if (btn.dataset.quickFilter === 'photo') onlyPhoto = !onlyPhoto;
    if (btn.dataset.quickFilter === 'route') onlyRoute = !onlyRoute;
    playClick();
    render();
  });

  $('#btn-archive-sort')?.addEventListener('click', () => {
    sortOrder = sortOrder === 'desc' ? 'asc' : 'desc';
    render();
  });

  $('#archive-list')?.addEventListener('click', handleListClick);
  $('#archive-list')?.addEventListener('input', handleListInput);
  $('#archive-list')?.addEventListener('keydown', handleListKeydown);

  on('archive:changed', () => {
    if (editingNoteId && !state.archive.some((w) => w.id === editingNoteId)) {
      editingNoteId = null;
    }
    if (state.currentView === 'archive') render();
  });
  on('archive:filter-date', (dayKey) => {
    query = '';
    weatherFilter = 'all';
    onlyFavorites = false;
    onlyDaily = false;
    onlyPhoto = false;
    onlyRoute = false;
    dateFilter = dayKey || null;
    if (search) search.value = '';
    syncClearBtn();
    render();
  });
  syncClearBtn();
  render();
}

export function renderArchive() {
  render();
}

function sortedArchive() {
  return [...state.archive].sort((a, b) => {
    const diff = new Date(b.createdAt) - new Date(a.createdAt);
    return sortOrder === 'desc' ? diff : -diff;
  });
}

function matches(walk) {
  if (weatherFilter !== 'all' && walk.config.weather !== weatherFilter) return false;
  if (onlyFavorites && !walk.favorite) return false;
  if (onlyDaily && !walk.daily) return false;
  if (onlyPhoto && !walk.photo) return false;
  if (onlyRoute && !(walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 1)) return false;
  if (dateFilter && walkDateKey(walk) !== dateFilter) return false;
  if (!query) return true;
  const haystack = [walk.title, walk.code, walk.place, walk.note, ...walk.tasks.map((t) => t.title)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

function render() {
  const list = $('#archive-list');
  const filters = $('#archive-filters');
  const quickFilters = $('#archive-quick-filters');
  const summaryEl = $('#archive-result-meta');
  if (!list) return;

  const all = sortedArchive();

  if (filters) {
    const counts = { all: all.length };
    CONFIG_OPTIONS.weather.forEach((opt) => {
      counts[opt.id] = all.filter((w) => w.config.weather === opt.id).length;
    });
    const chips = [{ id: 'all', label: '全部' }, ...CONFIG_OPTIONS.weather];
    filters.innerHTML = chips
      .map(
        (chip) => `
        <button type="button" role="tab" class="filter-chip${weatherFilter === chip.id ? ' is-active' : ''}" aria-selected="${weatherFilter === chip.id}" data-filter="${chip.id}">
          ${escapeHtml(chip.label)}<span class="filter-chip-count">${counts[chip.id] || 0}</span>
        </button>`
      )
      .join('');
  }

  if (quickFilters) {
    const favCount = all.filter((w) => w.favorite).length;
    const dailyCount = all.filter((w) => w.daily).length;
    const photoCount = all.filter((w) => Boolean(w.photo)).length;
    const routeCount = all.filter((w) => w.route && Array.isArray(w.route.points) && w.route.points.length > 1).length;
    const showQuick = all.length > 0;
    quickFilters.hidden = !showQuick;
    if (showQuick) {
      quickFilters.innerHTML = `
        <button type="button" class="filter-chip${onlyFavorites ? ' is-active' : ''}" aria-pressed="${onlyFavorites}" data-quick-filter="favorites">
          ${icon('star')}仅看收藏<span class="filter-chip-count">${favCount}</span>
        </button>
        <button type="button" class="filter-chip${onlyDaily ? ' is-active' : ''}" aria-pressed="${onlyDaily}" data-quick-filter="daily">
          ${icon('gift')}每日限定<span class="filter-chip-count">${dailyCount}</span>
        </button>
        ${
          photoCount > 0 || onlyPhoto
            ? `<button type="button" class="filter-chip${onlyPhoto ? ' is-active' : ''}" aria-pressed="${onlyPhoto}" data-quick-filter="photo">
                ${icon('camera')}含路遇照<span class="filter-chip-count">${photoCount}</span>
              </button>`
            : ''
        }
        ${
          routeCount > 0 || onlyRoute
            ? `<button type="button" class="filter-chip${onlyRoute ? ' is-active' : ''}" aria-pressed="${onlyRoute}" data-quick-filter="route">
                ${icon('route')}含轨迹<span class="filter-chip-count">${routeCount}</span>
              </button>`
            : ''
        }
        ${
          dateFilter
            ? `<button type="button" class="filter-chip is-active" data-clear-date-filter aria-label="清除日期筛选 ${escapeHtml(dateFilter)}">
                ${icon('calendar')}${escapeHtml(dateFilter)} ${icon('x')}
              </button>`
            : ''
        }`;
    }
  }

  const sortBtn = $('#btn-archive-sort');
  if (sortBtn) {
    sortBtn.hidden = all.length < 2;
    sortBtn.querySelector('span').textContent = sortOrder === 'desc' ? '最新优先' : '最早优先';
  }

  if (all.length === 0) {
    if (summaryEl) summaryEl.hidden = true;
    list.innerHTML = `
      <div class="empty">
        <span class="empty-icon">${icon('map')}</span>
        <p class="empty-title">尚未留下漫游足迹</p>
        <p class="empty-desc">拆开今日散步盲盒并完成盖章存档后，你的每一趟街头漫游都会珍藏在这里。</p>
        <button type="button" class="btn btn-primary btn-sm" data-view-link="generator">${icon('box')}<span>去拆第一盒</span></button>
      </div>`;
    return;
  }

  const visible = all.filter(matches);
  const isFiltered = Boolean(query) || weatherFilter !== 'all' || onlyFavorites || onlyDaily || onlyPhoto || onlyRoute || Boolean(dateFilter);
  if (summaryEl) {
    summaryEl.hidden = !isFiltered;
    if (isFiltered) summaryEl.textContent = `找到 ${visible.length} / ${all.length} 条漫游足迹`;
  }

  if (visible.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <span class="empty-icon">${icon('search')}</span>
        <p class="empty-title">没有匹配的足迹</p>
        <p class="empty-desc">换个关键词，或者把筛选切回「全部」。</p>
        <button type="button" class="btn btn-secondary btn-sm" data-reset-archive>${icon('refresh')}<span>重置筛选</span></button>
      </div>`;
    return;
  }

  list.innerHTML = visible.map(renderCard).join('');
}

function renderCard(walk) {
  const done = walk.tasks.filter((t) => t.done).length;
  const weather = getOptionMeta('weather', walk.config.weather).label;
  const duration = getOptionMeta('duration', walk.config.duration).label;
  const mood = getOptionMeta('mood', walk.config.mood).label;
  const budget = getOptionMeta('budget', walk.config.budget).label;
  const timeText = walk.elapsedSec > 0 ? ` · 用时 ${formatDurationCN(walk.elapsedSec)}` : '';
  const hasNote = Boolean(walk.note && walk.note.trim());
  const isEditing = editingNoteId === walk.id;
  const fav = Boolean(walk.favorite);

  const noteBlock = isEditing
    ? `
      <div class="archive-note-editor" data-note-editor="${escapeHtml(walk.id)}">
        <textarea
          class="input textarea archive-note-input"
          rows="3"
          maxlength="240"
          placeholder="补写或修改当时的路遇笔记……（会同步更新纪念车票）"
          aria-label="编辑 ${escapeHtml(walk.code)} 的路遇笔记"
        >${escapeHtml(walk.note || '')}</textarea>
        <div class="archive-note-editor-foot">
          <span class="field-count mono archive-note-count">${(walk.note || '').length} / 240</span>
          <div class="archive-note-editor-actions">
            <button type="button" class="btn btn-quiet btn-sm" data-cancel-note>取消</button>
            <button type="button" class="btn btn-primary btn-sm" data-save-note="${escapeHtml(walk.id)}">保存笔记</button>
          </div>
        </div>
      </div>`
    : hasNote
      ? `<blockquote class="archive-note">“${escapeHtml(walk.note.trim())}”</blockquote>`
      : '';

  return `
    <article class="archive-card${isEditing ? ' is-editing-note' : ''}${fav ? ' is-favorite' : ''}">
      <div class="archive-card-top">
        <div class="archive-card-badges">
          <span class="walk-code">${escapeHtml(walk.code)}</span>
          ${walk.place ? `<span class="badge badge-place">${icon('pin')}${escapeHtml(walk.place)}</span>` : ''}
          ${walk.daily ? '<span class="badge badge-daily">每日限定</span>' : ''}
        </div>
        <div class="archive-card-top-right">
          <span class="archive-seal">${icon('stamp')}漫游达成 · ${done}/${walk.tasks.length}</span>
          <button
            type="button"
            class="archive-fav-btn${fav ? ' is-active' : ''}"
            data-favorite-archive="${escapeHtml(walk.id)}"
            aria-pressed="${fav}"
            aria-label="${fav ? '取消收藏' : '收藏'} ${escapeHtml(walk.code)}"
            title="${fav ? '取消收藏' : '收藏这次漫游'}"
          >${icon('star')}</button>
        </div>
      </div>
      <h3 class="archive-title">《${escapeHtml(walk.title)}》</h3>
      <p class="archive-subline">
        ${icon('navigation')}
        <span>先向 ${escapeHtml(walk.compass.directionName)} ${walk.compass.degree}° 走 ${walk.compass.distance} 米</span>
        <span>· ${escapeHtml(duration)} · ${escapeHtml(weather)} · ${escapeHtml(mood)} · ${escapeHtml(budget)}</span>
      </p>
      <ul class="archive-tasks">
        ${walk.tasks
          .map(
            (task) => `
          <li class="archive-task${task.done ? ' is-done' : ''}">
            ${icon(task.done ? 'check' : 'clock')}<span>${escapeHtml(task.title)}</span>
          </li>`
          )
          .join('')}
      </ul>
      ${
        walk.photo || (walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 1)
          ? `<div class="archive-media-row">
              ${
                walk.photo
                  ? `<button type="button" class="archive-photo-wrap" data-view-photo="${escapeHtml(walk.id)}" aria-label="查看大图：${escapeHtml(walk.code)} 的路遇照片"><img class="archive-photo" src="${walk.photo}" alt="${escapeHtml(walk.code)} 的路遇照片" loading="lazy" /></button>`
                  : ''
              }
              ${
                walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 1
                  ? `<div class="archive-route-wrap">${renderRouteSvg(walk.route, { width: 168, height: 76, compact: true })}<span class="archive-route-meta mono">GPS ${escapeHtml(formatDistance(walk.route.distanceM))}</span></div>`
                  : ''
              }
            </div>`
          : ''
      }
      ${noteBlock}
      <div class="archive-foot">
        <span class="archive-foot-meta">${escapeHtml(walk.stampDateStr || '')}${timeText}</span>
        <div class="archive-actions">
          <button type="button" class="btn btn-quiet btn-sm" data-replay-archive="${escapeHtml(walk.id)}" aria-label="以 ${escapeHtml(walk.code)} 的相同条件再走一次">
            ${icon('refresh')}<span>再走</span>
          </button>
          <button type="button" class="btn btn-quiet btn-sm" data-edit-note="${escapeHtml(walk.id)}" aria-label="${hasNote ? '编辑' : '补写'} ${escapeHtml(walk.code)} 的路遇笔记">
            ${icon('pen')}<span>${hasNote ? '笔记' : '补笔记'}</span>
          </button>
          <button type="button" class="btn btn-quiet btn-sm" data-export-archive="${escapeHtml(walk.id)}" aria-label="导出 ${escapeHtml(walk.code)} 的车票">
            ${icon('ticket')}<span>车票</span>
          </button>
          <button type="button" class="btn btn-quiet btn-sm" data-delete-archive="${escapeHtml(walk.id)}" aria-label="删除 ${escapeHtml(walk.code)} 的记录">
            ${icon('trash')}<span>删除</span>
          </button>
        </div>
      </div>
    </article>`;
}

function saveEditedNote(walkId) {
  const editor = document.querySelector(`.archive-note-editor[data-note-editor="${CSS.escape(walkId)}"]`);
  const textarea = editor?.querySelector('.archive-note-input');
  const walk = state.archive.find((w) => w.id === walkId);
  if (!walk || !textarea) return;

  const beforeUnlocked = new Set(
    evaluateAchievements(computeStats(state.archive, state.customTasks))
      .filter((b) => b.unlocked)
      .map((b) => b.id)
  );

  const nextNote = textarea.value.slice(0, 240);
  walk.note = nextNote;
  if (state.activeWalk && state.activeWalk.id === walk.id) {
    state.activeWalk.note = nextNote;
    persist.activeWalk();
  }
  editingNoteId = null;
  persist.archive();
  render();

  const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
    (b) => b.unlocked && !beforeUnlocked.has(b.id)
  );
  if (newlyUnlocked.length > 0) {
    const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
    showToast(`路遇笔记已更新 · 解锁新徽章 ${names}`, {
      iconName: 'trophy',
      actionLabel: '去看看',
      duration: 5200,
      onAction: () => emit('nav:goto', 'profile'),
    });
  } else {
    showToast('路遇笔记已更新', { iconName: 'check' });
  }
}

function handleListInput(event) {
  const textarea = event.target.closest('.archive-note-input');
  if (!textarea) return;
  const counter = textarea.closest('.archive-note-editor')?.querySelector('.archive-note-count');
  if (counter) counter.textContent = `${textarea.value.length} / 240`;
}

function handleListKeydown(event) {
  const textarea = event.target.closest('.archive-note-input');
  if (!textarea) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    editingNoteId = null;
    render();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    const walkId = textarea.closest('.archive-note-editor')?.dataset.noteEditor;
    if (walkId) saveEditedNote(walkId);
  }
}

function toggleFavorite(walkId) {
  const walk = state.archive.find((w) => w.id === walkId);
  if (!walk) return;

  const beforeUnlocked = new Set(
    evaluateAchievements(computeStats(state.archive, state.customTasks))
      .filter((b) => b.unlocked)
      .map((b) => b.id)
  );

  walk.favorite = !walk.favorite;
  if (state.activeWalk && state.activeWalk.id === walk.id) {
    state.activeWalk.favorite = walk.favorite;
    persist.activeWalk();
  }
  persist.archive();
  render();

  const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
    (b) => b.unlocked && !beforeUnlocked.has(b.id)
  );
  if (newlyUnlocked.length > 0) {
    playTrophy();
    const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
    showToast(`已收藏 · 解锁新徽章 ${names}`, {
      iconName: 'trophy',
      actionLabel: '去看看',
      duration: 5200,
      onAction: () => emit('nav:goto', 'profile'),
    });
  } else {
    playClick();
    showToast(walk.favorite ? `已收藏 ${walk.code}` : `已取消收藏 ${walk.code}`, { iconName: 'star', duration: 2200 });
  }
}

function handleListClick(event) {
  const photoBtn = event.target.closest('[data-view-photo]');
  if (photoBtn) {
    const walk = state.archive.find((w) => w.id === photoBtn.dataset.viewPhoto);
    if (walk && walk.photo) {
      const caption = [walk.code, `《${walk.title}》`, walk.place].filter(Boolean).join(' · ');
      emit('photo:open', { src: walk.photo, caption });
    }
    return;
  }

  const favBtn = event.target.closest('[data-favorite-archive]');
  if (favBtn) {
    toggleFavorite(favBtn.dataset.favoriteArchive);
    return;
  }

  const replayBtn = event.target.closest('[data-replay-archive]');
  if (replayBtn) {
    const walk = state.archive.find((w) => w.id === replayBtn.dataset.replayArchive);
    if (walk && walk.config) {
      playClick();
      emit('nav:goto', 'generator');
      emit('config:apply', walk.config);
    }
    return;
  }

  const editNoteBtn = event.target.closest('[data-edit-note]');
  if (editNoteBtn) {
    const id = editNoteBtn.dataset.editNote;
    editingNoteId = editingNoteId === id ? null : id;
    render();
    if (editingNoteId) {
      const textarea = document.querySelector(`.archive-note-editor[data-note-editor="${CSS.escape(id)}"] .archive-note-input`);
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }
    return;
  }

  if (event.target.closest('[data-cancel-note]')) {
    editingNoteId = null;
    render();
    return;
  }

  const saveNoteBtn = event.target.closest('[data-save-note]');
  if (saveNoteBtn) {
    saveEditedNote(saveNoteBtn.dataset.saveNote);
    return;
  }

  const exportBtn = event.target.closest('[data-export-archive]');
  if (exportBtn) {
    const walk = state.archive.find((w) => w.id === exportBtn.dataset.exportArchive);
    if (walk) openTicketModal(walk);
    return;
  }

  const resetBtn = event.target.closest('[data-reset-archive]');
  if (resetBtn) {
    query = '';
    weatherFilter = 'all';
    onlyFavorites = false;
    onlyDaily = false;
    onlyPhoto = false;
    onlyRoute = false;
    dateFilter = null;
    const search = $('#archive-search');
    if (search) search.value = '';
    const clearBtn = $('#btn-archive-search-clear');
    if (clearBtn) clearBtn.hidden = true;
    render();
    return;
  }

  const deleteBtn = event.target.closest('[data-delete-archive]');
  if (!deleteBtn) return;

  const id = deleteBtn.dataset.deleteArchive;
  const index = state.archive.findIndex((w) => w.id === id);
  if (index < 0) return;
  if (editingNoteId === id) editingNoteId = null;
  const [removed] = state.archive.splice(index, 1);
  persist.archive();
  render();

  showToast(`已删除 ${removed.code}`, {
    iconName: 'trash',
    actionLabel: '撤销',
    duration: 6000,
    onAction: () => {
      if (state.archive.some((w) => w.id === removed.id)) return;
      state.archive.splice(Math.min(index, state.archive.length), 0, removed);
      persist.archive();
      render();
    },
  });
}
