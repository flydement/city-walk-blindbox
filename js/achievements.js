/**
 * 步履盲盒 · 漫游统计与徽章
 * 所有徽章都从本地足迹里实时计算，不需要额外的存储。
 */
import { dateKey, parseDateKey, walkDateKey } from './utils.js';

function inc(bucket, key) {
  if (!key) return;
  bucket[key] = (bucket[key] || 0) + 1;
}

function computeStreaks(dayKeys) {
  const days = Array.from(dayKeys).sort();
  let best = 0;
  let run = 0;
  let prev = null;

  days.forEach((key) => {
    const day = parseDateKey(key);
    if (prev && Math.round((day - prev) / 86400000) === 1) run += 1;
    else run = 1;
    best = Math.max(best, run);
    prev = day;
  });

  let current = 0;
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!dayKeys.has(dateKey(cursor))) cursor = new Date(cursor.getTime() - 86400000);
  while (dayKeys.has(dateKey(cursor))) {
    current += 1;
    cursor = new Date(cursor.getTime() - 86400000);
  }

  return { best, current };
}

/** 汇总足迹数据，供统计卡片、热力图与徽章共用 */
export function computeStats(archive = [], customTasks = []) {
  const stats = {
    walks: 0,
    tasks: 0,
    totalTasks: 0,
    steps: 0,
    elapsed: 0,
    notes: 0,
    photos: 0,
    favorites: 0,
    trackedWalks: 0,
    trackedDistanceM: 0,
    namedPlaces: 0,
    fullWalks: 0,
    daily: 0,
    weatherVariety: 0,
    customTasks: customTasks.length,
    byWeather: {},
    byMood: {},
    byBudget: {},
    byDuration: {},
    bestStreak: 0,
    currentStreak: 0,
    dayKeys: new Set(),
  };

  const dailyKeys = new Set();
  const placeSet = new Set();

  archive.forEach((walk) => {
    stats.walks += 1;
    const total = walk.tasks.length;
    const done = walk.tasks.filter((t) => t.done).length;
    stats.totalTasks += total;
    stats.tasks += done;
    if (total > 0 && done === total) stats.fullWalks += 1;
    stats.steps += Number(walk.estimatedSteps) || 0;
    stats.elapsed += Number(walk.elapsedSec) || 0;
    if (walk.note && walk.note.trim()) stats.notes += 1;
    if (walk.photo) stats.photos += 1;
    if (walk.favorite) stats.favorites += 1;
    if (walk.route && Array.isArray(walk.route.points) && walk.route.points.length > 1) {
      stats.trackedWalks += 1;
      stats.trackedDistanceM += Number(walk.route.distanceM) || 0;
    }
    if (walk.place && walk.place.trim()) placeSet.add(walk.place.trim());
    if (walk.daily) dailyKeys.add(walk.dailyKey || walk.id);

    const config = walk.config || {};
    inc(stats.byWeather, config.weather);
    inc(stats.byMood, config.mood);
    inc(stats.byBudget, config.budget);
    inc(stats.byDuration, config.duration);

    const key = walkDateKey(walk);
    if (key) stats.dayKeys.add(key);
  });

  stats.daily = dailyKeys.size;
  stats.namedPlaces = placeSet.size;
  stats.weatherVariety = Object.keys(stats.byWeather).length;

  const streaks = computeStreaks(stats.dayKeys);
  stats.bestStreak = streaks.best;
  stats.currentStreak = streaks.current;
  return stats;
}

/**
 * 徽章定义。progress(stats) 返回当前进度值，与 target 比较决定是否解锁。
 */
