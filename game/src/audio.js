// Emberwood sound: every effect synthesized with WebAudio — no audio files,
// no network. A tiny synth: oscillators for tones, filtered noise for wind,
// rain and fire crackle. Silent until the first user gesture (browser rule);
// the screenshot scenes never need sound.
export function createAudio() {
  return {
    ctx: null,
    master: null,
    muted: false,
    rainNode: null,
    fireNode: null,
  };
}

function ensureCtx(audio) {
  if (audio.ctx) return audio.ctx;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
  } catch {
    return null;
  }
  return audio.ctx;
}

export function resumeAudio(audio) {
  const ctx = ensureCtx(audio);
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}

function tone(audio, freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  const ctx = ensureCtx(audio);
  if (!ctx || audio.muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(audio, dur, vol, filterFreq, delay = 0) {
  const ctx = ensureCtx(audio);
  if (!ctx || audio.muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  src.start(t0);
}

/** One named effect per game event — the feedback bundle for that moment. */
export function playSfx(audio, name) {
  if (!audio.ctx || audio.muted) return;
  switch (name) {
    case 'chop': noiseBurst(audio, 0.09, 0.5, 900); tone(audio, 140, 0.08, 'triangle', 0.25, 70); break;
    case 'pickup': tone(audio, 660, 0.09, 'sine', 0.18); tone(audio, 990, 0.12, 'sine', 0.14, null, 0.06); break;
    case 'craft': tone(audio, 523, 0.12, 'triangle', 0.2); tone(audio, 784, 0.16, 'triangle', 0.18, null, 0.09); break;
    case 'eat': tone(audio, 330, 0.1, 'sine', 0.2, 420); tone(audio, 392, 0.12, 'sine', 0.16, null, 0.08); break;
    case 'hit': noiseBurst(audio, 0.12, 0.55, 1400); tone(audio, 180, 0.1, 'square', 0.16, 90); break;
    case 'hurt': tone(audio, 220, 0.25, 'sawtooth', 0.22, 110); break;
    case 'howl': tone(audio, 520, 0.9, 'sine', 0.12, 760); tone(audio, 760, 0.7, 'sine', 0.08, 480, 0.25); break;
    case 'build': noiseBurst(audio, 0.16, 0.4, 500); tone(audio, 196, 0.14, 'triangle', 0.22, 130); break;
    case 'contract': tone(audio, 523, 0.14, 'triangle', 0.2); tone(audio, 659, 0.14, 'triangle', 0.2, null, 0.1); tone(audio, 784, 0.22, 'triangle', 0.22, null, 0.2); break;
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(audio, f, 0.3, 'triangle', 0.2, null, i * 0.14)); break;
    case 'over': [392, 330, 262, 196].forEach((f, i) => tone(audio, f, 0.35, 'sine', 0.18, null, i * 0.16)); break;
    case 'click': tone(audio, 880, 0.05, 'sine', 0.12); break;
    default: break;
  }
}

/** Looping ambience: soft rain hiss and fire crackle, rebuilt when the
 *  weather or the campfire changes. Kept quiet; the game is playable mute. */
export function updateAmbience(audio, weather, nearFire) {
  const ctx = ensureCtx(audio);
  if (!ctx || audio.muted) return;
  // Rain loop: a quiet filtered-noise source, created once per weather change.
  const wantRain = weather === 'rain';
  if (wantRain && !audio.rainNode) {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    src.start();
    audio.rainNode = { src, gain };
  } else if (!wantRain && audio.rainNode) {
    try { audio.rainNode.src.stop(); } catch { /* already stopped */ }
    audio.rainNode = null;
  }
  if (audio.fireNode && !nearFire) {
    try { audio.fireNode.src.stop(); } catch { /* already stopped */ }
    audio.fireNode = null;
  }
  if (nearFire && !audio.fireNode && Math.random() < 0.02) {
    noiseBurst(audio, 0.05, 0.06, 2400);
  }
}
