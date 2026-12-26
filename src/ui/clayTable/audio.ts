/** The table's one AudioContext. Chips, music and voices all leave through the same limiter, so together they cannot clip. */
let open: { c: AudioContext; out: AudioNode; trim: GainNode } | null = null;
let muted = false;
const LEVEL = 0.77; // the limiter adds make-up gain of its own (about 2.3 dB at these settings)
const onVisibility = () => {
  if (open) void (document.hidden ? open.c.suspend() : open.c.resume());
};

export function audio() {
  if (!open) {
    const c = new AudioContext({ latencyHint: 'interactive' }),
      out = c.createDynamicsCompressor(),
      trim = c.createGain();
    out.threshold.value = -4;
    out.knee.value = 0;
    out.ratio.value = 20;
    out.attack.value = 0.002;
    out.release.value = 0.12;
    trim.gain.value = muted ? 0 : LEVEL;
    out.connect(trim).connect(c.destination);
    open = { c, out, trim };
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (!document.hidden) void open.c.resume();
  return open;
}

/** the game's own mute setting: it silences the whole table, whatever is playing */
export function setMuted(v: boolean) {
  muted = v;
  if (open) open.trim.gain.setTargetAtTime(v ? 0 : LEVEL, open.c.currentTime, 0.02);
}

export async function fetchSound(c: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Không tải được âm thanh (${r.status})`);
  return c.decodeAudioData(await r.arrayBuffer());
}

export function closeAudio() {
  if (!open) return;
  document.removeEventListener('visibilitychange', onVisibility);
  void open.c.close();
  open = null;
}
