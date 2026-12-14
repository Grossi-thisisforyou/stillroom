'use strict';
// Stillroom — interface: controls, settings persistence and the visualiser.

const $ = (s) => document.querySelector(s);
const engine = new Engine();
const player = new Player(engine);

const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native
  ? (msg) => window.webkit.messageHandlers.native.postMessage(msg)
  : null;

const LAYER_COLORS = { piano: '#f0e6d2', arp: '#e3a857', pad: '#b98a8f', strings: '#9fb39a' };

// ── settings ────────────────────────────────────────────────────────────
const prefs = { character: 'blend', mood: 'any', endless: true, density: 1, ...engine.params, levels: { ...engine.levels } };
try {
  const saved = JSON.parse(localStorage.getItem('stillroom') || '{}');
  Object.assign(prefs, saved, { levels: { ...prefs.levels, ...(saved.levels || {}) } });
} catch (_) {}
const save = () => {
  try { localStorage.setItem('stillroom', JSON.stringify(prefs)); } catch (_) {}
};

Object.assign(engine.params, { felt: prefs.felt, space: prefs.space, tape: prefs.tape, master: prefs.master });
Object.assign(engine.levels, prefs.levels);
player.endless = prefs.endless;
player.density = prefs.density;
player.nextOpts = () => ({ character: prefs.character, mood: prefs.mood });

