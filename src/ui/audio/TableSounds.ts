import {
  createRng,
  DENOMINATIONS,
  type ChipCounts,
  type Denomination,
  type Rng,
} from '../../engine';
import { AudioCore, type ModalMode, type SoundLayer } from './AudioCore';

export { panForSeat } from './seatPan';

const MAX_CHIP_TICKS = 12;

/**
 * Clay chip voices. Each value rings at its own inharmonic partials (higher and shorter for
 * small chips, lower and longer for big ones) over a body thud that grows with value.
 */
const CHIP_VOICES = {
  5: {
    partials: [3350, 5230, 7420, 9300],
    q: 70,
    decay: 0.024,
    brightness: 5600,
    thud: 640,
    thudDuration: 0.02,
    thudVolume: 0.05,
    volume: 0.58,
  },
  10: {
    partials: [2720, 4310, 6080, 7900],
    q: 60,
    decay: 0.032,
    brightness: 4500,
    thud: 500,
    thudDuration: 0.026,
    thudVolume: 0.085,
    volume: 0.52,
  },
  50: {
    partials: [2060, 3390, 4880, 6540],
    q: 50,
    decay: 0.045,
    brightness: 3300,
    thud: 370,
    thudDuration: 0.034,
    thudVolume: 0.13,
    volume: 0.47,
  },
  100: {
    partials: [1520, 2490, 3740, 5230],
    q: 40,
    decay: 0.062,
    brightness: 2400,
    thud: 270,
    thudDuration: 0.044,
    thudVolume: 0.19,
    volume: 0.46,
  },
} satisfies Record<
  Denomination,
  {
    partials: number[];
    q: number;
    decay: number;
    brightness: number;
    thud: number;
    thudDuration: number;
    thudVolume: number;
    volume: number;
  }
>;
const PARTIAL_GAINS = [1, 0.62, 0.4, 0.22];

interface ChipOptions {
  readonly pan?: number;
  readonly delay?: number;
}

interface Pile {
  readonly chips: ChipCounts;
  readonly pan: number;
}

function noise(
  filter: BiquadFilterType,
  frequency: number,
  duration: number,
  volume: number,
  delay = 0,
  attack = 0.009,
): SoundLayer {
  return { wave: 'noise', filter, frequency, duration, volume, delay, attack };
}

function paper(frequency: number, duration: number, volume: number, delay = 0): SoundLayer {
  return noise('bandpass', frequency, duration, volume, delay);
}

function note(frequency: number, duration: number, volume: number, delay = 0): SoundLayer {
  return { wave: 'sine', frequency, duration, volume, delay, attack: 0.014 };
}

/** Soft bell: a sine with an inharmonic upper partial and a short, round attack. */
function bell(frequency: number, duration: number, volume: number, delay = 0): SoundLayer[] {
  return [
    { wave: 'sine', frequency, duration, volume, delay, attack: 0.009 },
    {
      wave: 'sine',
      frequency: frequency * 2.76,
      duration: duration * 0.45,
      volume: volume * 0.22,
      delay,
      attack: 0.004,
    },
  ];
}

/** One resonant tap: noise through a few decaying band-passes (wood, card or felt). */
function tap(modes: readonly ModalMode[], volume: number, delay: number, pan?: number): SoundLayer {
  return {
    wave: 'noise',
    modes,
    frequency: modes[0]!.frequency,
    duration: Math.max(...modes.map((mode) => mode.decay)) + 0.006,
    attack: 0.0006,
    release: 0.006,
    volume,
    delay,
    pan,
  };
}

function chipLayers(
  denomination: Denomination,
  delay: number,
  pan: number,
  level = 1,
): SoundLayer[] {
  const voice = CHIP_VOICES[denomination];
  const modes: ModalMode[] = [
    { frequency: voice.brightness, q: 1.4, gain: 0.7, decay: 0.006 },
    ...voice.partials.map((frequency, index) => ({
      frequency,
      q: voice.q,
      gain: PARTIAL_GAINS[index]! * 0.62,
      decay: voice.decay * (1 - index * 0.17),
    })),
  ];
  return [
    tap(modes, voice.volume * level, delay, pan),
    {
      wave: 'sine',
      frequency: voice.thud,
      endFrequency: voice.thud * 0.62,
      duration: voice.thudDuration,
      attack: 0.0014,
      volume: voice.thudVolume * level,
      delay,
      pan,
    },
  ];
}

