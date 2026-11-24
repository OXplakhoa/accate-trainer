import { createRng, emptyChips } from '../../../engine';
import { AudioCore } from '../AudioCore';
import { panForSeat } from '../seatPan';
import { TableSounds } from '../TableSounds';

export interface DemoSection {
  readonly id: string;
  readonly label: string;
  readonly start: number;
  readonly end: number;
}

export const SECTION_GAP = 0.8;
/** The demo renders at app level; the +12 dB lift for easy listening is applied after rendering. */
export const DEMO_MASTER_LEVEL = 1;
export const DEMO_POST_GAIN = 4;
export const DEMO_SEED = 'accate-sound-demo';

/** Schedules the whole demo (about 40 s) on `ctx` and returns the labelled sections. */
export function scheduleSoundDemo(ctx: BaseAudioContext): readonly DemoSection[] {
  const rng = createRng(DEMO_SEED);
  const audio = new AudioCore({ muted: false, music: 0, chips: 100, cards: 100, timer: 100 }, rng);
  // Rendered at the app signal chain (gain 1) so the limiter and soft-clip behave as in the app.
  audio.attach(ctx, DEMO_MASTER_LEVEL);
  const sounds = new TableSounds(audio, rng);
  const chips = (counts: Partial<Record<5 | 10 | 50 | 100, number>>) => ({
    ...emptyChips(),
    ...counts,
  });
  const sections: DemoSection[] = [];
  let cursor = 0.3;
  const at = (offset: number, play: () => void) => {
    audio.startSoundsAt(cursor + offset);
    play();
  };
  const section = (id: string, label: string, length: number, body: () => void) => {
    const start = cursor;
    body();
    sections.push({ id, label, start, end: start + length });
    cursor = start + length + SECTION_GAP;
  };

  section('chips', 'Mot chip moi loai: 5, 10, 50, 100', 4.4, () => {
    ([5, 10, 50, 100] as const).forEach((d, i) => at(i * 1.1, () => sounds.playChip(d)));
  });
  section('stack', 'Chip xep chong (settle) va truot tren da', 3.2, () => {
    at(0, () => sounds.playChipStack(10, 6));
    at(1.1, () => sounds.playChipStack(100, 5));
    at(2.2, () => sounds.playChipSlide(0, 0.45));
  });
  section('pot', 'Day pot (pot push)', 2.4, () => {
    at(0.1, () =>
      sounds.playPotPush([
        { chips: chips({ 5: 6, 10: 4, 50: 2, 100: 1 }), pan: -0.3 },
        { chips: chips({ 10: 3, 50: 3 }), pan: 0.4 },
      ]),
    );
  });
  section('allin', 'All-in', 2.4, () => {
    at(0.1, () => sounds.playAllIn(chips({ 10: 5, 50: 4, 100: 5 })));
  });
  section('shuffle', 'Tron bai, roi chia 4 la tu trai sang phai', 3.6, () => {
    at(0, () => sounds.playShuffle());
    [-0.85, -0.3, 0.3, 0.85].forEach((pan, i) =>
      at(1.5 + i * 0.4, () => sounds.playCardDeal(1, pan)),
    );
  });
  section('cards', 'Lat bai, up bai (muck), go check', 3.4, () => {
    at(0, () => sounds.playCardFlip());
    at(1.0, () => sounds.playMuck());
    at(2.2, () => sounds.playCheck());
  });
  section('hero', 'Den luot Hero', 1.2, () => {
    at(0.1, () => sounds.playHeroTurn());
  });
  section('timer', '3 tick cuoi, tick gap, het gio', 4.2, () => {
    [0, 1, 2].forEach((i) => at(i * 0.9, () => sounds.playTimerTick(false)));
    at(2.7, () => sounds.playTimerTick(true));
    at(3.2, () => sounds.playExpired());
  });
  section('drill', 'Drill: dung roi sai', 2.4, () => {
    at(0, () => sounds.playFeedback(true));
    at(1.2, () => sounds.playFeedback(false));
  });
  section('payout', 'Nhac thanh toan (payout)', 1.8, () => {
    at(0.1, () => sounds.playPayoutFanfare());
  });
  section('busy', 'Ban dong: 10 ghe cuoc trong 2 giay (limiter)', 4.5, () => {
    for (let seat = 0; seat < 10; seat++) {
      const pan = panForSeat(seat, 10);
      at(seat * 0.2, () =>
        seat % 3 === 0
          ? sounds.playAllIn(chips({ 10: 4, 50: 3, 100: 4 }), pan)
          : sounds.playChips(chips({ 5: 3, 10: 3, 50: 2, 100: 2 }), { pan }),
      );
    }
    at(2.0, () =>
      sounds.playPotPush([{ chips: chips({ 5: 20, 10: 15, 50: 10, 100: 8 }), pan: 0 }]),
    );
  });
  audio.startSoundsAt(null);
  return sections;
}

/** Total length to render, including the tail for reverb. */
export function demoLength(sections: readonly DemoSection[]): number {
  return (sections.at(-1)?.end ?? 0) + 2.5;
}
