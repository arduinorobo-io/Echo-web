'use client';

export type AmbientLayerId = 'rain' | 'vinyl' | 'cafe' | 'train';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
const layerGains: Partial<Record<AmbientLayerId, GainNode>> = {};
let noiseBuffer: AudioBuffer | null = null;
let pulseInterval: number | null = null;
let crackleInterval: number | null = null;

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.153852;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      out[i] = Math.max(-1, Math.min(1, pink * 0.11));
    }
  }
  return buffer;
}

function makeLoopingNoiseSource(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = buffer.duration;
  return src;
}

function ensureEngine(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(audioCtx.destination);
    noiseBuffer = createPinkNoiseBuffer(audioCtx, 6);

    // 1. RAIN: Steady rainfall pink bed + gentle water-drop pops
    const rainGain = audioCtx.createGain();
    rainGain.gain.value = 0;
    rainGain.connect(masterGain);

    const rainSrc = makeLoopingNoiseSource(audioCtx, noiseBuffer);
    const rainHp = audioCtx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 380;
    const rainLp = audioCtx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 4200;
    const rainBaseGain = audioCtx.createGain();
    rainBaseGain.gain.value = 0.55;
    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainBaseGain);
    rainBaseGain.connect(rainGain);
    rainSrc.start();
    layerGains.rain = rainGain;

    // 2. VINYL CRACKLE: Warm analog hiss + micro-crackle pops
    const vinylGain = audioCtx.createGain();
    vinylGain.gain.value = 0;
    vinylGain.connect(masterGain);

    const vinylSrc = makeLoopingNoiseSource(audioCtx, noiseBuffer);
    const vinylBp = audioCtx.createBiquadFilter();
    vinylBp.type = 'bandpass';
    vinylBp.frequency.value = 1850;
    vinylBp.Q.value = 0.9;
    const vinylHissGain = audioCtx.createGain();
    vinylHissGain.gain.value = 0.24;
    vinylSrc.connect(vinylBp);
    vinylBp.connect(vinylHissGain);
    vinylHissGain.connect(vinylGain);
    vinylSrc.start();
    layerGains.vinyl = vinylGain;

    // 3. CAFE AMBIENCE: Warm low room murmur with subtle stereo drift
    const cafeGain = audioCtx.createGain();
    cafeGain.gain.value = 0;
    cafeGain.connect(masterGain);

    const cafeSrc = makeLoopingNoiseSource(audioCtx, noiseBuffer);
    const cafeBp = audioCtx.createBiquadFilter();
    cafeBp.type = 'bandpass';
    cafeBp.frequency.value = 520;
    cafeBp.Q.value = 0.65;
    const cafeLfo = audioCtx.createOscillator();
    cafeLfo.frequency.value = 0.14;
    const cafeLfoDepth = audioCtx.createGain();
    cafeLfoDepth.gain.value = 140;
    cafeLfo.connect(cafeLfoDepth);
    cafeLfoDepth.connect(cafeBp.frequency);
    const cafeBedGain = audioCtx.createGain();
    cafeBedGain.gain.value = 0.58;
    cafeSrc.connect(cafeBp);
    cafeBp.connect(cafeBedGain);
    cafeBedGain.connect(cafeGain);
    cafeSrc.start();
    cafeLfo.start();
    layerGains.cafe = cafeGain;

    // 4. MIDNIGHT TRAIN: Deep cabin hum + subtle double rail click rhythm
    const trainGain = audioCtx.createGain();
    trainGain.gain.value = 0;
    trainGain.connect(masterGain);

    const trainSrc = makeLoopingNoiseSource(audioCtx, noiseBuffer);
    const trainLp = audioCtx.createBiquadFilter();
    trainLp.type = 'lowpass';
    trainLp.frequency.value = 165;
    const trainBedGain = audioCtx.createGain();
    trainBedGain.gain.value = 0.85;
    trainSrc.connect(trainLp);
    trainLp.connect(trainBedGain);
    trainBedGain.connect(trainGain);
    trainSrc.start();

    const cabinOsc = audioCtx.createOscillator();
    cabinOsc.type = 'sine';
    cabinOsc.frequency.value = 58;
    const cabinOscGain = audioCtx.createGain();
    cabinOscGain.gain.value = 0.045;
    cabinOsc.connect(cabinOscGain);
    cabinOscGain.connect(trainGain);
    cabinOsc.start();
    layerGains.train = trainGain;

    // Randomized sparse crackle & raindrop micro-impulses
    crackleInterval = window.setInterval(() => {
      if (!audioCtx || audioCtx.state !== 'running') return;
      const vinylVol = layerGains.vinyl?.gain.value ?? 0;
      const rainVol = layerGains.rain?.gain.value ?? 0;
      const now = audioCtx.currentTime;

      if (vinylVol > 0.03 && layerGains.vinyl && Math.random() < 0.45) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1600 + Math.random() * 2400, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.075, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
        osc.connect(g);
        g.connect(layerGains.vinyl);
        osc.start(now);
        osc.stop(now + 0.026);
      }

      if (rainVol > 0.03 && layerGains.rain && Math.random() < 0.35) {
        const drop = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        const baseF = 700 + Math.random() * 900;
        drop.type = 'sine';
        drop.frequency.setValueAtTime(baseF, now);
        drop.frequency.exponentialRampToValueAtTime(baseF * 1.45, now + 0.035);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.04, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
        drop.connect(g);
        g.connect(layerGains.rain);
        drop.start(now);
        drop.stop(now + 0.05);
      }
    }, 180);

    // Subtle train track ba-dum cadence every ~1.7s when train layer is audible
    pulseInterval = window.setInterval(() => {
      if (!audioCtx || audioCtx.state !== 'running') return;
      const trainVol = layerGains.train?.gain.value ?? 0;
      if (trainVol <= 0.03 || !layerGains.train) return;
      const now = audioCtx.currentTime;
      [0, 0.21].forEach((offset) => {
        if (!audioCtx || !layerGains.train) return;
        const thud = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        thud.type = 'sine';
        thud.frequency.setValueAtTime(84, now + offset);
        thud.frequency.exponentialRampToValueAtTime(42, now + offset + 0.11);
        g.gain.setValueAtTime(0.0001, now + offset);
        g.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
        thud.connect(g);
        g.connect(layerGains.train);
        thud.start(now + offset);
        thud.stop(now + offset + 0.15);
      });
    }, 1700);
  }

  return audioCtx;
}

