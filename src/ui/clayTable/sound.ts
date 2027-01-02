import { audio, fetchSound, isClosedAudioError } from './audio';
import FX from './assets/audio/fx.flac';
import NOTES from './assets/audio/notes.mp3';
import MAP from './assets/audio/bank.json';
import { band, note, TUNES, type Bank } from './music';
export type SoundMode = 'tat' | 'ban' | 'phong';
type Chips = Readonly<Record<number, number>> | undefined;
type Pile = { chips: Chips; pan: number };
const R = Math.random,
  count = (c: Chips) => (c ? Object.values(c).reduce((a, b) => a + (b || 0), 0) : 0),
  SIZE: Record<number, number> = { 5: 1.05, 10: 1, 50: 0.95, 100: 0.9 };
let mode: SoundMode = 'tat',
  room = 'lounge';
export const on = () => mode !== 'tat';

/** one mixing desk: table sounds, room music and room air share the same small wooden room */
class Desk {
  fx: GainNode;
  music: GainNode;
  air: GainNode;
  duck: GainNode;
  wet: GainNode;
  master: GainNode;
  fxBank: Bank | null = null;
  notes: Bank | null = null;
  ready: Promise<void>;
  private seen: Record<string, number> = {};
  constructor(
    readonly c: AudioContext,
    out: AudioNode,
  ) {
    const g = (v: number) => {
      const n = c.createGain();
      n.gain.value = v;
      return n;
    };
    this.master = g(0.9);
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -14;
    glue.knee.value = 12;
    glue.ratio.value = 3;
    glue.attack.value = 0.004;
    glue.release.value = 0.16;
    this.master.connect(glue);
    glue.connect(out);
    this.wet = g(1);
    const rev = c.createConvolver(),
      n = Math.floor(c.sampleRate * 1.25),
      ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / c.sampleRate,
          k = 0.55 * Math.exp(-t * 5);
        y += (R() * 2 - 1 - y) * (0.18 + k);
        d[i] = y * Math.exp(-t * 5.2) * Math.min(1, t / 0.006) * 0.5;
      }
      for (const [t, a] of [
        [0.0113, 0.5],
        [0.0179, 0.38],
        [0.0267, 0.3],
      ])
        d[Math.floor((t! + ch * 0.0013) * c.sampleRate)]! += a! * 0.4;
    }
    rev.normalize = true;
    rev.buffer = ir;
    const back = g(0.9);
    this.wet.connect(rev);
    rev.connect(back);
    back.connect(this.master);
    this.fx = g(0.9);
    this.fx.connect(this.master);
    const s = g(0.16);
    this.fx.connect(s);
    s.connect(this.wet);
    this.duck = g(1);
    this.duck.connect(this.master);
    this.music = g(0);
    this.music.connect(this.duck);
    this.air = g(0);
    this.air.connect(this.duck);
    this.ready = Promise.all([fetchSound(c, FX), fetchSound(c, NOTES)]).then(
      ([f, m]) => {
        if (c.state === 'closed') return;
        this.fxBank = { buf: f, at: MAP.fx as unknown as Bank['at'], pitch: {} };
        // find the marker click: decoders trim an mp3's lead-in differently
        const d = m.getChannelData(0);
        let hi = 0;
        for (let i = 0; i < m.sampleRate * 0.14; i++)
          if (Math.abs(d[i]!) > Math.abs(d[hi]!)) hi = i;
        const off = hi / m.sampleRate - MAP.click,
          at: Bank['at'] = {};
        for (const [k, l] of Object.entries(MAP.notes))
          at[k] = l.map(([a, len]) => [a! + off, len!]);
        this.notes = { buf: m, at, pitch: MAP.pitch as Bank['pitch'] };
      },
      (e: unknown) => {
        if (isClosedAudioError(e)) return;
        throw e;
      },
    );
  }
  hit(name: string, vol: number, pan = 0, delay = 0, rate = 1) {
    const b = this.fxBank;
    if (!b) return;
    const l = b.at[name]!;
    let i = Math.floor(R() * l.length);
    if (l.length > 1 && i === this.seen[name]) i = (i + 1) % l.length;
    this.seen[name] = i;
    const [off, len] = l[i]!,
      c = this.c,
      s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner(),
      at = c.currentTime + 0.004 + delay;
    s.buffer = b.buf;
    s.playbackRate.value = rate * (0.97 + R() * 0.06);
    g.gain.value = vol * (0.88 + R() * 0.24);
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    s.connect(g).connect(p).connect(this.fx);
    s.start(at, off, len);
    s.onended = () => p.disconnect();
  }
  dip(to: number, back = 0.5) {
    const g = this.duck.gain,
      t = this.c.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, 0.03);
    g.setTargetAtTime(1, t + 0.18, back);
  }
  chime(ns: number[], gap: number, vel: number, ins = 'vb') {
    if (this.notes)
      ns.forEach((m, i) =>
        note(
          this.c,
          this.fx,
          this.wet,
          this.notes!,
          ins,
          m,
          this.c.currentTime + 0.01 + i * gap,
          1.8,
          vel,
          0.5,
        ),
      );
  }
}
let desk: Desk | null = null;
const D = () => (mode === 'tat' || desk?.c.state === 'closed' ? null : desk),
  key = () => TUNES[room] ?? TUNES.mua!;
