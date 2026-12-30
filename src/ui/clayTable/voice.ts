import { audio, fetchSound } from './audio';
import CLIPS from './assets/audio/voices.flac';
import MAP from './assets/audio/voices.json';
/** Character voices: Nóng, Cá, Đá. They react only to what the whole table can see, never to the cards. */
export type Mood = 'win' | 'allin' | 'spied' | 'raise' | 'lose';
const AT = MAP as unknown as Record<string, Record<Mood, [number, number][]>>;
const RANK: Record<Mood, number> = { win: 3, allin: 3, spied: 2, lose: 1, raise: 1 };
/** the three were recorded at different levels; this evens out how loud they sound (K-weighted, 400 ms) */
const EVEN: Record<string, number> = { nong: 1.25, ca: 1, da: 0.86 };
let buf: AudioBuffer | null = null,
  loading: Promise<void> | null = null,
  on = false;
let now: { src: AudioBufferSourceNode; g: GainNode; rank: number; end: number } | null = null,
  quietUntil = 0,
  wait = 0,
  waiting = 0;
const last: Record<string, number> = {};
export const speaks = (who: string) => who in AT;
function load() {
  if (buf || loading) return;
  const p = fetchSound(audio().c, CLIPS).then(
    (b) => {
      buf = b;
    },
    () => {
      if (loading === p) loading = null; // the table plays on without voices; the next switch tries again
    },
  );
  loading = p;
}
export function setVoices(v: boolean) {
  on = v;
  if (v) load();
  else hush();
}
function hush() {
  clearTimeout(wait);
  waiting = 0;
  if (!now) return;
  const { src, g } = now,
    c = src.context;
  now = null;
  if (c.state === 'closed') return;
  g.gain.setTargetAtTime(0, c.currentTime, 0.025);
  try {
    src.stop(c.currentTime + 0.15);
  } catch {
    /* already ended */
  }
}
function play(who: string, mood: Mood, pan: number) {
  const { c, out } = audio();
  if (!buf || c.state !== 'running') return;
  hush();
  const l = AT[who]![mood],
    k = who + mood;
  let i = Math.floor(Math.random() * l.length);
  if (i === last[k]) i = (i + 1) % l.length;
  last[k] = i;
  const src = c.createBufferSource(),
    g = c.createGain(),
    p = c.createStereoPanner();
  src.buffer = buf;
  src.playbackRate.value = 0.98 + Math.random() * 0.04;
  g.gain.value = 0.75 * (EVEN[who] ?? 1);
  p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
  src.connect(g).connect(p).connect(out);
  src.start(0, l[i]![0], l[i]![1]);
  const me = { src, g, rank: RANK[mood], end: performance.now() + l[i]![1] * 1000 };
  now = me;
  src.onended = () => {
    p.disconnect();
    if (now === me) now = null;
  };
}
/** one voice at a time: a bigger moment may cut in, anything else stays quiet */
export function say(who: string, mood: Mood, pan = 0, delay = 0) {
  if (!on || !speaks(who) || RANK[mood] < waiting) return;
  clearTimeout(wait);
  waiting = RANK[mood]; // a small moment never takes the place of a bigger one that is about to speak
  wait = window.setTimeout(() => {
    waiting = 0;
    if (!on || document.hidden) return;
    const t = performance.now(),
      r = RANK[mood];
    if (now ? r <= now.rank : t < quietUntil && r < 2) return;
    play(who, mood, pan);
    quietUntil = t + 5000;
  }, delay);
}
/** Before the shared context closes. */
export function stopVoices() {
  hush();
  on = false;
  if (!buf) loading = null;
}
