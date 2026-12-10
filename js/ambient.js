/**
 * 步履盲盒 · 零依赖城市氛围音景（Web Audio API）
 * 实时合成四种轻柔的城市漫游白噪音：微风树影 / 檐下细雨 / 街角咖啡 / 午夜车流。
 */

export const AMBIENT_SCENES = [
  { id: 'breeze', label: '微风树影' },
  { id: 'rain', label: '檐下细雨' },
  { id: 'cafe', label: '街角咖啡' },
  { id: 'night', label: '午夜车流' },
];

let ctx = null;
let masterGain = null;
let activeNodes = [];
let currentScene = 'breeze';
let playing = false;
let volume = 0.45;

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);
    return ctx;
  } catch {
    return null;
  }
}

function createNoiseBuffer(audioCtx, type = 'pink') {
  const length = audioCtx.sampleRate * 3;
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const output = buffer.getChannelData(0);

  if (type === 'brown') {
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      output[i] = last * 3.2;
    }
  } else if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      output[i] = (Math.random() * 2 - 1) * 0.35;
    }
  }
  return buffer;
}

function teardownNodes() {
  activeNodes.forEach((node) => {
    try {
      if (typeof node.stop === 'function') node.stop();
      node.disconnect();
    } catch {
      // 忽略已停止节点
    }
  });
  activeNodes = [];
}

function buildScene(audioCtx, sceneId) {
  teardownNodes();

  const src = audioCtx.createBufferSource();
  src.loop = true;

  const filter = audioCtx.createBiquadFilter();
  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  const sceneGain = audioCtx.createGain();

  if (sceneId === 'rain') {
    src.buffer = createNoiseBuffer(audioCtx, 'pink');
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.55;
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 180;
    sceneGain.gain.value = 0.65;
  } else if (sceneId === 'cafe') {
    src.buffer = createNoiseBuffer(audioCtx, 'pink');
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.8;
    lfo.frequency.value = 0.18;
    lfoGain.gain.value = 120;
    sceneGain.gain.value = 0.7;
  } else if (sceneId === 'night') {
    src.buffer = createNoiseBuffer(audioCtx, 'brown');
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    filter.Q.value = 0.7;
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 85;
    sceneGain.gain.value = 0.85;
  } else {
    // breeze：微风树影
    src.buffer = createNoiseBuffer(audioCtx, 'pink');
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.9;
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 210;
    sceneGain.gain.value = 0.6;
  }

  lfo.type = 'sine';
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);

  src.connect(filter);
  filter.connect(sceneGain);
  sceneGain.connect(masterGain);

  src.start();
  lfo.start();
  activeNodes = [src, lfo, lfoGain, filter, sceneGain];
}

export function isAmbientPlaying() {
  return playing;
}

export function getAmbientScene() {
  return currentScene;
}

export function getAmbientVolume() {
  return volume;
}

export function setAmbientVolume(next) {
  volume = Math.max(0, Math.min(1, Number(next) || 0));
  if (ctx && masterGain && playing) {
    masterGain.gain.setTargetAtTime(volume * 0.32, ctx.currentTime, 0.08);
  }
}

export function startAmbient(sceneId = currentScene) {
  const audioCtx = ensureContext();
  if (!audioCtx) return false;
  currentScene = sceneId;
  buildScene(audioCtx, currentScene);
  playing = true;
  masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
  masterGain.gain.setTargetAtTime(volume * 0.32, audioCtx.currentTime, 0.25);
  return true;
}

export function stopAmbient() {
  if (!playing) return;
  playing = false;
  if (ctx && masterGain) {
    masterGain.gain.cancelScheduledValues(ctx.currentTime);
    masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    window.setTimeout(() => {
      if (!playing) teardownNodes();
    }, 320);
  } else {
    teardownNodes();
  }
}

export function setAmbientScene(sceneId) {
  currentScene = sceneId;
  if (playing) startAmbient(sceneId);
}
