// Tiny WebAudio synth: no audio assets, everything is oscillators + noise.
let ctx = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.1, delay = 0, lowpass = 1200) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = c.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  click() { tone(660, 0.06, 'triangle', 0.06); },
  draw() { noise(0.08, 0.05, 0, 3000); },
  play() { tone(440, 0.1, 'triangle', 0.1, 660); noise(0.06, 0.04, 0, 4000); },
  hit() { noise(0.14, 0.16, 0, 900); tone(140, 0.14, 'square', 0.08, 60); },
  heavyHit() { noise(0.25, 0.22, 0, 600); tone(90, 0.28, 'square', 0.12, 40); },
  block() { tone(300, 0.12, 'triangle', 0.1, 210); noise(0.05, 0.05, 0, 5000); },
  hurt() { tone(220, 0.18, 'sawtooth', 0.1, 110); },
  poison() { tone(520, 0.2, 'sine', 0.08, 240); },
  heal() { tone(523, 0.16, 'sine', 0.09); tone(784, 0.22, 'sine', 0.09, null, 0.09); },
  gold() { tone(988, 0.09, 'square', 0.05); tone(1319, 0.14, 'square', 0.05, null, 0.07); },
  power() { tone(262, 0.25, 'triangle', 0.11, 523); tone(784, 0.3, 'sine', 0.07, null, 0.12); },
  death() { tone(330, 0.5, 'sawtooth', 0.1, 55); noise(0.4, 0.12, 0, 500); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.11, null, i * 0.13)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.11, null, i * 0.18)); },
  turn() { tone(392, 0.09, 'triangle', 0.07, 523); },
};