/** every sound the table can make; the names match the game's own TableSounds */
export const table = {
  chips(n: number, pan: number, delay = 0) {
    const d = D();
    if (!d || n < 1) return;
    if (n === 1) d.hit('chip', 0.62, pan, delay);
    else if (n < 5)
      for (let i = 0; i < n; i++)
        d.hit(i ? 'onto' : 'chip', 0.55, pan, delay + i * (0.052 + R() * 0.018));
    else if (n < 16) d.hit('pile', 0.78, pan, delay);
    else {
      d.hit('big', 0.85, pan, delay);
      d.dip(0.7);
    }
  },
  playChip(v = 10, pan = 0.1) {
    D()?.hit('onto', 0.6, pan, 0.17, SIZE[v] ?? 1);
    D()?.hit('tick', 0.22, pan);
  },
  playUndo() {
    D()?.hit('slide', 0.22, 0.1, 0, 1.25);
    D()?.hit('onto', 0.38, -0.25, 0.09, 1.06);
  },
  playChips(c: Chips, o: { pan?: number } = {}) {
    table.chips(count(c), o.pan ?? 0);
  },
  playChipSlide(pan = 0) {
    D()?.hit('slide', 0.5, pan);
  },
  playChipStack(n = 5, pan = 0) {
    D()?.hit(n > 3 ? 'riffle' : 'pile', 0.55, pan);
  },
  /** an all-in is two moments: the shove when the chips leave, the crash when they stop. The crash is as big as the pile, and always a step above a plain bet of the same size */
  playAllInPush(pan = 0) {
    D()?.hit('slide', 0.7, pan);
  },
  playAllIn(c: Chips, pan = 0) {
    const d = D(),
      n = count(c);
    if (!d || n < 1) return;
    d.dip(n < 5 ? 0.7 : 0.45, 0.9);
    if (n < 5)
      for (let i = 0; i < n; i++) d.hit(i ? 'onto' : 'chip', 0.85, pan, i * (0.052 + R() * 0.018));
    else if (n < 10) d.hit('pile', 1, pan * 0.7, 0, 0.96);
    else {
      d.hit('big', 1, pan * 0.7, 0, 0.96);
      if (n > 14) d.hit('pile', 0.55, pan * 0.4, 0.3);
    }
  },
  playPotPush(l: readonly Pile[]) {
    const d = D();
    if (!d) return;
    d.dip(0.6, 0.7);
    l.forEach((p, i) => {
      d.hit('slide', 0.6, p.pan * 0.5, i * 0.09);
      d.hit(count(p.chips) > 12 ? 'big' : 'pile', 0.8, p.pan, 0.14 + i * 0.09);
    });
    d.hit('riffle', 0.4, l[0]?.pan ?? 0, 0.95);
  },
  playCardDeal(n = 1, pan = 0) {
    for (let i = 0; i < n; i++) D()?.hit('deal', 0.62, pan, i * 0.08);
  },
  playCardFlip(pan = 0) {
    D()?.hit('flip', 0.66, pan);
  },
  playPeek() {
    D()?.hit('lift', 0.62, 0.05, 0.13);
  },
  playPutBack() {
    D()?.hit('down', 0.55, 0, 0.15);
  },
  playMuck(pan = 0) {
    D()?.hit('muck', 0.62, pan);
  },
  playShuffle() {
    D()?.hit('shuffle', 0.75, 0.2);
  },
  /** PROTOTYPE: a peanut on wood or on a head */
  playNut(pan = 0, vol = 0.5, rate = 1.6) {
    D()?.hit('tick', vol, pan, 0, rate);
    D()?.hit('knock', vol * 0.5, pan, 0, rate);
  },
  /** PROTOTYPE: steam let out, with a kettle's whistle if asked */
  playHiss(pan = 0, ms = 300, vol = 0.3, whistle = false) {
    const d = D();
    if (!d) return;
    const c = d.c,
      t = c.currentTime,
      s = ms / 1000,
      buf = c.createBuffer(1, Math.ceil(c.sampleRate * s), c.sampleRate),
      x = buf.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = R() * 2 - 1;
    const src = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      p = c.createStereoPanner();
    src.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = 5200;
    f.Q.value = 0.8;
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + Math.min(0.06, s * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    src.connect(f).connect(g).connect(p).connect(d.fx);
    src.start(t);
    src.onended = () => p.disconnect();
    if (!whistle) return;
    const o = c.createOscillator(),
      w = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1150, t);
    o.frequency.exponentialRampToValueAtTime(1980, t + s * 0.45);
    o.frequency.exponentialRampToValueAtTime(1300, t + s);
    w.gain.setValueAtTime(0.0001, t);
    w.gain.exponentialRampToValueAtTime(vol * 0.16, t + s * 0.3);
    w.gain.exponentialRampToValueAtTime(0.0001, t + s);
    o.connect(w).connect(p);
    o.start(t);
    o.stop(t + s);
  },
  playCheck(pan = 0) {
    D()?.hit('knock', 0.8, pan);
  },
  playShowdown() {
    D()?.hit('spread', 0.7);
  },
  playHeroTurn() {
    const k = key().key;
    D()?.chime([k + 7, k + 12], 0.13, 0.3);
  },
  playPayoutFanfare() {
    const d = D();
    if (!d) return;
    const { key: k, minor } = key();
    d.dip(0.5, 1.2);
    d.chime([k, k + (minor ? 3 : 4), k + 7, k + (minor ? 10 : 11), k + 14], 0.085, 0.42);
    d.chime([k - 12, k - 5], 0.02, 0.4, 'ep');
  },
  playTick(v = 0.3) {
    D()?.hit('tick', v);
  },
};
/** quiet air under the music: only shaped noise, no beeps */
function air(d: Desk, id: string): () => void {
  const c = d.c,
    end: AudioScheduledSourceNode[] = [],
    nb = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const x = nb.getChannelData(ch);
    let a = 0,
      b = 0;
    for (let i = 0; i < x.length; i++) {
      const w = R() * 2 - 1;
      a = 0.99 * a + w * 0.06;
      b = 0.94 * b + w * 0.06;
      x[i] = a + b + w * 0.04;
    }
    const n = 4000;
    for (let i = 0; i < n; i++) x[i] = x[i]! * (i / n) + x[x.length - n + i]! * (1 - i / n);
  }
  const bed = (type: BiquadFilterType, f: number, q: number, g: number, wob = 0, rate = 0.1) => {
    const s = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      a = c.createGain();
    s.buffer = nb;
    s.loop = true;
    s.loopEnd = 6 - 4000 / c.sampleRate;
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    a.gain.value = g;
    s.connect(fl).connect(a).connect(d.air);
    s.start(0, R() * 4);
    end.push(s);
    if (wob) {
      const l = c.createOscillator(),
        k = c.createGain();
      l.frequency.value = rate;
      k.gain.value = wob;
      l.connect(k).connect(a.gain);
      l.start();
      end.push(l);
    }
  };
  const talk = (g: number) => {
    bed('bandpass', 330, 1.4, g, g * 0.5, 0.19);
    bed('bandpass', 560, 2, g * 0.6, g * 0.35, 0.31);
  };
  if (id === 'train') {
    bed('lowpass', 110, 0.7, 0.32, 0.08, 0.5);
    bed('bandpass', 380, 0.7, 0.1, 0.03, 0.2);
  } else if (id === 'rooftop') {
    bed('bandpass', 240, 0.5, 0.28, 0.14, 0.07);
    bed('lowpass', 120, 0.7, 0.2, 0.06, 0.11);
  } else if (id === 'living') bed('highpass', 3000, 0.5, 0.1);
  else if (id === 'viahe') {
    talk(0.16);
    bed('lowpass', 160, 0.7, 0.14, 0.06, 0.09);
  } else if (id === 'mua') {
    bed('highpass', 1500, 0.4, 0.26, 0.05, 0.09);
    bed('bandpass', 600, 0.5, 0.11, 0.03, 0.13);
  } else talk(id === 'lounge' ? 0.12 : 0.18);
  return () => {
    for (const s of end)
      try {
        s.stop();
      } catch {
        /* already ended */
      }
  };
}
/** starts a room's band on a desk */
function play(d: Desk, id: string): (now?: boolean) => void {
  const c = d.c,
    t0 = c.currentTime,
    out = c.createGain();
  out.gain.value = TUNES[id]?.level ?? 1;
  out.connect(d.music);
  const send = c.createGain();
  send.gain.value = 0.42;
  send.connect(d.wet);
  const wetIn = c.createGain();
  wetIn.connect(send);
  const stopAir = air(d, id),
    bar = band(c, out, wetIn, d.notes!, id);
  let next = t0 + 0.35;
  for (const [g, v, s] of [
    [d.music, 0.44, 1.6],
    [d.air, 0.3, 2],
  ] as const) {
    g.gain.cancelScheduledValues(t0);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v, t0 + s);
  }
  const iv = setInterval(() => {
    if (c.state !== 'running') return;
    if (next < c.currentTime) next = c.currentTime + 0.05;
    while (next < c.currentTime + 1.2) next += bar(next);
  }, 200);
  return (now = false) => {
    clearInterval(iv);
    if (now || c.state === 'closed') {
      stopAir();
      out.disconnect();
      send.disconnect();
      return;
    }
    const t = c.currentTime;
    for (const g of [out, send]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.22);
    }
    setTimeout(() => {
      stopAir();
      out.disconnect();
      send.disconnect();
    }, 1600);
  };
}
let playing: { id: string; stop: (now?: boolean) => void } | null = null;
function sync() {
  const want = mode === 'phong';
  if (playing && (!want || playing.id !== room)) {
    playing.stop();
    playing = null;
    if (!want && desk && desk.c.state !== 'closed')
      desk.air.gain.setTargetAtTime(0, desk.c.currentTime, 0.25);
  }
  if (want && !playing && desk && desk.c.state !== 'closed') {
    const me = { id: room, stop: () => {} };
    playing = me;
    const d = desk;
    void d.ready.then(
      () => {
        if (playing === me && d.notes && d.c.state !== 'closed') me.stop = play(d, me.id);
      },
      () => {}, // no sound files: the table plays on in silence
    );
  }
}
export function setSound(m: SoundMode) {
  mode = m;
  if (m !== 'tat' && (!desk || desk.c.state === 'closed')) {
    const { c, out } = audio();
    desk = new Desk(c, out);
  }
  // off means off at once, not after the music has faded
  if (desk && desk.c.state !== 'closed')
    desk.master.gain.setTargetAtTime(m === 'tat' ? 0 : 0.9, desk.c.currentTime, 0.04);
  sync();
}
export function setAmbRoom(r: string) {
  room = r;
  sync();
}
/** Before the shared context closes. */
export function stopSound() {
  mode = 'tat';
  playing?.stop(true);
  playing = null;
  desk = null;
}
