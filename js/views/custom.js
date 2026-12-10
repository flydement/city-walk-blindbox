/**
 * 步履盲盒 · 私藏任务池视图
 */
import { $, icon, escapeHtml, on, emit } from '../utils.js';
import { state, persist } from '../store.js';
import { TASK_CATEGORIES, TASK_LIBRARY, CUSTOM_PACKS } from '../data.js';
import { getCategoryMeta } from '../matcher.js';
import { computeStats, evaluateAchievements } from '../achievements.js';
import { showToast, bindRadioGroupKeys } from '../ui.js';
import { playClick, playTrophy } from '../sound.js';

const BUDGET_LABELS = { '0': '0 元白嫖', '20': '20 元小确幸', '50': '50 元微奢' };
let activeFilter = 'all';
let editingId = null;

export function mountCustom() {
  $('#custom-form')?.addEventListener('submit', handleSubmit);
  $('#custom-list')?.addEventListener('click', handleListClick);
  $('#custom-packs')?.addEventListener('click', handlePackClick);
  const filters = $('#custom-filters');
  bindRadioGroupKeys(filters, '[role="tab"]');
  filters?.addEventListener('click', handleFilterClick);
  $('#btn-custom-cancel')?.addEventListener('click', exitEditMode);

  $('#custom-title')?.addEventListener('input', updateCharCounts);
  $('#custom-detail')?.addEventListener('input', updateCharCounts);

  on('custom:changed', () => {
    if (editingId && !state.customTasks.some((t) => t.id === editingId)) {
      exitEditMode({ silent: true });
    }
    if (state.currentView === 'custom') render();
  });

  updateCharCounts();
  render();
}

export function renderCustom() {
  render();
}

function updateCharCounts() {
  const titleInput = $('#custom-title');
  const detailInput = $('#custom-detail');
  const titleCount = $('#custom-title-count');
  const detailCount = $('#custom-detail-count');
  if (titleInput && titleCount) titleCount.textContent = `${titleInput.value.length} / 60`;
  if (detailInput && detailCount) detailCount.textContent = `${detailInput.value.length} / 140`;
}

function enterEditMode(task) {
  editingId = task.id;
  const titleInput = $('#custom-title');
  const detailInput = $('#custom-detail');
  const categorySelect = $('#custom-category');
  const budgetSelect = $('#custom-budget');
  const formTitle = $('#custom-form-title');
  const submitBtn = $('#btn-custom-submit');
  const cancelBtn = $('#btn-custom-cancel');

  if (titleInput) titleInput.value = task.title || '';
  if (detailInput) detailInput.value = task.desc || '';
  if (categorySelect) categorySelect.value = task.category || 'observe';
  if (budgetSelect) budgetSelect.value = task.budget || '0';
  if (formTitle) formTitle.textContent = '编辑私藏任务';
  if (submitBtn) submitBtn.innerHTML = `${icon('check')}<span>保存修改</span>`;
  if (cancelBtn) cancelBtn.hidden = false;

  updateCharCounts();
  render();
  titleInput?.focus();
}

function exitEditMode({ silent = false } = {}) {
  editingId = null;
  const titleInput = $('#custom-title');
  const detailInput = $('#custom-detail');
  const formTitle = $('#custom-form-title');
  const submitBtn = $('#btn-custom-submit');
  const cancelBtn = $('#btn-custom-cancel');

  if (titleInput) titleInput.value = '';
  if (detailInput) detailInput.value = '';
  if (formTitle) formTitle.textContent = '写入一条新私藏任务';
  if (submitBtn) submitBtn.innerHTML = `${icon('plus')}<span>放进我的散步盲盒</span>`;
  if (cancelBtn) cancelBtn.hidden = true;

  updateCharCounts();
  if (!silent) render();
}

function renderPacks() {
  const root = $('#custom-packs');
  if (!root) return;
  const existingTitles = new Set(state.customTasks.map((t) => t.title.trim().toLowerCase()));
  root.innerHTML = CUSTOM_PACKS.map((pack) => {
    const remaining = pack.tasks.filter((t) => !existingTitles.has(t.title.trim().toLowerCase())).length;
    const allAdded = remaining === 0;
    return `
      <div class="pack-card${allAdded ? ' is-installed' : ''}">
        <div class="pack-card-info">
          <strong class="pack-card-name">${escapeHtml(pack.name)}</strong>
          <span class="pack-card-desc">${escapeHtml(pack.desc)}</span>
        </div>
        <button type="button" class="btn btn-quiet btn-sm" data-install-pack="${escapeHtml(pack.id)}" ${allAdded ? 'disabled' : ''}>
          ${icon(allAdded ? 'check' : 'plus')}<span>${allAdded ? '已收录' : `收录 ${remaining} 条`}</span>
        </button>
      </div>`;
  }).join('');
}

