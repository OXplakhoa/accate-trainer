import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRng, emptyChips } from '../../../src/engine';
import { AudioCore, MAX_AUDIO_VOICES } from '../../../src/ui/audio/AudioCore';
import { generateImpulseResponse, generateNoise } from '../../../src/ui/audio/buffers';
import { SECTION_GAP, scheduleSoundDemo } from '../../../src/ui/audio/demo/soundDemo';
import { panForSeat } from '../../../src/ui/audio/seatPan';
import { SANDBOX_SEAT_PAN } from '../../../src/ui/sandbox/audio';
import { TableSounds } from '../../../src/ui/audio/TableSounds';
import type { AudioSettings } from '../../../src/ui/sandbox/types';
import { audioEnvironment } from './fakeAudio';

const settings: AudioSettings = { muted: false, chips: 80, cards: 80, timer: 80, music: 0 };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function everySound(sounds: TableSounds): Array<() => void> {
  const chips = { ...emptyChips(), 5: 2, 10: 2, 50: 1, 100: 1 };
  return [
    () => sounds.playChip(5),
    () => sounds.playChips(chips),
    () => sounds.playChipSlide(),
    () => sounds.playChipStack(50, 5),
    () => sounds.playAllIn(chips),
    () => sounds.playPotPush([{ chips, pan: 0.2 }]),
    () => sounds.playShuffle(),
    () => sounds.playCardDeal(2),
    () => sounds.playCardFlip(),
    () => sounds.playShowdown(),
    () => sounds.playMuck(),
    () => sounds.playCheck(),
    () => sounds.playHeroTurn(),
    () => sounds.playOutOfTurn(),
    () => sounds.playTimerTick(false),
    () => sounds.playTimerTick(true),
    () => sounds.playExpired(),
    () => sounds.playFeedback(true),
    () => sounds.playFeedback(false),
    () => sounds.playPayoutFanfare(),
  ];
}

describe('every table sound', () => {
  it('schedules audio, and stays silent when muted', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, createRng('rich'));
    const sounds = new TableSounds(audio, createRng('rich'));
    audio.unlockFromUserGesture();
    for (const play of everySound(sounds)) {
      const before = env.voices.length;
      play();
      expect(env.voices.length).toBeGreaterThan(before);
      env.advanceTo(env.context.currentTime + 5);
    }
    audio.updateSettings({ ...settings, muted: true });
    const muted = env.voices.length;
    for (const play of everySound(sounds)) play();
    expect(env.voices).toHaveLength(muted);
    audio.dispose();
  });

  it('keeps the voice cap with ten overlapping seats betting', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, createRng('rich'));
    const sounds = new TableSounds(audio, createRng('rich'));
    audio.unlockFromUserGesture();
    const chips = { ...emptyChips(), 5: 4, 10: 4, 50: 3, 100: 3 };
    for (let seat = 0; seat < 10; seat++) sounds.playAllIn(chips, panForSeat(seat, 10));
    expect(env.liveVoices().length).toBeLessThanOrEqual(MAX_AUDIO_VOICES);
    audio.dispose();
  });

  it('is deterministic for the same seed', () => {
    const run = () => {
      const env = audioEnvironment();
      const audio = new AudioCore(settings, createRng('same'));
      const sounds = new TableSounds(audio, createRng('same'));
      audio.unlockFromUserGesture();
      sounds.playShuffle();
      sounds.playChipStack(10, 6);
      const starts = env.voices.map(
        (voice) => voice.start.mock.calls[0]![1] ?? voice.start.mock.calls[0]![0],
      );
      audio.dispose();
      return starts;
    };
    expect(run()).toEqual(run());
  });
});

describe('panForSeat', () => {
  it('centres Hero, stays in range and mirrors left and right for 4 to 10 seats', () => {
    for (let count = 4; count <= 10; count++) {
      expect(panForSeat(0, count)).toBe(0);
      for (let seat = 0; seat < count; seat++) {
        const pan = panForSeat(seat, count);
        expect(pan).toBeGreaterThanOrEqual(-1);
        expect(pan).toBeLessThanOrEqual(1);
        expect(panForSeat(count - seat, count) + pan).toBeCloseTo(0, 9);
      }
      expect(
        Math.min(...Array.from({ length: count }, (_, i) => panForSeat(i, count))),
      ).toBeLessThan(-0.5);
    }
    expect(panForSeat(Number.NaN, 6)).toBe(0);
    expect(panForSeat(2, 1)).toBe(0);
  });
});

describe('panForSeat side', () => {
  it('puts the seat on Hero left at negative pan and the last seat on the right', () => {
    for (let count = 4; count <= 10; count++) {
      expect(panForSeat(0, count)).toBe(0);
      expect(panForSeat(1, count)).toBeLessThan(0);
      expect(panForSeat(count - 1, count)).toBeGreaterThan(0);
    }
    expect(Math.sign(panForSeat(1, 4))).toBe(Math.sign(SANDBOX_SEAT_PAN.ca!));
    expect(Math.sign(panForSeat(3, 4))).toBe(Math.sign(SANDBOX_SEAT_PAN.nong!));
  });
});

describe('generated buffers', () => {
  it('make the same noise and impulse response from the same seed', () => {
    expect(generateNoise(createRng('n'), 256)).toEqual(generateNoise(createRng('n'), 256));
    expect(generateNoise(createRng('n'), 256)).not.toEqual(generateNoise(createRng('m'), 256));
    const [a, b] = generateImpulseResponse(createRng('ir'), 8000);
    const [c, d] = generateImpulseResponse(createRng('ir'), 8000);
    expect(a).toEqual(c);
    expect(b).toEqual(d);
    expect(a).not.toEqual(b);
    // The tail decays: the last quarter is far quieter than the first.
    const energy = (x: Float32Array, from: number, to: number) =>
      x.slice(from, to).reduce((sum, v) => sum + v * v, 0);
    const quarter = Math.floor(a.length / 4);
    expect(energy(a, a.length - quarter, a.length)).toBeLessThan(energy(a, 0, quarter) * 0.01);
    expect(Math.max(...a.map(Math.abs))).toBeLessThan(4);
  });
});

describe('sound demo', () => {
  it('schedules labelled sections of about 40 s with 0.8 s of silence between them', () => {
    const env = audioEnvironment();
    const sections = scheduleSoundDemo(env.context as unknown as BaseAudioContext);
    expect(sections).toHaveLength(11);
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i]!.start - sections[i - 1]!.end).toBeCloseTo(SECTION_GAP);
    }
    const length = sections.at(-1)!.end - sections[0]!.start;
    expect(length).toBeGreaterThan(35);
    expect(length).toBeLessThan(48);
    expect(env.voices.length).toBeGreaterThan(100);
  });
});
