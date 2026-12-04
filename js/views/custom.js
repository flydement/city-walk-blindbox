/**
 * 步履盲盒 · 私藏任务池视图
 */
import { $, icon, escapeHtml, on } from '../utils.js';
import { state, persist } from '../store.js';
import { TASK_CATEGORIES, TASK_LIBRARY } from '../data.js';
import { getCategoryMeta } from '../matcher.js';
import { showToast } from '../ui.js';

const BUDGET_LABELS = { '0': '0 元白嫖', '20': '20 元小确幸', '50': '50 元微奢' };
let activeFilter = 'all';

export function mountCustom() {
  $('#custom-form')?.addEventListener('submit', handleAdd);
  $('#custom-list')?.addEventListener('click', handleListClick);
  $('#custom-filters')?.addEventListener('click', handleFilterClick);
  on('custom:changed', render);
  render();
}

export function renderCustom() {
  render();
}

function render() {
  const list = $('#custom-list');
  const summary = $('#pool-summary');
  const filters = $('#custom-filters');
  if (!list) return;

  if (summary) summary.textContent = `内置 ${TASK_LIBRARY.length} 条 · 私藏 ${state.customTasks.length} 条`;

  if (filters) {
    const counts = { all: state.customTasks.length };
    TASK_CATEGORIES.forEach((cat) => {
      counts[cat.id] = state.customTasks.filter((t) => t.category === cat.id).length;
    });
    const chips = [{ id: 'all', name: '全部' }, ...TASK_CATEGORIES.map((c) => ({ id: c.id, name: c.name }))];
    filters.innerHTML = chips
      .map(
        (chip) => `
        <button type="button" role="tab" class="filter-chip${activeFilter === chip.id ? ' is-active' : ''}" aria-selected="${activeFilter === chip.id}" data-filter="${chip.id}">
          ${escapeHtml(chip.name)}<span class="filter-chip-count">${counts[chip.id] || 0}</span>
        </button>`
      )
      .join('');
  }

  const visible =
    activeFilter === 'all' ? state.customTasks : state.customTasks.filter((t) => t.category === activeFilter);

  if (visible.length === 0) {
    list.innerHTML = `
      <li class="empty">
        <span class="empty-icon">${icon('heart')}</span>
        <p class="empty-title">${state.customTasks.length === 0 ? '还没有私藏漫游任务' : '这个维度下还没有任务'}</p>
        <p class="empty-desc">${state.customTasks.length === 0 ? '在左侧写下你偏爱的街头小事，下次拆盲盒时它就会悄悄出现。' : '换一个维度看看，或者在左侧添加一条。'}</p>
      </li>`;
    return;
  }

  list.innerHTML = visible
    .map((task) => {
      const cat = getCategoryMeta(task.category);
      return `
        <li class="custom-card">
          <div>
            <div class="custom-card-meta">
              <span class="tag">${cat.index} · ${escapeHtml(cat.name)}</span>
              <span class="tag">${icon('wallet')}${escapeHtml(BUDGET_LABELS[task.budget] || BUDGET_LABELS['0'])}</span>
            </div>
            <p class="custom-card-title">${escapeHtml(task.title)}</p>
            ${task.desc ? `<p class="custom-card-desc">${escapeHtml(task.desc)}</p>` : ''}
          </div>
          <button type="button" class="btn btn-quiet btn-sm" data-delete-custom="${escapeHtml(task.id)}" aria-label="删除私藏任务：${escapeHtml(task.title)}">
            ${icon('trash')}<span>删除</span>
          </button>
        </li>`;
    })
    .join('');
}

function handleFilterClick(event) {
  const chip = event.target.closest('[data-filter]');
  if (!chip) return;
  activeFilter = chip.dataset.filter;
  render();
}

function handleAdd(event) {
  event.preventDefault();
  const titleInput = $('#custom-title');
  const detailInput = $('#custom-detail');
  const categorySelect = $('#custom-category');
  const budgetSelect = $('#custom-budget');

  const title = titleInput.value.trim();
  const desc = detailInput.value.trim();

  if (!title) {
    titleInput.focus();
    showToast('请先写下任务标题', { iconName: 'info' });
    return;
  }

  state.customTasks.unshift({
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    desc,
    category: categorySelect.value,
    budget: budgetSelect.value,
    createdAt: new Date().toISOString(),
  });
  persist.customTasks();

  titleInput.value = '';
  detailInput.value = '';
  if (activeFilter !== 'all' && activeFilter !== categorySelect.value) activeFilter = 'all';
  render();
  showToast('已放进你的散步盲盒，下次抽取时可能会遇见它', { iconName: 'heart' });
}

function handleListClick(event) {
  const btn = event.target.closest('[data-delete-custom]');
  if (!btn) return;

  const id = btn.dataset.deleteCustom;
  const index = state.customTasks.findIndex((t) => t.id === id);
  if (index < 0) return;
  const [removed] = state.customTasks.splice(index, 1);
  persist.customTasks();
  render();

  showToast('已从私藏任务池移除', {
    iconName: 'trash',
    actionLabel: '撤销',
    duration: 6000,
    onAction: () => {
      if (state.customTasks.some((t) => t.id === removed.id)) return;
      state.customTasks.splice(Math.min(index, state.customTasks.length), 0, removed);
      persist.customTasks();
      render();
    },
  });
}
