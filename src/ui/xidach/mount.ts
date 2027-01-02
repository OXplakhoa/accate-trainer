import type { RivalId } from '../../engine';
import { formatHandEvaluationVi, type BotStyle, type DealerMode, type SeatId } from '../../xidach';
import { audio, closeAudio, setMuted } from '../clayTable/audio';
import { loadSandboxSettings } from '../sandbox/settings';
import { cardBack } from '../clayTable/backs';
import { chipGeo, loadClay, shX, shY } from '../clayTable/clay';
import { setAmbRoom, setSound, stopSound, table as snd } from '../clayTable/sound';
import { say, setVoices, speaks, stopVoices } from '../clayTable/voice';
import { setSkin } from '../drill3d/scene/skin';
import { formatChipsEv, formatEv, formatPct } from './adviceHelper';
import { ROOMS } from '../table3d/cast';
import { keepKeyboardFocus } from '../table3d/keyboardFocus';
import type { XidachController } from './controller';
import { createXidachScene } from './scene';
import { XIDACH_SHELL } from './shell';
import {
  BET_PRESETS,
  HERO_SEAT_ID,
  seatNameVi,
  type DisplayedSeat,
  type ForcedHandKind,
  type PlaybackStep,
  type XidachDisplayState,
} from './types';
import './xidach.css';

export interface XidachTableMount {
  setReduced(v: boolean): void;
  dispose(): void;
}

const ROOM_KEY = 'accate-trainer:xidach-room:v1';

function loadRoom(): string {
  try {
    const saved = window.localStorage.getItem(ROOM_KEY);
    if (ROOMS.some(([id]) => id === saved)) return saved!;
  } catch {
    // storage blocked: start in the first room
  }
  return ROOMS[0]![0];
}

function saveRoom(id: string): void {
  try {
    window.localStorage.setItem(ROOM_KEY, id);
  } catch {
    // storage blocked: the room just is not remembered
  }
}

const FORCED_OPTIONS: readonly (readonly [ForcedHandKind, string])[] = [
  ['none', 'Ngẫu nhiên'],
  ['xi-ban', 'Xì bàn'],
  ['xi-dach', 'Xì dách'],
  ['ngu-linh', 'Ngũ linh'],
  ['dealer-16', 'Cái 16'],
  ['dealer-18', 'Cái 18'],
];

const BOT_STYLE_OPTIONS: readonly (readonly [BotStyle, string])[] = [
  ['cautious', 'Nhát'],
  ['balanced', 'Thường'],
  ['bold', 'Liều'],
];

const DEALER_MODE_OPTIONS: readonly (readonly [DealerMode, string])[] = [
  ['rotate', 'Xoay'],
  ['fixed', 'Cố định'],
];

const SEAT_COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const ROUNDS_PER_DEALER = [1, 2, 3, 5] as const;
const MULTIPLIERS = [2, 3] as const;
const SPEEDS = [0.5, 1, 1.5, 2] as const;
const EV_TOAST_MS = 3800;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