/** A chip or card sliding on felt: soft broadband rub with a slow swell. */
function feltSlide(duration: number, volume: number, delay = 0, pan?: number): SoundLayer[] {
  return [
    {
      ...noise('bandpass', 1250, duration, volume, delay, duration * 0.35),
      endFrequency: 640,
      q: 0.7,
      pan,
    },
    { ...noise('lowpass', 520, duration * 0.9, volume * 0.8, delay, duration * 0.3), pan },
  ];
}

function chipCount(chips: ChipCounts): number {
  return DENOMINATIONS.reduce((total, denomination) => total + (chips[denomination] ?? 0), 0);
}

/** Recipes shared by the Sandbox, Tournament and both Drill adapters. */
export class TableSounds {
  private readonly timing: Rng;
  private readonly order: Rng;
  private readonly cards: Rng;

  constructor(
    private readonly audio: AudioCore,
    rng: Rng = createRng('accate-table-sounds'),
  ) {
    this.timing = rng.fork('cascade-timing');
    this.order = rng.fork('cascade-order');
    this.cards = rng.fork('card-jitter');
  }

  playChip(denomination: Denomination, pan = 0): void {
    this.audio.play('chips', chipLayers(denomination, 0, pan), pan);
  }

  playChips(chips: ChipCounts, { pan = 0, delay = 0 }: ChipOptions = {}): void {
    this.audio.play('chips', this.clatter([{ chips, pan }], delay), pan);
  }

  /** A chip pushed across the felt. */
  playChipSlide(pan = 0, duration = 0.3): void {
    this.audio.play('chips', feltSlide(duration, 0.2, 0, pan), pan);
  }

  /** A stack of chips settling: quick clicks that bunch together, with seeded timing. */
  playChipStack(denomination: Denomination = 10, count = 5, pan = 0): void {
    this.audio.play('chips', this.settle(denomination, count, 0, pan), pan);
  }

  playAllIn(chips: ChipCounts, pan = 0): void {
    this.audio.play(
      'chips',
      [
        // The shove: a low body thump and a hard push across the felt.
        { ...note(118, 0.2, 0.26), endFrequency: 52, attack: 0.006 },
        ...feltSlide(0.42, 0.3, 0.01),
        ...this.clatter([{ chips, pan }], 0.1, 1.15),
        ...this.settle(100, 4, 0.52, pan),
      ],
      pan,
    );
  }

  playPotPush(piles: readonly Pile[], fallback?: { amount: number; pan: number }): void {
    const count = piles.reduce((total, pile) => total + chipCount(pile.chips), 0);
    const size = count || Math.max(1, (fallback?.amount ?? 40) / 20);
    const pan =
      count > 0
        ? piles.reduce((sum, pile) => sum + chipCount(pile.chips) * pile.pan, 0) / count
        : (fallback?.pan ?? 0);
    const duration = Math.min(0.72, 0.27 + 0.044 * Math.sqrt(size));
    const dominant = DENOMINATIONS.reduce(
      (best, d) =>
        piles.reduce((sum, pile) => sum + (pile.chips[d] ?? 0), 0) >
        piles.reduce((sum, pile) => sum + (pile.chips[best] ?? 0), 0)
          ? d
          : best,
      DENOMINATIONS[0]!,
    );
    this.audio.play(
      'chips',
      [
        ...feltSlide(duration, count ? 0.3 : 0.2),
        ...this.clatter(piles, duration * 0.3, 1.12),
        ...(count ? this.settle(dominant, 3, duration, pan) : []),
      ],
      pan,
    );
  }