// ── controls ────────────────────────────────────────────────────────────
function fill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${p}%`);
}

function bindSlider(input, get, set) {
  input.value = get();
  fill(input);
  input.addEventListener('input', () => {
    set(parseFloat(input.value));
    fill(input);
    save();
  });
}

for (const k of ['felt', 'space', 'tape', 'master']) {
  bindSlider($('#' + k), () => prefs[k], (v) => {
    prefs[k] = engine.params[k] = v;
    engine.applyParams();
  });
}
document.querySelectorAll('[data-level]').forEach((el) => {
  const k = el.dataset.level;
  bindSlider(el, () => prefs.levels[k], (v) => {
    prefs.levels[k] = engine.levels[k] = v;
    engine.applyLevels();
  });
});
bindSlider($('#density'), () => prefs.density, (v) => { prefs.density = player.density = v; });

const tempo = $('#tempo');
tempo.addEventListener('input', () => {
  player.setTempo(+tempo.value);
  $('#tempoVal').textContent = tempo.value;
  fill(tempo);
});

function bindSeg(id, key) {
  const seg = $('#' + id);
  const buttons = [...seg.querySelectorAll('button')];
  const mark = () => buttons.forEach((b) => b.classList.toggle('on', b.dataset.v === prefs[key]));
  mark();
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      prefs[key] = b.dataset.v;
      mark();
      save();
      newPiece();
    })
  );
}
bindSeg('character', 'character');
bindSeg('mood', 'mood');

const endless = $('#endless');
endless.checked = prefs.endless;
endless.addEventListener('change', () => { prefs.endless = player.endless = endless.checked; save(); });

// ── pieces ──────────────────────────────────────────────────────────────
const CHARACTER_NAMES = { frahm: 'after Nils Frahm', rani: 'after Hania Rani' };

function showPiece(p) {
  const t = $('#title');
  t.style.opacity = 0;
  setTimeout(() => {
    t.textContent = p.title;
    t.style.opacity = 1;
  }, 400);
  $('#meta').textContent = `${p.keyName} · ${p.tempo} bpm · ${p.meter}/4 · ${CHARACTER_NAMES[p.character]}`;
  $('#seed').value = p.seed;
  tempo.value = p.tempo;
  $('#tempoVal').textContent = p.tempo;
  fill(tempo);
  const form = $('#form');
  form.innerHTML = '';
  for (const s of p.form) {
    const li = document.createElement('li');
    li.textContent = s.name;
    li.style.flex = `${s.bars} 0 0`;
    form.appendChild(li);
  }
  document.title = `${p.title} — Stillroom`;
}
player.onPiece = showPiece;
player.onEnd = () => setPlaying(false);

function loadSeed(seed) {
  const restart = player.playing;
  if (restart) player.stop();
  player.load(makePiece(seed, { character: prefs.character, mood: prefs.mood }));
  if (restart) player.start();
}
function newPiece() { loadSeed(randomSeed()); }

$('#seed').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const v = e.target.value.trim();
    if (v) loadSeed(v);
    e.target.blur();
  }
  e.stopPropagation();
});

// ── transport ───────────────────────────────────────────────────────────
function setPlaying(on) {
  document.body.classList.toggle('playing', on);
  if (on) document.body.classList.add('started');
  if (native) native({ type: 'playing', value: on });
}

function toggle() {
  if (player.playing) {
    player.stop();
    setPlaying(false);
  } else {
    player.start();
    setPlaying(true);
  }
}

function toggleRecord() {
  if (engine.rec) {
    engine.stopRecording(`${player.piece.title} (${player.piece.seed})`);
    document.body.classList.remove('recording');
    $('#recLabel').textContent = 'Record';
  } else {
    if (!player.playing) toggle();
    engine.startRecording(native);
    document.body.classList.add('recording');
  }
}

$('#play').addEventListener('click', toggle);
$('#new').addEventListener('click', newPiece);
// the hosted web version has no Record button (downloads are blocked there)
const canRecord = !!$('#rec');
if (canRecord) $('#rec').addEventListener('click', toggleRecord);
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.key === 'n') newPiece();
  else if (e.key === 'r' && canRecord) toggleRecord();
});
document.querySelectorAll('button').forEach((b) => b.addEventListener('keydown', (e) => e.code === 'Space' && e.preventDefault()));

// touch devices: different hint text; iOS suspends audio after calls and
// when the app returns from the background, so wake it back up
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && player.playing && engine.ctx && engine.ctx.state !== 'running') engine.ctx.resume();
});

// called from the native menu
window.app = { toggle, newPiece, toggleRecord };

// ── visualiser ──────────────────────────────────────────────────────────
// Notes drift from right to left past a quiet "now" line; pitch is height.
const canvas = $('#viz');
const g = canvas.getContext('2d');
const notes = [];
engine.onNote = (layer, midi, t, dur, vel) => {
  notes.push({ layer, midi, t, dur, vel });
  if (notes.length > 900) notes.splice(0, notes.length - 900);
};

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = window.devicePixelRatio || 1;
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
}
window.addEventListener('resize', resize);
resize();

const wave = new Uint8Array(1024);
const PAST = 14, FUTURE = 0.4;

function draw() {
  requestAnimationFrame(draw);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const now = engine.time;
  const nowX = W * 0.86;
  const px = (nowX - 40) / PAST;
  const y = (m) => H - 26 - ((m - 26) / (96 - 26)) * (H - 140);

  // now line
  g.strokeStyle = 'rgba(236,228,214,0.06)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(nowX + 0.5, 110);
  g.lineTo(nowX + 0.5, H - 12);
  g.stroke();

  g.globalCompositeOperation = 'lighter';
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const age = now - n.t;
    if (age > PAST + n.dur) { notes.splice(i, 1); continue; }
    if (age < -FUTURE) continue;
    if (age < 0) continue;
    const x0 = nowX - age * px;
    const len = Math.min(age, n.dur) * px;
    const yy = y(n.midi);
    const life = Math.max(0, 1 - Math.max(0, age - n.dur) / 4);
    const fresh = Math.max(0, 1 - age / 0.6);
    const col = LAYER_COLORS[n.layer];
    const fadeEdge = Math.min(1, x0 / 120);

    if (n.layer === 'pad') {
      g.fillStyle = hexA(col, 0.05 * n.vel * life * fadeEdge);
      g.fillRect(x0, yy - 7, len, 14);
      continue;
    }
    const thick = n.layer === 'strings' ? 3 : n.layer === 'arp' ? 1.2 : 2;
    g.strokeStyle = hexA(col, (0.12 + n.vel * 0.35) * life * fadeEdge);
    g.lineWidth = thick;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, yy);
    g.lineTo(x0 + len, yy);
    g.stroke();
    if (n.layer !== 'strings') {
      const r = (n.layer === 'arp' ? 2 : 3 + n.vel * 4) + fresh * 5;
      const grad = g.createRadialGradient(x0, yy, 0, x0, yy, r * 3);
      grad.addColorStop(0, hexA(col, (0.35 + fresh * 0.6) * life * fadeEdge));
      grad.addColorStop(1, hexA(col, 0));
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x0, yy, r * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';

  // a breath of waveform along the floor
  if (engine.analyser) {
    engine.analyser.getByteTimeDomainData(wave);
    g.strokeStyle = 'rgba(217,163,91,0.22)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < wave.length; i++) {
      const xx = (i / (wave.length - 1)) * W;
      const yy = H - 14 + ((wave[i] - 128) / 128) * 40;
      i ? g.lineTo(xx, yy) : g.moveTo(xx, yy);
    }
    g.stroke();
  }

  // section progress
  if (player.progress && player.piece) {
    const { section, sectionProgress } = player.progress;
    const lis = document.querySelectorAll('#form li');
    lis.forEach((li, i) => {
      li.classList.toggle('done', i < section);
      li.classList.toggle('now', i === section);
      li.style.setProperty('--p', i === section ? `${Math.min(100, sectionProgress * 100)}%` : '0%');
    });
  }

  if (engine.rec) {
    const s = Math.floor((performance.now() - engine.rec.started) / 1000);
    $('#recLabel').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}

const hexCache = {};
function hexA(hex, a) {
  let rgb = hexCache[hex];
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = hexCache[hex] = `${n >> 16},${(n >> 8) & 255},${n & 255}`;
  }
  return `rgba(${rgb},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

newPiece();
requestAnimationFrame(draw);
