/**
 * 步履盲盒 · 隐私优先的本地 GPS 轨迹记录与极简路线图渲染
 * 仅存储相对起点偏移（米），不保存真实经纬度，保护用户位置隐私。
 */

const MAX_ACCURACY_M = 80;
const MIN_STEP_M = 12;
const MAX_STORED_POINTS = 120;

let watchId = null;
let originLat = null;
let originLon = null;
let lastRawPoint = null;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function projectToLocalMeters(lat, lon, baseLat, baseLon) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const x = toRad(lon - baseLon) * R * Math.cos(toRad(baseLat));
  const y = toRad(lat - baseLat) * R;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function pointLineDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer-Douglas-Peucker 折线抽稀，控制本地存储体积 */
function simplifyPoints(points, epsilon = 4) {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let idx = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i += 1) {
    const d = pointLineDist(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyPoints(points.slice(0, idx + 1), epsilon);
    const right = simplifyPoints(points.slice(idx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[end]];
}

export function normalizeRoute(route) {
  if (!route || typeof route !== 'object' || !Array.isArray(route.points)) return null;
  const pts = route.points
    .filter((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .slice(0, MAX_STORED_POINTS)
    .map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  const distanceM = Math.max(0, Math.round(Number(route.distanceM) || 0));
  if (pts.length === 0 && distanceM === 0) return null;
  return { points: pts, distanceM };
}

export function formatDistance(meters) {
  const m = Math.max(0, Math.round(Number(meters) || 0));
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${m} m`;
}

export function isRouteTracking() {
  return watchId !== null;
}

/**
 * 启动轨迹记录。existingRoute 可用于续录。
 */
export function startRouteTracking({ existingRoute = null, onUpdate, onError }) {
  if (!('geolocation' in navigator)) {
    onError?.('unsupported');
    return false;
  }
  stopRouteTracking();

  const points = existingRoute && Array.isArray(existingRoute.points)
    ? existingRoute.points.map(([x, y]) => [x, y])
    : [];
  let distanceM = existingRoute ? Math.max(0, Number(existingRoute.distanceM) || 0) : 0;

  originLat = null;
  originLon = null;
  lastRawPoint = null;

  const offsetX = points.length > 0 ? points[points.length - 1][0] : 0;
  const offsetY = points.length > 0 ? points[points.length - 1][1] : 0;

  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      if (Number.isFinite(accuracy) && accuracy > MAX_ACCURACY_M && points.length > 0) return;

      if (originLat === null) {
        originLat = latitude;
        originLon = longitude;
        lastRawPoint = { lat: latitude, lon: longitude };
        if (points.length === 0) {
          points.push([0, 0]);
          onUpdate?.({ points: [...points], distanceM });
        }
        return;
      }

      const step = haversineMeters(lastRawPoint.lat, lastRawPoint.lon, latitude, longitude);
      if (step < MIN_STEP_M) return;

      distanceM += step;
      lastRawPoint = { lat: latitude, lon: longitude };
      const [rx, ry] = projectToLocalMeters(latitude, longitude, originLat, originLon);
      points.push([Math.round((rx + offsetX) * 10) / 10, Math.round((ry + offsetY) * 10) / 10]);

      let compact = points;
      if (compact.length > MAX_STORED_POINTS) {
        compact = simplifyPoints(compact, 6);
        if (compact.length > MAX_STORED_POINTS) {
          compact = simplifyPoints(compact, 14);
        }
        points.length = 0;
        points.push(...compact);
      }

      onUpdate?.({
        points: points.map(([x, y]) => [x, y]),
        distanceM: Math.round(distanceM),
      });
    },
    (err) => {
      stopRouteTracking();
      if (err && err.code === 1) onError?.('denied');
      else onError?.('unavailable');
    },
    {
      enableHighAccuracy: true,
      maximumAge: 4000,
      timeout: 15000,
    }
  );

  return true;
}

export function stopRouteTracking() {
  if (watchId !== null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(watchId);
  }
  watchId = null;
  originLat = null;
  originLon = null;
  lastRawPoint = null;
}

/** 将相对米坐标映射到视图矩形，保留真实长宽比 */
export function fitRoutePoints(points, width, height, pad = 12) {
  if (!Array.isArray(points) || points.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  points.forEach(([x, y]) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  });

  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const innerW = Math.max(10, width - pad * 2);
  const innerH = Math.max(10, height - pad * 2);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return points.map(([x, y]) => [
    Math.round((width / 2 + (x - cx) * scale) * 10) / 10,
    Math.round((height / 2 - (y - cy) * scale) * 10) / 10,
  ]);
}

/** 生成极简矢量步履轨迹 SVG */
export function renderRouteSvg(route, { width = 220, height = 96, compact = false } = {}) {
  const norm = normalizeRoute(route);
  if (!norm || norm.points.length === 0) return '';
  const pad = compact ? 10 : 14;
  const mapped = fitRoutePoints(norm.points, width, height, pad);
  const d = mapped
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x} ${y}`)
    .join(' ');
  const start = mapped[0];
  const end = mapped[mapped.length - 1];

  return `
    <svg class="route-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="本次漫游步履轨迹，全程 ${formatDistance(norm.distanceM)}">
      ${mapped.length > 1 ? `<path class="route-path" d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      <circle class="route-start" cx="${start[0]}" cy="${start[1]}" r="${compact ? 3 : 3.5}" />
      ${mapped.length > 1 ? `<circle class="route-end" cx="${end[0]}" cy="${end[1]}" r="${compact ? 3.5 : 4}" />` : ''}
    </svg>`;
}
