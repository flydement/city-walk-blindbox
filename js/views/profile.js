/**
 * 步履盲盒 · 我的视图：统计、偏好画像、步履日历、徽章、偏好与数据备份
 */
import { $, $$, icon, escapeHtml, on, emit, dateKey, walkDateKey, formatNumber, formatDurationCN } from '../utils.js';
import { state, persist, exportBackup, importBackup, clearAllData } from '../store.js';
import { getOptionMeta } from '../matcher.js';
import { computeStats, evaluateAchievements } from '../achievements.js';
import { showToast, confirmDialog, bindRadioGroupKeys, openModal, bindModal } from '../ui.js';
import { renderYearbookPoster } from '../poster.js';
import { canvasToBlob } from '../ticket.js';
import { formatDistance } from '../route.js';

let importMode = 'replace';
let posterTheme = 'paper';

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
  $('#btn-export-markdown')?.addEventListener('click', handleExportMarkdown);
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
  $('#heatmap')?.addEventListener('click', (event) => {
    const cell = event.target.closest('[data-heat-date]');
    if (!cell || cell.disabled) return;
    selectedHeatKey = selectedHeatKey === cell.dataset.heatDate ? null : cell.dataset.heatDate;
    render();
  });
  $('#heatmap-detail')?.addEventListener('click', (event) => {
    const jumpBtn = event.target.closest('[data-jump-date]');
    if (!jumpBtn) return;
    emit('archive:filter-date', jumpBtn.dataset.jumpDate);
    emit('nav:goto', 'archive');
  });

  mountPosterModal();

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

  renderInsights(stats);
  renderHeatmap(stats);
  renderBadges(stats);
}

function topEntry(bucket) {
  const entries = Object.entries(bucket || {}).sort((a, b) => b[1] - a[1]);
  return entries[0] || null;
}

function renderInsights(stats) {
  const container = $('#insights-body');
  if (!container) return;

  if (stats.walks === 0) {
    container.innerHTML = `<p class="insights-empty">完成第一次盖章漫游后，这里会生成你的城市漫游偏好画像。</p>`;
    return;
  }

  const topWeather = topEntry(stats.byWeather);
  const topMood = topEntry(stats.byMood);
  const topDuration = topEntry(stats.byDuration);
  const topBudget = topEntry(stats.byBudget);
  const completionRate = stats.totalTasks > 0 ? Math.round((stats.tasks / stats.totalTasks) * 100) : 0;

  const cards = [
    topWeather && {
      label: '偏爱天气',
      value: getOptionMeta('weather', topWeather[0]).label,
      meta: `${topWeather[1]} / ${stats.walks} 次`,
      ratio: topWeather[1] / stats.walks,
    },
    topMood && {
      label: '常见心境',
      value: getOptionMeta('mood', topMood[0]).label,
      meta: `${topMood[1]} / ${stats.walks} 次`,
      ratio: topMood[1] / stats.walks,
    },
    topDuration && {
      label: '常用时长',
      value: getOptionMeta('duration', topDuration[0]).label,
      meta: `${topDuration[1]} / ${stats.walks} 次`,
      ratio: topDuration[1] / stats.walks,
    },
    topBudget && {
      label: '偏好预算',
      value: getOptionMeta('budget', topBudget[0]).label,
      meta: `${topBudget[1]} / ${stats.walks} 次`,
      ratio: topBudget[1] / stats.walks,
    },
    {
      label: '平均任务完成率',
      value: `${completionRate}%`,
      meta: `共完成 ${formatNumber(stats.tasks)} / ${formatNumber(stats.totalTasks)} 项`,
      ratio: completionRate / 100,
    },
    {
      label: '珍藏漫游',
      value: `${formatNumber(stats.favorites)} 次`,
      meta: `已集齐 ${stats.weatherVariety} / 5 种天气氛围`,
      ratio: stats.weatherVariety / 5,
    },
  ].filter(Boolean);

  container.innerHTML = `
    <div class="insights-grid">
      ${cards
        .map(
          (c) => `
        <div class="insight-card">
          <div class="insight-top">
            <span class="insight-label">${escapeHtml(c.label)}</span>
            <span class="insight-meta mono">${escapeHtml(c.meta)}</span>
          </div>
          <p class="insight-value">${escapeHtml(c.value)}</p>
          <div class="insight-bar" aria-hidden="true"><i style="width: ${Math.max(4, Math.min(100, Math.round(c.ratio * 100)))}%"></i></div>
        </div>`
        )
        .join('')}
    </div>`;
}

