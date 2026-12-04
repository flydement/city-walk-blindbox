/**
 * 步履盲盒 · 漫游计时器
 * 基于时间戳计算，标签页切到后台也不会丢时间。
 */
export function createTimer({ onTick, onReach } = {}) {
  let running = false;
  let startedAt = 0;
  let base = 0;
  let targetSec = 0;
  let reached = false;
  let interval = null;

  const elapsed = () => base + (running ? (Date.now() - startedAt) / 1000 : 0);

  function tick() {
    const sec = elapsed();
    onTick?.(sec, targetSec);
    if (!reached && targetSec > 0 && sec >= targetSec) {
      reached = true;
      onReach?.();
    }
  }

  function start() {
    if (running) return;
    running = true;
    startedAt = Date.now();
    interval = window.setInterval(tick, 250);
    tick();
  }

  function pause() {
    if (!running) return;
    base = elapsed();
    running = false;
    window.clearInterval(interval);
    interval = null;
    onTick?.(base, targetSec);
  }

  function setElapsed(sec) {
    base = Math.max(0, Number(sec) || 0);
    startedAt = Date.now();
    reached = targetSec > 0 && base >= targetSec;
    onTick?.(elapsed(), targetSec);
  }

  function setTarget(sec) {
    targetSec = Math.max(0, Number(sec) || 0);
    reached = targetSec > 0 && elapsed() >= targetSec;
  }

  return {
    start,
    pause,
    reset(sec = 0) {
      const wasRunning = running;
      if (wasRunning) pause();
      setElapsed(sec);
      if (wasRunning) start();
    },
    setElapsed,
    setTarget,
    get elapsed() {
      return elapsed();
    },
    get running() {
      return running;
    },
  };
}
