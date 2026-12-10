/**
 * 步履盲盒 · 车票预览弹窗：主题切换、下载、分享、复制文字版
 */
import { $, $$, on } from './utils.js';
import { state, persist } from './store.js';
import { renderTicket, canvasToBlob, buildWalkText } from './ticket.js';
import { buildShareUrl } from './share.js';
import { openModal, bindModal, bindRadioGroupKeys, showToast } from './ui.js';

let currentTheme = 'paper';

function syncThemeButtons() {
  $$('[data-ticket-theme]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.ticketTheme === currentTheme));
  });
}

async function draw() {
  const canvas = $('#ticket-canvas');
  if (!canvas || !state.ticketTargetWalk) return;
  await renderTicket(canvas, state.ticketTargetWalk, currentTheme);
}

export function mountTicketModal() {
  const modal = $('#ticket-modal');
  bindModal(modal);
  currentTheme = state.settings.ticketTheme || 'paper';

  const themesGroup = $('#ticket-themes');
  bindRadioGroupKeys(themesGroup, '[data-ticket-theme]');

  $$('[data-ticket-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentTheme = btn.dataset.ticketTheme;
      state.settings.ticketTheme = currentTheme;
      persist.settings();
      syncThemeButtons();
      draw();
    });
  });

  on('settings:changed', () => {
    const next = state.settings.ticketTheme || 'paper';
    if (next !== currentTheme) {
      currentTheme = next;
      syncThemeButtons();
      if (modal && !modal.hidden) draw();
    }
  });

  $('#btn-download-ticket')?.addEventListener('click', downloadTicket);
  $('#btn-share-ticket')?.addEventListener('click', shareTicket);
  $('#btn-copy-walk')?.addEventListener('click', async () => {
    const ok = await copyText(buildWalkText(state.ticketTargetWalk));
    showToast(ok ? '已复制文字版，可以直接粘贴分享' : '复制失败，请手动长按选择文字', { iconName: 'copy' });
  });
  $('#btn-copy-link')?.addEventListener('click', async () => {
    if (!state.ticketTargetWalk) return;
    const ok = await copyText(buildShareUrl(state.ticketTargetWalk));
    showToast(ok ? '已复制剧本链接，朋友打开就能拆同款盲盒' : '复制链接失败，请手动复制地址栏', { iconName: 'link' });
  });
}

export async function openTicketModal(walk) {
  if (!walk) return;
  state.ticketTargetWalk = walk;
  currentTheme = state.settings.ticketTheme || 'paper';
  const title = $('#ticket-modal-title');
  if (title) title.textContent = `${walk.code} · 复古漫游车票`;
  syncThemeButtons();
  openModal($('#ticket-modal'));
  await draw();
}

async function downloadTicket() {
  const canvas = $('#ticket-canvas');
  const walk = state.ticketTargetWalk;
  if (!canvas || !walk) return;
  try {
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `city-walk-${walk.code}.png`;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast(`已下载 city-walk-${walk.code}.png`, { iconName: 'download' });
  } catch {
    showToast('导出失败，可以试试长按车票图片保存', { iconName: 'info' });
  }
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 退回到 execCommand
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function shareTicket() {
  const canvas = $('#ticket-canvas');
  const walk = state.ticketTargetWalk;
  if (!canvas || !walk) return;

  const text = buildWalkText(walk);
  try {
    const blob = await canvasToBlob(canvas);
    const file = new File([blob], `city-walk-${walk.code}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: '步履盲盒 · 城市漫游车票', text });
      return;
    }
    if (navigator.share) {
      await navigator.share({ title: '步履盲盒 · 城市漫游车票', text });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }

  const ok = await copyText(text);
  showToast(ok ? '当前浏览器不支持直接分享，已复制文字版' : '当前浏览器不支持分享', { iconName: 'copy' });
}