function setText(selector, value) {
  const el = $(selector);
  if (el) el.textContent = value;
}

let selectedHeatKey = null;

// ============================================================================
// 步履日历（最近 12 周）
// ============================================================================
function renderHeatmap(stats) {
  const root = $('#heatmap');
  const monthsEl = $('#heatmap-months');
  if (!root) return;

  const walksByDay = new Map();
  state.archive.forEach((walk) => {
    const key = walkDateKey(walk);
    if (!key) return;
    if (!walksByDay.has(key)) walksByDay.set(key, []);
    walksByDay.get(key).push(walk);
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
      const dayWalks = walksByDay.get(key) || [];
      const count = dayWalks.length;
      const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
      const future = date.getTime() > today.getTime();
      if (day === 0 && date.getMonth() !== lastMonth) {
        label = `${date.getMonth() + 1}月`;
        lastMonth = date.getMonth();
      }
      cells.push(
        `<button type="button" class="heat-cell heat-${level}${future ? ' is-future' : ''}${key === todayKey ? ' is-today' : ''}${key === selectedHeatKey ? ' is-selected' : ''}" data-heat-date="${key}" aria-label="${key}，${count} 次漫游" title="${key} · ${count} 次漫游"${future ? ' disabled' : ''}></button>`
      );
    }
    months.push(`<span>${label}</span>`);
  }

  root.innerHTML = cells.join('');
  if (monthsEl) monthsEl.innerHTML = months.join('');

  const streak = $('#heatmap-streak');
  if (streak) streak.textContent = `连续 ${stats.currentStreak} 天 · 最长 ${stats.bestStreak} 天`;

  renderHeatmapDetail(walksByDay);
}

function renderHeatmapDetail(walksByDay) {
  const detail = $('#heatmap-detail');
  if (!detail) return;
  if (!selectedHeatKey) {
    detail.textContent = '点击任意日期格，查看当天的漫游记录';
    detail.classList.remove('has-walks');
    return;
  }
  const dayWalks = walksByDay.get(selectedHeatKey) || [];
  if (dayWalks.length === 0) {
    detail.textContent = `${selectedHeatKey} · 这一天还没有漫游记录`;
    detail.classList.remove('has-walks');
    return;
  }
  const titles = dayWalks
    .slice(0, 2)
    .map((w) => `《${w.title}》`)
    .join('、');
  const suffix = dayWalks.length > 2 ? ` 等 ${dayWalks.length} 次` : '';
  detail.innerHTML = `
    <span>${escapeHtml(selectedHeatKey)} · ${dayWalks.length} 次漫游：${escapeHtml(titles)}${escapeHtml(suffix)}</span>
    <button type="button" class="btn btn-quiet btn-sm heatmap-jump-btn" data-jump-date="${escapeHtml(selectedHeatKey)}">
      <span>查看当天足迹</span>${icon('arrow-right')}
    </button>`;
  detail.classList.add('has-walks');
}

