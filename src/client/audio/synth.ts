/**
 * Zero-asset procedural Web Audio foley.
 *
 * Every cue has an exact visual twin, so the game is fully playable muted.
 * The AudioContext is created lazily on the first user gesture and failures
 * are swallowed: audio is an optional delight, never a blocker.
 */

export type SoundName = 'dragTick' | 'slice' | 'blocked' | 'reveal' | 'dailyComplete';

const MUTE_KEY = 'fair_share_muted';

let audioContext: AudioContext | null = null;
let muted = false;
let loaded = false;

function loadMuted(): boolean {
  if (loaded) return muted;
  loaded = true;
  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }
  return muted;
}

export function isMuted(): boolean {
  return loadMuted();
}

export function setMuted(value: boolean): void {
  muted = value;
  loaded = true;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Storage blocked: keep the in-memory value.
  }
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    try {
      audioContext = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioContext.state === 'suspended') {
    void audioContext.resume();
  }
  return audioContext;
}

function tone(
  ctx: AudioContext,
  options: {
    freq: number;
    endFreq?: number;
    duration: number;
    type: OscillatorType;
    gain: number;
    when?: number;
  }
): void {
  const start = ctx.currentTime + (options.when ?? 0);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = options.type;
  osc.frequency.setValueAtTime(options.freq, start);
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), start + options.duration);
  }
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(options.gain, start + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + options.duration + 0.02);
}

function noise(
  ctx: AudioContext,
  options: { duration: number; frequency: number; q?: number; gain: number; when?: number }
): void {
  const frameCount = Math.max(1, Math.floor(ctx.sampleRate * options.duration));
  const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = options.frequency;
  filter.Q.value = options.q ?? 0.9;
  const amp = ctx.createGain();
  amp.gain.value = options.gain;
  source.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);
  source.start(ctx.currentTime + (options.when ?? 0));
}

/** Play one named cue. `intensity` (0..1) brightens the reveal chime. */
export function playSound(name: SoundName, options: { intensity?: number } = {}): void {
  if (loadMuted()) return;
  const ctx = getContext();
  if (!ctx) return;

  switch (name) {
    case 'dragTick':
      tone(ctx, { freq: 1250, duration: 0.02, type: 'sine', gain: 0.015 });
      break;
    case 'slice':
      noise(ctx, { duration: 0.11, frequency: 2400, q: 0.7, gain: 0.12 });
      tone(ctx, { freq: 220, endFreq: 130, duration: 0.12, type: 'triangle', gain: 0.09 });
      break;
    case 'blocked':
      tone(ctx, { freq: 180, endFreq: 150, duration: 0.09, type: 'sine', gain: 0.08 });
      tone(ctx, { freq: 150, endFreq: 120, duration: 0.1, type: 'sine', gain: 0.07, when: 0.09 });
      break;
    case 'reveal': {
      const bright = Math.max(0, Math.min(1, options.intensity ?? 0.5));
      const base = 392 + bright * 196;
      tone(ctx, { freq: base, duration: 0.28, type: 'sine', gain: 0.05 });
      tone(ctx, { freq: base * 1.25, duration: 0.3, type: 'sine', gain: 0.045, when: 0.09 });
      if (bright > 0.9) {
        tone(ctx, { freq: base * 1.5, duration: 0.34, type: 'sine', gain: 0.04, when: 0.18 });
      }
      break;
    }
    case 'dailyComplete':
      tone(ctx, { freq: 130, endFreq: 90, duration: 0.16, type: 'triangle', gain: 0.1 });
      tone(ctx, { freq: 880, duration: 0.5, type: 'triangle', gain: 0.05, when: 0.08 });
      tone(ctx, { freq: 1320, duration: 0.6, type: 'sine', gain: 0.03, when: 0.12 });
      break;
  }
}