export const ACHIEVEMENTS = [
  { id: 'first-step', name: '初次启程', desc: '完成第一次盖章漫游', icon: 'footprints', target: 1, progress: (s) => s.walks },
  { id: 'regular', name: '街区常客', desc: '累计完成 10 次漫游', icon: 'map', target: 10, progress: (s) => s.walks },
  { id: 'full-house', name: '四维满勤', desc: '单次漫游完成全部 4 条任务', icon: 'check', target: 1, progress: (s) => s.fullWalks },
  { id: 'task-hunter', name: '任务收割机', desc: '累计完成 20 条微任务', icon: 'star', target: 20, progress: (s) => s.tasks },
  { id: 'rain-walker', name: '雨巷行者', desc: '在细雨天完成一次漫游', icon: 'rain', target: 1, progress: (s) => s.byWeather.rainy || 0 },
  { id: 'night-owl', name: '夜行家', desc: '在夜晚完成一次漫游', icon: 'moon', target: 1, progress: (s) => s.byWeather.night || 0 },
  { id: 'sunset-chaser', name: '追光者', desc: '在傍晚日落时完成一次漫游', icon: 'sunset', target: 1, progress: (s) => s.byWeather.sunset || 0 },
  { id: 'quiet-one', name: '隐身观察员', desc: '以「轻微社恐」心情完成 3 次漫游', icon: 'eye', target: 3, progress: (s) => s.byMood.introvert || 0 },
  { id: 'muse', name: '灵感捕手', desc: '以「想找灵感」心情完成 3 次漫游', icon: 'bulb', target: 3, progress: (s) => s.byMood.inspire || 0 },
  { id: 'frugal', name: '白嫖大师', desc: '以 0 元预算完成 5 次漫游', icon: 'wallet', target: 5, progress: (s) => s.byBudget['0'] || 0 },
  { id: 'treat', name: '微奢品鉴', desc: '以 50 元预算完成 3 次漫游', icon: 'coffee', target: 3, progress: (s) => s.byBudget['50'] || 0 },
  { id: 'half-day', name: '半日漂流', desc: '完成一次半日漫游', icon: 'compass', target: 1, progress: (s) => s.byDuration.halfday || 0 },
  { id: 'note-keeper', name: '笔记达人', desc: '写下 5 篇路遇笔记', icon: 'pen', target: 5, progress: (s) => s.notes },
  { id: 'long-way', name: '百里之行', desc: '累计预估步数达到 50,000 步', icon: 'route', target: 50000, progress: (s) => s.steps },
  { id: 'slow-walker', name: '慢行者', desc: '累计计时漫游满 120 分钟', icon: 'timer', target: 7200, progress: (s) => s.elapsed },
  { id: 'streak', name: '连续三日', desc: '连续 3 天都有漫游记录', icon: 'flame', target: 3, progress: (s) => s.bestStreak },
  { id: 'daily-collector', name: '限定收藏家', desc: '拆开 3 个每日限定盒', icon: 'gift', target: 3, progress: (s) => s.daily },
  { id: 'curator', name: '私藏家', desc: '在私藏任务池里收录 5 条任务', icon: 'heart', target: 5, progress: (s) => s.customTasks },
  { id: 'city-veteran', name: '城市老友', desc: '累计完成 25 次漫游', icon: 'compass', target: 25, progress: (s) => s.walks },
  { id: 'sunny-lover', name: '追风晴日', desc: '在晴朗微风天完成 3 次漫游', icon: 'sun', target: 3, progress: (s) => s.byWeather.sunny || 0 },
  { id: 'curious-cat', name: '好奇探险家', desc: '以「充满好奇」心情完成 3 次漫游', icon: 'search', target: 3, progress: (s) => s.byMood.curious || 0 },
  { id: 'favorite-keeper', name: '珍藏瞬间', desc: '在漫游足迹中收藏 3 次漫游', icon: 'star', target: 3, progress: (s) => s.favorites },
  { id: 'all-weather', name: '全天候行者', desc: '集齐 5 种天气氛围的漫游记录', icon: 'cloud-sun', target: 5, progress: (s) => s.weatherVariety },
  { id: 'week-streak', name: '一周同行', desc: '连续 7 天都有漫游记录', icon: 'flame', target: 7, progress: (s) => s.bestStreak },
  { id: 'street-photographer', name: '街头摄影师', desc: '为 3 次漫游附上路遇照片', icon: 'camera', target: 3, progress: (s) => s.photos },
  { id: 'century-tasks', name: '百项漫游', desc: '累计完成 100 项街头微任务', icon: 'trophy', target: 100, progress: (s) => s.tasks },
  { id: 'star-collector', name: '星标收藏家', desc: '在漫游足迹中收藏 10 次漫游', icon: 'star', target: 10, progress: (s) => s.favorites },
  { id: 'master-curator', name: '灵感工匠', desc: '在私藏任务池里收录 10 条任务', icon: 'heart', target: 10, progress: (s) => s.customTasks },
  { id: 'route-mapper', name: '城市测绘师', desc: '记录 1 次真实步履轨迹', icon: 'route', target: 1, progress: (s) => s.trackedWalks },
  { id: 'five-km', name: '五公里巡礼', desc: '累计记录真实步履轨迹满 5,000 米', icon: 'navigation', target: 5000, progress: (s) => s.trackedDistanceM },
  { id: 'place-collector', name: '街区收藏家', desc: '在 5 个不同街区留下漫游地标', icon: 'pin', target: 5, progress: (s) => s.namedPlaces },
  { id: 'note-master', name: '街头作家', desc: '累计写下 15 篇路遇笔记', icon: 'pen', target: 15, progress: (s) => s.notes },
];

export function evaluateAchievements(stats) {
  return ACHIEVEMENTS.map((def) => {
    const value = Math.max(0, Math.floor(def.progress(stats) || 0));
    return {
      ...def,
      value,
      unlocked: value >= def.target,
      ratio: Math.min(1, value / def.target),
    };
  });
}
