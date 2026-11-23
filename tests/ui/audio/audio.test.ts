import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRng, emptyChips, type HandTimelineEvent } from '../../../src/engine';
import { AudioCore, MAX_AUDIO_VOICES } from '../../../src/ui/audio/AudioCore';
import { TableSounds } from '../../../src/ui/audio/TableSounds';
import { DrillSoundController } from '../../../src/ui/drill/sound';
import { SandboxAudioEngine } from '../../../src/ui/sandbox/audio';
import type { AudioSettings } from '../../../src/ui/sandbox/types';
import { audioEnvironment, mockBrowserTimer } from './fakeAudio';

const settings: AudioSettings = { muted: false, chips: 75, cards: 60, timer: 50, music: 0 };
const empty = emptyChips();
const seed = createRng('audio-regression');

function action(
  action: Extract<HandTimelineEvent, { type: 'player-action' }>['action'],
  isAllIn = false,
): HandTimelineEvent {
  return {
    type: 'player-action',
    street: 'flop',
    playerId: 'ca',
    action,
    isAllIn,
    addedAmount: action.type === 'bet' ? action.amount : 0,
    newStreetContribution: 0,
    newCurrentBet: 0,
    fromOutOfTurn: false,
  };
}

function deferredOperation() {
  let finish!: () => void;
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('shared audio graph', () => {
  it('unlocks lazily, tolerates unsupported or blocked Web Audio, and closes the graph', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    sounds.playChip(50);
    audio.updateSettings(settings);
    expect(env.AudioContextMock).not.toHaveBeenCalled();
    expect(env.nodes).toHaveLength(0);

    vi.stubGlobal('window', {});
    expect(audio.unlockFromUserGesture()).toBe(false);
    vi.stubGlobal('window', {
      AudioContext: class {
        constructor() {
          throw new Error('denied');
        }
      },
    });
    expect(audio.unlockFromUserGesture()).toBe(false);
    vi.stubGlobal('window', { webkitAudioContext: env.AudioContextMock });
    expect(audio.unlockFromUserGesture()).toBe(true);
    const [glue, limiter] = env.context.createDynamicsCompressor.mock.results.map(
      ({ value }) => value,
    );
    expect(glue.connect).toHaveBeenCalledWith(limiter);
    expect(limiter.connect).toHaveBeenCalledWith(env.gains[0]);
    expect(glue.ratio.value).toBeGreaterThan(1);
    expect(limiter.ratio.value).toBeGreaterThan(glue.ratio.value);
    expect(env.gains[0]!.connect).toHaveBeenCalledWith(env.shapers[0]);
    expect(env.shapers[0]!.connect).toHaveBeenCalledWith(env.context.destination);
    expect(Math.max(...env.shapers[0]!.curve!)).toBeLessThanOrEqual(0.9);
    expect(env.gains.slice(1, 6).every(({ connect }) => connect.mock.calls[0]?.[0] === glue)).toBe(
      true,
    );
    // Reverb: a generated impulse response, built once, sits between the sends and the glue.
    expect(env.convolvers).toHaveLength(1);
    expect(env.convolvers[0]!.buffer).not.toBeNull();

    sounds.playChip(50);
    audio.dispose();
    expect(env.liveVoices()).toHaveLength(0);
    expect(env.context.close).toHaveBeenCalledTimes(1);
    expect(env.nodes.every((node) => node.disconnect.mock.calls.length === 1)).toBe(true);
    expect(env.listeners.get('visibilitychange')?.size).toBe(0);
  });

  it('maps channel sliders, clears scheduled audio on mute or hide, and resumes without replaying it', async () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    const [master, music, chips, cards, timer, ui] = env.gains.map(({ gain }) => gain);
    expect([
      master!.value,
      music!.value,
      chips!.value,
      cards!.value,
      timer!.value,
      ui!.value,
    ]).toEqual([1, 0, 0.165, 0.132, 0.11, 0.165]);
    sounds.playCardDeal(3);
    expect(env.liveVoices()).toHaveLength(9);
    expect(env.panners[0]!.connect).toHaveBeenCalledWith(env.gains[3]);
    audio.updateSettings({ ...settings, muted: true });
    expect(master!.value).toBe(0);
    expect(env.liveVoices()).toHaveLength(0);
    expect(env.voices.every((voice) => voice.stop.mock.lastCall?.length === 0)).toBe(true);
    sounds.playChip(5);
    expect(env.voices).toHaveLength(9);

    audio.updateSettings({ ...settings, cards: 0 });
    expect(cards!.value).toBe(0);
    sounds.playCardDeal();
    expect(env.voices).toHaveLength(9);
    sounds.playCheck();
    sounds.playTimerTick(true);
    expect(env.liveVoices()).toHaveLength(5);
    env.setHidden(true);
    expect(master!.value).toBe(0);
    expect(env.context.suspend).toHaveBeenCalledOnce();
    expect(env.context.state).toBe('suspended');
    expect(env.liveVoices()).toHaveLength(0);
    sounds.playChip(100);
    expect(env.voices).toHaveLength(14);
    await Promise.resolve();
    env.setHidden(false);
    expect(env.context.resume).toHaveBeenCalledOnce();
    expect(env.context.state).toBe('running');
    await Promise.resolve();
    expect(env.voices).toHaveLength(14);
    sounds.playChip(100);
    expect(master!.value).toBe(1);
    expect(env.liveVoices()).toHaveLength(2);
    audio.dispose();
  });

  it('silences buses with non-finite volume levels', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    sounds.playChip(5);
    expect(env.liveVoices()).toHaveLength(2);

    audio.updateSettings({ ...settings, chips: NaN, cards: Infinity, timer: -Infinity });
    expect(env.gains.slice(2, 6).map(({ gain }) => gain.value)).toEqual([0, 0, 0, 0]);
    expect(env.liveVoices()).toHaveLength(0);
    sounds.playChip(100);
    sounds.playCardDeal();
    sounds.playTimerTick(true);
    sounds.playOutOfTurn();
    expect(env.voices).toHaveLength(2);
    audio.dispose();
  });

  it('queues only the first eight cues while gesture resume is pending', async () => {
    const env = audioEnvironment({ state: 'suspended' });
    const resume = deferredOperation();
    env.context.resume.mockReturnValueOnce(resume.promise);
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    for (let i = 0; i < 8; i++) sounds.playTimerTick(false);
    sounds.playTimerTick(true);
    sounds.playOutOfTurn();
    expect(env.voices).toHaveLength(0);

    env.context.state = 'running';
    resume.finish();
    await resume.promise;
    expect(env.oscillators).toHaveLength(8);
    expect(
      env.oscillators.every((osc) => osc.frequency.setValueAtTime.mock.calls[0]?.[0] === 780),
    ).toBe(true);
    audio.dispose();
  });

  it('waits for a pending suspend, discards pre-hide cues, and retries a failed visibility resume on gesture', async () => {
    const env = audioEnvironment({ state: 'suspended' });
    const firstResume = deferredOperation();
    const suspend = deferredOperation();
    env.context.resume
      .mockReturnValueOnce(firstResume.promise)
      .mockRejectedValueOnce(new Error('blocked'));
    env.context.suspend.mockReturnValueOnce(suspend.promise);
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    sounds.playTimerTick(false);
    env.setHidden(true);
    env.setHidden(false);
    sounds.playTimerTick(false);
    expect(env.context.suspend).toHaveBeenCalledOnce();
    expect(env.context.resume).toHaveBeenCalledOnce();

    suspend.finish();
    await suspend.promise;
    expect(env.context.resume).toHaveBeenCalledTimes(2);
    sounds.playTimerTick(false);
    await Promise.resolve();
    expect(env.context.state).toBe('suspended');
    expect(env.voices).toHaveLength(0);

    expect(audio.unlockFromUserGesture()).toBe(true);
    firstResume.finish();
    await firstResume.promise;
    expect(env.context.resume).toHaveBeenCalledTimes(3);
    expect(env.voices).toHaveLength(0);
    sounds.playTimerTick(true);
    expect(env.oscillators).toHaveLength(1);
    audio.dispose();
  });

  it('ignores an old suspend completion after disposal and re-unlock', async () => {
    const env = audioEnvironment();
    const suspend = deferredOperation();
    env.context.suspend.mockReturnValueOnce(suspend.promise);
    const audio = new AudioCore(settings, seed);
    audio.unlockFromUserGesture();
    env.setHidden(true);
    env.setHidden(false);
    audio.dispose();
    expect(env.context.close).toHaveBeenCalledOnce();
    expect(env.listeners.get('visibilitychange')?.size).toBe(0);
    expect(audio.unlockFromUserGesture()).toBe(true);

    suspend.finish();
    await suspend.promise;
    expect(env.context.resume).not.toHaveBeenCalled();
    expect(env.contexts[1]!.state).toBe('running');
    expect(env.listeners.get('visibilitychange')?.size).toBe(1);
    audio.dispose();
  });

  it('reuses a single noise buffer and plays when stereo panning is unavailable', () => {
    const env = audioEnvironment({ stereo: false });
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    sounds.playChip(5);
    sounds.playCardDeal(2);
    expect(env.panners).toHaveLength(0);
    // One mono noise buffer plus one stereo impulse response, each built once.
    expect(env.context.createBuffer).toHaveBeenCalledTimes(2);
    expect(env.bufferSources).toHaveLength(7);
    expect(env.bufferSources.every(({ buffer }) => buffer === env.bufferSources[0]!.buffer)).toBe(
      true,
    );
    expect(env.liveVoices()).toHaveLength(8);
    audio.dispose();
  });

  it('schedules distinct soft chords ahead and clears their timer and voices on mute, hide, zero and dispose', async () => {
    const timer = mockBrowserTimer('interval');
    const env = audioEnvironment();
    const audio = new AudioCore({ ...settings, music: 40 }, seed);
    expect(timer.count()).toBe(0);
    audio.unlockFromUserGesture();
    expect(timer.count()).toBe(1);
    expect(env.gains[1]!.gain.value).toBeCloseTo(0.088);
    expect(env.oscillators).toHaveLength(4);
    const first = env.oscillators[0]!.frequency.setValueAtTime.mock.calls[0]!;
    expect(first[1]).toBeGreaterThan(env.context.currentTime);
    expect(env.filters.every(({ type }) => type === 'lowpass')).toBe(true);
    env.advanceTo(4.9);
    expect(timer.setTimer).toHaveBeenCalledWith(expect.any(Function), 125);
    timer.fire();
    expect(env.oscillators).toHaveLength(8);
    const second = env.oscillators[4]!.frequency.setValueAtTime.mock.calls[0]!;
    expect(second[0]).not.toBe(first[0]);
    expect(second[1]).toBeCloseTo(first[1] + 5.2);
    expect(env.liveVoices()).toHaveLength(8);

    audio.updateSettings({ ...settings, muted: true, music: 40 });
    expect(timer.count()).toBe(0);
    expect(env.liveVoices()).toHaveLength(0);
    timer.fire();
    expect(env.oscillators).toHaveLength(8);
    audio.updateSettings({ ...settings, music: 40 });
    expect(env.liveVoices()).toHaveLength(4);
    env.setHidden(true);
    expect(timer.count()).toBe(0);
    expect(env.liveVoices()).toHaveLength(0);
    const beforeShow = env.oscillators.length;
    timer.fire();
    expect(env.oscillators).toHaveLength(beforeShow);
    await Promise.resolve();
    env.setHidden(false);
    expect(env.liveVoices()).toHaveLength(4);
    audio.updateSettings(settings);
    expect(timer.count()).toBe(0);
    expect(env.liveVoices()).toHaveLength(0);
    audio.updateSettings({ ...settings, music: 40 });
    audio.dispose();
    expect(env.liveVoices()).toHaveLength(0);
    expect(timer.count()).toBe(0);
    expect(env.context.close).toHaveBeenCalledOnce();
  });
});

