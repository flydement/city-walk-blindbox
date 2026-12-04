/**
 * 步履盲盒 · 方向罗盘
 * 负责 SVG 渲染、指针动画，以及基于设备方向传感器的「实景罗盘」。
 */
import { prefersReducedMotion } from './utils.js';

const CENTER = 120;
const ARC_R = 92;

function compassSvg() {
  const ticks = [];
  for (let deg = 0; deg < 360; deg += 15) {
    const major = deg % 90 === 0;
    const rad = (deg * Math.PI) / 180;
    const r1 = major ? 94 : 100;
    const r2 = 106;
    const x1 = CENTER + r1 * Math.sin(rad);
    const y1 = CENTER - r1 * Math.cos(rad);
    const x2 = CENTER + r2 * Math.sin(rad);
    const y2 = CENTER - r2 * Math.cos(rad);
    ticks.push(
      `<line class="compass-tick${major ? ' is-major' : ''}" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" />`
    );
  }

  return `
<svg class="compass-svg" viewBox="0 0 240 240" role="img" aria-label="随机出发方向罗盘">
  <circle class="compass-ring" cx="${CENTER}" cy="${CENTER}" r="108" />
  <circle class="compass-ring-inner" cx="${CENTER}" cy="${CENTER}" r="100" />
  <g class="compass-ticks">${ticks.join('')}</g>
  <text class="compass-cardinal is-north" x="${CENTER}" y="50" text-anchor="middle">N</text>
  <text class="compass-cardinal" x="194" y="125" text-anchor="middle">E</text>
  <text class="compass-cardinal" x="${CENTER}" y="198" text-anchor="middle">S</text>
  <text class="compass-cardinal" x="46" y="125" text-anchor="middle">W</text>
  <path class="compass-arc" d="" />
  <g class="compass-heading">
    <path class="compass-heading-mark" d="M${CENTER} 14l8-12h-16z" />
  </g>
  <g class="compass-needle">
    <polygon class="compass-needle-tip" points="${CENTER},30 ${CENTER + 9},${CENTER} ${CENTER},${CENTER - 11} ${CENTER - 9},${CENTER}" />
    <polygon class="compass-needle-tail" points="${CENTER},208 ${CENTER + 7},${CENTER} ${CENTER},${CENTER + 11} ${CENTER - 7},${CENTER}" />
    <circle class="compass-pin" cx="${CENTER}" cy="${CENTER}" r="7" />
    <circle class="compass-pin-dot" cx="${CENTER}" cy="${CENTER}" r="2.6" />
  </g>
</svg>`;
}

/**
 * 在 mount 元素里挂载罗盘，返回控制接口。
 */
export function createCompass(mount) {
  if (!mount) return null;
  mount.innerHTML = compassSvg();

  const svg = mount.querySelector('svg');
  const needle = svg.querySelector('.compass-needle');
  const arc = svg.querySelector('.compass-arc');
  const headingGroup = svg.querySelector('.compass-heading');

  let visualAngle = 0;
  let target = 0;

  function updateArc(deg) {
    if (deg < 0.6 || deg > 359.4) {
      arc.setAttribute('d', '');
      return;
    }
    const rad = (deg * Math.PI) / 180;
    const x = CENTER + ARC_R * Math.sin(rad);
    const y = CENTER - ARC_R * Math.cos(rad);
    const large = deg > 180 ? 1 : 0;
    arc.setAttribute('d', `M${CENTER} ${CENTER - ARC_R}A${ARC_R} ${ARC_R} 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
  }

  function setTarget(deg, animate = true) {
    target = ((Math.round(deg) % 360) + 360) % 360;

    if (!animate || prefersReducedMotion()) {
      visualAngle = target;
      needle.style.transition = 'none';
    } else {
      const current = ((visualAngle % 360) + 360) % 360;
      let delta = target - current;
      if (delta <= 0) delta += 360;
      visualAngle += delta + 360;
      needle.style.transition = '';
    }
    // 强制一次重排，保证 transition 生效
    void needle.getBoundingClientRect();
    needle.style.transform = `rotate(${visualAngle}deg)`;
    updateArc(target);
  }

  function setHeading(deg) {
    headingGroup.style.transform = `rotate(${deg}deg)`;
  }

  function setLive(live) {
    svg.classList.toggle('is-live', Boolean(live));
    if (!live) svg.classList.remove('is-aligned');
  }

  function setAligned(aligned) {
    svg.classList.toggle('is-aligned', Boolean(aligned));
  }

  return { setTarget, setHeading, setLive, setAligned, get target() { return target; } };
}

// ============================================================================
// 实景罗盘：读取设备方向传感器
// ============================================================================
let liveActive = false;
let detachListener = null;
let sensorTimer = null;

function screenAngle() {
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

/**
 * 开始读取方向。onHeading(deg) 每次更新回调；onError(code) 在不可用时回调一次。
 * code: unsupported | denied | no-sensor
 */
export function startLiveHeading({ onHeading, onError }) {
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) {
    onError?.('unsupported');
    return;
  }

  const attach = () => {
    if (liveActive) return;
    liveActive = true;
    let gotData = false;

    const handler = (event) => {
      let heading = null;
      if (typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)) {
        heading = event.webkitCompassHeading; // iOS：自正北顺时针
      } else if (event.absolute === true && typeof event.alpha === 'number') {
        heading = (360 - event.alpha) % 360; // Android 绝对方向：自正北逆时针
      }
      if (heading === null) return;

      gotData = true;
      window.clearTimeout(sensorTimer);
      const compensated = (((heading + screenAngle()) % 360) + 360) % 360;
      onHeading?.(compensated);
    };

    const eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(eventName, handler, true);
    detachListener = () => window.removeEventListener(eventName, handler, true);

    sensorTimer = window.setTimeout(() => {
      if (!gotData) {
        stopLiveHeading();
        onError?.('no-sensor');
      }
    }, 2600);
  };

  if (typeof DOE.requestPermission === 'function') {
    // iOS 13+ 需要在用户手势里请求授权
    DOE.requestPermission()
      .then((result) => {
        if (result === 'granted') attach();
        else onError?.('denied');
      })
      .catch(() => onError?.('denied'));
  } else {
    attach();
  }
}

export function stopLiveHeading() {
  window.clearTimeout(sensorTimer);
  detachListener?.();
  detachListener = null;
  liveActive = false;
}

export function isLiveHeadingActive() {
  return liveActive;
}

/** 两个方位角之间的最短夹角（0–180） */
export function angleDelta(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}
