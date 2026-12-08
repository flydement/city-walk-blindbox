/**
 * 步履盲盒 · 天气感知
 * 可选功能：点击「按此刻天气」后，用定位 + Open-Meteo（无需密钥）查询实时天气，
 * 自动匹配最贴近的天气氛围。定位失败或接口不可达时，退化为按当前时间推断。
 */

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const CLOUDY_CODES = new Set([2, 3, 45, 48]);

/** 只看时间能确定的情况：夜晚与傍晚。其余返回 null，交给实时天气或保留原选择。 */
export function weatherByTime(date = new Date()) {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 19 || hour < 5.5) return { id: 'night', reason: '夜色已深' };
  if (hour >= 16.5 && hour < 19) return { id: 'sunset', reason: '傍晚时分' };
  return { id: null, reason: '' };
}

/** 把 Open-Meteo 的响应翻译成盲盒里的天气氛围 */
export function interpretOpenMeteo(data) {
  const current = data && data.current ? data.current : {};
  const code = Number(current.weather_code);
  const isDay = Number(current.is_day) !== 0;
  const tempC = typeof current.temperature_2m === 'number' ? Math.round(current.temperature_2m) : null;
  const windKmh = typeof current.wind_speed_2m === 'number' ? Math.round(current.wind_speed_2m) : null;

  let nearSunset = false;
  const sunsetIso = data && data.daily && Array.isArray(data.daily.sunset) ? data.daily.sunset[0] : null;
  if (sunsetIso) {
    const sunset = new Date(sunsetIso);
    if (!Number.isNaN(sunset.getTime())) {
      const diffMin = (Date.now() - sunset.getTime()) / 60000;
      nearSunset = diffMin >= -75 && diffMin <= 50;
    }
  }

  let id;
  if (RAIN_CODES.has(code)) id = 'rainy';
  else if (!isDay) id = 'night';
  else if (nearSunset) id = 'sunset';
  else if (SNOW_CODES.has(code) || CLOUDY_CODES.has(code)) id = 'cloudy';
  else id = 'sunny';

  return { id, tempC, windKmh, code, isDay };
}

function getPosition(timeoutMs) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('no-geolocation'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: timeoutMs,
      maximumAge: 10 * 60 * 1000,
    });
  });
}

const WEATHER_CACHE_KEY = 'citywalk_weather_cache_v1';
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

function readWeatherCache() {
  try {
    const raw = window.sessionStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Date.now() - parsed.at > WEATHER_CACHE_TTL_MS) {
      return null;
    }
    return parsed.data || null;
  } catch {
    return null;
  }
}

function writeWeatherCache(data) {
  try {
    window.sessionStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // 忽略隐私模式等存储限制
  }
}

/**
 * 查询此刻天气。成功返回 interpretOpenMeteo 的结果；失败抛出错误。
 * 15 分钟内优先复用会话缓存，减少重复定位耗时。
 */
export async function detectCurrentWeather({ timeoutMs = 9000, force = false } = {}) {
  if (!force) {
    const cached = readWeatherCache();
    if (cached) return { ...cached, cached: true };
  }

  const position = await getPosition(timeoutMs);
  const { latitude, longitude } = position.coords;
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${latitude.toFixed(3)}&longitude=${longitude.toFixed(3)}` +
    '&current=temperature_2m,weather_code,is_day,wind_speed_2m' +
    '&daily=sunrise,sunset&timezone=auto&forecast_days=1';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`http-${response.status}`);
    const data = await response.json();
    const result = interpretOpenMeteo(data);
    writeWeatherCache(result);
    return result;
  } finally {
    window.clearTimeout(timer);
  }
}
