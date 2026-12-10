/**
 * 步履盲盒 · 剧本无服务器分享链接编解码
 * 将单盒漫游剧本压缩为 UTF-8 Base64URL 写入 ?walk=...，无需后端即可和朋友分享同款盲盒。
 */
import { formatChineseDate, formatStampDate } from './utils.js';
import { DEFAULT_CONFIG, nextWalkCode } from './store.js';

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/** 构造可分享的漫游剧本链接 */
export function buildShareUrl(walk) {
  if (!walk || !Array.isArray(walk.tasks)) return window.location.href;
  const compact = {
    v: 1,
    t: walk.title,
    c: [walk.config.duration, walk.config.weather, walk.config.mood, walk.config.budget],
    p: [walk.compass.degree, walk.compass.directionName, walk.compass.distance],
    b: walk.bgm,
    s: walk.estimatedSteps,
    k: walk.startTip,
    ts: walk.tasks.map((task) => [task.category, task.title, task.desc]),
  };
  const encoded = utf8ToBase64Url(JSON.stringify(compact));
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = 'generator';
  url.searchParams.set('walk', encoded);
  return url.toString();
}

/** 从当前页面 URL 解析分享剧本（无则返回 null） */
export function parseSharedWalkFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('walk');
    if (!raw || raw.length > 6000) return null;
    const data = JSON.parse(base64UrlToUtf8(raw));
    if (!data || data.v !== 1 || !data.t || !Array.isArray(data.ts) || data.ts.length === 0) {
      return null;
    }
    const [duration, weather, mood, budget] = Array.isArray(data.c) ? data.c : [];
    const [degree, directionName, distance] = Array.isArray(data.p) ? data.p : [];
    const now = new Date();
    return {
      id: `walk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      code: nextWalkCode(),
      createdAt: now.toISOString(),
      dateStr: formatChineseDate(now),
      stampDateStr: formatStampDate(now),
      config: {
        duration: duration || DEFAULT_CONFIG.duration,
        weather: weather || DEFAULT_CONFIG.weather,
        mood: mood || DEFAULT_CONFIG.mood,
        budget: budget || DEFAULT_CONFIG.budget,
      },
      title: String(data.t).slice(0, 60),
      compass: {
        degree: Number.isFinite(Number(degree)) ? ((Number(degree) % 360) + 360) % 360 : 0,
        directionName: String(directionName || '正北').slice(0, 8),
        distance: Math.max(50, Math.min(3000, Number(distance) || 300)),
      },
      bgm: String(data.b || '').slice(0, 120),
      estimatedSteps: Math.max(500, Math.min(30000, Number(data.s) || 2800)),
      startTip: String(data.k || '').slice(0, 160),
      tasks: data.ts.slice(0, 4).map((item, idx) => ({
        id: `shared-${Date.now()}-${idx}`,
        category: ['observe', 'sensory', 'interact', 'ritual'].includes(item[0]) ? item[0] : 'observe',
        title: String(item[1] || '').slice(0, 80),
        desc: String(item[2] || '').slice(0, 200),
        isCustom: false,
        done: false,
        doneAt: null,
        locked: false,
      })),
      note: '',
      photo: null,
      stamped: false,
      stampedAt: null,
      favorite: false,
      elapsedSec: 0,
      daily: false,
      dailyKey: null,
    };
  } catch {
    return null;
  }
}

/** 清理 URL 中的 ?walk= 参数，避免刷新时重复触发 */
export function clearSharedWalkQuery() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('walk')) return;
    url.searchParams.delete('walk');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    // 忽略 file:// 场景
  }
}
