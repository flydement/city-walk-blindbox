/**
 * 步履盲盒 · 步履年鉴海报渲染（2× Retina Canvas 1440 × 2000）
 * 汇总用户的累计步履数据、偏好画像与最近 12 周热力图，生成可保存/分享的年度复古海报。
 */
import { dateKey, walkDateKey, formatNumber } from './utils.js';
import { getOptionMeta } from './matcher.js';
import { formatDistance } from './route.js';

export const POSTER_THEMES = {
  paper: {
    bg: '#F6F2E9',
    card: '#FDFBF7',
    ink: '#22211E',
    sub: '#6E695E',
    muted: '#9A9488',
    accent: '#C4452B',
    sage: '#537260',
    line: '#E2DACB',
    heat: ['#EAE3D5', '#C7D6CB', '#84A690', '#537260'],
  },
  night: {
    bg: '#16181E',
    card: '#1F222B',
    ink: '#EFECE6',
    sub: '#A3A8B5',
    muted: '#6E7484',
    accent: '#E06B52',
    sage: '#78A88C',
    line: '#2E3340',
    heat: ['#262A34', '#2F463B', '#4A735E', '#78A88C'],
  },
  forest: {
    bg: '#EDF2EC',
    card: '#F7FAF6',
    ink: '#1E2A22',
    sub: '#57685C',
    muted: '#849488',
    accent: '#3F6E51',
    sage: '#B95439',
    line: '#D3DFD3',
    heat: ['#DEE7DE', '#B3CEB8', '#6F9F7B', '#3F6E51'],
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function topKey(bucket) {
  const sorted = Object.entries(bucket || {}).sort((a, b) => b[1] - a[1]);
  return sorted[0] ? sorted[0][0] : null;
}

export async function renderYearbookPoster(canvas, { stats, badges, archive }, themeId = 'paper') {
  if (!canvas || !stats) return;
  const t = POSTER_THEMES[themeId] || POSTER_THEMES.paper;
  const W = 720;
  const H = 1000;
  const SCALE = 2;

  canvas.width = W * SCALE;
  canvas.height = H * SCALE;

  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
    } catch {
      // 忽略
    }
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(SCALE, SCALE);

  // 背景与外框
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1.5;
  roundRect(ctx, 28, 28, W - 56, H - 56, 16);
  ctx.stroke();

  const SERIF = '"Noto Serif SC", "Songti SC", Georgia, serif';
  const SANS = '"Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif';
  const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

  // 顶栏
  ctx.fillStyle = t.accent;
  ctx.font = `500 12px ${MONO}`;
  ctx.fillText('CITY WALK BLIND BOX · WALKING PASSPORT', 56, 76);

  ctx.fillStyle = t.muted;
  ctx.textAlign = 'right';
  ctx.fillText(dateKey(), W - 56, 76);
  ctx.textAlign = 'left';

  ctx.fillStyle = t.ink;
  ctx.font = `700 40px ${SERIF}`;
  ctx.fillText('城市步履年鉴', 56, 134);

  ctx.fillStyle = t.sub;
  ctx.font = `400 15px ${SANS}`;
  ctx.fillText('把零散的一小时，交给城市与偶然。', 56, 166);

  // 分隔线
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 194);
  ctx.lineTo(W - 56, 194);
  ctx.stroke();

  // 6 宫格核心指标
  const unlockedBadges = badges.filter((b) => b.unlocked).length;
  const metrics = [
    { label: '累计漫游', val: `${formatNumber(stats.walks)}`, unit: '次' },
    { label: '完成微任务', val: `${formatNumber(stats.tasks)}`, unit: '项' },
    { label: '累计约走', val: `${formatNumber(stats.steps)}`, unit: '步' },
    { label: '漫游时长', val: `${formatNumber(Math.round(stats.elapsed / 60))}`, unit: '分钟' },
    {
      label: stats.trackedDistanceM > 0 ? '实测轨迹' : '路遇笔记',
      val: stats.trackedDistanceM > 0 ? formatDistance(stats.trackedDistanceM) : `${formatNumber(stats.notes)}`,
      unit: stats.trackedDistanceM > 0 ? '' : '篇',
    },
    { label: '解锁徽章', val: `${unlockedBadges}/${badges.length}`, unit: '枚' },
  ];

  const cardW = 190;
  const cardH = 104;
  const gapX = 19;
  const gapY = 16;

  metrics.forEach((m, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 56 + col * (cardW + gapX);
    const y = 218 + row * (cardH + gapY);

    ctx.fillStyle = t.card;
    roundRect(ctx, x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = t.sub;
    ctx.font = `500 13px ${SANS}`;
    ctx.fillText(m.label, x + 18, y + 30);

    ctx.fillStyle = i === 0 ? t.accent : t.ink;
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText(m.val, x + 18, y + 76);

    if (m.unit) {
      const vw = ctx.measureText(m.val).width;
      ctx.fillStyle = t.muted;
      ctx.font = `400 13px ${SANS}`;
      ctx.fillText(m.unit, x + 22 + vw, y + 75);
    }
  });

  // 漫游画像卡片
  const profileY = 468;
  ctx.fillStyle = t.card;
  roundRect(ctx, 56, profileY, W - 112, 138, 12);
  ctx.fill();
  ctx.strokeStyle = t.line;
  ctx.stroke();

  ctx.fillStyle = t.muted;
  ctx.font = `500 11px ${MONO}`;
  ctx.fillText('WALKER PERSONA · 漫游偏好画像', 78, profileY + 30);

  const favWeather = topKey(stats.byWeather);
  const favMood = topKey(stats.byMood);
  const favBudget = topKey(stats.byBudget);
  const personaItems = [
    { k: '偏爱天气', v: favWeather ? getOptionMeta('weather', favWeather).label : '尚未揭晓' },
    { k: '常见心境', v: favMood ? getOptionMeta('mood', favMood).label : '尚未揭晓' },
    { k: '偏好预算', v: favBudget ? getOptionMeta('budget', favBudget).label : '尚未揭晓' },
    { k: '最长连续', v: `${stats.bestStreak} 天` },
  ];

  personaItems.forEach((item, idx) => {
    const px = 78 + idx * 145;
    ctx.fillStyle = t.sub;
    ctx.font = `400 12px ${SANS}`;
    ctx.fillText(item.k, px, profileY + 68);

    ctx.fillStyle = t.ink;
    ctx.font = `600 18px ${SERIF}`;
    ctx.fillText(item.v, px, profileY + 102);
  });

  // 12 周步履热力图
  const heatY = 630;
  ctx.fillStyle = t.card;
  roundRect(ctx, 56, heatY, W - 112, 232, 12);
  ctx.fill();
  ctx.strokeStyle = t.line;
  ctx.stroke();

  ctx.fillStyle = t.muted;
  ctx.font = `500 11px ${MONO}`;
  ctx.fillText('WALKING CALENDAR · 最近 12 周步履印记', 78, heatY + 30);

  const countsByDay = new Map();
  (archive || []).forEach((w) => {
    const k = walkDateKey(w);
    if (k) countsByDay.set(k, (countsByDay.get(k) || 0) + 1);
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const mondayOffset = (today.getDay() + 6) % 7;
  const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
  const start = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 11 * 7);

  const cellSize = 18;
  const cellGap = 6;
  const gridW = 12 * cellSize + 11 * cellGap;
  const gridStartX = Math.round((W - gridW) / 2);
  const gridStartY = heatY + 52;

  for (let week = 0; week < 12; week += 1) {
    for (let day = 0; day < 7; day += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + week * 7 + day);
      const c = countsByDay.get(dateKey(d)) || 0;
      const lvl = c === 0 ? 0 : c === 1 ? 1 : c === 2 ? 2 : 3;
      const cx = gridStartX + week * (cellSize + cellGap);
      const cy = gridStartY + day * (cellSize + cellGap);
      ctx.fillStyle = t.heat[lvl];
      roundRect(ctx, cx, cy, cellSize, cellSize, 4);
      ctx.fill();
    }
  }

  // 底部印章与落款
  const footY = 918;
  ctx.fillStyle = t.ink;
  ctx.font = `600 18px ${SERIF}`;
  ctx.fillText('步履盲盒 · City Walk Blind Box', 56, footY);

  ctx.fillStyle = t.muted;
  ctx.font = `400 12px ${MONO}`;
  ctx.fillText('EVERY HOUR BELONGS TO THE CITY & SERENDIPITY', 56, footY + 24);

  // 右下角复古方章
  ctx.save();
  ctx.translate(W - 96, footY - 4);
  ctx.rotate(-0.08);
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = 2.5;
  roundRect(ctx, -34, -34, 68, 68, 6);
  ctx.stroke();
  ctx.fillStyle = t.accent;
  ctx.textAlign = 'center';
  ctx.font = `700 18px ${SERIF}`;
  ctx.fillText('城市', 0, -4);
  ctx.fillText('漫游', 0, 20);
  ctx.restore();

  ctx.restore();
}
