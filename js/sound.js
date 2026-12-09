/**
 * 步履盲盒 · 轻量化 Web Audio 治愈系交互音效
 * 零外部音频文件依赖，所有音效均通过 Web Audio API 实时合成。
 * 遵循设置中的 sound 开关，并在用户手势后懒加载 AudioContext。
 */
import { state } from './store.js';

let ctx = null;

function getContext() {
  if (state.settings.sound === 'off') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) {
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function playTone(audio, { freq, endFreq, type = 'sine', start = 0, duration = 0.14, gain = 0.08 }) {
  const now = audio.currentTime + start;
  const osc = audio.createOscillator();
  const amp = audio.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.018, duration * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(audio.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** 轻点/切换选项 */
export function playClick() {
  const audio = getContext();
  if (!audio) return;
  playTone(audio, { freq: 520, endFreq: 380, type: 'triangle', duration: 0.045, gain: 0.035 });
}

/** 勾选任务完成：温暖上扬双音 */
export function playCheck(done = true) {
  const audio = getContext();
  if (!audio) return;
  if (done) {
    playTone(audio, { freq: 523.25, type: 'sine', start: 0, duration: 0.11, gain: 0.065 });
    playTone(audio, { freq: 659.25, type: 'sine', start: 0.065, duration: 0.16, gain: 0.07 });
  } else {
    playTone(audio, { freq: 440, endFreq: 360, type: 'sine', duration: 0.08, gain: 0.04 });
  }
}

/** 拨动罗盘：轻微机械棘轮 */
export function playCompass() {
  const audio = getContext();
  if (!audio) return;
  [0, 0.055, 0.12, 0.2, 0.3].forEach((offset, i) => {
    playTone(audio, {
      freq: 620 - i * 45,
      endFreq: 300,
      type: 'triangle',
      start: offset,
      duration: 0.035,
      gain: 0.032 - i * 0.004,
    });
  });
}

/** 开盒揭晓：柔和纸盒打开和弦 */
export function playUnbox() {
  const audio = getContext();
  if (!audio) return;
  const notes = [392.0, 493.88, 587.33, 783.99]; // G4 B4 D5 G5
  notes.forEach((freq, i) => {
    playTone(audio, { freq, type: 'sine', start: i * 0.065, duration: 0.32, gain: 0.055 });
  });
}

/** 盖下朱红印章：低沉落印 + 清脆回响 */
export function playStamp() {
  const audio = getContext();
  if (!audio) return;
  playTone(audio, { freq: 145, endFreq: 52, type: 'triangle', start: 0, duration: 0.16, gain: 0.12 });
  playTone(audio, { freq: 440, type: 'sine', start: 0.09, duration: 0.22, gain: 0.05 });
  playTone(audio, { freq: 554.37, type: 'sine', start: 0.16, duration: 0.26, gain: 0.05 });
  playTone(audio, { freq: 659.25, type: 'sine', start: 0.23, duration: 0.36, gain: 0.055 });
}

/** 解锁新徽章：明亮三连音 */
export function playTrophy() {
  const audio = getContext();
  if (!audio) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    playTone(audio, { freq, type: 'sine', start: i * 0.075, duration: 0.28, gain: 0.055 });
  });
}