export function syncAmbientLevels(
  enabled: boolean,
  levels: Record<AmbientLayerId, number>,
  masterLevel = 0.7,
): void {
  if (typeof window === 'undefined') return;
  const hasActiveLayer = Object.values(levels).some((v) => v > 0.005);

  if (!enabled || !hasActiveLayer) {
    if (audioCtx && masterGain) {
      const now = audioCtx.currentTime;
      masterGain.gain.setTargetAtTime(0, now, 0.08);
    }
    return;
  }

  const ctx = ensureEngine();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, masterLevel)), now, 0.08);

  (['rain', 'vinyl', 'cafe', 'train'] as AmbientLayerId[]).forEach((id) => {
    const g = layerGains[id];
    if (g) {
      const val = Math.max(0, Math.min(1, levels[id] ?? 0));
      g.gain.setTargetAtTime(val, now, 0.08);
    }
  });
}

export function playFocusChime(): void {
  if (typeof window === 'undefined') return;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;

  try {
    const ctx = audioCtx ?? new Ctx();
    if (!audioCtx) audioCtx = ctx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    // Soft bell fifth chord (C5 + G5)
    [523.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      g.gain.setValueAtTime(0.0001, now + idx * 0.11);
      g.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.11 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 1.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 1.4);
    });
  } catch {
    // Ignore audio context block before user gesture
  }
}

export function disposeAmbientEngine(): void {
  if (crackleInterval !== null && typeof window !== 'undefined') {
    window.clearInterval(crackleInterval);
    crackleInterval = null;
  }
  if (pulseInterval !== null && typeof window !== 'undefined') {
    window.clearInterval(pulseInterval);
    pulseInterval = null;
  }
  if (audioCtx) {
    void audioCtx.close().catch(() => {});
    audioCtx = null;
    masterGain = null;
    noiseBuffer = null;
  }
}
