/* Sons du Grand Prix, joués sur le PC (grand écran) uniquement.
   Quatre fichiers de public/sons-course/, fabriqués pour le jeu (outils-sons/ refait les fichiers) :
     depart.mp3  la trompette de départ, à l'ouverture des stalles ;
     starter.mp3 le coup de pistolet du starter, au « C'est parti ! » ;
     galop.wav   le galop, une boucle sans couture de 7,2 s (en WAV : un MP3 laisse un petit blanc à chaque tour) ;
     saut.mp3    le saut d'une haie, joué par chaque cheval qui décolle à la correction ;
     chute.mp3, chute-riviere.mp3, chute-mur.mp3  la chute (haie, rivière, mur), avec le hennissement, au choc ;
     broute.mp3  l'arrêt et le broutage (6,5 s, avec un petit hennissement content), quand le premier cheval ralentit ;
     option Noël : depart-noel.mp3 (la trompette sur l'air de « Jingle Bells ») et grelots.wav (grelots de traîneau,
     une boucle de 7,2 s jouée en même temps que le galop).
   Tout passe par WebAudio : seul moyen d'enchaîner les tours du galop sans blanc. Le volume général,
   la coupure du son et la pause du jeu (Sound.setVolume, setMuted, hold) s'appliquent aussi à ces sons. */
const RaceSound = (() => {
  if (typeof Sound === 'undefined') return null;
  const FILES = {
    depart: 'depart.mp3', starter: 'starter.mp3', galop: 'galop.wav', saut: 'saut.mp3',
    chute: 'chute.mp3', plouf: 'chute-riviere.mp3', mur: 'chute-mur.mp3', broute: 'broute.mp3',
    departNoel: 'depart-noel.mp3', grelots: 'grelots.wav',
  };
  const LEVEL = { depart: 0.9, starter: 0.75, galop: 0.55, saut: 0.8, chute: 0.9, plouf: 0.9, mur: 0.9, broute: 0.8, departNoel: 0.9, grelots: 0.6 }; // équilibre entre les sons
  const noel = () => typeof NOEL !== 'undefined' && NOEL;
  const buffers = {};
  let ctx = null;
  let out = null;
  let loading = null;
  let muted = false;
  let held = false;
  let wantGallop = false; // le galop doit tourner (il reprend après une pause)
  let gallop = null; // { src, gain }

  function setup() {
    const c = Sound.context();
    if (!c) return null;
    if (!out || ctx !== c) {
      ctx = c;
      out = c.createGain();
      out.gain.value = Sound.level();
      out.connect(c.destination);
    }
    return c;
  }
  Sound.onVolume((v) => { if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05); });

  // Charge les sons une fois (au premier clic de l'animateur)
  function load() {
    if (loading) return loading;
    const c = setup();
    if (!c) return Promise.resolve();
    loading = Promise.all(Object.entries(FILES).map(async ([name, file]) => {
      try {
        const data = await (await fetch(`/sons-course/${file}`)).arrayBuffer();
        buffers[name] = await c.decodeAudioData(data);
      } catch { /* son absent : on s'en passe */ }
    }));
    return loading;
  }

  // Un son ponctuel ; « then » est appelé quand il se termine (ou tout de suite s'il ne peut pas jouer)
  function play(name, { volume = 1, rate = 1, then } = {}) {
    const c = setup();
    if (!c || muted || held || !buffers[name]) {
      if (then) then();
      return;
    }
    const src = c.createBufferSource();
    src.buffer = buffers[name];
    src.playbackRate.value = rate;
    const gain = c.createGain();
    gain.gain.value = LEVEL[name] * volume;
    src.connect(gain).connect(out);
    if (then) src.onended = then;
    src.start();
  }

  function startGallop(fadeIn) {
    const c = setup();
    if (!c || gallop || muted || held || !buffers.galop) return;
    const src = c.createBufferSource();
    src.buffer = buffers.galop;
    src.loop = true;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(LEVEL.galop, c.currentTime + fadeIn);
    src.connect(gain).connect(out);
    const at = Math.random() * buffers.galop.duration; // pas toujours le même début
    src.start(0, at);
    gallop = { src, gain };
    // Option Noël : des grelots de traîneau, au même rythme que le galop
    if (noel() && buffers.grelots) {
      const bells = c.createBufferSource();
      bells.buffer = buffers.grelots;
      bells.loop = true;
      const level = c.createGain();
      level.gain.value = LEVEL.grelots / LEVEL.galop;
      bells.connect(level).connect(gain);
      bells.start(0, at % buffers.grelots.duration);
      gallop.bells = bells;
    }
  }
  function stopGallop(fade) {
    if (!gallop) return;
    const { src, gain, bells } = gallop;
    gallop = null;
    if (bells) bells.stop(ctx.currentTime + fade + 0.05);
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + fade);
    src.stop(now + fade + 0.05);
  }

  return {
    load,
    play,
    // Le galop en boucle : il démarre en fondu, s'arrête en fondu
    gallopOn(fadeIn = 0.4) {
      wantGallop = true;
      if (buffers.galop) startGallop(fadeIn);
      else load().then(() => { if (wantGallop) startGallop(fadeIn); });
    },
    gallopOff(fade = 0.6) {
      wantGallop = false;
      stopGallop(fade);
    },
    setMuted(on) {
      muted = on;
      if (on) stopGallop(0.2);
      else if (wantGallop) startGallop(0.4);
    },
    hold(on) {
      if (on === held) return;
      held = on;
      if (on) stopGallop(0.2);
      else if (wantGallop) startGallop(0.4);
    },
  };
})();

// La coupure du son et la pause du jeu valent aussi pour les sons de course
if (RaceSound) {
  const setMuted = Sound.setMuted;
  Sound.setMuted = function (on) { setMuted.call(this, on); RaceSound.setMuted(on); };
  const hold = Sound.hold;
  Sound.hold = function (on) { hold.call(this, on); RaceSound.hold(on); };
}
