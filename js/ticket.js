/**
 * 步履盲盒 · 复古纪念车票（逻辑 880×1280，2× Retina 导出）
 * 支持五套配色：暖纸 / 夜航 / 雨巷 / 落日 / 苔原，并支持冲印路遇拍立得照片。
 */
import { getOptionMeta, getCategoryMeta } from './matcher.js';
import { formatNumber, formatDurationCN } from './utils.js';
import { loadPhotoImage } from './photo.js';
import { fitRoutePoints, formatDistance } from './route.js';

export const TICKET_THEMES = {
  paper: {
    name: '暖纸',
    paper: '#FBF9F4',
    paperAlt: '#F3EEE2',
    ink: '#1E1D1A',
    inkSoft: '#645E55',
    inkFaint: '#8A8276',
    line: '#DDD6C7',
    lineStrong: '#C5BBA8',
    accent: '#C85A32',
    sage: '#4A6B53',
    stamp: '#B93A26',
    badgeBg: '#1E1D1A',
    badgeFg: '#FBF9F4',
    gold: '#A97C1E',
    speck: 'rgba(100, 94, 85, 0.035)',
    check: '#FFFDF8',
  },
  night: {
    name: '夜航',
    paper: '#1B1E24',
    paperAlt: '#252932',
    ink: '#F2EDE3',
    inkSoft: '#BDB6A9',
    inkFaint: '#8A8478',
    line: '#343A44',
    lineStrong: '#4A515D',
    accent: '#E2BC6A',
    sage: '#86B293',
    stamp: '#F07A62',
    badgeBg: '#F2EDE3',
    badgeFg: '#1B1E24',
    gold: '#E2BC6A',
    speck: 'rgba(255, 255, 255, 0.03)',
    check: '#1B1E24',
  },
  rain: {
    name: '雨巷',
    paper: '#EDF1F2',
    paperAlt: '#E1E8EA',
    ink: '#1D2A2E',
    inkSoft: '#4E6268',
    inkFaint: '#7E9096',
    line: '#CBD6D9',
    lineStrong: '#A9BAC0',
    accent: '#3F6F7A',
    sage: '#4F7A5E',
    stamp: '#B4483A',
    badgeBg: '#1D2A2E',
    badgeFg: '#EDF1F2',
    gold: '#8A6A1F',
    speck: 'rgba(40, 70, 80, 0.035)',
    check: '#EDF1F2',
  },
  sunset: {
    name: '落日',
    paper: '#FBF1E6',
    paperAlt: '#F3E3D0',
    ink: '#2A1D17',
    inkSoft: '#6E4F40',
    inkFaint: '#9A7967',
    line: '#E4CEB9',
    lineStrong: '#CBAE93',
    accent: '#D2582A',
    sage: '#5C7457',
    stamp: '#B53524',
    badgeBg: '#3A2319',
    badgeFg: '#FBF1E6',
    gold: '#B8761E',
    speck: 'rgba(130, 72, 36, 0.04)',
    check: '#FFF9F2',
  },
  forest: {
    name: '苔原',
    paper: '#EEF2EA',
    paperAlt: '#E2E9DC',
    ink: '#1E2921',
    inkSoft: '#4B5E50',
    inkFaint: '#798C7E',
    line: '#CBD6C5',
    lineStrong: '#A9BAA1',
    accent: '#416B4B',
    sage: '#365A40',
    stamp: '#B4432C',
    badgeBg: '#1E2921',
    badgeFg: '#EEF2EA',
    gold: '#8C7022',
    speck: 'rgba(42, 72, 50, 0.038)',
    check: '#F4F8F1',
  },
};

const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", serif';
const SANS = '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';

// ============================================================================
// 文本工具
// ============================================================================
function wrapText(ctx, text, maxWidth, maxLines = 4) {
  const lines = [];
  const paragraphs = String(text || '').split(/\n+/);
  let truncated = false;

  for (let p = 0; p < paragraphs.length; p += 1) {
    const para = paragraphs[p];
    let line = '';
    const chars = Array.from(para);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
        if (lines.length >= maxLines) {
          truncated = true;
          break;
        }
      } else {
        line = test;
      }
    }
    if (truncated) break;
    if (line) {
      if (lines.length < maxLines) {
        lines.push(line);
      } else {
        truncated = true;
        break;
      }
    }
    if (lines.length >= maxLines && p < paragraphs.length - 1) {
      truncated = true;
      break;
    }
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

