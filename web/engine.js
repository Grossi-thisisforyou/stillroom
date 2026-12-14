'use strict';
// Stillroom — sound engine.
// Every sound is synthesised live with the Web Audio API: a felt-muted piano,
// a Juno-style arpeggiator, a slow analog pad and a bowed cello, all running
// through a tape stage (wow, flutter, saturation, hiss), a room reverb and a
// tape echo.

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

class Engine {
  constructor() {
    this.ctx = null;
    this.params = { felt: 0.65, space: 0.6, tape: 0.5, master: 0.85 };
    this.levels = { piano: 0.9, arp: 0.55, pad: 0.6, strings: 0.6 };
    this.arpCutoff = 600;
    this.padCutoff = 700;
    this.onNote = null; // (layer, midi, time, dur, vel)
    this.rec = null;
  }

  get time() { return this.ctx ? this.ctx.currentTime : 0; }

  init() {
    if (this.ctx) return;
    // iOS: treat this as music, so it plays even with the silent switch on
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    this.lite = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
    const ctx =(this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }));
    this.sr = ctx.sampleRate;

    // ── master ──────────────────────────────────────────────────────────
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.knee.value = 14;
    this.comp.ratio.value = 2.5;
    this.comp.attack.value = 0.03;
    this.comp.release.value = 0.45;
    this.out = ctx.createGain();
    this.out.gain.value = this.params.master;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.85;
    this.comp.connect(this.out);
    this.out.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // ── tape stage ──────────────────────────────────────────────────────
    this.noise = this.makeNoise(3);
    this.tapeIn = ctx.createGain();
    this.wow = ctx.createDelay(0.2);
    this.wow.delayTime.value = 0.025;
    this.wowDepth = ctx.createGain();
    this.flutterDepth = ctx.createGain();
    const wowLfo = ctx.createOscillator();
    wowLfo.frequency.value = 0.33;
    const flutterLfo = ctx.createOscillator();
    flutterLfo.frequency.value = 5.3;
    wowLfo.connect(this.wowDepth).connect(this.wow.delayTime);
    flutterLfo.connect(this.flutterDepth).connect(this.wow.delayTime);
    wowLfo.start();
    flutterLfo.start();

    this.sat = ctx.createWaveShaper();
    this.sat.oversample = '2x';
    this.warmth = ctx.createBiquadFilter();
    this.warmth.type = 'lowshelf';
    this.warmth.frequency.value = 180;
    this.warmth.gain.value = 2.5;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.4;
    this.tapeIn.connect(this.wow).connect(this.sat).connect(this.warmth).connect(this.tone).connect(this.comp);

    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const hissHp = ctx.createBiquadFilter();
    hissHp.type = 'highpass';
    hissHp.frequency.value = 2200;
    const hissLp = ctx.createBiquadFilter();
    hissLp.type = 'lowpass';
    hissLp.frequency.value = 9000;
    this.hissGain = ctx.createGain();
    hiss.connect(hissHp).connect(hissLp).connect(this.hissGain).connect(this.comp);
    hiss.start();

    // ── reverb ──────────────────────────────────────────────────────────
    this.reverbIn = ctx.createGain();
    const pre = ctx.createDelay(0.1);
    pre.delayTime.value = 0.022;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.makeIR(6, 2.4);
    this.reverbOut = ctx.createGain();
    this.reverbIn.connect(pre).connect(this.convolver).connect(this.reverbOut).connect(this.tapeIn);

    // ── tape echo ───────────────────────────────────────────────────────
    this.delayIn = ctx.createGain();
    this.delay = ctx.createDelay(3);
    this.delay.delayTime.value = 0.6;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dLp = ctx.createBiquadFilter();
    dLp.type = 'lowpass';
    dLp.frequency.value = 2400;
    const dHp = ctx.createBiquadFilter();
    dHp.type = 'highpass';
    dHp.frequency.value = 220;
    this.delayIn.connect(this.delay).connect(dLp).connect(dHp).connect(fb).connect(this.delay);
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.55;
    dHp.connect(delayOut).connect(this.tapeIn);
    dHp.connect(this.reverbIn);

    // ── layer channels ──────────────────────────────────────────────────
    this.ch = {
      piano: this.makeChannel(0.5, 0.06),
      arp: this.makeChannel(0.35, 0.5),
      pad: this.makeChannel(0.75, 0.0),
      strings: this.makeChannel(0.65, 0.04),
      fx: this.makeChannel(0.4, 0.0),
    };

    this.applyParams();
    this.applyLevels();
  }

  makeChannel(rev, del) {
    const ctx = this.ctx;
    const input = ctx.createGain();
    input.connect(this.tapeIn);
    const r = ctx.createGain();
    r.gain.value = rev;
    input.connect(r).connect(this.reverbIn);
    const d = ctx.createGain();
    d.gain.value = del;
    input.connect(d).connect(this.delayIn);
    return { input };
  }

  makeNoise(seconds) {
    const len = Math.floor(this.sr * seconds);
    const buf = this.ctx.createBuffer(1, len, this.sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // A dark wooden room: filtered noise that gets darker as it decays, plus a
  // handful of early reflections.
  makeIR(seconds, decay) {
    const len = Math.floor(this.sr * seconds);
    const buf = this.ctx.createBuffer(2, len, this.sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.85 - 0.72 * x);
        d[i] = lp * Math.pow(1 - x, decay);
      }
      for (let k = 0; k < 9; k++) {
        const at = Math.floor(this.sr * (0.006 + Math.random() * 0.075));
        d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.04);
      }
    }
    return buf;
  }

  applyParams() {
    if (!this.ctx) return;
    const { tape, space, master, felt } = this.params;
    const t = this.ctx.currentTime;
    this.wowDepth.gain.setTargetAtTime(tape * 0.0011, t, 0.2);
    this.flutterDepth.gain.setTargetAtTime(tape * 0.000014, t, 0.2);
    this.hissGain.gain.setTargetAtTime(tape * tape * 0.0045, t, 0.2);
    this.tone.frequency.setTargetAtTime(17000 - tape * 9000, t, 0.2);
    this.reverbOut.gain.setTargetAtTime(space * 1.5, t, 0.2);
    this.out.gain.setTargetAtTime(master, t, 0.1);
    this.feltLevel = felt;
    const k = 1 + tape * 2.2;
    if (this._satK !== k) {
      this._satK = k;
      const n = 2048;
      const curve = new Float32Array(n);
      const norm = Math.tanh(k);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(k * x) / norm;
      }
      this.sat.curve = curve;
    }
  }

  applyLevels() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const k of ['piano', 'arp', 'pad', 'strings']) {
      this.ch[k].input.gain.setTargetAtTime(this.levels[k] * this.levels[k], t, 0.15);
    }
  }

  setTempo(bpm) {
    if (!this.ctx) return;
    this.delay.delayTime.setTargetAtTime(Math.min(2.9, (60 / bpm) * 0.75), this.ctx.currentTime, 0.4);
  }

  note(layer, midi, t, dur, vel) {
    if (this.onNote) this.onNote(layer, midi, t, dur, vel);
  }

  noiseBurst(t, freq, q, gain, tc, dest) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.setTargetAtTime(0, t + 0.002, tc);
    src.connect(bp).connect(g).connect(dest);
    src.start(t, Math.random() * 2, tc * 8 + 0.02);
  }

  // ── felt piano ────────────────────────────────────────────────────────
  // Additive synthesis with slightly stretched (inharmonic) partials. Upper
  // partials die away faster, and a felt strip between hammer and strings is
  // modelled as a darker filter, a softer attack and a duller hammer thump.
  piano(midi, t, vel, dur) {
    const ctx = this.ctx;
    const felt = this.feltLevel;
    const f = mtof(midi);
    dur = Math.max(dur, 0.35);

    const pan = ctx.createStereoPanner();
    pan.pan.value = clamp((midi - 62) / 34, -0.7, 0.7);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.2;
    const bright = clamp(f * (1.4 + vel * 7) * (1 - felt * 0.62), 260, 15000);
    lp.frequency.setValueAtTime(bright, t);
    lp.frequency.setTargetAtTime(clamp(f * 1.6, 220, bright), t + 0.01, 0.9);
    lp.connect(pan).connect(this.ch.piano.input);

    const decay = clamp(16 * Math.pow(0.5, (midi - 36) / 13), 1.1, 17);
    const B = 0.0003 * Math.pow(2, (midi - 60) / 22);
    let nPart = midi > 86 ? 3 : midi > 74 ? 5 : vel < 0.3 ? 6 : 8;
    if (this.lite) nPart = Math.min(nPart, 5); // go easier on phone CPUs
    const att = 0.002 + felt * 0.007;
    const tRel = t + dur;
    const relTc = 0.22;
    const end = tRel + relTc * 7;

    for (let n = 1; n <= nPart; n++) {
      const pf = f * n * Math.sqrt(1 + B * n * n);
      if (pf > 16000) break;
      const amp = (vel * 0.22 * Math.pow(n, -(1.5 - vel * 0.6))) / (n === 1 ? 1 : 1.3);
      const T = decay / (1 + 0.55 * (n - 1));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + att);
      g.gain.setTargetAtTime(amp * 0.42, t + att, 0.06 + T * 0.02);
      g.gain.setTargetAtTime(0, t + att + 0.3, T * 0.32);
      g.gain.setTargetAtTime(0, tRel, relTc);
      g.connect(lp);
      const strings = n <= 2 ? 2 : 1; // unison strings beat gently
      for (let s = 0; s < strings; s++) {
        const o = ctx.createOscillator();
        o.frequency.value = pf;
        o.detune.value = (s === 0 ? -0.6 : 0.7) + (Math.random() - 0.5);
        o.connect(g);
        o.start(t);
        o.stop(end);
      }
    }

    // hammer: bright tick when hard, dull felt thump when soft
    const hf = clamp(f * 3 * (1 - felt) + 380 * felt, 300, 6000);
    this.noiseBurst(t, hf, 0.9, vel * (0.05 - felt * 0.025), 0.014, pan);
    // mechanics — the close-miked keybed and damper noise
    if (Math.random() < 0.35 + felt * 0.4) {
      this.noiseBurst(tRel, 900 + Math.random() * 800, 2.5, 0.006 + felt * 0.008, 0.02, this.ch.piano.input);
    }
    this.note('piano', midi, t, dur, vel);
  }

  // The sustain pedal being lifted and put back down.
  pedal(t) {
    this.noiseBurst(t, 420, 0.7, 0.01 + this.feltLevel * 0.01, 0.09, this.ch.piano.input);
  }

  // ── arpeggiator (Juno-ish) ───────────────────────────────────────────
  arp(midi, t, vel, dur) {
    const ctx = this.ctx;
    const f = mtof(midi);
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f;
    o2.detune.value = 6;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.35;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.5;
    const base = this.arpCutoff;
    lp.frequency.setValueAtTime(clamp(base * (1.8 + vel * 2.5), 200, 16000), t);
    lp.frequency.setTargetAtTime(base, t, 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.09, t + 0.004);
    g.gain.setTargetAtTime(vel * 0.035, t + 0.004, 0.14);
    g.gain.setTargetAtTime(0, t + dur, 0.07);
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() - 0.5) * 0.7;
    o1.connect(lp);
    o2.connect(o2g).connect(lp);
    lp.connect(g).connect(pan).connect(this.ch.arp.input);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.6);
    o2.stop(t + dur + 0.6);
    this.note('arp', midi, t, dur, vel);
  }

  // ── pad ───────────────────────────────────────────────────────────────
  pad(midis, t, dur, vel) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.8;
    lp.frequency.value = this.padCutoff;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05 + Math.random() * 0.05;
    const lfoG = ctx.createGain();
    lfoG.gain.value = this.padCutoff * 0.35;
    lfo.connect(lfoG).connect(lp.frequency);
    const g = ctx.createGain();
    const att = Math.min(3.5, dur * 0.4);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + att);
    g.gain.setTargetAtTime(0, t + dur, 1.8);
    lp.connect(g).connect(this.ch.pad.input);
    const end = t + dur + 10;
    const each = 0.07 / Math.sqrt(midis.length);
    midis.forEach((m, i) => {
      const pan = ctx.createStereoPanner();
      pan.pan.value = ((i / Math.max(1, midis.length - 1)) - 0.5) * 0.9;
      pan.connect(lp);
      for (const det of [-9, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det + (Math.random() - 0.5) * 3;
        const og = ctx.createGain();
        og.gain.value = each;
        o.connect(og).connect(pan);
        o.start(t);
        o.stop(end);
      }
      this.note('pad', m, t, dur, vel);
    });
    lfo.start(t);
    lfo.stop(end);
  }

  // ── bowed strings ─────────────────────────────────────────────────────
  strings(midi, t, dur, vel) {
    const ctx = this.ctx;
    const f = mtof(midi);
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.8 + Math.random() * 0.8;
    const vibG = ctx.createGain();
    vibG.gain.setValueAtTime(0, t);
    vibG.gain.linearRampToValueAtTime(0, t + 0.5);
    vibG.gain.linearRampToValueAtTime(11, t + 1.8);
    vib.connect(vibG);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 70;
    const body1 = ctx.createBiquadFilter();
    body1.type = 'peaking';
    body1.frequency.value = 290;
    body1.Q.value = 1.1;
    body1.gain.value = 6;
    const body2 = ctx.createBiquadFilter();
    body2.type = 'peaking';
    body2.frequency.value = 1300;
    body2.Q.value = 1.4;
    body2.gain.value = 3;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.linearRampToValueAtTime(1500 + vel * 2200, t + dur * 0.6);
    lp.frequency.linearRampToValueAtTime(1000, t + dur + 1);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(vel * 0.11, t, 0.45);
    g.gain.linearRampToValueAtTime(vel * 0.14, t + dur * 0.65);
    g.gain.setTargetAtTime(0, t + dur, 0.55);
    const pan = ctx.createStereoPanner();
    pan.pan.value = midi < 55 ? -0.25 : 0.3;
    hp.connect(body1).connect(body2).connect(lp).connect(g).connect(pan).connect(this.ch.strings.input);

    const end = t + dur + 4;
    for (const det of [-5, 5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      vibG.connect(o.detune);
      const og = ctx.createGain();
      og.gain.value = 0.5;
      o.connect(og).connect(hp);
      o.start(t);
      o.stop(end);
    }
    // bow noise
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = clamp(f * 3, 400, 4000);
    bp.Q.value = 1.5;
    const ng = ctx.createGain();
    ng.gain.value = 0.18;
    src.connect(bp).connect(ng).connect(lp);
    src.start(t, Math.random() * 2);
    src.stop(end);
    vib.start(t);
    vib.stop(end);
    this.note('strings', midi, t, dur, vel);
  }

  // ── recording ─────────────────────────────────────────────────────────
  // PCM is tapped off the master and streamed out in chunks: to the native
  // shell when running as the app, otherwise kept in memory for a download.
  startRecording(native) {
    if (!this.ctx || this.rec) return;
    const proc = this.ctx.createScriptProcessor(4096, 2, 2);
    const chunks = [];
    proc.onaudioprocess = (e) => {
      const L = e.inputBuffer.getChannelData(0);
      const R = e.inputBuffer.getChannelData(1);
      const pcm = new Int16Array(L.length * 2);
      for (let i = 0; i < L.length; i++) {
        pcm[i * 2] = clamp(L[i], -1, 1) * 32767;
        pcm[i * 2 + 1] = clamp(R[i], -1, 1) * 32767;
      }
      if (native) native({ type: 'recChunk', data: toBase64(new Uint8Array(pcm.buffer)) });
      else chunks.push(pcm);
    };
    this.out.connect(proc);
    proc.connect(this.ctx.destination);
    this.rec = { proc, chunks, native, started: performance.now() };
    if (native) native({ type: 'recStart', rate: this.sr });
  }

  stopRecording(name) {
    const rec = this.rec;
    if (!rec) return;
    this.rec = null;
    this.out.disconnect(rec.proc);
    rec.proc.disconnect();
    rec.proc.onaudioprocess = null;
    if (rec.native) {
      rec.native({ type: 'recStop', name });
      return;
    }
    const blob = wavBlob(rec.chunks, this.sr);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function wavBlob(chunks, rate) {
  const bytes = chunks.reduce((n, c) => n + c.byteLength, 0);
  const h = new DataView(new ArrayBuffer(44));
  const str = (o, s) => [...s].forEach((ch, i) => h.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  h.setUint32(4, 36 + bytes, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 2, true);
  h.setUint32(24, rate, true);
  h.setUint32(28, rate * 4, true);
  h.setUint16(32, 4, true);
  h.setUint16(34, 16, true);
  str(36, 'data');
  h.setUint32(40, bytes, true);
  return new Blob([h.buffer, ...chunks], { type: 'audio/wav' });
}
