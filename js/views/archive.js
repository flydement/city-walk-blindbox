/**
 * 步履盲盒 · 漫游足迹视图（搜索、筛选、导出、删除）
 */
import { $, icon, escapeHtml, on, formatDurationCN, debounce } from '../utils.js';
import { state, persist } from '../store.js';
import { CONFIG_OPTIONS } from '../data.js';
import { getOptionMeta } from '../matcher.js';
import { showToast } from '../ui.js';
import { openTicketModal } from '../ticket-modal.js';

let query = '';
let weatherFilter = 'all';

export function mountArchive() {
  const search = $('#archive-search');
  search?.addEventListener(
    'input',
    debounce(() => {
      query = search.value.trim().toLowerCase();
      render();
    }, 160)
  );

  $('#archive-filters')?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-filter]');
    if (!chip) return;
    weatherFilter = chip.dataset.filter;
    render();
  });

  $('#archive-list')?.addEventListener('click', handleListClick);
  on('archive:changed', render);
  render();
}

export function renderArchive() {
  render();
}

function sortedArchive() {
  return [...state.archive].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function matches(walk) {
  if (weatherFilter !== 'all' && walk.config.weather !== weatherFilter) return false;
  if (!query) return true;
  const haystack = [walk.title, walk.code, walk.note, ...walk.tasks.map((t) => t.title)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

function render() {
  const list = $('#archive-list');
  const filters = $('#archive-filters');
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

  if (all.length === 0) {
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
  const timeText = walk.elapsedSec > 0 ? ` · 用时 ${formatDurationCN(walk.elapsedSec)}` : '';

  return `
    <article class="archive-card">
      <div class="archive-card-top">
        <div class="archive-card-badges">
          <span class="walk-code">${escapeHtml(walk.code)}</span>
          ${walk.daily ? '<span class="badge badge-daily">每日限定</span>' : ''}
        </div>
        <span class="archive-seal">${icon('stamp')}漫游达成 · ${done}/${walk.tasks.length}</span>
      </div>
      <h3 class="archive-title">《${escapeHtml(walk.title)}》</h3>
      <p class="archive-subline">
        ${icon('navigation')}
        <span>先向 ${escapeHtml(walk.compass.directionName)} ${walk.compass.degree}° 走 ${walk.compass.distance} 米</span>
        <span>· ${escapeHtml(duration)} · ${escapeHtml(weather)}</span>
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
      ${walk.note && walk.note.trim() ? `<blockquote class="archive-note">“${escapeHtml(walk.note.trim())}”</blockquote>` : ''}
      <div class="archive-foot">
        <span class="archive-foot-meta">${escapeHtml(walk.stampDateStr || '')}${timeText}</span>
        <div class="archive-actions">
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

function handleListClick(event) {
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
    const search = $('#archive-search');
    if (search) search.value = '';
    render();
    return;
  }

  const deleteBtn = event.target.closest('[data-delete-archive]');
  if (!deleteBtn) return;

  const id = deleteBtn.dataset.deleteArchive;
  const index = state.archive.findIndex((w) => w.id === id);
  if (index < 0) return;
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