/** 在一行内自适应字号：返回最终使用的字号 */
function fitFont(ctx, text, maxWidth, { family, weight = 700, size, minSize }) {
  let current = size;
  while (current > minSize) {
    ctx.font = `${weight} ${current}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    current -= 1;
  }
  return current;
}

// ============================================================================
// 形状
// ============================================================================
function ticketPath(ctx, x, y, w, h, perfY) {
  const scallopRadius = 11;
  const scallopStep = 32;
  const notchRadius = 22;

  ctx.beginPath();
  ctx.moveTo(x, y);

  for (let cx = x + 28; cx <= x + w - 28; cx += scallopStep) {
    ctx.lineTo(cx - scallopRadius, y);
    ctx.arc(cx, y, scallopRadius, Math.PI, 0, true);
  }
  ctx.lineTo(x + w, y);

  ctx.lineTo(x + w, perfY - notchRadius);
  ctx.arc(x + w, perfY, notchRadius, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h);

  for (let cx = x + w - 28; cx >= x + 28; cx -= scallopStep) {
    ctx.lineTo(cx + scallopRadius, y + h);
    ctx.arc(cx, y + h, scallopRadius, 0, Math.PI, true);
  }
  ctx.lineTo(x, y + h);

  ctx.lineTo(x, perfY + notchRadius);
  ctx.arc(x, perfY, notchRadius, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
}

function drawMiniCompass(ctx, cx, cy, r, degree, theme) {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = theme.paper;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = theme.lineStrong;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r - 7, 0, Math.PI * 2);
  ctx.setLineDash([2, 4]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = theme.line;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = `600 13px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.accent;
  ctx.fillText('N', 0, -r + 17);
  ctx.fillStyle = theme.inkFaint;
  ctx.fillText('E', r - 17, 1);
  ctx.fillText('S', 0, r - 16);
  ctx.fillText('W', -r + 17, 1);

  ctx.rotate((degree * Math.PI) / 180);

  ctx.beginPath();
  ctx.moveTo(0, -(r - 22));
  ctx.lineTo(6, 0);
  ctx.lineTo(0, -6);
  ctx.lineTo(-6, 0);
  ctx.closePath();
  ctx.fillStyle = theme.accent;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, r - 24);
  ctx.lineTo(5, 0);
  ctx.lineTo(0, 6);
  ctx.lineTo(-5, 0);
  ctx.closePath();
  ctx.fillStyle = theme.inkFaint;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = theme.paper;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.ink;
  ctx.stroke();

  ctx.restore();
}