describe('table sound recipes', () => {
  it('gives each denomination its own partials, brightness, weight and decay', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    for (const denomination of [5, 10, 50, 100] as const) sounds.playChip(denomination);
    // Each chip: one modal voice (brightness + 4 inharmonic partials) and one body thud.
    const modes = [0, 1, 2, 3].map((chip) =>
      env.filters
        .slice(chip * 5, chip * 5 + 5)
        .map((filter) => filter.frequency.setValueAtTime.mock.calls[0]![0]),
    );
    expect(modes.every((set) => set.slice(1).every((f, i, a) => i === 0 || f > a[i - 1]!))).toBe(
      true,
    );
    expect(new Set(modes.map((set) => set.join())).size).toBe(4);
    const brightness = modes.map((set) => set[0]!);
    const firstPartial = modes.map((set) => set[1]!);
    expect(brightness).toEqual([...brightness].sort((a, b) => b - a));
    expect(firstPartial).toEqual([...firstPartial].sort((a, b) => b - a));
    const thuds = env.oscillators.map((osc) => osc.frequency.setValueAtTime.mock.calls[0]![0]);
    expect(thuds).toEqual([...thuds].sort((a, b) => b - a));
    expect(new Set(thuds).size).toBe(4);
    const lengths = env.oscillators.map(
      (osc) => osc.stop.mock.calls[0]![0]! - osc.start.mock.calls[0]![0]!,
    );
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(new Set(lengths).size).toBe(4);
    const decays = env.gains
      .filter((gain) => gain.gain.exponentialRampToValueAtTime.mock.calls.length > 0)
      .map((gain) => gain.gain.exponentialRampToValueAtTime.mock.calls[0]![1]);
    expect(decays.length).toBeGreaterThan(8);
    audio.dispose();
  });

  it('uses every real chip in a small cascade and scales larger piles within the voice budget', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    const startTimes = () => env.bufferSources.map((source) => source.start.mock.calls[0]![0]!);
    const duration = (times: number[]) => times.at(-1)! - times[0]!;
    sounds.playChips({ ...empty, 50: 1 });
    expect(startTimes()).toHaveLength(1);
    env.advanceTo(1);
    sounds.playChips({ ...empty, 5: 1, 10: 3 });
    const small = startTimes().slice(1);
    expect(small).toHaveLength(4);
    expect(duration(small)).toBeGreaterThan(0.09);
    const brightnessOf = (filters: typeof env.filters) =>
      filters
        .filter((_, i) => i % 5 === 0)
        .map((filter) => filter.frequency.setValueAtTime.mock.calls[0]![0])
        .sort((a, b) => a - b);
    expect(brightnessOf(env.filters.slice(5))).toEqual([4500, 4500, 4500, 5600]);

    env.advanceTo(2);
    sounds.playChips({ ...empty, 10: 14 });
    const medium = startTimes().slice(5);
    expect(medium).toHaveLength(12);
    env.advanceTo(3);
    sounds.playChips({ ...empty, 5: 97, 10: 1, 50: 1, 100: 1 });
    const large = startTimes().slice(17);
    expect(large).toHaveLength(12);
    expect(duration(large)).toBeGreaterThan(duration(medium));
    expect(duration(medium)).toBeGreaterThan(duration(small));
    expect(new Set(brightnessOf(env.filters.slice(-60))).size).toBe(4);
    for (let i = 0; i < 6; i++) sounds.playPotPush([{ chips: { ...empty, 5: 100 }, pan: 0 }]);
    expect(env.liveVoices().length).toBeLessThanOrEqual(MAX_AUDIO_VOICES);
    sounds.playTimerTick(true);
    expect(env.oscillators.at(-1)!.frequency.setValueAtTime.mock.calls[0]![0]).toBe(1050);
    audio.dispose();
  });

  it('keeps timer and UI voices available after saturating the chips bus', () => {
    const env = audioEnvironment();
    const audio = new AudioCore(settings, seed);
    const sounds = new TableSounds(audio, seed);
    audio.unlockFromUserGesture();
    for (let i = 0; i < 40; i++) sounds.playChip(5);
    expect(env.liveVoices()).toHaveLength(MAX_AUDIO_VOICES - 8);

    sounds.playTimerTick(true);
    expect(env.panners.at(-1)!.connect).toHaveBeenCalledWith(env.gains[4]);
    sounds.playOutOfTurn();
    for (const panner of env.panners.slice(-2)) {
      expect(panner.connect).toHaveBeenCalledWith(env.gains[5]);
    }
    expect(env.liveVoices()).toHaveLength(MAX_AUDIO_VOICES - 5);
    audio.dispose();
  });
});

