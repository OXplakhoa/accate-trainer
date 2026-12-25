/** A tiny band that plays forever from single recorded-in-Python notes: same tune, never the same take. */
export interface Bank {
  buf: AudioBuffer;
  at: Record<string, [number, number][]>;
  pitch: Record<string, number[]>;
}
interface Tune {
  bpm: number;
  beats: number;
  swing: number;
  key: number;
  minor?: boolean;
  ch: string;
  mel: string;
  lead: string;
  lead2: string;
  comp: string;
  style: 'ballad' | 'swing' | 'waltz' | 'bossa' | 'arp' | 'lofi' | 'chill' | 'pho';
  level: number;
}
const Q: Record<string, number[]> = {
  maj9: [4, 7, 11, 14],
  m9: [3, 7, 10, 14],
  m7: [3, 7, 10, 12],
  '13': [4, 10, 14, 21],
  '7b9': [4, 10, 13, 19],
  m7b5: [3, 6, 10, 12],
  '6': [4, 7, 9, 14],
  sus: [5, 7, 10, 14],
};
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pc = (s: string) => PC[s[0]!]! + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
const midi = (s: string) => pc(s) + 12 * (Number(s.slice(-1)) + 1);
export const TUNES: Record<string, Tune> = {
  lounge: {
    bpm: 66,
    beats: 4,
    swing: 0.62,
    key: 65,
    ch: 'Fmaj9 Dm9 Gm9 C13 Am7 D7b9 Gm9 C13',
    lead: 'vb',
    lead2: 'pn',
    comp: 'ep',
    style: 'ballad',
    level: 0.96,
    mel: '0 A4 1.5,1.5 C5 .5,2 E5 2|0 F5 1.5,1.5 E5 .5,2 C5 2|0 D5 1,1 Bb4 1,2 A4 2|1 G4 .5,1.5 A4 .5,2 D5 2|0 C5 1.5,1.5 E5 .5,2 G5 2|0 F#5 1,1 Eb5 1,2 C5 2|0 Bb4 1,1 D5 1,2 F5 2|0 E5 1,1 D5 1,2 A4 2',
  },
  cellar: {
    bpm: 106,
    beats: 4,
    swing: 0.66,
    key: 62,
    minor: true,
    ch: 'Dm9 Dm9 Gm9 Dm9 Em7b5 A7b9 Dm9 A7b9',
    lead: 'pn',
    lead2: 'vb',
    comp: 'pn',
    style: 'swing',
    level: 1.12,
    mel: '0 A4 .5,.5 C5 .5,1 D5 1.5|1 C5 .5,1.5 A4 .5,2 F4 1.5|0 Bb4 .5,.5 D5 .5,1 F5 1,2.5 D5 .5,3 Bb4 1|0 A4 2|0 G4 .5,.5 Bb4 .5,1 D5 1,2 E5 1.5|0 C#5 .5,.5 Bb4 .5,1 G4 1,2 E4 1.5|0 F4 .5,.5 A4 .5,1 D5 2|',
  },
  train: {
    bpm: 98,
    beats: 3,
    swing: 0.5,
    key: 69,
    minor: true,
    ch: 'Am9 Am9 Dm9 Dm9 E7b9 E7b9 Am9 Am9 Fmaj9 Cmaj9 Dm9 Am9 Bm7b5 E7b9 Am9 E7b9',
    lead: 'vb',
    lead2: 'pn',
    comp: 'gt',
    style: 'waltz',
    level: 1,
    mel: '0 E5 2,2 C5 1|0 B4 1,1 C5 1,2 E5 1|0 F5 2,2 D5 1|0 A4 3|0 G#4 1,1 B4 1,2 D5 1|0 F5 1,1 E5 1,2 D5 1|0 C5 3||0 A5 2,2 G5 1|0 E5 2,2 D5 1|0 F5 1,1 E5 1,2 D5 1|0 C5 3|0 D5 1,1 F5 1,2 A5 1|0 G#5 2,2 E5 1|0 A5 3|',
  },
  cafe: {
    bpm: 118,
    beats: 4,
    swing: 0.5,
    key: 67,
    ch: 'Gmaj9 Em9 Am9 D13 Bm7 E7b9 Am9 D13',
    lead: 'ep',
    lead2: 'vb',
    comp: 'gt',
    style: 'bossa',
    level: 0.98,
    mel: '.5 B4 .5,1 D5 1,2.5 F#5 1.5|0 E5 1,1.5 D5 .5,2 B4 2|.5 C5 .5,1 E5 1,2.5 G5 1.5|0 F#5 1,1.5 E5 .5,2 B4 2|.5 D5 .5,1 F#5 1,2.5 A5 1.5|0 G#5 1,1.5 F5 .5,2 D5 2|0 C5 1,1.5 E5 .5,2 B4 2|0 A4 1,1.5 F#4 .5,2 E4 2',
  },
  mua: {
    bpm: 58,
    beats: 4,
    swing: 0.5,
    key: 63,
    ch: 'Ebmaj9 Cm9 Abmaj9 Bbsus Gm7 Cm9 Abmaj9 Bbsus',
    lead: 'pn',
    lead2: 'pn',
    comp: 'pn',
    style: 'arp',
    level: 1.35,
    mel: '0 Bb4 2,2 G5 1,3 F5 1|0 Eb5 3|0 C5 2,2 Eb5 1,3 G5 1|0 F5 4|0 D5 2,2 F5 1,3 Bb5 1|0 G5 3,3 F5 1|0 Eb5 2,2 C5 2|0 Bb4 3',
  },
  living: {
    bpm: 76,
    beats: 4,
    swing: 0.58,
    key: 60,
    ch: 'Fmaj9 Em7 Dm9 Cmaj9 Fmaj9 Em7 Am9 G13',
    lead: 'pn',
    lead2: 'gt',
    comp: 'ep',
    style: 'lofi',
    level: 1.05,
    mel: '0 E5 .5,.5 G5 1,2 E5 .5,2.5 C5 1.5|0 D5 1,1 B4 2|0 C5 .5,.5 D5 .5,1 F5 1,2.5 E5 1.5|0 D5 1,1 G4 2|0 A4 .5,.5 C5 .5,1 E5 2|0 G5 1,1 E5 1,2 B4 2|0 C5 1,1 E5 1,2 A5 2|0 G5 1,1 E5 1,2 D5 2',
  },
  rooftop: {
    bpm: 82,
    beats: 4,
    swing: 0.5,
    key: 69,
    ch: 'Dmaj9 C#m7 F#m9 Esus Dmaj9 C#m7 Bm9 E13',
    lead: 'vb',
    lead2: 'gt',
    comp: 'ep',
    style: 'chill',
    level: 0.94,
    mel: '0 F#5 1.5,1.5 E5 .5,2 C#5 2|0 B4 1,1 E5 3|0 A4 1.5,1.5 C#5 .5,2 E5 2|0 D5 1,1 B4 3|0 A5 1.5,1.5 F#5 .5,2 E5 2|0 G#5 1,1 E5 3|0 F#5 1,1 D5 1,2 C#5 2|0 C#5 1,1 B4 3',
  },
  viahe: {
    bpm: 74,
    beats: 4,
    swing: 0.5,
    key: 62,
    ch: 'D6 Bm7 G6 Asus D6 Bm7 Em9 Asus',
    lead: 'tr',
    lead2: 'tr',
    comp: 'gt',
    style: 'pho',
    level: 1.6,
    mel: '0 A4 1,1 B4 .5,1.5 D5 .5,2 E5 2|0 F#5 1,1 E5 .5,1.5 D5 .5,2 B4 2|0 D5 1,1 E5 .5,1.5 D5 .5,2 B4 1,3 A4 1|0 E5 3|0 F#5 1,1 A5 1,2 F#5 1,3 E5 1|0 D5 1.5,1.5 E5 .5,2 F#5 2|0 E5 1,1 D5 .5,1.5 B4 .5,2 G4 2|0 A4 3',
  },
};
const LEVEL: Record<string, number> = {
  ep: 0.3,
  pn: 0.34,
  gt: 0.32,
  tr: 0.27,
  vb: 0.26,
  bs: 0.5,
  brush: 0.1,
  snare: 0.12,
  ride: 0.07,
  kick: 0.34,
  shake: 0.06,
};
const PAN: Record<string, number> = {
  ep: -0.22,
  pn: 0.12,
  gt: -0.3,
  tr: 0.2,
  vb: 0.28,
  bs: 0,
  brush: 0.2,
  snare: 0.12,
  ride: 0.35,
  kick: 0,
  shake: -0.4,
};
export function note(
  c: BaseAudioContext,
  out: AudioNode,
  wet: AudioNode,
  bank: Bank,
  ins: string,
  m: number,
  at: number,
  dur: number,
  vel: number,
  send = 0.25,
) {
  const slots = bank.at[ins]!,
    ps = bank.pitch[ins];
  let i = Math.floor(Math.random() * slots.length),
    rate = 1;
  if (ps) {
    i = 0;
    ps.forEach((p, k) => {
      if (Math.abs(p - m) < Math.abs(ps[i]! - m)) i = k;
    });
    rate = 2 ** ((m - ps[i]!) / 12);
  }
  const [off, len] = slots[i]!,
    s = c.createBufferSource(),
    g = c.createGain(),
    f = c.createBiquadFilter(),
    p = c.createStereoPanner();
  s.buffer = bank.buf;
  s.playbackRate.value = rate;
  const life = Math.min(len / rate, dur + 0.5),
    v = vel * LEVEL[ins]!;
  at = Math.max(at, c.currentTime);
  g.gain.setValueAtTime(v, at);
  if (dur < len / rate) {
    g.gain.setValueAtTime(v, at + dur);
    g.gain.exponentialRampToValueAtTime(v * 0.004, at + life);
  }
  f.type = 'lowpass';
  f.frequency.value = ps ? 1400 + 5200 * vel : 12000;
  p.pan.value = PAN[ins] ?? 0;
  s.connect(f).connect(g).connect(p);
  p.connect(out);
  let w: GainNode | null = null;
  if (send) {
    w = c.createGain();
    w.gain.value = send;
    p.connect(w);
    w.connect(wet);
  }
  s.start(at, off, len);
  s.stop(at + life + 0.02);
  s.onended = () => {
    p.disconnect();
    w?.disconnect();
  };
}
/** returns a function that schedules one bar at `at` and says how long it lasts */
export function band(
  c: BaseAudioContext,
  out: AudioNode,
  wet: AudioNode,
  bank: Bank,
  id: string,
): (at: number) => number {
  const T = TUNES[id] ?? TUNES.mua!,
    R = Math.random,
    spb = 60 / T.bpm,
    ch = T.ch.split(' ').map((x) => {
      const r = x.match(/^[A-G][#b]?/)![0];
      return { r: pc(r), q: Q[x.slice(r.length)]! };
    });
  const mel = T.mel.split('|').map((b) =>
    b
      ? b.split(',').map((x) => {
          const [a, n, d] = x.split(' ');
          return { a: Number(a), m: midi(n!), d: Number(d) };
        })
      : [],
  );
  const lo = T.comp === 'gt' ? 50 : 53,
    voice = (k: { r: number; q: number[] }) =>
      [
        ...new Set(
          k.q.map((i) => {
            let m = k.r + i;
            while (m < lo) m += 12;
            while (m >= lo + 12) m -= 12;
            return m;
          }),
        ),
      ].sort((a, b) => a - b);
  const root = (k: { r: number }) => {
    let m = k.r + 24;
    while (m < 28) m += 12;
    while (m > 40) m -= 12;
    return m;
  };
  let bar = 0;
  return (at) => {
    const n = ch.length,
      i = bar % n,
      lap = Math.floor(bar / n) % 4,
      k = ch[i]!,
      nx = ch[(i + 1) % n]!,
      v = voice(k),
      r = root(k),
      B = T.beats;
    bar++;
    const when = (b: number, loose = 0.012) => {
      const w = Math.floor(b),
        f = b - w;
      return at + (w + (f === 0.5 ? T.swing : f)) * spb + (R() - 0.5) * loose;
    };
    const P = (
      ins: string,
      m: number,
      b: number,
      d: number,
      vel: number,
      send?: number,
      loose?: number,
    ) => note(c, out, wet, bank, ins, m, when(b, loose), d * spb, vel * (0.9 + R() * 0.2), send);
    const strum = (ns: number[], b: number, d: number, vel: number, gap = 0.012) =>
      ns.forEach((m, j) =>
        note(
          c,
          out,
          wet,
          bank,
          T.comp,
          m,
          when(b, 0.006) + j * gap,
          d * spb,
          vel * (0.85 + R() * 0.2) * (j === ns.length - 1 ? 1.12 : 0.92),
          0.22,
        ),
      );
    const fifth = r + (k.q.includes(6) ? 6 : 7) > 43 ? r - 5 : r + (k.q.includes(6) ? 6 : 7),
      D = (x: string, b: number, vel: number) => P(x, 0, b, 1, vel, 0.12, 0.008);
    switch (T.style) {
      case 'ballad':
        strum(v, 0, 1.9, 0.5, 0.022);
        if (R() > 0.35) strum(v.slice(1), 2.5, 1.3, 0.34, 0.016);
        P('bs', r, 0, 2.3, 0.62, 0.06);
        P('bs', R() > 0.5 ? fifth : r + (r < 36 ? 12 : 0), 2.5, 1.4, 0.46, 0.06);
        for (let b = 0; b < 4; b++) D('brush', b, b % 2 ? 0.8 : 0.5);
        D('snare', 3, 0.25);
        if (R() > 0.6) D('ride', 3.5, 0.5);
        break;
      case 'swing': {
        const third = r + (k.q[0] ?? 4),
          to = root(nx),
          walk = [
            r,
            R() > 0.5 ? third : fifth,
            R() > 0.5 ? fifth : r + (r < 36 ? 12 : -0),
            to + (R() > 0.5 ? 1 : -1),
          ];
        walk.forEach((m, b) => P('bs', m, b, 0.92, 0.58 + (b % 2) * 0.06, 0.05));
        for (const b of [0, 1, 1.5, 2, 3, 3.5]) D('ride', b, b % 1 ? 0.45 : 0.75);
        D('snare', 1, 0.28);
        D('snare', 3, 0.3);
        D('kick', 0, 0.22);
        const hit = [[0, 1.5], [1.5, 3], [0.5, 2.5], [1.5]][Math.floor(R() * 4)]!;
        for (const b of hit) strum(v, b, 0.45, 0.33, 0.005);
        break;
      }
      case 'waltz':
        P('bs', i % 2 && nx.r === k.r ? r : i % 2 ? fifth : r, 0, 2.2, 0.55, 0.06);
        strum(v.slice(1), 1, 0.9, 0.36, 0.014);
        strum(v.slice(1), 2, 0.8, 0.3, 0.014);
        D('brush', 0, 0.5);
        D('brush', 1, 0.7);
        D('brush', 2, 0.7);
        break;
      case 'bossa':
        for (const b of i % 2 ? [0.5, 1.5, 3] : [0, 1, 2.5, 3.5]) strum(v, b, 0.7, 0.36, 0.006);
        P('bs', r, 0, 1.4, 0.58, 0.05);
        P('bs', fifth, 2, 1.4, 0.5, 0.05);
        P('bs', fifth, 1.5, 0.4, 0.26, 0.05);
        for (let b = 0; b < 4; b += 0.5) D('shake', b, b % 1 ? 0.55 : 0.9);
        for (const b of i % 2 ? [1, 2] : [0, 1.5, 3]) D('snare', b, 0.16);
        D('kick', 0, 0.32);
        D('kick', 2, 0.32);
        break;
      case 'arp': {
        const w = [r + 12, v[0]!, v[2]!, v[1]! + 12, v[3] ?? v[2]!, v[1]! + 12, v[2]!, v[0]!];
        w.forEach((m, j) =>
          P('pn', m, j / 2, 3, j ? 0.24 + (j === 3 ? 0.05 : 0) : 0.42, 0.4, 0.03),
        );
        break;
      }
      case 'lofi':
        strum(v, 0, 1.6, 0.46, 0.02);
        strum(v, 2.5, 1.2, 0.34, 0.014);
        P('bs', r, 0, 1.4, 0.6, 0.04);
        P('bs', r, 2.5, 0.5, 0.42, 0.04);
        P('bs', fifth, 3, 0.9, 0.46, 0.04);
        D('kick', 0, 0.6);
        D('kick', 2.5, 0.5);
        D('snare', 1, 0.5);
        D('snare', 3, 0.55);
        for (let b = 0.5; b < 4; b++) D('shake', b, 0.6);
        break;
      case 'chill':
        strum(v, 0, 3.6, 0.44, 0.05);
        if (R() > 0.4) P('ep', v[3 % v.length]! + 12, 2.5, 1.4, 0.24, 0.45);
        P('bs', r, 0, 2.8, 0.55, 0.06);
        P('bs', r, 3.5, 0.45, 0.32, 0.06);
        D('kick', 0, 0.4);
        D('kick', 2, 0.32);
        for (let b = 0; b < 4; b += 0.5) D('shake', b, b % 1 ? 0.4 : 0.65);
        D('snare', 3, 0.22);
        break;
      case 'pho': {
        const w = [v[0]!, v[2]!, v[1]! + 12, v[2]!];
        w.forEach((m, j) => P('gt', m, j + 0.5, 1.5, 0.36, 0.25));
        P('gt', r + 12, 0, 2, 0.46, 0.2);
        P('bs', r, 0, 2.6, 0.5, 0.06);
        for (const b of [1, 3]) D('shake', b, 0.6);
        break;
      }
    }
    // tune, tune again on the other instrument, then a chorus of breathing space
    if (lap !== 3)
      for (const x of mel[i] ?? []) {
        if (lap === 1 && R() < 0.12 && x.d < 1) continue;
        const ins = lap === 1 ? T.lead2 : T.lead,
          vel = 0.55 + (x.m > 76 ? -0.04 : 0) + (x.a === 0 ? 0.05 : 0),
          m = lap === 1 && T.style === 'arp' ? (x.m + 12 > 84 ? x.m : x.m + 12) : x.m;
        if (ins === 'tr' && x.d >= 1 && R() < 0.55)
          note(
            c,
            out,
            wet,
            bank,
            ins,
            m - 2 - (R() > 0.7 ? 1 : 0),
            when(x.a) - 0.075,
            0.07,
            vel * 0.55,
            0.3,
          );
        P(ins, m, x.a, x.d * 1.12 + 0.2, vel, 0.42, 0.02);
      }
    else if (R() < 0.6) {
      const up = v.map((m) => m + (m < 60 ? 12 : 0)).sort((a, b) => a - b);
      let b = R() > 0.5 ? 1 : 1.5;
      if (B === 3) b = 1;
      for (const m of (R() > 0.5 ? up : up.reverse()).slice(0, 3)) {
        P(T.lead, m + (m < 65 ? 12 : 0), b, 1.6, 0.34, 0.5, 0.02);
        b += 0.5;
        if (b >= B) break;
      }
    }
    return B * spb;
  };
}