function drawStamp(ctx, cx, cy, dateStr, isCompleted, theme) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-11 * Math.PI) / 180);
  ctx.globalAlpha = 0.9;

  const size = 122;
  const half = size / 2;

  ctx.strokeStyle = theme.stamp;
  ctx.lineWidth = 4.5;
  ctx.strokeRect(-half, -half, size, size);

  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(-half + 9, -half + 9, size - 18, size - 18);
  ctx.setLineDash([]);

  ctx.fillStyle = theme.stamp;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 28px ${SERIF}`;
  ctx.fillText('漫 游', 0, -21);
  ctx.fillText(isCompleted ? '达 成' : '纪 念', 0, 14);

  ctx.font = `500 12px ${MONO}`;
  ctx.fillText(dateStr, 0, 42);

  // 做旧：盖一层细小的纸色斑点
  ctx.fillStyle = theme.paper;
  for (let i = 0; i < 24; i += 1) {
    const rx = ((i * 37) % size) - half;
    const ry = ((i * 53) % size) - half;
    ctx.fillRect(rx, ry, 2, 1.5);
  }

  ctx.restore();
}

function drawBarcode(ctx, x, y, width, height, seedStr, color) {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let cursor = x;
  ctx.fillStyle = color;
  while (cursor < x + width - 4) {
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    const barW = (Math.abs(hash) % 4) + 1.5;
    const gapW = (Math.abs(hash >>> 4) % 4) + 2;
    if (cursor + barW <= x + width) ctx.fillRect(cursor, y, barW, height);
    cursor += barW + gapW;
  }
}

// ============================================================================
// 主渲染
// ============================================================================
function drawPolaroid(ctx, img, cx, cy, w, h, theme) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((3.5 * Math.PI) / 180);
  const pad = 7;
  const bottomPad = 18;
  const frameW = w + pad * 2;
  const frameH = h + pad + bottomPad;
  ctx.shadowColor = 'rgba(20, 18, 15, 0.18)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(-frameW / 2, -frameH / 2, frameW, frameH);
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = theme.lineStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(-frameW / 2, -frameH / 2, frameW, frameH);

  const ix = -frameW / 2 + pad;
  const iy = -frameH / 2 + pad;
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / h;
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, ix, iy, w, h);
  ctx.restore();
}

export async function renderTicket(canvas, walk, themeId = 'paper') {
  if (!canvas || !walk) return;
  const theme = TICKET_THEMES[themeId] || TICKET_THEMES.paper;
  const photoImg = walk.photo ? await loadPhotoImage(walk.photo) : null;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // 使用回退字体继续
    }
  }

  const ctx = canvas.getContext('2d');
  const W = 880;
  const H = 1280;
  const scaleX = canvas.width / W;
  const scaleY = canvas.height / H;
  const padX = 44;
  const padY = 28;
  const ticketW = W - padX * 2;
  const ticketH = H - padY * 2;
  const perfY = 1072;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scaleX, scaleY);
  ticketPath(ctx, padX, padY, ticketW, ticketH, perfY);
  ctx.fillStyle = theme.paper;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.lineStrong;
  ctx.stroke();
  ctx.clip();

  // 纸张斑点
  ctx.fillStyle = theme.speck;
  for (let i = 0; i < 600; i += 1) {
    const gx = padX + ((i * 197) % ticketW);
    const gy = padY + ((i * 313) % ticketH);
    ctx.fillRect(gx, gy, 2, 2);
  }

  // 内框双线
  const innerX = padX + 26;
  const innerW = ticketW - 52;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, padY + 26, innerW, perfY - padY - 50);

  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(innerX + 6, padY + 32, innerW - 12, perfY - padY - 62);

  const contentX = innerX + 32;
  const contentW = innerW - 64;
  let cursorY = padY + 72;

  // 顶部：刊头 + 编号
  ctx.fillStyle = theme.accent;
  ctx.font = `500 15px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('CITY WALK SOUVENIR TICKET · 都市漫游车票', contentX, cursorY);

  ctx.fillStyle = theme.badgeBg;
  ctx.fillRect(contentX + contentW - 178, cursorY - 21, 178, 29);
  ctx.fillStyle = theme.badgeFg;
  ctx.font = `500 15px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(walk.code, contentX + contentW - 89, cursorY - 1);

  // 日期（+ 街区地标 + 每日限定标记）
  cursorY += 30;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.inkSoft;
  ctx.font = `400 17px ${SANS}`;
  const dateLabel = walk.place ? `${walk.dateStr} · ${walk.place}` : walk.dateStr;
  ctx.fillText(dateLabel, contentX, cursorY);
  if (walk.daily) {
    const dateW = ctx.measureText(dateLabel).width;
    const tagX = contentX + dateW + 12;
    ctx.font = `600 13px ${SANS}`;
    const tagW = ctx.measureText('每日限定').width + 18;
    ctx.fillStyle = theme.gold;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(tagX, cursorY - 17, tagW, 24);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.gold;
    ctx.fillText('每日限定', tagX + 9, cursorY - 1);
  }

  cursorY += 18;
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentX, cursorY);
  ctx.lineTo(contentX + contentW, cursorY);
  ctx.stroke();

  // 标题
  cursorY += 46;
  ctx.fillStyle = theme.ink;
  const titleText = `《${walk.title}》`;
  let titleSize = 33;
  ctx.font = `700 ${titleSize}px ${SERIF}`;
  let titleLines = wrapText(ctx, titleText, contentW, 2);
  while (titleSize > 24 && titleLines.some((line) => ctx.measureText(line).width > contentW)) {
    titleSize -= 1;
    ctx.font = `700 ${titleSize}px ${SERIF}`;
    titleLines = wrapText(ctx, titleText, contentW, 2);
  }
  titleLines.forEach((line) => {
    ctx.fillText(line, contentX, cursorY);
    cursorY += 42;
  });

  // 条件标签（自动换行）
  cursorY += 4;
  const tags = ['duration', 'weather', 'mood', 'budget'].map((key) => getOptionMeta(key, walk.config[key]).label);
  let tagX = contentX;
  ctx.font = `500 15px ${SANS}`;
  tags.forEach((tag) => {
    const tw = ctx.measureText(tag).width + 22;
    if (tagX + tw > contentX + contentW) {
      tagX = contentX;
      cursorY += 38;
    }
    ctx.fillStyle = theme.paperAlt;
    ctx.fillRect(tagX, cursorY - 20, tw, 30);
    ctx.strokeStyle = theme.lineStrong;
    ctx.lineWidth = 1;
    ctx.strokeRect(tagX, cursorY - 20, tw, 30);
    ctx.fillStyle = theme.inkSoft;
    ctx.fillText(tag, tagX + 11, cursorY - 1);
    tagX += tw + 10;
  });

  // 罗盘与规格
  cursorY += 26;
  const boxH = 136;
  ctx.fillStyle = theme.paperAlt;
  ctx.fillRect(contentX, cursorY, contentW, boxH);
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(contentX, cursorY, contentW, boxH);

  drawMiniCompass(ctx, contentX + 74, cursorY + boxH / 2, 50, walk.compass.degree, theme);

  const textColX = contentX + 148;
  const textColW = contentW - 166;
  ctx.fillStyle = theme.inkFaint;
  ctx.font = `500 13px ${MONO}`;
  ctx.fillText('DEPARTURE BEARING · 起步航向', textColX, cursorY + 32);

  ctx.fillStyle = theme.ink;
  const directive = `先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米`;
  fitFont(ctx, directive, textColW, { family: SERIF, weight: 700, size: 22, minSize: 15 });
  ctx.fillText(directive, textColX, cursorY + 64);

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `400 15px ${SANS}`;
  const bgmLines = wrapText(ctx, `BGM：${walk.bgm}`, textColW, 1);
  ctx.fillText(bgmLines[0] || '', textColX, cursorY + 95);

  ctx.fillStyle = theme.sage;
  ctx.font = `500 14px ${MONO}`;
  const stepsText = `EST. ${formatNumber(walk.estimatedSteps)} STEPS`;
  ctx.fillText(stepsText, textColX, cursorY + 120);
  let metaCursorX = textColX + ctx.measureText(stepsText).width + 8;
  if (walk.elapsedSec >= 60) {
    ctx.fillStyle = theme.inkFaint;
    const durLabel = `· ${formatDurationCN(walk.elapsedSec)}`;
    ctx.fillText(durLabel, metaCursorX, cursorY + 120);
    metaCursorX += ctx.measureText(durLabel).width + 8;
  }
  if (walk.route && walk.route.distanceM > 0) {
    ctx.fillStyle = theme.accent;
    ctx.fillText(`· GPS ${formatDistance(walk.route.distanceM)}`, metaCursorX, cursorY + 120);
  }

  // 任务清单（预计算总高度，防止长私藏任务标题与笔记区重叠）
  cursorY += boxH + 34;
  const doneCount = walk.tasks.filter((t) => t.done).length;
  ctx.fillStyle = theme.inkFaint;
  ctx.font = `500 14px ${MONO}`;
  ctx.fillText(`WALK CHECKLIST · 漫游任务 (${doneCount}/${walk.tasks.length})`, contentX, cursorY);

  cursorY += 20;
  ctx.font = `600 18px ${SERIF}`;
  const wrappedTasks = walk.tasks.map((task) => ({
    task,
    cat: getCategoryMeta(task.category),
    lines: wrapText(ctx, task.title, contentW - 34, 2),
  }));
  const wrappedCount = wrappedTasks.filter((item) => item.lines.length > 1).length;
  const taskLineHeight = wrappedCount >= 2 ? 22 : 25;
  const taskMinHeight = wrappedCount >= 2 ? 50 : 56;

  wrappedTasks.forEach(({ task, cat, lines: taskTitleLines }) => {
    const boxY = cursorY;

    if (task.done) {
      ctx.fillStyle = theme.sage;
      ctx.fillRect(contentX, boxY, 21, 21);
      ctx.strokeStyle = theme.check;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(contentX + 4.5, boxY + 10.5);
      ctx.lineTo(contentX + 9, boxY + 15.5);
      ctx.lineTo(contentX + 16.5, boxY + 6);
      ctx.stroke();
    } else {
      ctx.strokeStyle = theme.lineStrong;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(contentX, boxY, 21, 21);
    }

    ctx.fillStyle = theme.accent;
    ctx.font = `500 13px ${MONO}`;
    ctx.fillText(`${cat.index} ${cat.name}`, contentX + 32, boxY + 15);

    ctx.fillStyle = task.done ? theme.ink : theme.inkSoft;
    ctx.font = `600 18px ${SERIF}`;
    let innerY = boxY + 37;
    taskTitleLines.forEach((line) => {
      ctx.fillText(line, contentX + 32, innerY);
      innerY += taskLineHeight;
    });

    cursorY = Math.max(boxY + taskMinHeight, innerY + 4);
  });

  // 路遇笔记（自适应下移上限与行数，确保不与任务或撕口线重叠）
  const noteTopY = Math.min(Math.max(cursorY + 18, 760), 874);
  const compactNote = noteTopY > 838;
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX, noteTopY);
  ctx.lineTo(contentX + contentW, noteTopY);
  ctx.stroke();

  ctx.fillStyle = theme.inkFaint;
  ctx.font = `500 14px ${MONO}`;
  ctx.fillText('STREET FIELD NOTE · 今日路遇笔记', contentX, noteTopY + 28);

  const noteText = walk.note && walk.note.trim() ? walk.note.trim() : '有些微小的城市风景，留在了今天的步履与微风里。';
  ctx.fillStyle = theme.ink;
  ctx.font = `400 18px ${SERIF}`;
  const noteRightReserve = photoImg ? 290 : 156;
  const noteLines = wrapText(ctx, `“${noteText}”`, contentW - noteRightReserve, compactNote ? 3 : 4);
  let noteLineY = noteTopY + 58;
  noteLines.forEach((line) => {
    ctx.fillText(line, contentX, noteLineY);
    noteLineY += compactNote ? 28 : 30;
  });

  const stampCenterY = Math.min(noteTopY + 102, perfY - 88);
  if (photoImg) {
    drawPolaroid(ctx, photoImg, contentX + contentW - 208, stampCenterY - 2, 112, 92, theme);
  }

  drawStamp(
    ctx,
    contentX + contentW - 72,
    stampCenterY,
    walk.stampDateStr,
    Boolean(walk.stamped || doneCount === walk.tasks.length),
    theme
  );

  // 撕口虚线
  ctx.save();
  ctx.strokeStyle = theme.lineStrong;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(padX + 26, perfY);
  ctx.lineTo(padX + ticketW - 26, perfY);
  ctx.stroke();
  ctx.restore();

  // 票根
  const stubY = perfY + 48;
  ctx.fillStyle = theme.ink;
  ctx.font = `700 23px ${SERIF}`;
  ctx.fillText('步履盲盒 · 都市漫游纪念票根', contentX, stubY);

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `400 13px ${MONO}`;
  ctx.fillText('VALID FOR ONE SERENDIPITOUS CITY WALK', contentX, stubY + 28);
  ctx.fillText(`SERIAL ${walk.code}  /  ${walk.stampDateStr}`, contentX, stubY + 52);

  if (walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 1) {
    const rx = contentX + contentW - 318;
    const ry = perfY + 32;
    const rw = 94;
    const rh = 68;
    ctx.save();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, ry, rw, rh);
    const pts = fitRoutePoints(walk.route.points, rw, rh, 10);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(rx + px, ry + py);
      else ctx.lineTo(rx + px, ry + py);
    });
    ctx.stroke();
    ctx.fillStyle = theme.sage;
    ctx.beginPath();
    ctx.arc(rx + pts[0][0], ry + pts[0][1], 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(rx + pts[pts.length - 1][0], ry + pts[pts.length - 1][1], 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBarcode(ctx, contentX + contentW - 210, perfY + 34, 210, 66, walk.code + walk.id, theme.ink);

  ctx.restore();
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (!canvas || !canvas.toBlob) {
      reject(new Error('canvas-unsupported'));
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('blob-failed'));
    }, 'image/png');
  });
}

/** 文字版摘要：用于复制或系统分享 */
export function buildWalkText(walk) {
  if (!walk) return '';
  const placeSuffix = walk.place ? ` · ${walk.place}` : '';
  const distSuffix = walk.route && walk.route.distanceM > 0 ? ` · 实测 ${formatDistance(walk.route.distanceM)}` : '';
  const lines = [
    `步履盲盒 · ${walk.code}${placeSuffix}`,
    `《${walk.title}》`,
    `先向 ${walk.compass.directionName} ${walk.compass.degree}° 走 ${walk.compass.distance} 米 · 约 ${formatNumber(walk.estimatedSteps)} 步${distSuffix}`,
    '',
  ];
  walk.tasks.forEach((task) => {
    lines.push(`${task.done ? '✓' : '○'} ${task.title}`);
  });
  if (walk.note && walk.note.trim()) {
    lines.push('', `「${walk.note.trim()}」`);
  }
  lines.push('', '—— 把这一小时，交给城市与偶然');
  return lines.join('\n');
}