export async function mountXidachTable(
  host: HTMLElement,
  options: {
    /** the game itself: the owner keeps it, so leaving the tab only takes the 3D table away */
    readonly controller: XidachController;
    readonly reduced: boolean;
    readonly onWebglFailed: () => void;
  },
  cancelled: AbortSignal,
): Promise<XidachTableMount | null> {
  await loadClay();
  if (cancelled.aborted) return null;

  const root = document.createElement('div');
  root.className = 'xd-root';
  root.dataset.load = '1';
  root.innerHTML = XIDACH_SHELL;
  host.append(root);

  const $ = <E extends HTMLElement = HTMLElement>(id: string) => root.querySelector<E>(`#${id}`)!;

  const life = new AbortController();
  const signal = life.signal;
  const timers = new Set<number>();
  let gone = false;
  let roomId = loadRoom();
  // The app's own mute setting counts here too.
  const saved = loadSandboxSettings().settings;
  const savedMute = saved.audio.muted;
  let reduced = options.reduced || saved.reducedMotion;
  let roomSoundOn = !savedMute;
  let oddsOpen = false;
  let oddsFull = false;
  let shuffling = false;
  let toastTimer = 0;

  const wait = (fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!gone) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const ctrl = options.controller;
  let lastFeedbackId = ctrl.getState().feedback?.id ?? 0; // already read before the tab was left

  // Install shared clay skin before building the 3D scene and piles.
  setSkin({ clay: true, cardBack, chip: chipGeo, shoulderX: shX, shoulderY: shY });
  setMuted(savedMute);

  const rivalsOf = (st: XidachDisplayState): RivalId[] =>
    st.seats.filter((s) => !s.isHero).map((s) => s.seatId as RivalId);

  let currentRivalKey = rivalsOf(ctrl.getState()).join(',');

  const makeScene = () =>
    createXidachScene({
      el: $('xd-stage'),
      initialRivals: rivalsOf(ctrl.getState()),
      reduced,
      onSeatClick(seatId) {
        const st = ctrl.getState();
        if (!st.canHeroAct || !st.checkableSeatIds.includes(seatId)) return;
        ctrl.performHeroAction({ type: 'check', targetSeatIds: [seatId] });
        stepWaitUntil = 0;
        paint();
      },
      onGlState(gl) {
        root.dataset.gl = gl;
        if (gl === 'dead') options.onWebglFailed();
        $('xd-loading').textContent =
          gl === 'lost' ? 'Card đồ họa vừa ngắt, đang bày lại bàn' : 'Đang bày bàn';
      },
    });
  let scene: ReturnType<typeof makeScene>;
  try {
    scene = makeScene();
    scene.tabletop.setSpeed(ctrl.getState().appliedSettings.animSpeed);
  } catch (error) {
    setSkin(null); // no WebGL: the next table must not inherit this one's look
    throw error;
  }

  scene.setRoom(roomId);
  setAmbRoom(roomId);

  const panOf = (seatId: string): number => {
    if (seatId === HERO_SEAT_ID) return 0;
    const g = scene.geometryOf(seatId);
    return g ? Math.max(-0.8, Math.min(0.8, g.characterPos[0] / 2.6)) : 0;
  };

  // --- Camera vertical shift so hero's cards sit cleanly above the bottom dock ---
  const updateCameraShift = () => {
    const W = host.clientWidth;
    const H = host.clientHeight;
    const tall = W < 761 && H > W;
    const yShift = tall
      ? Math.round(H * 0.16)
      : Math.min(92, Math.round(H * (H < 520 ? 0.11 : 0.14)));
    // The chance bar makes the dock about 203px tall; on a low window lift the cards clear of it.
    // The cards' near edge sits at 82.6% of the height before the shift.
    const lift =
      oddsOpen && !tall ? Math.max(0, Math.min(60, Math.round(H * 0.826 - yShift + 215 - H))) : 0;
    scene.setShift(0, yShift + lift);
  };
  updateCameraShift();
  window.addEventListener('resize', updateCameraShift, { signal });

  // --- Sound activation on first gesture ---
  // Load and decode now, without music: starting this on the first click left the first cards silent.
  setSound('ban');
  setVoices(true);
  for (const ev of ['pointerdown', 'keydown'] as const) {
    window.addEventListener(
      ev,
      (e) => {
        audio(); // a context made before any gesture stays suspended until it is resumed inside one
        // the music button decides for itself: starting here first would play a blip before it turns off
        if (e.target instanceof Element && e.target.closest('#xd-snd')) return;
        setSound(roomSoundOn ? 'phong' : 'ban');
      },
      { once: true, capture: true, signal },
    );
  }

  $('xd-snd').setAttribute('aria-pressed', String(roomSoundOn));
  $('xd-snd').addEventListener(
    'click',
    () => {
      roomSoundOn = !roomSoundOn;
      if (roomSoundOn) setMuted(false); // asking for music while muted means: sound on
      $('xd-snd').setAttribute('aria-pressed', String(roomSoundOn));
      setSound(roomSoundOn ? 'phong' : 'ban');
      setVoices(true);
      snd.playTick();
    },
    { signal },
  );

  // --- Chance bar toggle (OFF by default) ---
  $('xd-odds-toggle').addEventListener(
    'click',
    () => {
      oddsOpen = !oddsOpen;
      updateCameraShift();
      $('xd-odds-toggle').setAttribute('aria-pressed', String(oddsOpen));
      snd.playTick();
      paintOdds(ctrl.getState());
    },
    { signal },
  );
  $('xd-odds').addEventListener(
    'click',
    (e) => {
      if (!(e.target as Element).closest('#xd-odds-more')) return;
      oddsFull = !oddsFull;
      paintOdds(ctrl.getState());
      $('xd-odds-more').focus({ preventScroll: true });
    },
    { signal },
  );

  // --- Bet preset chips ---
  const betChipBtns = new Map<number, HTMLButtonElement>();
  for (const amount of BET_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `xd-chip c${amount}`;
    b.textContent = String(amount);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener(
      'click',
      () => {
        ctrl.setHeroBet(amount);
        snd.playChip(amount);
        paint();
      },
      { signal },
    );
    $('xd-bet-chips').append(b);
    betChipBtns.set(amount, b);
  }

  // --- Core action buttons ---
  $('xd-deal').addEventListener(
    'click',
    () => {
      if (shuffling) return;
      ctrl.startRound();
      stepWaitUntil = 0;
      paint();
    },
    { signal },
  );

  $('xd-hit').addEventListener(
    'click',
    () => {
      const st = ctrl.getState();
      if (!st.canHeroAct) return;
      ctrl.performHeroAction({ type: 'hit' });
      stepWaitUntil = 0;
      paint();
    },
    { signal },
  );

  $('xd-stand').addEventListener(
    'click',
    () => {
      const st = ctrl.getState();
      if (!st.canHeroAct || !st.legalActions.some((a) => a.type === 'stand')) return;
      ctrl.performHeroAction({ type: 'stand' });
      stepWaitUntil = 0;
      paint();
    },
    { signal },
  );

  $('xd-check-all').addEventListener(
    'click',
    () => {
      const st = ctrl.getState();
      if (!st.canHeroAct || !st.legalActions.some((a) => a.type === 'checkAll')) return;
      ctrl.performHeroAction({ type: 'checkAll' });
      stepWaitUntil = 0;
      paint();
    },
    { signal },
  );

  $('xd-next').addEventListener(
    'click',
    () => {
      if (shuffling || ctrl.getState().phase !== 'round-end') return;
      shuffling = true;
      $('xd-result').hidden = true;
      snd.playMuck(0);
      scene.wake(1400);
      scene.tabletop.playShuffle(
        performance.now(),
        () => {
          shuffling = false;
          ctrl.prepareNextRound();
          syncRivalsIfNeeded();
          paint();
        },
        () => snd.playShuffle(),
      );
    },
    { signal },
  );

  // --- Debug panel (protoPanel style) ---
  const debugWrap = $('xd-debug');
  const setDebugOpen = (open: boolean) => {
    debugWrap.dataset.open = open ? '1' : '0';
    $('xd-debug-toggle').setAttribute('aria-expanded', String(open));
  };
  $('xd-debug-toggle').addEventListener('click', () => setDebugOpen(true), { signal });
  $('xd-debug-close').addEventListener('click', () => setDebugOpen(false), { signal });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (e.key === '`' || e.code === 'Backquote') {
        e.preventDefault();
        setDebugOpen(debugWrap.dataset.open !== '1');
      }
    },
    { signal },
  );

  const debugRefreshers: (() => void)[] = [];
  const addSegGroup = <T extends string | number>(
    title: string,
    items: readonly (readonly [T, string])[],
    getVal: () => T,
    onPick: (val: T) => void,
    note?: string,
  ) => {
    const group = document.createElement('div');
    group.className = 'xd-dbg-group';
    const label = document.createElement('div');
    label.className = 'xd-dbg-label';
    const tSpan = document.createElement('span');
    tSpan.textContent = title;
    label.append(tSpan);
    if (note) {
      const nSpan = document.createElement('b');
      nSpan.textContent = note;
      label.append(nSpan);
    }
    const seg = document.createElement('div');
    seg.className = 'xd-dbg-seg';
    const buttons: { val: T; el: HTMLButtonElement }[] = [];
    for (const [val, text] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener(
        'click',
        () => {
          onPick(val);
          snd.playTick();
          syncRivalsIfNeeded();
          paint();
        },
        { signal },
      );
      seg.append(b);
      buttons.push({ val, el: b });
    }
    group.append(label, seg);
    $('xd-debug-body').append(group);
    debugRefreshers.push(() => {
      const cur = getVal();
      for (const b of buttons) {
        b.el.setAttribute('aria-pressed', String(b.val === cur));
      }
    });
  };

  addSegGroup(
    'Số ghế',
    SEAT_COUNTS.map((n) => [n, String(n)] as const),
    () => ctrl.getState().pendingSettings.seatCount,
    (seatCount) => ctrl.updateSettings({ seatCount }),
    'ván sau',
  );
  addSegGroup(
    'Nhà cái',
    DEALER_MODE_OPTIONS,
    () => ctrl.getState().pendingSettings.dealerMode,
    (dealerMode) => ctrl.updateSettings({ dealerMode }),
    'ván sau',
  );
  addSegGroup(
    'Ván mỗi cái',
    ROUNDS_PER_DEALER.map((n) => [n, String(n)] as const),
    () => ctrl.getState().pendingSettings.roundsPerDealer,
    (roundsPerDealer) => ctrl.updateSettings({ roundsPerDealer }),
    'ván sau',
  );
  addSegGroup(
    'Ăn Xì bàn',
    MULTIPLIERS.map((n) => [n, `${n}x`] as const),
    () => ctrl.getState().pendingSettings.xiBanMultiplier,
    (xiBanMultiplier) => ctrl.updateSettings({ xiBanMultiplier }),
    'ván sau',
  );
  addSegGroup(
    'Ăn Xì dách',
    MULTIPLIERS.map((n) => [n, `${n}x`] as const),
    () => ctrl.getState().pendingSettings.xiDachMultiplier,
    (xiDachMultiplier) => ctrl.updateSettings({ xiDachMultiplier }),
    'ván sau',
  );
  addSegGroup(
    'Kiểu bot',
    BOT_STYLE_OPTIONS,
    () => ctrl.getState().pendingSettings.botStyle,
    (botStyle) => ctrl.updateSettings({ botStyle }),
  );
  addSegGroup(
    'Tốc độ',
    SPEEDS.map((n) => [n, `${n}x`] as const),
    () => ctrl.getState().pendingSettings.animSpeed,
    (animSpeed) => {
      ctrl.updateSettings({ animSpeed });
      scene.tabletop.setSpeed(animSpeed);
    },
  );
  // Picking your own cards is for testing only, so players never see it.
  if (import.meta.env.DEV)
    addSegGroup(
      'Bài thử (ván sau)',
      FORCED_OPTIONS,
      () => ctrl.getState().pendingSettings.forcedHand,
      (forcedHand) => ctrl.updateSettings({ forcedHand }),
    );
  addSegGroup(
    'Phòng',
    ROOMS,
    () => roomId,
    (nextRoom) => {
      roomId = nextRoom;
      saveRoom(nextRoom);
      scene.setRoom(nextRoom);
      setAmbRoom(nextRoom);
    },
  );

  // Stop debug panel clicks from dragging the 3D stage underneath.
  const stopProp = (e: Event) => e.stopPropagation();
  for (const el of [debugWrap, $('xd-top-right'), $('xd-dock'), $('xd-result')]) {
    el.addEventListener('pointerdown', stopProp, { signal });
    el.addEventListener('wheel', stopProp, { signal });
  }

  // --- Rival seat plates (clickable when hero is dealer >= 16) ---
  // What a rival is doing or just did, shown on its plate until the next deal.
  const seatActs = new Map<string, 'think' | 'hit' | 'stand'>();
  const plateEls = new Map<
    SeatId,
    {
      root: HTMLButtonElement;
      name: HTMLElement;
      stack: HTMLElement;
      meta: HTMLElement;
    }
  >();

  const syncPlateElements = (seats: readonly DisplayedSeat[]) => {
    const rivalIds = new Set(seats.filter((s) => !s.isHero).map((s) => s.seatId));
    for (const [id, p] of plateEls) {
      if (!rivalIds.has(id)) {
        p.root.remove();
        plateEls.delete(id);
      }
    }
    for (const seat of seats) {
      if (seat.isHero || plateEls.has(seat.seatId)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xd-plate';
      btn.dataset.seatId = seat.seatId;
      btn.innerHTML =
        '<div class="xd-plate__top"><span class="xd-plate__name"></span><span class="xd-plate__stack"></span></div><div class="xd-plate__meta"></div>';
      btn.addEventListener(
        'click',
        () => {
          const st = ctrl.getState();
          if (!st.canHeroAct || !st.checkableSeatIds.includes(seat.seatId)) return;
          ctrl.performHeroAction({ type: 'check', targetSeatIds: [seat.seatId] });
          stepWaitUntil = 0;
          paint();
        },
        { signal },
      );
      $('xd-plates').append(btn);
      plateEls.set(seat.seatId, {
        root: btn,
        name: btn.querySelector('.xd-plate__name')!,
        stack: btn.querySelector('.xd-plate__stack')!,
        meta: btn.querySelector('.xd-plate__meta')!,
      });
    }
  };

  const syncRivalsIfNeeded = () => {
    const st = ctrl.getState();
    const rivals = rivalsOf(st);
    const key = rivals.join(',');
    if (key !== currentRivalKey) {
      currentRivalKey = key;
      scene.setRivals(rivals);
    }
  };

  // --- Chance bar above the buttons, like the poker table's (only on state/toggle changes) ---
  const gauge = (label: string, value: string, share: number | null, tone = '') =>
    `<div class="xd-gauge"${tone ? ` data-tone="${tone}"` : ''}><p>${label} <b>${value}</b></p>${
      share === null
        ? ''
        : `<div class="xd-rail"><i style="transform:scaleX(${Math.max(0, Math.min(1, share)).toFixed(4)})"></i></div>`
    }</div>`;

  const paintOdds = (st: XidachDisplayState) => {
    const box = $('xd-odds');
    const adv = st.advice;
    // Nothing to read outside the hero's turn, so the bar leaves instead of sitting empty.
    box.hidden = !oddsOpen || !adv;
    if (box.hidden || !adv) return;

    const bust = gauge('Rút quắc', formatPct(adv.bustProbability), adv.bustProbability, 'bad');
    let head: string;
    let more: string;
    if (adv.role === 'player') {
      const { stand, hit } = adv;
      head =
        (stand
          ? gauge('Dằn thắng', formatPct(stand.win), stand.win, adv.best === 'stand' ? 'best' : '')
          : '') +
        (hit
          ? gauge('Rút thắng', formatPct(hit.win), hit.win, adv.best === 'hit' ? 'best' : '')
          : '') +
        bust;
      const row = (name: string, o: NonNullable<typeof hit>) =>
        `<tr><td>${name}</td><td>${formatPct(o.win)}</td><td>${formatPct(o.push)}</td><td>${formatPct(o.lose)}</td><td>${formatEv(o.ev)}</td></tr>`;
      more = `<table class="xd-odds-table">
        <thead><tr><th></th><th>Thắng</th><th>Hòa</th><th>Thua</th><th>EV</th></tr></thead>
        <tbody>${stand ? row('Dằn', stand) : ''}${hit ? row('Rút', hit) : ''}</tbody>
      </table>`;
    } else {
      const { checkAllChips, hitChips } = adv;
      const both = checkAllChips !== null && hitChips !== null;
      head =
        (checkAllChips !== null
          ? gauge(
              'Xét hết',
              `${formatChipsEv(checkAllChips)} chip`,
              null,
              both && checkAllChips >= hitChips ? 'best' : '',
            )
          : '') +
        (hitChips !== null
          ? gauge(
              'Rút',
              `${formatChipsEv(hitChips)} chip`,
              null,
              both && hitChips > checkAllChips ? 'best' : '',
            )
          : '') +
        bust;
      const rows = adv.targets
        .map((t) => {
          const count = st.seats.find((s) => s.seatId === t.seatId)?.cardCount ?? 2;
          return `<tr><td>${seatNameVi(t.seatId)} (${count} lá)</td><td>${formatPct(t.check.win)} (${formatEv(t.check.ev)})</td><td>${
            t.hit ? `${formatPct(t.hit.win)} (${formatEv(t.hit.ev)})` : '—'
          }</td></tr>`;
        })
        .join('');
      more = `<table class="xd-odds-table">
        <thead><tr><th>Ghế</th><th>Xét ngay</th><th>Rút trước</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    }

    box.innerHTML = `${oddsFull ? `<div class="xd-odds-full">${more}</div>` : ''}<div class="xd-odds-head">${head}
      <button id="xd-odds-more" type="button" aria-expanded="${oddsFull}" aria-label="${
        oddsFull ? 'Thu gọn xác suất' : 'Mở hết xác suất'
      }"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"></path></svg></button></div>`;
  };

  // --- Show short EV feedback toast after hero decisions ---
  const showFeedbackToast = (st: XidachDisplayState) => {
    const fb = st.feedback;
    if (!fb && st.phase === 'betting') $('xd-ev-toast').hidden = true; // last round's verdict
    if (!fb || fb.id === lastFeedbackId) return;
    lastFeedbackId = fb.id;
    const el = $('xd-ev-toast');
    el.textContent = fb.text;
    el.dataset.good = fb.good ? '1' : '0';
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = wait(() => {
      el.hidden = true;
    }, EV_TOAST_MS);
  };

  // --- Paint DOM from controller state ---
  const keepFocus = keepKeyboardFocus(root, ['xd-deal', 'xd-hit', 'xd-next'], signal);
  const paint = () => {
    const st = ctrl.getState();
    syncPlateElements(st.seats);
    scene.setCheckableSeats(st.canHeroAct ? st.checkableSeatIds : []);
    scene.syncState(st, performance.now());

    // Hero status bar
    const hero = st.seats.find((s) => s.isHero);
    const dealerProgress =
      st.dealerMode === 'rotate'
        ? `Cái · ván ${st.dealerRoundIndex}/${st.roundsPerDealer}`
        : 'Nhà cái';

    $('xd-hero-stack').textContent = `Chip ${hero?.stack ?? 0}`;
    const roleEl = $('xd-hero-role');
    if (hero?.isDealer) {
      roleEl.textContent = dealerProgress;
      roleEl.hidden = false;
    } else if (hero && hero.bet > 0) {
      roleEl.textContent = `Cược ${hero.bet}`;
      roleEl.hidden = false;
    } else if (st.phase === 'betting' && st.heroBet > 0) {
      roleEl.textContent = `Cược ${st.heroBet}`;
      roleEl.hidden = false;
    } else {
      roleEl.hidden = true;
    }

    const totalEl = $('xd-hero-total');
    if (hero?.evaluation) {
      totalEl.textContent = formatHandEvaluationVi(hero.evaluation);
      totalEl.dataset.tone =
        hero.evaluation.category === 'xi-ban' ||
        hero.evaluation.category === 'xi-dach' ||
        hero.evaluation.category === 'ngu-linh'
          ? 'special'
          : hero.evaluation.isBust
            ? 'bust'
            : '';
      totalEl.hidden = false;
    } else {
      totalEl.hidden = true;
    }

    // Rebuy notice
    const rebuyEl = $('xd-rebuy');
    if (st.rebuyNotice && st.phase === 'betting') {
      rebuyEl.textContent = st.rebuyNotice;
      rebuyEl.hidden = false;
    } else {
      rebuyEl.hidden = true;
    }

    // Pre-round betting bar
    const inBetting = st.phase === 'betting' && !shuffling;
    $('xd-bet-bar').hidden = !inBetting;
    if (inBetting) {
      const heroIsDealer = st.dealerSeatId === HERO_SEAT_ID;
      $('xd-bet-chips').hidden = heroIsDealer;
      const heroStack = hero?.stack ?? 0;
      for (const [amt, btn] of betChipBtns) {
        btn.disabled = amt > heroStack;
        btn.setAttribute('aria-pressed', String(!heroIsDealer && st.heroBet === amt));
      }
      $('xd-deal').textContent = heroIsDealer ? 'Chia bài' : `Chia bài · ${st.heroBet}`;
    }

    // Active hero turn bar
    const heroActing = st.canHeroAct && !shuffling;
    $('xd-play-bar').hidden = !heroActing;
    if (heroActing && hero) {
      const canHit = st.legalActions.some((a) => a.type === 'hit');
      const canStand = st.legalActions.some((a) => a.type === 'stand');
      const canCheckAll = st.legalActions.some((a) => a.type === 'checkAll');

      const hitBtn = $<HTMLButtonElement>('xd-hit');
      const standBtn = $<HTMLButtonElement>('xd-stand');
      const checkAllBtn = $<HTMLButtonElement>('xd-check-all');

      hitBtn.disabled = !canHit;
      if (hero.isDealer) {
        standBtn.hidden = true;
        checkAllBtn.hidden = false;
        checkAllBtn.disabled = !canCheckAll;
        checkAllBtn.textContent = canCheckAll ? 'Xét hết' : `Xét hết · cần ${st.rules.dealerMin}`;
      } else {
        checkAllBtn.hidden = true;
        standBtn.hidden = false;
        standBtn.disabled = !canStand;
        standBtn.textContent = canStand ? 'Dằn' : `Dằn · cần ${st.rules.playerMin}`;
      }
    }

    // Round end summary bar
    const roundEnded = st.phase === 'round-end' && !shuffling && st.summary !== null;
    const resultEl = $('xd-result');
    resultEl.hidden = !roundEnded;
    if (roundEnded && st.summary) {
      resultEl.dataset.tone = st.summary.tone;
      $('xd-result-head').textContent = st.summary.headline;
      $('xd-result-detail').textContent = st.summary.detail;
    }

    // Rival plates text & checkable affordance
    const checkableSet = new Set(st.canHeroAct ? st.checkableSeatIds : []);
    for (const seat of st.seats) {
      if (seat.isHero) continue;
      const p = plateEls.get(seat.seatId);
      if (!p) continue;

      p.name.textContent = seat.name;
      p.stack.textContent = String(seat.stack);
      p.root.dataset.on = st.phase === 'playing' && st.activeSeatId === seat.seatId ? '1' : '0';
      p.root.dataset.tone = seat.badgeTone;

      const isCheckable = checkableSet.has(seat.seatId);
      p.root.dataset.checkable = isCheckable ? '1' : '0';
      p.root.tabIndex = isCheckable ? 0 : -1;

      const metaParts: string[] = [];
      const act = st.phase === 'playing' && !seat.revealed ? seatActs.get(seat.seatId) : undefined;
      if (act === 'think' || act === 'hit') {
        metaParts.push(
          `<span class="xd-plate__act">${act === 'hit' ? `Rút lá ${seat.cardCount}` : 'Đang nghĩ'}</span>`,
        );
      } else if (seat.isDealer) {
        metaParts.push(`<span class="xd-plate__dealer">${dealerProgress}</span>`);
      } else if (seat.bet > 0) {
        metaParts.push(`<span>Cược ${seat.bet}</span>`);
      }
      if (seat.revealed && seat.evaluation) {
        metaParts.push(`<span>${formatHandEvaluationVi(seat.evaluation)}</span>`);
      }
      if (seat.badge) {
        metaParts.push(`<span class="xd-plate__badge">${seat.badge}</span>`);
      }
      if (act === 'stand' && !isCheckable) {
        metaParts.push('<span class="xd-plate__act">Dằn</span>');
      }
      if (isCheckable) {
        metaParts.push('<span class="xd-plate__check-tag">Xét</span>');
      }
      p.meta.innerHTML = metaParts.join('');
    }

    for (const refresh of debugRefreshers) refresh();
    paintOdds(st);
    showFeedbackToast(st);
    keepFocus();
    scene.wake(800);
  };

  // --- Event playback & bot turn scheduler (runs on each animation frame) ---
  let stepWaitUntil = 0;
  let botThinkUntil = 0;
  let botTurnKey = '';
  // False after a rival draws. A bust queues `seat-done` right behind the card, while a stand only
  // comes after the bot thinks; without the same pause the timing would tell the table who busted.
  let rivalHasThought = true;
  // Pauses are reading time, not motion, so reduced motion keeps them.
  const botThinkMs = () => 1100 / ctrl.getState().appliedSettings.animSpeed;

  let heroCheered = false; // a natural is cheered when it is shown, so its payout stays quiet
  const playStepVisuals = (step: PlaybackStep, now: number): number => {
    const speed = ctrl.getState().appliedSettings.animSpeed;
    const dur = (ms: number) => ms / speed;

    switch (step.kind) {
      case 'deal-card':
        scene.tabletop.dealCard(step.seatId, step.card, now);
        snd.playCardDeal(1, panOf(step.seatId));
        seatActs.clear();
        return dur(290);

      case 'reveal-special':
        if (scene.tabletop.revealSeat(step.seatId, step.cards, now))
          snd.playCardFlip(panOf(step.seatId));
        if (step.seatId === HERO_SEAT_ID) {
          snd.playPayoutFanfare();
          heroCheered = true;
        } else {
          scene.face(step.seatId, 'happy', 2200, 1.3);
        }
        return dur(1300);

      case 'turn':
        if (step.seatId === HERO_SEAT_ID) {
          scene.lookAll(scene.headOf(HERO_SEAT_ID), 1400);
          snd.playHeroTurn();
        } else {
          scene.look(step.seatId, scene.cardsOf(step.seatId), 1400);
        }
        return dur(400);

      case 'hit':
        scene.tabletop.dealCard(step.seatId, step.card, now);
        snd.playCardDeal(1, panOf(step.seatId));
        if (step.seatId !== HERO_SEAT_ID) {
          scene.look(step.seatId, scene.cardsOf(step.seatId), 1100);
          seatActs.set(step.seatId, 'hit');
          return dur(950);
        }
        return dur(480);

      case 'seat-done':
        // Same word, knock and pause for a stand and an unrevealed rival bust (zero leak!).
        if (step.seatId === HERO_SEAT_ID) return dur(300);
        seatActs.set(step.seatId, 'stand');
        snd.playCheck(panOf(step.seatId));
        return dur(850);

      case 'dealer-reveal':
        if (scene.tabletop.revealSeat(step.seatId, step.cards, now))
          snd.playCardFlip(panOf(step.seatId));
        scene.lookAll(scene.cardsOf(step.seatId), 1200, step.seatId);
        return dur(1200);

      case 'check': {
        const firstTarget = step.targetSeatIds[0];
        if (firstTarget && step.dealerSeatId !== HERO_SEAT_ID) {
          scene.look(step.dealerSeatId, scene.cardsOf(firstTarget), 950);
        }
        return dur(700);
      }

      case 'settle': {
        const turned = scene.tabletop.revealSeat(step.seatId, step.playerCards, now);
        if (step.dealerCards) scene.tabletop.revealSeat(step.dealerSeatId, step.dealerCards, now);
        if (turned) snd.playCardFlip(panOf(step.seatId));

        const s = step.settlement;
        if (s.amount > 0) {
          const from = s.playerDelta > 0 ? step.dealerSeatId : step.seatId;
          const to = s.playerDelta > 0 ? step.seatId : step.dealerSeatId;
          scene.tabletop.flyChips(from, to, s.amount, now, () => {
            snd.playChips(
              { 10: Math.min(8, Math.max(1, Math.round(s.amount / 10))) },
              { pan: panOf(to) },
            );
          });
        }

        if (step.seatId !== HERO_SEAT_ID) {
          if (s.outcome === 'player-win') {
            scene.face(step.seatId, 'happy', 2400);
            if (speaks(step.seatId)) say(step.seatId, 'win', panOf(step.seatId), 260);
          } else if (s.outcome === 'dealer-win') {
            scene.face(step.seatId, 'annoyed', 2200);
            if (speaks(step.seatId)) say(step.seatId, 'lose', panOf(step.seatId), 260);
          }
        } else {
          if (s.outcome === 'player-win' && !heroCheered) {
            wait(() => snd.playPayoutFanfare(), dur(220));
          }
          heroCheered = false;
        }

        return dur(1300);
      }

      case 'round-end':
        heroCheered = false; // as the dealer you have no settle step of your own to clear it
        return dur(400);

      case 'dealer-change':
        return dur(500);
    }
  };

  // --- Project rival plates onto the 2D overlay with collision avoidance ---
  const plateAt = new WeakMap<HTMLElement, { x: number; y: number }>();
  const layoutPlates = () => {
    const W = host.clientWidth;
    const H = host.clientHeight;
    const placed: {
      el: HTMLElement;
      x: number;
      y: number;
      w: number;
      h: number;
      rightPad: number;
      ok: boolean;
    }[] = [];

    const mobile = W <= 760;
    for (const [id, p] of plateEls) {
      const g = scene.geometryOf(id);
      if (!g) continue;
      const [rawX, rawY, ok] = scene.project(g.characterPos[0], 1.28, g.characterPos[2]);
      const w = p.root.offsetWidth ? p.root.offsetWidth / 2 + 6 : 48;
      const h = (p.root.offsetHeight || 42) + 4;
      const topClear = mobile ? 64 : 10;
      const minY = topClear + h;
      const y = Math.max(minY, Math.min(H - 135, rawY));
      // beside the "Xác suất" button, which ends 64px down
      const rightPad = !mobile && y - h < 64 ? 156 : 8;
      const leftPad = debugWrap.dataset.open === '1' && !mobile ? 276 : 8;
      const x = Math.max(w + leftPad, Math.min(W - w - rightPad, rawX));
      placed.push({
        el: p.root,
        x,
        y,
        w,
        h,
        rightPad,
        ok: ok && rawX > -40 && rawX < W + 40 && rawY < H,
      });
    }

    placed.sort((a, b) => a.x - b.x);
    const done: typeof placed = [];
    for (const p of placed) {
      if (!p.ok) continue;
      for (let tries = 0; tries < 6; tries += 1) {
        const hit = done.find(
          (o) => Math.abs(o.x - p.x) < o.w + p.w - 6 && Math.abs(o.y - p.y) < Math.max(o.h, p.h),
        );
        if (!hit) break;
        const nx = hit.x + hit.w + p.w - 4;
        if (nx <= W - p.w - p.rightPad && nx - p.x < 72) p.x = nx;
        else p.y = hit.y + Math.max(hit.h, p.h);
      }
      done.push(p);
    }

    for (const p of placed) {
      // The camera breathes by a pixel or two; following that in whole pixels makes the plates shake.
      const at = plateAt.get(p.el);
      if (!at || Math.abs(at.x - p.x) > 3.5 || Math.abs(at.y - p.y) > 3.5) {
        plateAt.set(p.el, { x: p.x, y: p.y });
        p.el.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-100%)`;
      }
      p.el.style.visibility = p.ok && !shuffling ? 'visible' : 'hidden';
    }
  };

  scene.onFrame((now) => {
    layoutPlates();
    if (shuffling || root.dataset.gl || document.hidden) return;

    // One drawing rhythm until it is the hero's move: dropping to the idle rate between two cards shows as a hitch.
    const turn = ctrl.getState();
    if (
      ctrl.hasPendingSteps() ||
      now < stepWaitUntil ||
      (turn.phase === 'playing' && turn.activeSeatId !== null && turn.activeSeatId !== HERO_SEAT_ID)
    )
      scene.wake(2500);

    if (ctrl.hasPendingSteps()) {
      if (now >= stepWaitUntil) {
        const next = ctrl.peekNextStep();
        if (next?.kind === 'seat-done' && next.seatId !== HERO_SEAT_ID && !rivalHasThought) {
          if (scene.tabletop.hasActiveAnimations()) return;
          rivalHasThought = true;
          stepWaitUntil = now + botThinkMs();
          seatActs.set(next.seatId, 'think');
          paint();
          return;
        }
        const step = ctrl.consumeNextStep();
        if (step) {
          if (step.kind === 'hit') rivalHasThought = false;
          const delay = playStepVisuals(step, now);
          stepWaitUntil = now + delay;
          paint();
        }
      }
      return;
    }

    // Wait out the last step too: a bust does, so skipping it here would give a stand away.
    if (now < stepWaitUntil || scene.tabletop.hasActiveAnimations()) return;

    const st = ctrl.getState();
    if (st.phase === 'playing' && st.activeSeatId !== null && st.activeSeatId !== HERO_SEAT_ID) {
      const key = `${st.roundNumber}:${st.activeSeatId}:${st.remainingDeckCount}:${st.seats.map((s) => s.status).join('')}`;
      if (key !== botTurnKey) {
        botTurnKey = key;
        botThinkUntil = now + botThinkMs();
        seatActs.set(st.activeSeatId, 'think');
        paint();
      }
      if (now >= botThinkUntil) {
        botTurnKey = '';
        rivalHasThought = true;
        ctrl.stepBotTurn();
        paint();
      }
    } else {
      botTurnKey = '';
    }
  });

  // Settle initial loading cover once frames flow
  const settleCover = () => {
    let okFrames = 0;
    let prev = performance.now();
    const deadline = prev + 4000;
    const tick = (now: number) => {
      okFrames = now - prev < 80 ? okFrames + 1 : 0;
      prev = now;
      if (okFrames >= 3 || now > deadline) {
        root.dataset.load = '';
      } else if (!gone) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  };

  scene.start();
  paint();
  settleCover();

  return {
    setReduced(v: boolean) {
      reduced = v || saved.reducedMotion;
      scene.setReduced(reduced);
    },
    dispose() {
      if (gone) return;
      gone = true;
      life.abort();
      for (const id of timers) clearTimeout(id);
      timers.clear();
      scene.dispose();
      stopVoices();
      stopSound();
      closeAudio();
      setSkin(null);
      root.remove();
    },
  };
}
