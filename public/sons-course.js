/* Sons du Grand Prix (course de chevaux), fabriqués par le navigateur.
   Tout passe par une petite « console de mixage » : réverbération d'hippodrome en plein air,
   placement gauche-droite et compresseur, pour un son plus ample et plus réaliste.
   Un fichier public/sounds/course-….mp3 (ou depart.mp3, galop.mp3…) remplace toujours le son fabriqué. */
(() => {
  if (typeof Sound === 'undefined' || !Sound.define) return;
  const R = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Téléphones : moins de voix et de chevaux, pour ne pas saturer le processeur
  const light = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  let bus = null;
  let c = null;
  let target = null; // sortie d'un son continu (pour l'arrêter d'un coup, en fondu)
  function within(node, fn) {
    const prev = target;
    target = node;
    try { fn(); } finally { target = prev; }
  }

  /* ---------- Console de mixage ---------- */
  function setup() {
    const ctx = Sound.context();
    if (!ctx) return false;
    c = ctx;
    if (bus && bus.c === ctx) return true;
    const out = c.createGain();
    out.gain.value = Sound.level();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    out.connect(comp).connect(c.destination);
    const dry = c.createGain();
    dry.connect(out);
    const verb = c.createConvolver();
    verb.buffer = impulse(2.8);
    const wet = c.createGain();
    wet.gain.value = 0.7;
    verb.connect(wet).connect(out);
    // Quelques bus panoramiques partagés (applaudissements, sabots…) pour économiser les nœuds
    bus = { c, out, dry, verb, noise: makeNoise(), pans: {} };
    return true;
  }
  Sound.onVolume((v) => { if (bus) bus.out.gain.setTargetAtTime(v, bus.c.currentTime, 0.05); });

  // Réponse impulsionnelle « tribunes en plein air » : premiers échos sur les gradins, puis une queue qui s'assombrit
  function impulse(secs) {
    const sr = c.sampleRate;
    const n = Math.floor(sr * secs);
    const buf = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const a = 0.85 - 0.75 * (t / secs); // les aigus s'éteignent plus vite
        lp += (Math.random() * 2 - 1 - lp) * a;
        const fade = t < 0.015 ? t / 0.015 : 1;
        d[i] = lp * fade * Math.exp(-t * 3.1) * 0.6;
      }
      [[0.019, 0.5], [0.031, 0.42], [0.047, 0.35], [0.064, 0.3], [0.083, 0.24], [0.11, 0.18]].forEach(([t, g], k) => {
        const i = Math.floor((t + (ch ? 0.0037 * (k % 2 ? 1 : -1) : 0)) * sr);
        if (i < n) d[i] += g * (k % 2 === ch ? 1 : 0.6);
      });
    }
    return buf;
  }

  function makeNoise() {
    const sr = c.sampleRate;
    const n = sr * 3;
    const make = (fill) => {
      const buf = c.createBuffer(1, n, sr);
      fill(buf.getChannelData(0));
      return buf;
    };
    const white = make((d) => { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; });
    // Bruit rose (filtre de Paul Kellet) : plus doux, comme une foule ou le vent
    const pink = make((d) => {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    });
    // Bruit brun : grave et sourd, comme la terre qui vole
    const brown = make((d) => {
      let last = 0;
      for (let i = 0; i < n; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
    });
    return { white, pink, brown };
  }

  /* ---------- Briques ---------- */
  function noise(type, t, dur) {
    const s = c.createBufferSource();
    s.buffer = bus.noise[type];
    s.loop = true;
    s.start(t, R(0, 2.5));
    if (dur) s.stop(t + dur);
    return s;
  }
  function filter(type, freq, q = 0.7) {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  function gain(v = 1) {
    const g = c.createGain();
    g.gain.value = v;
    return g;
  }
  function osc(type, freq, t, end) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    if (end) o.stop(end);
    return o;
  }
  // Enveloppe : montée (a), tenue (hold), extinction (d)
  function env(param, t, { a = 0.005, peak = 1, hold = 0, d = 0.2 }) {
    const p = Math.max(0.0001, peak);
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(p, t + a);
    if (hold) param.setValueAtTime(p, t + a + hold);
    param.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
    return t + a + hold + d;
  }
  // Vers la console : placement gauche-droite et part de réverbération
  function route(node, { pan = 0, rev = 0.2, level = 1 } = {}) {
    const g = gain(level);
    node.connect(g);
    let last = g;
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      last = p;
    }
    if (target) {
      last.connect(target);
      return g;
    }
    last.connect(bus.dry);
    if (rev) last.connect(gain(rev)).connect(bus.verb);
    return g;
  }
  // Entrées partagées, par position (évite de créer un panoramique pour chaque petit son)
  function shared(pan, rev) {
    if (target) return route(gain(1), { pan });
    const key = `${Math.round(pan * 4)}|${rev}`;
    if (!bus.pans[key]) bus.pans[key] = route(gain(1), { pan: Math.round(pan * 4) / 4, rev });
    return bus.pans[key];
  }

  /* ---------- Instruments ---------- */
  // Un sabot sur la pelouse : choc sourd, motte de terre, petit claquement
  function hoof(t, { pan = 0, vol = 1, far = 0 } = {}) {
    const g = gain(vol);
    const lp = filter('lowpass', 7000 - far * 5600, 0.5);
    g.connect(lp).connect(shared(pan, far > 0.5 ? 0.3 : 0.12));
    const o = osc('sine', R(115, 150), t, t + 0.16);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    const g1 = gain(0);
    env(g1.gain, t, { a: 0.002, peak: 0.85, d: 0.12 });
    o.connect(g1).connect(g);
    const g2 = gain(0);
    env(g2.gain, t, { a: 0.001, peak: 0.7, d: 0.08 });
    noise('brown', t, 0.12).connect(filter('lowpass', R(650, 1100), 0.8)).connect(g2).connect(g);
    const g3 = gain(0);
    env(g3.gain, t + 0.003, { a: 0.001, peak: 0.16, d: 0.025 });
    noise('white', t, 0.05).connect(filter('bandpass', R(1800, 3400), 1.1)).connect(g3).connect(g);
  }
  // Galop à quatre temps, avec le souffle du cheval à chaque foulée
  function stride(t, { pan, vol, far, period }) {
    [[0, 0.75], [0.085, 0.85], [0.165, 0.7], [0.27, 1]].forEach(([d, a]) => hoof(t + d * period / 0.42 + R(0, 0.008), { pan, vol: vol * a, far }));
    const g = gain(0);
    env(g.gain, t + 0.3 * period / 0.42, { a: 0.03, peak: 0.18 * vol, d: 0.13 });
    noise('pink', t + 0.28, 0.25).connect(filter('bandpass', R(450, 650), 1.2)).connect(g).connect(shared(pan, 0.15));
  }
  // Un cheval qui passe devant les tribunes : il approche, passe, s'éloigne
  function horse(t0, dur, { from = -0.9, to = 0.9, vol = 1, period = R(0.39, 0.45), pass = true, farBase = 0 } = {}) {
    for (let k = 0, t = t0 + R(0, 0.15); t < t0 + dur; k++, t += period * R(0.98, 1.02)) {
      const f = (t - t0) / dur;
      const near = pass ? Math.sin(Math.PI * clamp(f, 0, 1)) ** 1.4 : 1;
      stride(t, { pan: from + (to - from) * f, vol: vol * (0.15 + 0.85 * near), far: clamp(farBase + (1 - near) * 0.8, 0, 1), period });
    }
  }
  function pack(t0, dur, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const lag = i * R(0.12, 0.3);
      horse(t0 + lag, dur, { ...opts, vol: (opts.vol || 1) * R(0.7, 1), from: (opts.from ?? -0.9) + R(-0.1, 0.1), to: (opts.to ?? 0.9) + R(-0.1, 0.1) });
    }
  }

  // Voix humaines (cris de la foule) : une voix rauque passée dans les « formants » d'une voyelle
  const VOWELS = { a: [800, 1200, 2500], o: [480, 820, 2600], e: [420, 1900, 2550], u: [330, 780, 2300], i: [300, 2200, 3000] };
  function voice(t, { pitch = 220, dur = 1, vol = 0.2, pan = 0, vowel = 'a', glide = 1.1, rev = 0.4 }) {
    const o = osc('sawtooth', pitch, t, t + dur + 0.1);
    o.frequency.exponentialRampToValueAtTime(pitch * glide, t + dur * 0.6);
    o.frequency.exponentialRampToValueAtTime(pitch * glide * 0.9, t + dur);
    const vib = osc('sine', R(4.5, 6.5), t, t + dur + 0.1);
    const vg = gain(pitch * 0.025);
    vib.connect(vg).connect(o.frequency);
    const amp = gain(0);
    env(amp.gain, t, { a: R(0.05, 0.12), peak: vol, hold: dur * 0.45, d: dur * 0.5 });
    VOWELS[vowel].forEach((f, i) => {
      const bp = filter('bandpass', f * R(0.95, 1.05), [6, 8, 10][i]);
      o.connect(bp).connect(gain([1, 0.45, 0.2][i])).connect(amp);
    });
    amp.connect(shared(pan, rev));
  }

  // Clameur : un « aaah » de toute la foule, et des voix qui crient par-dessus
  function cheer(t, dur, vol = 1, vowel = 'a') {
    const amp = gain(0);
    env(amp.gain, t, { a: dur * 0.25, peak: 0.9 * vol, hold: dur * 0.3, d: dur * 0.45 });
    const src = noise('pink', t, dur + 0.2);
    VOWELS[vowel].forEach((f, i) => src.connect(filter('bandpass', f, [2.5, 3, 4][i])).connect(gain([1, 0.6, 0.3][i])).connect(amp));
    route(amp, { rev: 0.45, level: 1.4 });
    const n = light ? 5 : 14;
    for (let i = 0; i < n; i++) {
      voice(t + R(0, dur * 0.35), { pitch: R(150, 360), dur: R(dur * 0.4, dur * 0.8), vol: R(0.03, 0.07) * vol, pan: R(-0.9, 0.9), vowel: pick(vowel === 'a' ? ['a', 'a', 'e', 'o'] : [vowel, vowel, 'o']), glide: vowel === 'a' ? R(1.05, 1.3) : R(0.75, 0.9) });
    }
  }

  // Applaudissements : une multitude de claquements de mains, chacun à sa place dans les tribunes
  function applause(t, dur, vol = 1, density = 45) {
    const bed = gain(0);
    env(bed.gain, t, { a: 0.3, peak: 0.35 * vol, hold: dur * 0.5, d: dur * 0.5 });
    noise('white', t, dur + 0.2).connect(filter('bandpass', 2200, 0.6)).connect(bed);
    route(bed, { rev: 0.4 });
    const count = Math.round(dur * (light ? density * 0.4 : density));
    for (let i = 0; i < count; i++) {
      const at = t + (i / count) * dur + R(-0.02, 0.02);
      const fadeOut = 1 - Math.max(0, (at - t) / dur - 0.6) / 0.4;
      const g = gain(0);
      env(g.gain, Math.max(t, at), { a: 0.001, peak: R(0.25, 0.9) * vol * fadeOut, d: R(0.012, 0.035) });
      noise('white', Math.max(t, at), 0.06).connect(filter('bandpass', R(900, 2800), R(0.7, 1.6))).connect(g).connect(shared(R(-0.9, 0.9), 0.3));
    }
  }

  // Cuivre : trois dents de scie légèrement désaccordées, filtre qui s'ouvre à l'attaque, vibrato et souffle
  function brass(freq, t, dur, { vol = 0.5, pan = 0, bright = 1, rev = 0.4 } = {}) {
    const amp = gain(0);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(vol, t + 0.035);
    amp.gain.exponentialRampToValueAtTime(vol * 0.8, t + 0.15);
    amp.gain.setValueAtTime(vol * 0.8, t + Math.max(0.16, dur));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.16, dur) + 0.16);
    const end = t + Math.max(0.16, dur) + 0.2;
    const lp = filter('lowpass', freq * 1.2, 1.3);
    lp.frequency.setValueAtTime(freq * 1.2, t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(10000, freq * 7 * bright), t + 0.05);
    lp.frequency.exponentialRampToValueAtTime(Math.min(8000, freq * 4.2 * bright), t + 0.3);
    const vib = osc('sine', 5.3, t, end);
    const vg = gain(0);
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(0, t + 0.22);
    vg.gain.linearRampToValueAtTime(freq * 0.005, t + 0.5);
    vib.connect(vg);
    [-7, 0, 6].forEach((cents) => {
      const o = osc('sawtooth', freq * 2 ** ((cents - 40) / 1200), t, end);
      o.frequency.exponentialRampToValueAtTime(freq * 2 ** (cents / 1200), t + 0.045);
      vg.connect(o.frequency);
      o.connect(gain(0.3)).connect(lp);
    });
    const body = osc('triangle', freq / 2, t, end);
    body.connect(gain(0.25)).connect(lp);
    lp.connect(amp);
    // Petite bosse de formant : la couleur « cuivrée »
    const peak = filter('peaking', 1300, 1.2);
    peak.gain.value = 5;
    amp.connect(peak);
    route(peak, { pan, rev });
    const br = gain(0);
    env(br.gain, t, { a: 0.008, peak: vol * 0.12, d: 0.08 });
    noise('white', t, 0.12).connect(filter('bandpass', freq * 3, 0.9)).connect(br).connect(shared(pan, rev));
  }

  // Timbale : fondamentale qui se pose, partiels, et le maillet
  function timpani(freq, t, vol = 1, { pan = 0, partials = 4 } = {}) {
    [[1, 1, 1.9], [1.5, 0.45, 1], [1.99, 0.3, 0.7], [2.44, 0.15, 0.5]].slice(0, partials).forEach(([m, a, d]) => {
      const o = osc('sine', freq * m * 1.02, t, t + d + 0.1);
      o.frequency.exponentialRampToValueAtTime(freq * m, t + 0.09);
      const g = gain(0);
      env(g.gain, t, { a: 0.004, peak: a * vol, d });
      o.connect(g).connect(shared(pan, 0.35));
    });
    const m = gain(0);
    env(m.gain, t, { a: 0.001, peak: 0.5 * vol, d: 0.05 });
    noise('white', t, 0.08).connect(filter('lowpass', 600, 0.7)).connect(m).connect(shared(pan, 0.3));
  }
  function timpaniRoll(freq, t, dur, v0, v1) {
    const step = 1 / 15;
    for (let x = 0; x < dur; x += step) timpani(freq, t + x + R(0, 0.01), (v0 + (v1 - v0) * (x / dur)) * R(0.75, 1), { partials: 2 });
  }
  // Cymbale : bruit aigu et métal (six ondes carrées inharmoniques)
  function cymbal(t, vol = 1, dur = 2.6) {
    const g = gain(0);
    env(g.gain, t, { a: 0.002, peak: 0.5 * vol, d: dur });
    noise('white', t, dur + 0.1).connect(filter('highpass', 4500, 0.5)).connect(g);
    const metal = gain(0);
    env(metal.gain, t, { a: 0.002, peak: 0.12 * vol, d: dur * 0.6 });
    const hp = filter('highpass', 6500, 0.7);
    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((f) => osc('square', f, t, t + dur).connect(hp));
    hp.connect(metal).connect(g);
    route(g, { pan: 0.3, rev: 0.45 });
  }
  // Cloche frappée (un coup) : partiels inharmoniques qui s'éteignent à des vitesses différentes
  function bell(t, base = 1320, vol = 0.4, pan = 0.3) {
    [[1, 1, 1.6], [2, 0.5, 1.1], [2.76, 0.4, 0.8], [3.94, 0.2, 0.5], [5.4, 0.12, 0.35]].forEach(([m, a, d]) => {
      const g = gain(0);
      env(g.gain, t, { a: 0.002, peak: a * vol, d });
      osc('sine', base * m, t, t + d + 0.05).connect(g).connect(shared(pan, 0.4));
    });
  }
  // Sonnerie électrique du starter : le marteau frappe la cloche une vingtaine de fois par seconde
  function ringBell(t, dur, base = 1250, vol = 0.35) {
    const hammer = gain(0);
    hammer.gain.setValueAtTime(0, t);
    for (let x = 0; x < dur; x += 1 / 19) {
      hammer.gain.setValueAtTime(1, t + x);
      hammer.gain.setTargetAtTime(0.3, t + x, 0.015);
    }
    hammer.gain.setTargetAtTime(0, t + dur, 0.25);
    [[1, 1], [2, 0.5], [2.76, 0.45], [3.94, 0.25], [5.4, 0.15]].forEach(([m, a]) => osc('sine', base * m, t, t + dur + 1.5).connect(gain(a)).connect(hammer));
    route(hammer, { pan: 0.35, rev: 0.45, level: vol });
  }
  // Les stalles qui s'ouvrent : claquement métallique et loquets
  function gates(t, vol = 1) {
    const src = noise('white', t, 0.6);
    const g = gain(0);
    env(g.gain, t, { a: 0.001, peak: vol, d: 0.45 });
    [[420, 18, 1], [980, 22, 0.6], [1760, 25, 0.4], [2650, 30, 0.25]].forEach(([f, q, a]) => src.connect(filter('bandpass', f, q)).connect(gain(a * 3)).connect(g));
    route(g, { pan: -0.2, rev: 0.35 });
    for (let i = 0; i < 6; i++) {
      const at = t + R(0, 0.09);
      const k = gain(0);
      env(k.gain, at, { a: 0.001, peak: 0.25 * vol, d: 0.02 });
      noise('white', at, 0.04).connect(filter('bandpass', R(2500, 4500), 2)).connect(k).connect(shared(R(-0.8, 0.8), 0.2));
    }
    const th = osc('sine', 90, t, t + 0.3);
    th.frequency.exponentialRampToValueAtTime(45, t + 0.2);
    const tg = gain(0);
    env(tg.gain, t, { a: 0.002, peak: 0.6 * vol, d: 0.25 });
    th.connect(tg).connect(shared(0, 0.2));
  }
  // Roulement de caisse claire (en crescendo)
  function snareRoll(t, dur, v0, v1) {
    const amp = gain(0);
    amp.gain.setValueAtTime(Math.max(0.0001, v0), t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, v1), t + dur);
    amp.gain.setTargetAtTime(0.0001, t + dur, 0.05);
    const strokes = gain(0.55);
    const lfo = osc('sawtooth', 26, t, t + dur + 0.4);
    lfo.connect(gain(-0.45)).connect(strokes.gain);
    noise('white', t, dur + 0.4).connect(filter('bandpass', 3300, 0.6)).connect(filter('highpass', 900, 0.7)).connect(strokes);
    osc('triangle', 185, t, t + dur + 0.4).connect(gain(0.25)).connect(strokes);
    strokes.connect(amp);
    route(amp, { pan: -0.15, rev: 0.3 });
  }
  // Hennissement : voix nasale qui grimpe puis tremble en redescendant, puis l'ébrouement
  function whinny(t, vol = 1, pan = 0, len = 1.4) {
    const o = osc('sawtooth', 520, t, t + len + 0.1);
    [[0.12, 1250], [0.35, 1150], [0.7, 900], [1, 700], [1.3, 420]].forEach(([x, f]) => o.frequency.linearRampToValueAtTime(f, t + x * len / 1.4));
    const vib = osc('sine', 12, t, t + len + 0.1);
    const vg = gain(0);
    vg.gain.setValueAtTime(25, t);
    vg.gain.linearRampToValueAtTime(130, t + len * 0.75);
    vib.connect(vg).connect(o.frequency);
    const jit = gain(45);
    noise('white', t, len + 0.1).connect(filter('lowpass', 30, 0.5)).connect(jit).connect(o.frequency);
    const breath = noise('pink', t, len + 0.1);
    const voiceBus = gain(1);
    o.connect(voiceBus);
    breath.connect(gain(0.6)).connect(voiceBus);
    const amp = gain(0);
    env(amp.gain, t, { a: 0.06, peak: 0.75 * vol, hold: len * 0.55, d: len * 0.4 });
    const trem = gain(0.65);
    osc('sine', 16, t, t + len + 0.1).connect(gain(0.35)).connect(trem.gain);
    [[900, 4, 1], [1900, 6, 0.6], [3200, 8, 0.3]].forEach(([f, q, a]) => voiceBus.connect(filter('bandpass', f, q)).connect(gain(a)).connect(trem));
    trem.connect(amp);
    route(amp, { pan, rev: 0.3 });
    // L'ébrouement : souffle grave qui fait vibrer les naseaux
    [0, 0.32].forEach((d, i) => {
      const at = t + len + 0.08 + d;
      const g = gain(0);
      env(g.gain, at, { a: 0.02, peak: (i ? 0.35 : 0.5) * vol, d: i ? 0.18 : 0.3 });
      const flutter = gain(0.5);
      osc('square', 28, at, at + 0.4).connect(gain(0.45)).connect(flutter.gain);
      noise('pink', at, 0.4).connect(filter('lowpass', 800, 0.8)).connect(flutter).connect(g);
      route(g, { pan, rev: 0.2, level: 2.2 });
    });
  }
  // Barre de haie en bois qui tombe et rebondit
  function wood(t, f, vol) {
    const g = gain(0);
    env(g.gain, t, { a: 0.001, peak: vol, d: 0.14 });
    const src = noise('white', t, 0.2);
    src.connect(filter('bandpass', f, 14)).connect(gain(4)).connect(g);
    src.connect(filter('bandpass', f * 2.3, 10)).connect(gain(2)).connect(g);
    route(g, { pan: R(-0.3, 0.3), rev: 0.25 });
  }

  /* ---------- Les sons du Grand Prix ---------- */
  const once = (fn) => (volume = 1) => { if (setup()) fn(c.currentTime + 0.03, volume); };
  // Son continu : démarre, et rend une fonction d'arrêt en fondu
  const continuous = (build) => ({
    start(volume = 1) {
      if (!setup()) return () => {};
      const t = c.currentTime + 0.03;
      const master = gain(0);
      master.gain.setValueAtTime(0.0001, t);
      master.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), t + 0.6);
      master.connect(bus.dry);
      master.connect(gain(0.45)).connect(bus.verb);
      const stops = [];
      const ins = { t, master, stops, into: (fn) => within(master, fn) };
      ins.into(() => build(ins, volume));
      return (fade = 400) => {
        const now = c.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.02, fade / 1000));
        stops.forEach((s) => s(now + fade / 1000 + 0.05));
        setTimeout(() => master.disconnect(), fade + 200);
      };
    },
  });

  // Rumeur des tribunes : un brouhaha qui respire, et de temps en temps un cri ou un sifflet au loin
  function crowdBed(ins, level) {
    const { t, master, stops } = ins;
    const bed = gain(level);
    bed.connect(master);
    const sources = [];
    [[450, 1.3, 0.55], [1050, 1.6, 0.4], [2300, 2.2, 0.16]].forEach(([f, q, a]) => {
      const src = noise('pink', t);
      const g = gain(a);
      // Le brouhaha monte et descend au rythme des conversations
      const lfo = noise('white', t);
      lfo.connect(filter('lowpass', 4, 0.5)).connect(gain(a * 40)).connect(g.gain);
      src.connect(filter('bandpass', f, q)).connect(g).connect(bed);
      sources.push(src, lfo);
    });
    const rumble = noise('brown', t);
    rumble.connect(filter('lowpass', 220, 0.7)).connect(gain(0.25)).connect(bed);
    sources.push(rumble);
    let timer = 0;
    const shout = () => ins.into(() => {
      const now = c.currentTime;
      if (Math.random() < 0.8) voice(now + 0.05, { pitch: R(160, 340), dur: R(0.3, 0.7), vol: R(0.015, 0.035) * level * 3, pan: R(-1, 1), vowel: pick(['a', 'e', 'o', 'i']), glide: R(0.9, 1.25), rev: 0.7 });
      else {
        // Sifflet de supporter
        const o = osc('sine', R(1800, 2600), now + 0.05, now + 0.7);
        o.frequency.linearRampToValueAtTime(o.frequency.value * R(1.1, 1.3), now + 0.35);
        const g = gain(0);
        env(g.gain, now + 0.05, { a: 0.03, peak: 0.03 * level * 3, hold: 0.25, d: 0.25 });
        o.connect(g).connect(shared(R(-1, 1), 0.7));
      }
      timer = setTimeout(shout, R(600, 1800));
    });
    timer = setTimeout(shout, R(300, 900));
    stops.push((at) => { clearTimeout(timer); sources.forEach((s) => { try { s.stop(at); } catch { /* déjà arrêté */ } }); });
  }
  // Chevaux qui galopent au loin (pendant la question)
  function distantGallop(ins, level) {
    const { stops } = ins;
    const horses = (light ? [0] : [0, 1, 2]).map(() => ({ next: c.currentTime + R(0.1, 0.4), period: R(0.4, 0.46), pan: R(-0.7, 0.7) }));
    let timer = 0;
    const tick = () => ins.into(() => {
      const horizon = c.currentTime + 0.6;
      horses.forEach((h) => {
        while (h.next < horizon) {
          stride(h.next, { pan: h.pan, vol: 0.3 * level, far: 0.75, period: h.period });
          h.next += h.period * R(0.98, 1.02);
        }
      });
      timer = setTimeout(tick, 250);
    });
    tick();
    stops.push(() => clearTimeout(timer));
  }

  const SOUNDS = {
    // Accueil : deux cors de chasse en tierces, les timbales, et la foule qui applaudit
    'course-generique': once((t, v) => {
      const tune = [[587, 0, 0.22], [440, 0.25, 0.22], [587, 0.5, 0.22], [740, 0.75, 0.35], [880, 1.15, 0.22], [740, 1.4, 0.22], [880, 1.65, 0.22], [1175, 1.9, 1.1]];
      const second = [440, 370, 440, 587, 740, 587, 740, 880];
      tune.forEach(([f, d, l], i) => {
        brass(f, t + d, l, { vol: 0.32 * v, pan: -0.25, bright: 0.75, rev: 0.5 });
        brass(second[i], t + d, l, { vol: 0.22 * v, pan: 0.25, bright: 0.65, rev: 0.5 });
      });
      brass(294, t + 1.9, 1.1, { vol: 0.2 * v, bright: 0.6, rev: 0.5 });
      [0, 0.5, 1.15, 1.65].forEach((d) => timpani(73.4, t + d, 0.5 * v));
      timpaniRoll(73.4, t + 2.2, 0.9, 0.15 * v, 0.55 * v);
      timpani(73.4, t + 3.1, 0.9 * v);
      cymbal(t + 3.1, 0.5 * v);
      applause(t + 2.9, 2.5, 0.5 * v);
    }),
    // Pendant la question : les tribunes, et le galop au loin
    'course-question': continuous((ins, v) => {
      crowdBed(ins, 0.55);
      distantGallop(ins, 1);
    }),
    // Vote du thème : seulement la rumeur des tribunes
    'course-vote': continuous((ins) => crowdBed(ins, 0.65)),
    // Réponses verrouillées : la foule retient son souffle, roulement de caisse claire et timbale
    'course-suspense': continuous((ins) => {
      crowdBed(ins, 0.25);
      const { t, stops } = ins;
      let timer = 0;
      let k = 0;
      const tick = () => ins.into(() => {
        const at = c.currentTime + 0.05;
        snareRoll(at, 1.6, k ? 0.5 : 0.12, k ? 0.6 : 0.5);
        timpaniRoll(82.4, at, 1.6, 0.08 + Math.min(k, 3) * 0.04, 0.12 + Math.min(k, 3) * 0.04);
        k++;
        timer = setTimeout(tick, 1550);
      });
      timer = setTimeout(tick, Math.max(0, (t - c.currentTime) * 1000));
      stops.push(() => clearTimeout(timer));
    }),
    // Entre deux étapes : deux notes de clairon et la cloche
    'course-transition': once((t, v) => {
      brass(440, t, 0.16, { vol: 0.4 * v, bright: 1.2, rev: 0.5 });
      brass(587, t + 0.18, 0.42, { vol: 0.45 * v, bright: 1.2, rev: 0.5 });
      bell(t + 0.7, 1320, 0.3 * v);
    }),
    // Podium : grande fanfare à trois voix, timbales, cymbale, la foule en délire
    'course-fanfare': once((t, v) => {
      const tune = [[523, 0, 0.18], [523, 0.2, 0.18], [523, 0.4, 0.18], [659, 0.6, 0.5], [587, 1.15, 0.18], [659, 1.35, 0.18], [784, 1.55, 1.6]];
      const third = [392, 392, 392, 523, 494, 523, 659];
      const bass = [262, 262, 262, 262, 196, 262, 262];
      tune.forEach(([f, d, l], i) => {
        brass(f, t + d, l, { vol: 0.32 * v, pan: -0.2, bright: 1.1 });
        brass(third[i], t + d, l, { vol: 0.24 * v, pan: 0.2 });
        brass(bass[i] / 2, t + d, l, { vol: 0.22 * v, bright: 0.6 });
      });
      [0, 0.6, 1.15, 1.55].forEach((d, i) => timpani(i === 2 ? 98 : 65.4, t + d, 0.7 * v));
      timpaniRoll(65.4, t + 2.3, 0.9, 0.2 * v, 0.7 * v);
      timpani(65.4, t + 3.2, 1 * v);
      cymbal(t + 1.55, 0.6 * v);
      cymbal(t + 3.2, 0.8 * v, 3.2);
      cheer(t + 0.2, 3.5, 0.9 * v);
      applause(t + 1, 4.5, 0.8 * v);
    }),
    // Départ : appel de clairon, sonnerie du starter, ouverture des stalles, la foule et le galop qui s'élance
    depart: once((t, v) => {
      [[392, 0, 0.16], [523, 0.18, 0.16], [659, 0.36, 0.16], [784, 0.54, 0.34], [659, 0.92, 0.14], [784, 1.08, 0.6]]
        .forEach(([f, d, l]) => brass(f, t + d, l, { vol: 0.45 * v, bright: 1.25, rev: 0.55 }));
      ringBell(t + 1.9, 1.1, 1250, 0.28 * v);
      gates(t + 2.05, 0.9 * v);
      cheer(t + 2.1, 2.2, 0.8 * v);
      pack(t + 2.15, 2.6, light ? 2 : 4, { from: -0.2, to: 0.9, vol: 0.9 * v });
    }),
    // Correction : le peloton passe devant les tribunes
    galop: once((t, v) => {
      pack(t, 3, light ? 2 : 4, { vol: 1.0 * v });
      cheer(t + 0.6, 2.2, 0.35 * v);
    }),
    hennissement: once((t, v) => whinny(t, v, R(-0.5, 0.5), R(1.2, 1.5))),
    // Chute : la barre qui claque et rebondit, le choc, la terre qui vole, et le « ooh » des tribunes
    chute: once((t, v) => {
      [[0, 620, 0.9], [0.09, 880, 0.55], [0.21, 540, 0.45], [0.34, 760, 0.25]].forEach(([d, f, a]) => wood(t + d, f, a * v));
      const th = osc('sine', 95, t + 0.18, t + 0.7);
      th.frequency.exponentialRampToValueAtTime(38, t + 0.55);
      const tg = gain(0);
      env(tg.gain, t + 0.18, { a: 0.003, peak: 0.9 * v, d: 0.45 });
      th.connect(tg).connect(shared(0, 0.15));
      const dg = gain(0);
      env(dg.gain, t + 0.18, { a: 0.003, peak: 0.8 * v, d: 0.5 });
      noise('brown', t + 0.18, 0.6).connect(filter('lowpass', 380, 0.7)).connect(dg).connect(shared(0, 0.15));
      for (let i = 0; i < (light ? 10 : 25); i++) {
        const at = t + R(0.2, 0.9);
        const g = gain(0);
        env(g.gain, at, { a: 0.001, peak: R(0.08, 0.25) * v * (1.1 - (at - t)), d: R(0.01, 0.03) });
        noise('white', at, 0.05).connect(filter('bandpass', R(1500, 4000), 1)).connect(g).connect(shared(R(-0.6, 0.6), 0.15));
      }
      cheer(t + 0.25, 1.4, 0.45 * v, 'o');
    }),
    // La foule qui exulte
    foule: once((t, v) => {
      cheer(t, 2.4, v);
      applause(t + 0.3, 2.6, 0.8 * v);
    }),
  };
  Object.entries(SOUNDS).forEach(([name, def]) => Sound.define(name, def));
})();