function render() {
  renderPacks();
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
      const isEditing = task.id === editingId;
      return `
        <li class="custom-card${isEditing ? ' is-editing' : ''}">
          <div>
            <div class="custom-card-meta">
              <span class="tag">${cat.index} · ${escapeHtml(cat.name)}</span>
              <span class="tag">${icon('wallet')}${escapeHtml(BUDGET_LABELS[task.budget] || BUDGET_LABELS['0'])}</span>
            </div>
            <p class="custom-card-title">${escapeHtml(task.title)}</p>
            ${task.desc ? `<p class="custom-card-desc">${escapeHtml(task.desc)}</p>` : ''}
          </div>
          <div class="custom-card-actions">
            <button type="button" class="btn btn-quiet btn-sm" data-edit-custom="${escapeHtml(task.id)}" aria-label="编辑私藏任务：${escapeHtml(task.title)}">
              ${icon('pen')}<span>编辑</span>
            </button>
            <button type="button" class="btn btn-quiet btn-sm" data-delete-custom="${escapeHtml(task.id)}" aria-label="删除私藏任务：${escapeHtml(task.title)}">
              ${icon('trash')}<span>删除</span>
            </button>
          </div>
        </li>`;
    })
    .join('');
}

function handlePackClick(event) {
  const btn = event.target.closest('[data-install-pack]');
  if (!btn || btn.disabled) return;
  const pack = CUSTOM_PACKS.find((p) => p.id === btn.dataset.installPack);
  if (!pack) return;

  const beforeUnlocked = new Set(
    evaluateAchievements(computeStats(state.archive, state.customTasks))
      .filter((b) => b.unlocked)
      .map((b) => b.id)
  );

  const existingTitles = new Set(state.customTasks.map((t) => t.title.trim().toLowerCase()));
  let added = 0;
  pack.tasks.forEach((tpl, idx) => {
    if (existingTitles.has(tpl.title.trim().toLowerCase())) return;
    state.customTasks.unshift({
      id: `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      title: tpl.title,
      desc: tpl.desc,
      category: tpl.category,
      budget: tpl.budget,
      createdAt: new Date().toISOString(),
    });
    added += 1;
  });

  if (added === 0) {
    showToast(`「${pack.name}」里的任务已经全部收录啦`, { iconName: 'info' });
    return;
  }

  persist.customTasks();
  render();

  const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
    (b) => b.unlocked && !beforeUnlocked.has(b.id)
  );
  if (newlyUnlocked.length > 0) {
    playTrophy();
    const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
    showToast(`已收录「${pack.name}」${added} 条 · 解锁新徽章 ${names}`, {
      iconName: 'trophy',
      actionLabel: '去看看',
      duration: 5200,
      onAction: () => emit('nav:goto', 'profile'),
    });
  } else {
    playClick();
    showToast(`已收录「${pack.name}」的 ${added} 条灵感任务`, { iconName: 'heart' });
  }
}

function handleFilterClick(event) {
  const chip = event.target.closest('[data-filter]');
  if (!chip) return;
  activeFilter = chip.dataset.filter;
  render();
}

function handleSubmit(event) {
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

  const normalizedTitle = title.toLowerCase();
  const duplicate = state.customTasks.find(
    (t) => t.id !== editingId && t.title.trim().toLowerCase() === normalizedTitle
  );
  if (duplicate) {
    titleInput.focus();
    showToast('私藏任务池里已经有一条同名任务了', { iconName: 'info' });
    return;
  }

  if (editingId) {
    const existing = state.customTasks.find((t) => t.id === editingId);
    if (existing) {
      existing.title = title;
      existing.desc = desc;
      existing.category = categorySelect.value;
      existing.budget = budgetSelect.value;
      persist.customTasks();
      exitEditMode({ silent: true });
      render();
      showToast('已更新这条私藏任务', { iconName: 'check' });
      return;
    }
    exitEditMode({ silent: true });
  }

  const beforeUnlocked = new Set(
    evaluateAchievements(computeStats(state.archive, state.customTasks))
      .filter((b) => b.unlocked)
      .map((b) => b.id)
  );

  state.customTasks.unshift({
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    desc,
    category: categorySelect.value,
    budget: budgetSelect.value,
    createdAt: new Date().toISOString(),
  });
  persist.customTasks();

  const newlyUnlocked = evaluateAchievements(computeStats(state.archive, state.customTasks)).filter(
    (b) => b.unlocked && !beforeUnlocked.has(b.id)
  );

  titleInput.value = '';
  detailInput.value = '';
  updateCharCounts();
  if (activeFilter !== 'all' && activeFilter !== categorySelect.value) activeFilter = 'all';
  render();

  if (newlyUnlocked.length > 0) {
    const names = newlyUnlocked.map((b) => `「${b.name}」`).join(' ');
    showToast(`解锁新徽章 ${names}`, {
      iconName: 'trophy',
      actionLabel: '去看看',
      duration: 5200,
      onAction: () => emit('nav:goto', 'profile'),
    });
  } else {
    showToast('已放进你的散步盲盒，下次抽取时可能会遇见它', { iconName: 'heart' });
  }
}

function handleListClick(event) {
  const editBtn = event.target.closest('[data-edit-custom]');
  if (editBtn) {
    const task = state.customTasks.find((t) => t.id === editBtn.dataset.editCustom);
    if (task) enterEditMode(task);
    return;
  }

  const btn = event.target.closest('[data-delete-custom]');
  if (!btn) return;

  const id = btn.dataset.deleteCustom;
  const index = state.customTasks.findIndex((t) => t.id === id);
  if (index < 0) return;
  if (editingId === id) exitEditMode({ silent: true });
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