  /** Riffle shuffle: a fast fan of card edges, the bridge, then two taps squaring the deck. */
  playShuffle(pan = 0): void {
    const layers: SoundLayer[] = [
      { ...noise('lowpass', 1500, 1.0, 0.05, 0, 0.3), endFrequency: 700 },
    ];
    const edge = (at: number, level: number): SoundLayer => ({
      ...paper(2200 + this.cards.next() * 3600, 0.012, level * (0.7 + this.cards.next() * 0.6), at),
      attack: 0.001,
      q: 1.2,
    });
    // Riffle: edges come faster and faster as the two halves interleave.
    for (let i = 0; i < 22; i++) {
      const progress = i / 21;
      layers.push(edge(0.62 * progress ** 0.8 + this.cards.next() * 0.008, 0.075));
    }
    // Bridge: the cards cascade into place.
    for (let i = 0; i < 9; i++)
      layers.push(edge(0.64 + i * 0.026 + this.cards.next() * 0.01, 0.055));
    const deck: ModalMode[] = [
      { frequency: 1500, q: 6, gain: 0.9, decay: 0.02 },
      { frequency: 620, q: 4, gain: 0.8, decay: 0.035 },
    ];
    layers.push(tap(deck, 0.22, 1.02), tap(deck, 0.17, 1.13));
    this.audio.play('cards', layers, pan);
  }

  /** Dealing: a flick through the air, a rub on felt, a soft snap where the card lands. */
  playCardDeal(count = 1, pan = 0): void {
    const layers: SoundLayer[] = [];
    for (let i = 0; i < count; i++) {
      const delay = i * 0.09;
      const jitter = 1 + (this.cards.next() - 0.5) * 0.12;
      layers.push(
        { ...paper(2300 * jitter, 0.06, 0.15, delay), endFrequency: 5200 * jitter, attack: 0.014 },
        noise('lowpass', 1900 * jitter, 0.085, 0.085, delay + 0.022, 0.02),
        tap(
          [
            { frequency: 2900 * jitter, q: 7, gain: 0.9, decay: 0.012 },
            { frequency: 1350 * jitter, q: 5, gain: 0.8, decay: 0.022 },
            { frequency: 640 * jitter, q: 4, gain: 0.5, decay: 0.032 },
          ],
          0.28,
          delay + 0.058,
        ),
      );
    }
    this.audio.play('cards', layers, pan);
  }

  playCardFlip(pan = 0): void {
    this.audio.play(
      'cards',
      [
        { ...paper(3900, 0.07, 0.17), endFrequency: 1900, attack: 0.015 },
        { ...paper(2600, 0.03, 0.1, 0.045), attack: 0.003 },
        tap(
          [
            { frequency: 2400, q: 7, gain: 0.9, decay: 0.01 },
            { frequency: 1150, q: 5, gain: 0.8, decay: 0.02 },
          ],
          0.24,
          0.072,
        ),
      ],
      pan,
    );
  }

  playShowdown(): void {
    this.playCardFlip(-0.16);
    this.audio.play(
      'cards',
      [
        { ...paper(4040, 0.075, 0.17, 0.094), endFrequency: 1700, attack: 0.015 },
        tap(
          [
            { frequency: 2250, q: 7, gain: 0.9, decay: 0.01 },
            { frequency: 1080, q: 5, gain: 0.8, decay: 0.02 },
          ],
          0.24,
          0.166,
        ),
      ],
      0.16,
    );
  }

  /** Folded cards tossed to the muck: a longer skid across felt, then a soft landing. */
  playMuck(pan = 0): void {
    this.audio.play(
      'cards',
      [
        { ...paper(1900, 0.2, 0.15), endFrequency: 700, attack: 0.03, q: 0.5 },
        noise('lowpass', 1200, 0.22, 0.09, 0.02, 0.06),
        tap(
          [
            { frequency: 1250, q: 4, gain: 0.9, decay: 0.03 },
            { frequency: 540, q: 3, gain: 0.8, decay: 0.05 },
          ],
          0.2,
          0.17,
        ),
        { ...paper(2300, 0.014, 0.07, 0.22), attack: 0.001 },
      ],
      pan,
    );
  }

  /** Two knuckle taps on a felt-covered table: a dull body thud with a little wood ring. */
  playCheck(pan = 0): void {
    const knuckle = (delay: number, level: number, pitch: number): SoundLayer[] => [
      { ...note(205 * pitch, 0.075, 0.2 * level), endFrequency: 98 * pitch, attack: 0.003, delay },
      tap(
        [
          { frequency: 780 * pitch, q: 8, gain: 0.7, decay: 0.045 },
          { frequency: 1430 * pitch, q: 8, gain: 0.45, decay: 0.03 },
          { frequency: 420 * pitch, q: 2.5, gain: 0.5, decay: 0.03 },
        ],
        0.26 * level,
        delay,
      ),
    ];
    this.audio.play('ui', [...knuckle(0, 1, 1), ...knuckle(0.115, 0.85, 0.96)], pan);
  }

