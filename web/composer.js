'use strict';
// Stillroom — composer.
// A seed becomes a piece: key, mode, tempo, meter, a chord progression, a
// piano figure, a melodic motif and a form that slowly builds and dissolves.
// The Player then walks through it in sixteenth notes, scheduling sounds a
// little ahead of time.

function hashStr(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MODES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const MOODS = {
  melancholy: ['aeolian'],
  tender: ['dorian', 'aeolian'],
  bright: ['lydian', 'ionian'],
  warm: ['ionian', 'mixolydian'],
};

const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

// Scale-degree progressions (0 = tonic).
const PROGRESSIONS = {
  minor: [
    [0, 5, 2, 6],
    [0, 3, 5, 4],
    [0, 5, 3, 4],
    [5, 3, 0, 4],
    [0, 6, 5, 6],
    [0, 2, 5, 3],
    [3, 0, 4, 5],
    [0, 0, 5, 3],
  ],
  major: [
    [0, 4, 5, 3],
    [0, 3, 5, 4],
    [3, 0, 4, 5],
    [0, 5, 3, 4],
    [0, 1, 3, 0],
    [5, 3, 0, 4],
    [0, 2, 3, 3],
  ],
};

// Piano figures in eighth notes. Numbers are right-hand chord tones (low to
// high), 'b' is the bass, 'f' the fifth above it.
const FIGURES = {
  4: [
    [['b', 0], [1], [2], [1], [3], [1], [2], [1]],
    [['b'], [1], [2], [3], ['f'], [2], [3], [1]],
    [['b', 0, 2], [], [], [1], [], [3], [], []],
    [['b'], [0], [2], [0], [3], [0], [2], [0]],
    [['b', 1], [], [2], [3], [], [2], [], [1]],
    [['b'], [2], ['f'], [3], [1], [2], ['f'], [3]],
  ],
  3: [
    [['b'], [1], [2], [3], [2], [1]],
    [['b', 0], [2], [1], [3], [1], [2]],
    [['b'], [0, 2], [], [1, 3], [], [2]],
    [['b'], [2], [3], ['f'], [3], [2]],
  ],
};

// Arpeggios in sixteenths over eight tones (chord voicing + an octave up).
const ARPS = [
  [0, 1, 2, 3, 4, 5, 6, 7],
  [0, 1, 2, 3, 4, 3, 2, 1],
  [0, 2, 1, 3, 2, 4, 3, 5],
  [0, 4, 1, 5, 2, 6, 3, 7],
  [0, 3, 1, 4, 2, 5, 3, 6, 4, 7, 5, 6],
  [7, 5, 6, 4, 5, 3, 4, 2],
];

const TITLE_A = ['Still', 'Slow', 'Low', 'Pale', 'Quiet', 'Late', 'Small', 'Grey', 'Soft', 'Distant', 'Winter', 'Paper', 'Half', 'Open', 'Northern', 'Wooden'];
const TITLE_B = ['Water', 'Light', 'Rooms', 'Hours', 'Snow', 'Glass', 'Breath', 'Fields', 'Harbour', 'Letters', 'Ash', 'Shore', 'Lanterns', 'Felt', 'Stairs', 'Rain', 'Morning', 'Embers'];
const TITLE_ONE = ['Ósk', 'Lumen', 'Hiraeth', 'Vesper', 'Nocturne', 'Sól', 'Mgła', 'Cisza', 'Ebb', 'Dwell', 'Tundra', 'Eira', 'Halde'];

function makeTitle(rng) {
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const r = rng();
  if (r < 0.28) return pick(TITLE_ONE);
  if (r < 0.4) return `${pick(TITLE_B)} for ${pick(['Two', 'Nobody', 'Later', 'Anna', 'Leaving', 'the Night'])}`;
  return `${pick(TITLE_A)} ${pick(TITLE_B)}`;
}

function randomSeed() {
  const words = ['amber', 'birch', 'cello', 'dune', 'ember', 'fjord', 'glass', 'hush', 'iris', 'juniper', 'kelp', 'linen', 'moss', 'north', 'oak', 'pine', 'quill', 'reed', 'salt', 'tide', 'umber', 'vale', 'willow', 'yarrow'];
  const w = () => words[Math.floor(Math.random() * words.length)];
  return `${w()}-${w()}-${Math.floor(Math.random() * 90 + 10)}`;
}

// character: 'frahm' (felt piano, arpeggiated synth, tape), 'rani' (piano and
// cello, melodic), or 'blend'.
function makePiece(seed, opts = {}) {
  const rng = mulberry32(hashStr(seed));
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const chance = (p) => rng() < p;

  const character = opts.character === 'blend' || !opts.character ? (chance(0.5) ? 'frahm' : 'rani') : opts.character;
  const moodKey = opts.mood && opts.mood !== 'any' ? opts.mood : pick(Object.keys(MOODS));
  const modeName = pick(MOODS[moodKey]);
  const scale = MODES[modeName];
  const root = pick([0, 2, 4, 5, 7, 9, 10, 1, 3]);
  const minor = scale[2] === 3;
  const meter = character === 'rani' ? (chance(0.4) ? 3 : 4) : chance(0.15) ? 3 : 4;
  const tempo = Math.round(character === 'frahm' ? 64 + rng() * 26 : 54 + rng() * 26);
  const prog = pick(PROGRESSIONS[minor ? 'minor' : 'major']);
  const chordBars = tempo > 76 || meter === 3 ? 2 : pick([1, 2, 2]);
  const exts = prog.map(() => pick(['', 'add9', 'add9', '7', 'sus2', '']));
  const pedal = chance(character === 'frahm' ? 0.45 : 0.25);

  const steps8 = meter * 2;
  const figure = pick(FIGURES[meter]);
  const arp = pick(ARPS);

  // a sighing, mostly stepwise motif over a two-bar phrase
  const motif = [];
  const nNotes = 3 + Math.floor(rng() * 4);
  const slots = new Set([pick([0, 0, 2, 1])]);
  while (slots.size < nNotes) slots.add(Math.floor(rng() * steps8 * 2 - 1));
  const sorted = [...slots].sort((a, b) => a - b);
  let deg = pick([2, 4, 7]);
  sorted.forEach((s, i) => {
    const next = sorted[i + 1] ?? steps8 * 2 + 1;
    motif.push({ step: s, deg, len: Math.max(1, next - s) });
    deg = Math.max(0, Math.min(9, deg + pick([-1, -1, 1, 1, -2, 2, 0, -1])));
  });

  const form = makeForm(rng, character);
  const cycleBars = prog.length * chordBars;
  let bar = 0;
  for (const s of form) {
    s.startBar = bar;
    s.bars = s.cycles * cycleBars;
    bar += s.bars;
  }

  return {
    seed,
    title: makeTitle(rng),
    character,
    mood: moodKey,
    modeName,
    scale,
    root,
    keyName: `${NOTE_NAMES[root]} ${modeName}`,
    meter,
    tempo,
    prog,
    chordBars,
    exts,
    pedal,
    figure,
    arp,
    motif,
    form,
    totalBars: bar,
  };
}

function makeForm(rng, character) {
  const chance = (p) => rng() < p;
  const frahm = character === 'frahm';
  const sec = (name, cycles, o) => ({ name, cycles, pad: 1, strings: 0, arp: 0, piano: 'pattern', dens: 0.8, ...o });
  const form = [
    sec('Intro', chance(0.5) ? 1 : 2, { piano: 'sparse', i0: 0.12, i1: 0.25, dens: 0.5 }),
    sec('Theme', 2, { i0: 0.28, i1: 0.42, dens: 0.7, strings: frahm ? 0 : chance(0.5) ? 1 : 0 }),
  ];
  form.push(sec('Rise', 2, { arp: frahm || chance(0.25) ? 1 : 0, strings: frahm ? (chance(0.5) ? 1 : 0) : 1, i0: 0.42, i1: 0.75, dens: 0.85, piano: frahm ? 'pattern' : 'melody' }));
  if (chance(0.45)) form.push(sec('Breath', 1, { piano: 'none', strings: 1, arp: frahm ? 1 : 0, i0: 0.5, i1: 0.6 }));
  form.push(sec('Bloom', 2, { piano: 'melody', arp: frahm ? 1 : chance(0.3) ? 1 : 0, strings: 1, i0: 0.78, i1: 0.95, dens: 1 }));
  form.push(sec('Release', chance(0.5) ? 1 : 2, { piano: chance(0.5) ? 'melody' : 'sparse', arp: frahm && chance(0.5) ? 1 : 0, strings: 1, i0: 0.6, i1: 0.32, dens: 0.7 }));
  form.push(sec('Coda', 1, { piano: 'sparse', strings: chance(0.4) ? 1 : 0, i0: 0.25, i1: 0.04, dens: 0.4, fade: true }));
  return form;
}

// ── harmony helpers ─────────────────────────────────────────────────────

function degreeToMidi(piece, deg, base) {
  const { scale, root } = piece;
  const oct = Math.floor(deg / 7);
  const idx = ((deg % 7) + 7) % 7;
  return base + root + scale[idx] + 12 * oct;
}

function chordPCs(piece, ci) {
  const d = piece.prog[ci];
  const ext = piece.exts[ci];
  const degs = ext === 'sus2' ? [d, d + 1, d + 4] : [d, d + 2, d + 4];
  if (ext === 'add9') degs.push(d + 8);
  if (ext === '7') degs.push(d + 6);
  return degs.map((k) => ((degreeToMidi(piece, k, 0) % 12) + 12) % 12);
}

function nearestInRange(pc, lo, hi) {
  for (let m = lo; m <= hi; m++) if (m % 12 === pc) return m;
  return lo;
}

// Four right-hand tones, choosing the inversion that sits closest to the
// previous voicing so the harmony moves smoothly.
function voice(pcs, prevMean) {
  const pool = [];
  for (let m = 53; m <= 82; m++) if (pcs.includes(m % 12)) pool.push(m);
  let best = pool.slice(0, 4);
  let bestD = Infinity;
  for (let i = 0; i + 4 <= pool.length; i++) {
    const v = pool.slice(i, i + 4);
    const mean = v.reduce((a, b) => a + b, 0) / 4;
    const d = Math.abs(mean - prevMean) + (v[0] < 55 ? 3 : 0);
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

// ── player ──────────────────────────────────────────────────────────────

class Player {
  constructor(engine) {
    this.engine = engine;
    this.piece = null;
    this.playing = false;
    this.endless = true;
    this.density = 1;
    this.onPiece = null;
    this.onSection = null;
    this.onEnd = null;
    this.timer = null;
  }

  load(piece) {
    this.piece = piece;
    this.step = 0;
    this.prevMean = 66;
    this.stringsPrev = 50;
    this.violinPrev = 72;
    this.voicing = null;
    this.sectionIdx = -1;
    this.motif = piece.motif.map((n) => ({ ...n }));
    this.rng = mulberry32(hashStr(piece.seed + '/play'));
    this.engine.setTempo(piece.tempo);
    if (this.onPiece) this.onPiece(piece);
  }

  setTempo(bpm) {
    if (!this.piece) return;
    this.piece.tempo = bpm;
    this.engine.setTempo(bpm);
  }

  start() {
    const e = this.engine;
    e.init();
    if (e.ctx.state !== 'running') e.ctx.resume();
    this.playing = true;
    this.nextTime = e.ctx.currentTime + 0.2;
    e.setTempo(this.piece.tempo);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 40);
    this.tick();
  }

  stop() {
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  sixteenth() {
    // the tempo breathes a little, like a person playing
    const breath = 1 + 0.018 * Math.sin(this.step / 37) + 0.01 * Math.sin(this.step / 11);
    return (60 / this.piece.tempo / 4) * breath;
  }

  tick() {
    if (!this.playing) return;
    const ctx = this.engine.ctx;
    const ahead = document.hidden ? 2.5 : 0.35;
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + ahead) {
      this.scheduleStep(this.step, this.nextTime);
      this.nextTime += this.sixteenth();
      this.step++;
      if (!this.playing) return;
    }
  }

  scheduleStep(step, t) {
    const p = this.piece;
    const e = this.engine;
    const rng = this.rng;
    const spb = p.meter * 4;
    const bar = Math.floor(step / spb);
    const s16 = step % spb;

    if (bar >= p.totalBars) {
      // let the room ring out, then move on
      if (bar >= p.totalBars + 3 && s16 === 0) {
        if (this.endless) {
          this.load(makePiece(randomSeed(), this.nextOpts ? this.nextOpts() : {}));
          this.step = -1;
        } else {
          this.stop();
          if (this.onEnd) this.onEnd();
        }
      }
      return;
    }

    let si = p.form.findIndex((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const sec = p.form[si];
    if (si !== this.sectionIdx) {
      this.sectionIdx = si;
      if (this.onSection) this.onSection(si, sec, t);
    }
    const prog = (bar - sec.startBar + s16 / spb) / sec.bars;
    const I = sec.i0 + (sec.i1 - sec.i0) * prog;
    const fade = sec.fade ? Math.max(0, 1 - prog * 0.9) : 1;
    this.intensity = I;
    this.progress = { bar, totalBars: p.totalBars, section: si, sectionProgress: prog };

    e.arpCutoff = 260 + I * I * 4200;
    e.padCutoff = 380 + I * 1500;

    const ci = Math.floor(bar / p.chordBars) % p.prog.length;
    const chordStart = s16 === 0 && bar % p.chordBars === 0;
    const beat = 60 / p.tempo;
    const chordDur = p.chordBars * p.meter * beat;
    const dens = Math.min(1.25, sec.dens * this.density);

    if (chordStart || !this.voicing) {
      const pcs = chordPCs(p, ci);
      const rh = voice(pcs, this.prevMean);
      this.prevMean = rh.reduce((a, b) => a + b, 0) / 4 + (rng() - 0.5) * 2;
      const bassPc = p.pedal && sec.name !== 'Bloom' ? p.root : pcs[0];
      const bass = nearestInRange(bassPc, 36, 47);
      this.voicing = { pcs, rh, bass, ci };

      if (sec.pad) {
        const padNotes = [bass - 12 >= 28 ? bass : bass + 12, ...rh.slice(0, 3).map((m) => m - 12)];
        e.pad(padNotes, t, chordDur + 0.6, (0.35 + I * 0.5) * fade);
      }
      if (sec.strings) {
        const target = nearestInRange(pcs[rng() < 0.6 ? 0 : 1], 43, 58);
        this.stringsPrev = Math.abs(target - this.stringsPrev) > 7 ? (target > this.stringsPrev ? target - 12 : target + 12) : target;
        if (this.stringsPrev < 40) this.stringsPrev += 12;
        e.strings(this.stringsPrev, t + 0.05, chordDur - 0.2, (0.45 + I * 0.5) * fade);
        if (I > 0.62) {
          const v = rh.reduce((best, m) => (Math.abs(m + 12 - this.violinPrev) < Math.abs(best - this.violinPrev) ? m + 12 : best), rh[3] + 12);
          this.violinPrev = v > 84 ? v - 12 : v;
          e.strings(this.violinPrev, t + 0.3, chordDur - 0.5, (I - 0.4) * 0.8 * fade);
        }
      }
      if (sec.piano !== 'none') e.pedal(t - 0.08 > e.time ? t - 0.08 : t);
      if (sec.piano === 'sparse') {
        // a soft rolled chord, then silence
        const notes = [bass, bass + 12, ...rh.slice(0, 3)];
        notes.forEach((m, i) => e.piano(m, t + i * (0.035 + rng() * 0.04), (0.18 + I * 0.35 + rng() * 0.05) * fade, chordDur * 1.2));
      }
    }

    const v = this.voicing;
    const human = () => t + (rng() - 0.5) * 0.014;

    // ── piano figure, on eighths ──
    if (s16 % 2 === 0 && (sec.piano === 'pattern' || sec.piano === 'melody')) {
      const e8 = s16 / 2;
      const slot = p.figure[e8];
      const untilChord = ((p.chordBars * spb - (step % (p.chordBars * spb))) / 4) * beat;
      const accent = e8 === 0 ? 1 : e8 % 2 === 0 ? 0.82 : 0.7;
      const soft = sec.piano === 'melody' ? 0.75 : 1;
      for (const tok of slot) {
        if (e8 !== 0 && rng() > dens * 0.95) continue;
        const m = tok === 'b' ? v.bass : tok === 'f' ? v.bass + 7 : v.rh[tok];
        const vel = (0.2 + I * 0.42) * accent * soft * fade * (0.9 + rng() * 0.2);
        e.piano(m, human(), vel, untilChord + 0.1);
      }
    }

    // ── sparse sprinkles: a high note now and then ──
    if (sec.piano === 'sparse' && s16 % 2 === 0 && s16 > 0 && rng() < 0.07 * dens) {
      const m = v.rh[Math.floor(rng() * 4)] + 12;
      e.piano(m, human(), (0.14 + rng() * 0.12) * fade, beat * 4);
    }

    // ── melody, on eighths, over a two-bar phrase ──
    if (sec.piano === 'melody' && s16 % 2 === 0) {
      const phraseStep = (bar % 2) * p.meter * 2 + s16 / 2;
      if (phraseStep === 0 && rng() < 0.3) {
        const n = this.motif[Math.floor(rng() * this.motif.length)];
        n.deg = Math.max(0, Math.min(9, n.deg + (rng() < 0.5 ? -1 : 1)));
      }
      for (const n of this.motif) {
        if (n.step !== phraseStep) continue;
        if (rng() > 0.55 + dens * 0.4) continue;
        const m = degreeToMidi(p, p.prog[v.ci] + n.deg, 72) - (p.root > 6 ? 12 : 0);
        e.piano(m, human() + 0.012, (0.32 + I * 0.4) * fade, n.len * beat * 0.5 + 0.4);
      }
    }

    // ── arpeggio, on sixteenths ──
    if (sec.arp) {
      const tones = [...v.rh.map((m) => m - 12), ...v.rh];
      const idx = p.arp[step % p.arp.length];
      const accent = s16 % 4 === 0 ? 1 : 0.7;
      if (rng() < 0.94) e.arp(tones[idx], t, (0.5 + I * 0.4) * accent * fade, beat / 4 * 0.85);
    }
  }
}
