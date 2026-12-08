/**
 * 步履盲盒 · 共享 UI：轻提示、弹窗、确认框、主题应用
 */
import { $, $$, icon } from './utils.js';

// ============================================================================
// 轻提示（可带一个动作按钮，例如「撤销」）
// ============================================================================
export function showToast(message, options = {}) {
  const { actionLabel, onAction, duration = 3000, iconName = 'sparkles' } = options;
  const root = $('#toast-root');
  if (!root) return;

  while (root.children.length >= 3) root.firstElementChild.remove();

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  toast.innerHTML = `${icon(iconName)}<span class="toast-text"></span>`;
  toast.querySelector('.toast-text').textContent = message;

  let timer = null;
  const dismiss = () => {
    window.clearTimeout(timer);
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 260);
  };
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(dismiss, duration);
  };

  if (actionLabel && typeof onAction === 'function') {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'toast-action';
    action.textContent = actionLabel;
    action.addEventListener('click', () => {
      dismiss();
      onAction();
    });
    toast.appendChild(action);
    // 有动作按钮时，鼠标悬停或聚焦期间不自动消失
    toast.addEventListener('mouseenter', () => window.clearTimeout(timer));
    toast.addEventListener('mouseleave', schedule);
    toast.addEventListener('focusin', () => window.clearTimeout(timer));
    toast.addEventListener('focusout', schedule);
  }

  root.appendChild(toast);
  schedule();
}

// ============================================================================
// 弹窗（含焦点陷阱与 Esc 关闭）
// ============================================================================
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const modalStack = [];

function focusables(root) {
  return $$(FOCUSABLE, root).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

export function openModal(modal) {
  if (!modal) return;
  modalStack.push({ modal, lastFocused: document.activeElement });
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  document.body.classList.add('modal-open');
  const first = focusables(modal)[0];
  first?.focus({ preventScroll: true });
}

export function closeModal(modal) {
  if (!modal || modal.hidden) return;
  modal.hidden = true;

  let restoredFocus = null;
  for (let i = modalStack.length - 1; i >= 0; i -= 1) {
    if (modalStack[i].modal === modal) {
      restoredFocus = modalStack[i].lastFocused;
      modalStack.splice(i, 1);
      break;
    }
  }

  const hasOpenModal = modalStack.some((entry) => entry.modal && !entry.modal.hidden);
  if (!hasOpenModal) {
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
  }
  if (restoredFocus && typeof restoredFocus.focus === 'function') {
    restoredFocus.focus({ preventScroll: true });
  }
}

/** 给弹窗绑定关闭与焦点陷阱；在模块初始化时调用一次 */
export function bindModal(modal, { onClose } = {}) {
  if (!modal) return;
  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-modal]')) {
      onClose?.();
      closeModal(modal);
    }
  });
  modal.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose?.();
      closeModal(modal);
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusables(modal);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/** 确认框，返回 Promise<boolean> */
export function confirmDialog({ title, message, confirmText = '确认', danger = true }) {
  return new Promise((resolve) => {
    const modal = $('#confirm-modal');
    const titleEl = $('#confirm-title');
    const descEl = $('#confirm-desc');
    const okBtn = $('#btn-confirm-ok');
    if (!modal || !okBtn) {
      resolve(false);
      return;
    }

    titleEl.textContent = title;
    descEl.textContent = message;
    okBtn.textContent = confirmText;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      okBtn.removeEventListener('click', onOk);
      modal.removeEventListener('click', onBackdrop);
      modal.removeEventListener('keydown', onKey);
      closeModal(modal);
      resolve(result);
    };
    const onOk = () => finish(true);
    const onBackdrop = (event) => {
      if (event.target.closest('[data-close-modal]')) finish(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        finish(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables(modal);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    okBtn.addEventListener('click', onOk);
    modal.addEventListener('click', onBackdrop);
    modal.addEventListener('keydown', onKey);

    openModal(modal);
    // 把焦点放在「取消」上，避免误触
    modal.querySelector('[data-close-modal].btn')?.focus({ preventScroll: true });
  });
}

// ============================================================================
// 无障碍：单选组方向键导航（ArrowLeft / ArrowRight / ArrowUp / ArrowDown）
// ============================================================================
export function bindRadioGroupKeys(container, radioSelector = '[role="radio"]') {
  if (!container) return;
  container.addEventListener('keydown', (event) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    if (!keys.includes(event.key)) return;
    const current = event.target.closest(radioSelector);
    if (!current || !container.contains(current)) return;

    const group = current.closest('[role="radiogroup"]') || container;
    const items = $$(radioSelector, group).filter((el) => !el.disabled);
    if (items.length < 2) return;

    const index = items.indexOf(current);
    if (index < 0) return;

    event.preventDefault();
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = items[(index + step + items.length) % items.length];
    next.focus();
    next.click();
  });
}

// ============================================================================
// 主题
// ============================================================================
export function resolveDark(theme) {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

export function applySettings(settings) {
  const root = document.documentElement;
  const dark = resolveDark(settings.theme);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.classList.toggle('reduce-motion', settings.motion === 'reduce');
  const meta = $('#meta-theme-color');
  if (meta) meta.setAttribute('content', dark ? '#14161A' : '#F6F2E9');
}
