// effects.js — feel: WebAudio bleeps (no audio files), floating damage
// numbers, screen shake and the victory confetti burst.

let audio = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ctx() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
  return audio;
}

/** One short synthesized note with a soft envelope. */
function tone(freq, dur = 0.12, type = 'triangle', gain = 0.08, when = 0) {
  if (muted) return;
  try {
    const ac = ctx();
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    const t = ac.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* sound is decoration; never break the duel for it */ }
}

export const sfx = {
  deal: () => tone(520, 0.07, 'sine', 0.05),
  play: () => { tone(330, 0.1); tone(495, 0.12, 'triangle', 0.07, 0.06); },
  cast: () => { tone(880, 0.16, 'sine', 0.07); tone(1320, 0.2, 'sine', 0.05, 0.08); },
  hit: () => tone(140, 0.14, 'sawtooth', 0.06),
  face: () => { tone(98, 0.22, 'sawtooth', 0.09); tone(65, 0.3, 'square', 0.05, 0.05); },
  combo: () => [523, 659, 784].forEach((f, i) => tone(f, 0.14, 'triangle', 0.07, i * 0.07)),
  death: () => tone(220, 0.25, 'triangle', 0.06),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.08, i * 0.18)),
};

/** A floating "-3" / "+5♥" label rising from an element's centre. */
export function floater(text, anchorEl, className = '') {
  const layer = document.getElementById('floaters');
  if (!layer || !anchorEl) return;
  const stage = document.getElementById('stage').getBoundingClientRect();
  const r = anchorEl.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `floater ${className}`;
  el.textContent = text;
  el.style.left = `${r.left - stage.left + r.width / 2}px`;
  el.style.top = `${r.top - stage.top + r.height / 3}px`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

/** Brief table shake when a duelist takes a heavy face hit. */
export function shakeTable() {
  const stage = document.getElementById('stage');
  stage.classList.remove('shake');
  void stage.offsetWidth; // restart the animation
  stage.classList.add('shake');
}

/** Confetti burst over the whole table (victory flourish). */
export function confettiBurst() {
  const canvas = document.getElementById('confetti');
  const g = canvas.getContext('2d');
  const colours = ['#ff7a45', '#38b6ff', '#5fd35f', '#ffd23f', '#ff5d8f', '#ffffff'];
  const pieces = Array.from({ length: 170 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 500,
    y: canvas.height * 0.42,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 11 - 4,
    size: 5 + Math.random() * 7,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    colour: colours[Math.floor(Math.random() * colours.length)],
  }));
  const started = performance.now();
  (function frame(now) {
    const t = (now - started) / 1000;
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.32; p.rot += p.vr;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.colour;
      g.globalAlpha = Math.max(0, 1 - t / 2.6);
      g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.62);
      g.restore();
    }
    if (t < 2.7) requestAnimationFrame(frame);
    else g.clearRect(0, 0, canvas.width, canvas.height);
  })(started);
}

/** Slow grey rain of shards for the loss screen. */
export function gloomRain() {
  const canvas = document.getElementById('confetti');
  const g = canvas.getContext('2d');
  const drops = Array.from({ length: 110 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    v: 2 + Math.random() * 4,
    len: 10 + Math.random() * 16,
  }));
  const started = performance.now();
  (function frame(now) {
    const t = (now - started) / 1000;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = 'rgba(160,180,220,0.55)';
    g.lineWidth = 2;
    g.beginPath();
    for (const d of drops) {
      d.y += d.v;
      if (d.y > canvas.height) { d.y = -20; d.x = Math.random() * canvas.width; }
      g.moveTo(d.x, d.y);
      g.lineTo(d.x - 3, d.y + d.len);
    }
    g.stroke();
    if (t < 3.2) requestAnimationFrame(frame);
    else g.clearRect(0, 0, canvas.width, canvas.height);
  })(started);
}
