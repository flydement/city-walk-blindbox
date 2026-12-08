/**
 * 步履盲盒 · 我的视图：统计、步履日历、徽章、偏好与数据备份
 */
import { $, $$, icon, escapeHtml, on, emit, dateKey, walkDateKey, formatNumber } from '../utils.js';
import { state, persist, exportBackup, importBackup, clearAllData } from '../store.js';
import { computeStats, evaluateAchievements } from '../achievements.js';
import { showToast, confirmDialog, bindRadioGroupKeys } from '../ui.js';

let importMode = 'replace';

export function mountProfile() {
  $$('.segmented[data-setting]').forEach((group) => {
    bindRadioGroupKeys(group, 'button[data-value]');
    group.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-value]');
      if (!btn) return;
      const key = group.dataset.setting;
      if (!key || state.settings[key] === btn.dataset.value) return;
      state.settings[key] = btn.dataset.value;
      persist.settings();
      syncSettings();
    });
  });

  $('#btn-export-backup')?.addEventListener('click', handleExport);
  $('#btn-import-backup')?.addEventListener('click', () => {
    importMode = 'replace';
    $('#import-file')?.click();
  });
  $('#btn-import-merge')?.addEventListener('click', () => {
    importMode = 'merge';
    $('#import-file')?.click();
  });
  $('#import-file')?.addEventListener('change', handleImport);
  $('#btn-clear-data')?.addEventListener('click', handleClear);

  on('archive:changed', () => {
    if (state.currentView === 'profile') render();
  });
  on('custom:changed', () => {
    if (state.currentView === 'profile') render();
  });
  on('settings:changed', syncSettings);

  syncSettings();
  render();
}

export function renderProfile() {
  render();
}

// ============================================================================
// 统计
// ============================================================================
function render() {
  const stats = computeStats(state.archive, state.customTasks);

  setText('#stat-total-walks', formatNumber(stats.walks));
  setText('#stat-total-tasks', formatNumber(stats.tasks));
  setText('#stat-total-steps', formatNumber(stats.steps));
  setText('#stat-total-time', formatNumber(Math.round(stats.elapsed / 60)));
  setText('#stat-total-notes', formatNumber(stats.notes));

  renderHeatmap(stats);
  renderBadges(stats);
}

function setText(selector, value) {
  const el = $(selector);
  if (el) el.textContent = value;
}

// ============================================================================
// 步履日历（最近 12 周）
// ============================================================================
function renderHeatmap(stats) {
  const root = $('#heatmap');
  const monthsEl = $('#heatmap-months');
  if (!root) return;

  const counts = new Map();
  state.archive.forEach((walk) => {
    const key = walkDateKey(walk);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = dateKey(today);
  const mondayOffset = (today.getDay() + 6) % 7; // 周一为一周起点
  const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
  const start = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 11 * 7);

  const cells = [];
  const months = [];
  let lastMonth = -1;

  for (let week = 0; week < 12; week += 1) {
    let label = '';
    for (let day = 0; day < 7; day += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + week * 7 + day);
      const key = dateKey(date);
      const count = counts.get(key) || 0;
      const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
      const future = date.getTime() > today.getTime();
      if (day === 0 && date.getMonth() !== lastMonth) {
        label = `${date.getMonth() + 1}月`;
        lastMonth = date.getMonth();
      }
      cells.push(
        `<i class="heat-cell heat-${level}${future ? ' is-future' : ''}${key === todayKey ? ' is-today' : ''}" title="${key} · ${count} 次漫游"></i>`
      );
    }
    months.push(`<span>${label}</span>`);
  }

  root.innerHTML = cells.join('');
  if (monthsEl) monthsEl.innerHTML = months.join('');

  const streak = $('#heatmap-streak');
  if (streak) streak.textContent = `连续 ${stats.currentStreak} 天 · 最长 ${stats.bestStreak} 天`;
}

// ============================================================================
// 徽章
// ============================================================================
function renderBadges(stats) {
  const grid = $('#badge-grid');
  const summary = $('#badge-summary');
  if (!grid) return;

  const list = evaluateAchievements(stats);
  const unlocked = list.filter((b) => b.unlocked).length;
  if (summary) summary.textContent = `已解锁 ${unlocked} / ${list.length}`;

  grid.innerHTML = list
    .map(
      (badge) => `
      <div class="badge-item${badge.unlocked ? ' is-unlocked' : ''}">
        <span class="badge-icon">${icon(badge.icon)}</span>
        <div class="badge-body">
          <p class="badge-name">${escapeHtml(badge.name)}</p>
          <p class="badge-desc">${escapeHtml(badge.desc)}</p>
          ${
            badge.unlocked
              ? ''
              : `<div class="badge-progress" role="progressbar" aria-label="${escapeHtml(badge.name)} 进度" aria-valuenow="${badge.value}" aria-valuemin="0" aria-valuemax="${badge.target}"><i style="width: ${Math.round(badge.ratio * 100)}%"></i></div>`
          }
        </div>
      </div>`
    )
    .join('');
}

// ============================================================================
// 设置
// ============================================================================
function syncSettings() {
  $$('.segmented[data-setting]').forEach((group) => {
    const value = state.settings[group.dataset.setting];
    $$('button[data-value]', group).forEach((btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.value === value));
    });
  });
}

// ============================================================================
// 备份
// ============================================================================
function handleExport() {
  const data = exportBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `city-walk-backup-${dateKey()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  showToast(`已导出备份：${data.archive.length} 条足迹 · ${data.customTasks.length} 条私藏`, { iconName: 'download' });
}

async function handleImport(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;

  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    showToast('这个文件不是有效的 JSON 备份', { iconName: 'info' });
    return;
  }
  if (!payload || payload.app !== 'city-walk-blindbox') {
    showToast('这不是步履盲盒的备份文件', { iconName: 'info' });
    return;
  }

  const incomingWalks = Array.isArray(payload.archive) ? payload.archive.length : 0;
  const incomingCustom = Array.isArray(payload.customTasks) ? payload.customTasks.length : 0;

  if (importMode === 'replace') {
    const ok = await confirmDialog({
      title: '覆盖导入备份？',
      message: `当前设备上的 ${state.archive.length} 条足迹和 ${state.customTasks.length} 条私藏任务，会被备份里的 ${incomingWalks} 条足迹和 ${incomingCustom} 条私藏任务替换。`,
      confirmText: '覆盖导入',
      danger: true,
    });
    if (!ok) return;
  }

  const result = importBackup(payload, importMode);
  if (!result.ok) {
    showToast(result.message, { iconName: 'info' });
    return;
  }
  emit('app:refresh');
  showToast(`${result.message}：足迹 ${result.counts.archive} 条 · 私藏 ${result.counts.customTasks} 条`, {
    iconName: 'check',
    duration: 4000,
  });
}

async function handleClear() {
  const ok = await confirmDialog({
    title: '清空所有数据？',
    message: `将删除 ${state.archive.length} 条漫游足迹和 ${state.customTasks.length} 条私藏任务。建议先导出备份。`,
    confirmText: '清空',
    danger: true,
  });
  if (!ok) return;

  const snapshot = exportBackup();
  clearAllData();
  emit('app:refresh');
  showToast('已清空全部数据', {
    iconName: 'trash',
    actionLabel: '撤销',
    duration: 8000,
    onAction: () => {
      importBackup(snapshot, 'replace');
      emit('app:refresh');
    },
  });
}
