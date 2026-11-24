import type { Rng } from '../../engine';

/** White noise in -1..1 from a seeded generator. Same seed, same samples. */
export function generateNoise(rng: Rng, length: number): Float32Array {
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i++) samples[i] = rng.next() * 2 - 1;
  return samples;
}

const EARLY_REFLECTIONS: readonly (readonly [number, number])[] = [
  [0.0097, 0.55],
  [0.0151, -0.42],
  [0.0213, 0.38],
  [0.0287, -0.3],
  [0.0368, 0.24],
  [0.0452, -0.18],
];

/**
 * Warm small-room impulse response: a few early reflections followed by exponentially
 * decaying noise whose brightness also falls over time. Built from a seeded generator,
 * one channel per rng fork, so the stereo image is wide but reproducible.
 */
export function generateImpulseResponse(
  rng: Rng,
  sampleRate: number,
  seconds = 0.8,
  rt60 = 0.45,
): [Float32Array, Float32Array] {
  const length = Math.max(8, Math.floor(sampleRate * seconds));
  const tau = rt60 / 6.9078;
  const channels = [rng.fork('ir-left'), rng.fork('ir-right')].map((channelRng, channel) => {
    const out = new Float32Array(length);
    const noise = generateNoise(channelRng, length);
    const preDelay = Math.floor(sampleRate * 0.006);
    let low = 0;
    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / sampleRate;
      // One-pole low-pass that closes from about 7 kHz to about 1.1 kHz: a warm tail.
      const cutoff = 1100 + 5900 * Math.exp(-t / 0.09);
      const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
      low += a * (noise[i]! - low);
      out[i] = low * Math.exp(-t / tau) * 2.4;
    }
    for (const [time, gain] of EARLY_REFLECTIONS) {
      const at = Math.floor(sampleRate * (time + (channel === 0 ? 0 : 0.0023)));
      if (at < length) out[at] = (out[at] ?? 0) + gain * (channel === 0 ? 1 : -0.9);
    }
    return out;
  });
  return [channels[0]!, channels[1]!];
}

/** Soft-clip curve: bounded at about -2.8 dBFS at full scale input, linear near zero. */
export function softClipCurve(points = 2049, ceiling = 0.9): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(points * 4));
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    curve[i] = ceiling * Math.tanh(x / ceiling);
  }
  return curve;
}