describe('shared audio adapters', () => {
  it('maps check, exact bet chips, all-in, card deal and split payouts, with dedup and seat pan', async () => {
    const env = audioEnvironment();
    const audio = new SandboxAudioEngine(settings);
    audio.setSeatPan({ ca: -0.7, nong: 0.8 });
    audio.unlockFromUserGesture();
    const frequencies = () =>
      env.oscillators.map((osc) => osc.frequency.setValueAtTime.mock.calls[0]![0]);
    const shipment = { ...empty, 100: 1 };

    const check = action({ type: 'check' });
    expect(audio.playTimelineEventOnce('check', check)).toBe(true);
    // Two knuckle taps: two body thuds and two resonant wood taps.
    expect(frequencies()).toHaveLength(2);
    expect(env.bufferSources).toHaveLength(2);
    const [first, second] = env.bufferSources.map((s) => s.start.mock.calls[0]![0]!);
    expect(second! - first!).toBeGreaterThan(0.09);
    expect(new Set(env.panners.map(({ pan }) => pan.value))).toEqual(new Set([-0.7]));
    expect(audio.playTimelineEventOnce('check', check)).toBe(false);
    expect(env.voices).toHaveLength(4);

    audio.playTimelineEventOnce('bet', action({ type: 'bet', amount: 100, chips: shipment }));
    // One 100-chip: its own body thud.
    expect(frequencies().slice(2)).toEqual([270]);
    const beforeAllIn = env.oscillators.length;
    audio.playTimelineEventOnce('all-in', action({ type: 'call', chips: shipment }, true));
    expect(frequencies()[beforeAllIn]).toBe(118);
    expect(
      frequencies()
        .slice(beforeAllIn + 1)
        .every((f) => f === 270),
    ).toBe(true);

    const beforeCards = env.bufferSources.length;
    audio.playTimelineEventOnce('flop', {
      type: 'street-dealt',
      street: 'flop',
      cards: [
        { rank: 14, suit: 's' },
        { rank: 13, suit: 'c' },
        { rank: 2, suit: 'd' },
      ],
    });
    const cards = env.bufferSources.slice(beforeCards);
    expect(cards).toHaveLength(9);
    const starts = cards.map((source) => source.start.mock.calls[0]![0]!);
    expect(starts[6]! - starts[0]!).toBeCloseTo(0.18);

    const beforePayout = env.voices.length;
    const beforePayoutPanners = env.panners.length;
    audio.playTimelineEventOnce('fold-win', { type: 'fold-win', winnerId: 'ca', amount: 110 });
    audio.playTimelineEventOnce('paid', {
      type: 'payout-settled',
      transfers: [
        { playerId: 'ca', chips: shipment, amount: 100 },
        { playerId: 'nong', chips: { ...empty, 10: 1 }, amount: 10 },
      ],
    });
    await Promise.resolve();
    expect(env.voices.length - beforePayout).toBeGreaterThanOrEqual(8);
    const payoutPans = new Set(env.panners.slice(beforePayoutPanners).map(({ pan }) => pan.value));
    expect(payoutPans.has(-0.7) && payoutPans.has(0.8)).toBe(true);
    const beforeCue = env.oscillators.length;
    audio.playHeroTurnCue();
    // Two soft bells: fundamental plus a quiet upper partial each.
    expect(frequencies().slice(beforeCue)).toHaveLength(4);
    expect(frequencies()[beforeCue]).toBe(523.25);
    audio.dispose();
  });

  it('plays an isolated fold win as an amount-scaled slide without inventing chip denominations', async () => {
    const env = audioEnvironment();
    const audio = new SandboxAudioEngine(settings);
    audio.setSeatPan({ ca: -0.7 });
    audio.unlockFromUserGesture();
    audio.playTimelineEventOnce('fold-win', { type: 'fold-win', winnerId: 'ca', amount: 500 });
    await Promise.resolve();
    expect(env.oscillators).toHaveLength(0);
    expect(env.bufferSources).toHaveLength(2);
    expect(env.bufferSources[0]!.stop.mock.calls[0]![0]).toBeGreaterThan(0.45);
    expect(env.panners.map(({ pan }) => pan.value)).toEqual([-0.7, -0.7]);
    audio.dispose();
  });

  it('maps fold, chip exchange, and an uncalled refund while payout pending stays silent', () => {
    const env = audioEnvironment();
    const audio = new SandboxAudioEngine(settings);
    audio.setSeatPan({ ca: -0.7, nong: 0.8 });
    audio.unlockFromUserGesture();
    audio.playTimelineEventOnce('fold', action({ type: 'fold' }));
    // Muck toss: skid, felt rub, soft landing tap and a flutter, all at the folder's seat.
    expect(env.bufferSources).toHaveLength(4);
    expect(env.panners.map(({ pan }) => pan.value)).toEqual(Array<number>(4).fill(-0.7));

    const exchange = {
      type: 'chip-exchange',
      street: 'flop',
      fromPlayerId: 'ca',
      target: { kind: 'player', playerId: 'nong' },
      give: { ...empty, 10: 1 },
      receive: { ...empty, 5: 2 },
    } as const;
    audio.playTimelineEventOnce('player-exchange', exchange);
    const startTimes = env.bufferSources.slice(4).map((source) => source.start.mock.calls[0]![0]!);
    expect(startTimes).toHaveLength(3);
    expect(startTimes[1]! - startTimes[0]!).toBeCloseTo(0.085);
    expect(env.panners.slice(4).map(({ pan }) => pan.value)).toEqual([
      ...Array<number>(2).fill(-0.7),
      ...Array<number>(4).fill(0.8),
    ]);
    audio.playTimelineEventOnce('pot-exchange', { ...exchange, target: { kind: 'pot' } });
    expect(env.panners.slice(-4).map(({ pan }) => pan.value)).toEqual(Array<number>(4).fill(0));

    const beforeRefund = env.voices.length;
    audio.playTimelineEventOnce('refund', {
      type: 'uncalled-refund',
      street: 'flop',
      playerId: 'nong',
      amount: 50,
      chips: { ...empty, 50: 1 },
    });
    expect(env.voices.slice(beforeRefund)).toHaveLength(2);
    expect(env.filters.at(-5)!.frequency.setValueAtTime.mock.calls[0]?.[0]).toBe(3300);
    expect(env.panners.slice(-2).map(({ pan }) => pan.value)).toEqual([0.8, 0.8]);

    const beforePending = env.voices.length;
    expect(
      audio.playTimelineEventOnce('pending', {
        type: 'payout-pending',
        requiredPayouts: [{ playerId: 'ca', amount: 100 }],
        reason: 'insufficient-pot-denominations',
      }),
    ).toBe(true);
    expect(env.voices).toHaveLength(beforePending);
    audio.dispose();
  });

  it('unlocks Drill 2D only in its native gesture, keeps cue dedup, and releases the idle graph', () => {
    const timer = mockBrowserTimer('timeout');
    const env = audioEnvironment();
    const audio = new DrillSoundController();
    audio.play({ kind: 'tick' });
    env.click(false);
    env.click(true, false);
    expect(env.AudioContextMock).not.toHaveBeenCalled();
    env.click(true);
    expect(env.AudioContextMock).toHaveBeenCalledOnce();
    audio.play({ kind: 'correct' }, 'attempt');
    audio.play({ kind: 'correct' }, 'attempt');
    expect(env.oscillators).toHaveLength(4);
    audio.setMuted(true);
    expect(env.liveVoices()).toHaveLength(0);
    audio.setMuted(false);
    audio.play({ kind: 'tick' });
    expect(env.liveVoices()).toHaveLength(1);
    expect(timer.setTimer).toHaveBeenLastCalledWith(expect.any(Function), 60_000);
    timer.fire();
    expect(env.context.close).toHaveBeenCalledOnce();
    expect(env.liveVoices()).toHaveLength(0);
    audio.dispose();
  });

  it('unlocks only the controller bound to the clicked shell and removes the shared listeners on final disposal', () => {
    const timer = mockBrowserTimer('timeout');
    const env = audioEnvironment();
    const shellA = env.drillShell();
    const shellB = env.drillShell();
    const a = new DrillSoundController(shellA);
    const b = new DrillSoundController(shellB);
    const gestureListeners = [...env.doc.addEventListener.mock.calls];
    expect(gestureListeners).toEqual([
      ['click', expect.any(Function), true],
      ['keydown', expect.any(Function), true],
    ]);

    env.click(shellA);
    expect(env.AudioContextMock).toHaveBeenCalledOnce();
    b.play({ kind: 'correct' });
    expect(env.voices).toHaveLength(0);
    a.play({ kind: 'tick' });
    expect(env.oscillators).toHaveLength(1);

    env.click(shellB);
    expect(env.AudioContextMock).toHaveBeenCalledTimes(2);
    b.play({ kind: 'correct' });
    expect(env.oscillators).toHaveLength(5);
    expect(timer.count()).toBe(2);
    a.dispose();
    expect(env.contexts[0]!.close).toHaveBeenCalledOnce();
    expect(env.liveVoices()).toHaveLength(4);
    expect(timer.count()).toBe(1);
    for (const [name] of gestureListeners) expect(env.listeners.get(name)?.size).toBe(1);

    b.dispose();
    expect(env.contexts[1]!.close).toHaveBeenCalledOnce();
    expect(timer.count()).toBe(0);
    expect(env.liveVoices()).toHaveLength(0);
    expect(
      env.doc.removeEventListener.mock.calls.filter(([name]) => name !== 'visibilitychange'),
    ).toEqual(gestureListeners);
    expect([...env.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
    env.click(shellA);
    expect(env.AudioContextMock).toHaveBeenCalledTimes(2);
  });
});