function formatBadgeProgress(badge) {
  if (badge.id === 'slow-walker') {
    return `${formatNumber(Math.round(badge.value / 60))} / ${formatNumber(Math.round(badge.target / 60))} 分钟`;
  }
  if (badge.id === 'five-km') {
    return `${formatDistance(badge.value)} / 5.00 km`;
  }
  return `${formatNumber(badge.value)} / ${formatNumber(badge.target)}`;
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
              : `<div class="badge-progress-row">
                  <div class="badge-progress" role="progressbar" aria-label="${escapeHtml(badge.name)} 进度" aria-valuenow="${badge.value}" aria-valuemin="0" aria-valuemax="${badge.target}"><i style="width: ${Math.round(badge.ratio * 100)}%"></i></div>
                  <span class="badge-progress-text mono">${escapeHtml(formatBadgeProgress(badge))}</span>
                </div>`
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

function handleExportMarkdown() {
  if (state.archive.length === 0) {
    showToast('还没有漫游足迹可以导出为日记', { iconName: 'info' });
    return;
  }
  const stats = computeStats(state.archive, state.customTasks);
  const lines = [
    '# 步履盲盒 · 城市漫游日记',
    '',
    `> 导出日期：${dateKey()} · 累计漫游 ${stats.walks} 次 · 完成任务 ${stats.tasks} 项 · 约走 ${formatNumber(stats.steps)} 步`,
    '',
  ];
  state.archive.forEach((walk) => {
    const weather = getOptionMeta('weather', walk.config.weather).label;
    const duration = getOptionMeta('duration', walk.config.duration).label;
    const mood = getOptionMeta('mood', walk.config.mood).label;
    const budget = getOptionMeta('budget', walk.config.budget).label;
    const favMark = walk.favorite ? ' ★' : '';
    const dailyMark = walk.daily ? '（每日限定）' : '';
    const placeMark = walk.place ? ` · ${walk.place}` : '';
    lines.push(`## ${walk.code} · 《${walk.title}》${placeMark}${favMark}${dailyMark}`);
    lines.push('');
    lines.push(
      `- **日期**：${walk.dateStr || walk.stampDateStr || ''}` +
        (walk.elapsedSec > 0 ? ` · 用时 ${formatDurationCN(walk.elapsedSec)}` : '') +
        (walk.route && walk.route.distanceM > 0 ? ` · GPS 轨迹 ${formatDistance(walk.route.distanceM)}` : '')
    );
    lines.push(`- **条件**：${duration} · ${weather} · ${mood} · ${budget}`);
    lines.push(`- **起步方向**：先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米`);
    lines.push('');
    walk.tasks.forEach((t) => {
      lines.push(`- [${t.done ? 'x' : ' '}] ${t.title}`);
    });
    if (walk.note && walk.note.trim()) {
      lines.push('');
      lines.push(`> ${walk.note.trim().replace(/\n/g, '\n> ')}`);
    }
    lines.push('');
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `city-walk-diary-${dateKey()}.md`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  showToast(`已导出 Markdown 漫游日记（${state.archive.length} 篇）`, { iconName: 'file-text' });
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

// ============================================================================
// 步履年鉴海报
// ============================================================================
function syncPosterThemeButtons() {
  $$('[data-poster-theme]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.posterTheme === posterTheme));
  });
}

async function drawPoster() {
  const canvas = $('#poster-canvas');
  if (!canvas) return;
  const stats = computeStats(state.archive, state.customTasks);
  const badges = evaluateAchievements(stats);
  await renderYearbookPoster(canvas, { stats, badges, archive: state.archive }, posterTheme);
}

function mountPosterModal() {
  const modal = $('#poster-modal');
  if (!modal) return;
  bindModal(modal);

  const themeGroup = $('#poster-themes');
  bindRadioGroupKeys(themeGroup, '[data-poster-theme]');
  $$('[data-poster-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      posterTheme = btn.dataset.posterTheme;
      syncPosterThemeButtons();
      drawPoster();
    });
  });

  $('#btn-open-poster')?.addEventListener('click', async () => {
    syncPosterThemeButtons();
    openModal(modal);
    await drawPoster();
  });

  $('#btn-download-poster')?.addEventListener('click', async () => {
    const canvas = $('#poster-canvas');
    if (!canvas) return;
    try {
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `city-walk-yearbook-${dateKey()}.png`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      showToast('已保存步履年鉴海报', { iconName: 'download' });
    } catch {
      showToast('海报导出失败，请长按图片保存', { iconName: 'info' });
    }
  });

  $('#btn-share-poster')?.addEventListener('click', async () => {
    const canvas = $('#poster-canvas');
    if (!canvas) return;
    try {
      const blob = await canvasToBlob(canvas);
      const file = new File([blob], `city-walk-yearbook-${dateKey()}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '步履盲盒 · 城市步履年鉴' });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    showToast('当前浏览器不支持图片直享，请点击下载保存', { iconName: 'info' });
  });
}
