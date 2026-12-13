/* Sons du Grand Prix (course de chevaux), fabriqués par le navigateur.
   Tout passe par une petite « console de mixage » : réverbération d'hippodrome en plein air,
   placement gauche-droite et compresseur, pour un son plus ample et plus réaliste.
   Un fichier public/sounds/course-….mp3 (ou depart.mp3, galop.mp3…) remplace toujours le son fabriqué. */
(() => {
  if (typeof Sound === 'undefined' || !Sound.define) return;
  const R = (a, b) => a + Math.random() * (b - a);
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
    for (let t = t0 + R(0, 0.15); t < t0 + dur; t += period * R(0.98, 1.02)) {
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

  // Voix humaine (le « ouf » du jockey) : une voix rauque passée dans les « formants » d'une voyelle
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

  // Le galop des chevaux, en continu : quelques chevaux tout près, chacun à son rythme
  function gallopBed(ins, level) {
    const { stops } = ins;
    const horses = (light ? [0, 1] : [0, 1, 2, 3]).map((i) => ({ next: c.currentTime + R(0.05, 0.4), period: R(0.39, 0.45), pan: (i % 2 ? 1 : -1) * R(0.15, 0.7), far: R(0.1, 0.45) }));
    let timer = 0;
    const tick = () => ins.into(() => {
      const horizon = c.currentTime + 0.6;
      horses.forEach((h) => {
        while (h.next < horizon) {
          stride(h.next, { pan: h.pan, vol: 0.55 * level, far: h.far, period: h.period });
          h.next += h.period * R(0.98, 1.02);
        }
      });
      timer = setTimeout(tick, 250);
    });
    tick();
    stops.push(() => clearTimeout(timer));
  }
  // Un choc sourd (cheval ou jockey qui tombe), avec la terre qui vole
  function thud(t, vol, low = 95) {
    const th = osc('sine', low, t, t + 0.6);
    th.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    const tg = gain(0);
    env(tg.gain, t, { a: 0.003, peak: 0.9 * vol, d: 0.4 });
    th.connect(tg).connect(shared(0, 0.15));
    const dg = gain(0);
    env(dg.gain, t, { a: 0.003, peak: 0.8 * vol, d: 0.45 });
    noise('brown', t, 0.55).connect(filter('lowpass', 380, 0.7)).connect(dg).connect(shared(0, 0.15));
  }
  function clods(t, n, vol) {
    for (let i = 0; i < n; i++) {
      const at = t + R(0.02, 0.7);
      const g = gain(0);
      env(g.gain, at, { a: 0.001, peak: R(0.08, 0.22) * vol * (1 - (at - t)), d: R(0.01, 0.03) });
      noise('white', at, 0.05).connect(filter('bandpass', R(1500, 4000), 1)).connect(g).connect(shared(R(-0.6, 0.6), 0.15));
    }
  }
  // Le « ouf » du jockey qui tombe : une voix grave et brève
  const oof = (t, vol) => voice(t, { pitch: R(120, 150), dur: 0.22, vol: 0.12 * vol, vowel: 'u', glide: 0.75, rev: 0.15 });
  // L'ébrouement : souffle grave qui fait vibrer les naseaux
  function snort(t, vol, pan = 0) {
    const g = gain(0);
    env(g.gain, t, { a: 0.02, peak: 0.5 * vol, d: 0.35 });
    const flutter = gain(0.5);
    osc('square', 26, t, t + 0.45).connect(gain(0.45)).connect(flutter.gain);
    noise('pink', t, 0.45).connect(filter('lowpass', 750, 0.8)).connect(flutter).connect(g);
    route(g, { pan, rev: 0.15, level: 2.2 });
  }

  const SOUNDS = {
    // Départ : la cloche du starter, rien d'autre
    depart: once((t, v) => ringBell(t, 1.5, 1250, 0.32 * v)),
    // Pendant la question, et pendant le choix du thème : le galop des chevaux
    'course-question': continuous((ins) => gallopBed(ins, 1)),
    'course-vote': continuous((ins) => gallopBed(ins, 0.7)),
    // Correction : le peloton qui galope
    galop: once((t, v) => pack(t, 3, light ? 2 : 4, { vol: 1.0 * v })),
    // Un saut de haie : l'appel des deux postérieurs, le souffle au-dessus de la barre, la réception lourde
    saut: once((t, v) => {
      const pan = R(-0.3, 0.3);
      hoof(t, { pan, vol: 1.1 * v });
      hoof(t + 0.06, { pan, vol: 1.2 * v });
      const g = gain(0);
      env(g.gain, t + 0.1, { a: 0.12, peak: 0.22 * v, d: 0.3 });
      noise('pink', t + 0.1, 0.5).connect(filter('bandpass', 900, 0.9)).connect(g).connect(shared(pan, 0.2));
      [0.48, 0.55, 0.62].forEach((d, i) => hoof(t + d, { pan, vol: (1.3 - i * 0.2) * v }));
      clods(t + 0.5, light ? 4 : 8, 0.6 * v);
    }),
    // Chute : la barre qui claque, le cheval qui s'effondre en hennissant, le jockey qui tombe
    chute: once((t, v) => {
      [[0, 620, 0.9], [0.09, 880, 0.55], [0.21, 540, 0.45], [0.34, 760, 0.25]].forEach(([d, f, a]) => wood(t + d, f, a * v));
      thud(t + 0.18, v);
      clods(t + 0.2, light ? 10 : 22, v);
      whinny(t + 0.35, 0.8 * v, R(-0.4, 0.4), 1.1);
      thud(t + 0.75, 0.55 * v, 140);
      oof(t + 0.74, v);
    }),
    // Chute dans la rivière : la gerbe d'eau, les gouttes qui retombent, le hennissement et le jockey trempé
    plouf: once((t, v) => {
      const g = gain(0);
      env(g.gain, t, { a: 0.005, peak: 0.9 * v, d: 0.7 });
      const bp = filter('bandpass', 1800, 0.8);
      bp.frequency.exponentialRampToValueAtTime(380, t + 0.6);
      noise('white', t, 0.8).connect(bp).connect(g).connect(shared(0, 0.3));
      thud(t + 0.02, 0.6 * v, 70);
      for (let i = 0; i < (light ? 8 : 18); i++) {
        const at = t + R(0.25, 1.3);
        const d = gain(0);
        env(d.gain, at, { a: 0.001, peak: R(0.05, 0.14) * v, d: R(0.03, 0.08) });
        const o = osc('sine', R(900, 2200), at, at + 0.1);
        o.frequency.exponentialRampToValueAtTime(o.frequency.value * 1.6, at + 0.06);
        o.connect(d).connect(shared(R(-0.6, 0.6), 0.3));
      }
      whinny(t + 0.4, 0.8 * v, R(-0.4, 0.4), 1.1);
      oof(t + 0.8, v);
    }),
    // Le cheval qui s'arrête pour brouter : il ralentit, s'ébroue, puis mâche l'herbe
    broute: once((t, v) => {
      const pan = R(-0.3, 0.3);
      [0, 0.32, 0.7, 1.15].forEach((d, i) => hoof(t + d, { pan, vol: (0.9 - i * 0.15) * v }));
      snort(t + 1.35, v, pan);
      for (let i = 0; i < 6; i++) {
        const at = t + 1.95 + i * R(0.3, 0.38);
        const g = gain(0);
        env(g.gain, at, { a: 0.004, peak: 0.28 * v, d: 0.09 });
        noise('white', at, 0.12).connect(filter('bandpass', R(2200, 3600), 1.4)).connect(g).connect(shared(pan, 0.1));
        const g2 = gain(0);
        env(g2.gain, at, { a: 0.004, peak: 0.25 * v, d: 0.08 });
        noise('brown', at, 0.1).connect(filter('lowpass', 300, 0.7)).connect(g2).connect(shared(pan, 0.1));
      }
    }),
  };
  Object.entries(SOUNDS).forEach(([name, def]) => Sound.define(name, def));
})();