  /** A short friendly rising chime. Quiet and round, never alarming. */
  playHeroTurn(): void {
    this.audio.play('ui', [...bell(523.25, 0.24, 0.15), ...bell(783.99, 0.36, 0.13, 0.11)]);
  }

  playOutOfTurn(pan = 0): void {
    this.audio.play(
      'ui',
      [{ ...note(520, 0.085, 0.17), endFrequency: 460 }, note(693, 0.12, 0.13, 0.064)],
      pan,
    );
  }

  playTimerTick(urgent: boolean): void {
    this.audio.play('timer', [
      {
        ...note(urgent ? 1050 : 780, urgent ? 0.062 : 0.042, urgent ? 0.24 : 0.15),
        attack: 0.0025,
        endFrequency: urgent ? 790 : 560,
        wave: urgent ? 'triangle' : 'sine',
      },
    ]);
  }

  playExpired(): void {
    this.audio.play('timer', [
      { ...note(440, 0.14, 0.16), endFrequency: 355 },
      { ...note(330, 0.18, 0.13, 0.105), endFrequency: 273 },
    ]);
  }

  playFeedback(correct: boolean): void {
    this.audio.play(
      'ui',
      correct
        ? [...bell(523.25, 0.18, 0.17), ...bell(659.25, 0.26, 0.15, 0.079)]
        : [note(392, 0.14, 0.18), note(329.63, 0.2, 0.15, 0.09)],
    );
  }

  playPayoutFanfare(): void {
    this.audio.play('chips', [
      ...bell(523.25, 0.2, 0.15),
      ...bell(659.25, 0.22, 0.14, 0.065),
      ...bell(783.99, 0.34, 0.14, 0.13),
      ...this.settle(50, 4, 0.2, 0),
    ]);
  }

  private settle(
    denomination: Denomination,
    count: number,
    delay: number,
    pan: number,
  ): SoundLayer[] {
    const layers: SoundLayer[] = [];
    let at = delay;
    for (let i = 0; i < count; i++) {
      const level = 1 - (i / Math.max(1, count)) * 0.45;
      layers.push(...chipLayers(denomination, at, pan, level));
      // Each click follows the last a little sooner and a little softer, like a stack falling in.
      at += (0.065 - i * 0.006) * (0.7 + this.timing.next() * 0.6);
    }
    return layers;
  }

  private clatter(piles: readonly Pile[], delay: number, pace = 1): SoundLayer[] {
    const total = piles.reduce((sum, pile) => sum + chipCount(pile.chips), 0);
    if (total <= 0) return [];
    const available = piles.map(({ chips, pan }) => ({ chips: { ...chips }, pan }));
    const counts = DENOMINATIONS.map((denomination) => ({
      denomination,
      count: piles.reduce((sum, pile) => sum + (pile.chips[denomination] ?? 0), 0),
    })).filter(({ count }) => count > 0);

    // Keep each denomination audible, then sample the remainder in proportion to its count.
    const ticks = counts.map(({ denomination }) => denomination);
    const extra = Math.min(total, MAX_CHIP_TICKS) - ticks.length;
    let cumulative = 0;
    let sample = 0;
    for (const { denomination, count } of counts) {
      cumulative += count - 1;
      while (sample < extra && ((sample + 0.5) * (total - counts.length)) / extra < cumulative) {
        ticks.push(denomination);
        sample++;
      }
    }

    const span =
      pace * Math.min(0.58, 0.046 * (ticks.length - 1) ** 0.78 + 0.003 * (total - ticks.length));
    const acceleration = 1.22 + Math.min(0.95, (total - ticks.length) * 0.012);
    return this.order.shuffle(ticks).flatMap((denomination, index) => {
      const remaining = available.reduce((sum, pile) => sum + (pile.chips[denomination] ?? 0), 0);
      let pick = this.order.int(remaining);
      const pile = available.find((pile) => {
        pick -= pile.chips[denomination] ?? 0;
        return pick < 0;
      })!;
      pile.chips[denomination]--;
      const position =
        index === 0 ? 0 : (index + (this.timing.next() - 0.5) * 0.4) / (ticks.length - 1);
      return chipLayers(denomination, delay + span * position ** acceleration, pile.pan);
    });
  }
}
