import * as THREE from 'three';
import { formatCard, type Card } from '../../engine';
import { cardBack } from '../clayTable/backs';
import { createChipPile } from '../drill3d/scene/buildTabletop';
import { flatCard } from '../drill3d/scene/flights';
import { chipsForAmount } from '../drill3d/scene/outs';
import { disposeObject3DResources } from '../drill3d/scene/palette';
import { createCardFaceTexture } from '../drill3d/scene/textures';
import {
  BASE_CARD_HEIGHT,
  BASE_CARD_WIDTH,
  computeCardFan,
  XIDACH_DECK_POS,
  type CardSlotTransform,
  type XidachSeatGeometry,
} from './layout';
import type { DisplayedSeat, XidachDisplayState } from './types';

const DECK_SLABS = 44;
const DECK_SLAB_H = 0.0042;
const SHUFFLE_MS = 900;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const easeOutCubic = (t: number): number => 1 - (1 - clamp01(t)) ** 3;
const easeInOutCubic = (t: number): number => {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
};

interface CardVisual {
  readonly mesh: THREE.Mesh;
  faceMat: THREE.MeshStandardMaterial;
  cardCode: string | null;
  faceUp: boolean;
  /** World-space origin when flying in from the deck; null once settled into fan. */
  flight: {
    startAt: number;
    dur: number;
    fromWorld: THREE.Vector3;
    fromRotY: number;
    flipToUp: boolean;
  } | null;
  /** Local flip animation when a face-down card turns face-up in place. */
  flip: {
    startAt: number;
    dur: number;
  } | null;
  /** Smooth local reflow when the fan widens from 2 -> 3 -> 4 -> 5 cards. */
  target: CardSlotTransform;
  curX: number;
  curY: number;
  curZ: number;
  curRotX: number;
  curRotY: number;
  curRotZ: number;
  curScale: number;
}

interface SeatVisuals {
  readonly seatId: string;
  readonly cardGroup: THREE.Group;
  readonly stackGroup: THREE.Group;
  readonly betGroup: THREE.Group;
  readonly ringMesh: THREE.Mesh;
  readonly ringMat: THREE.MeshBasicMaterial;
  readonly cards: CardVisual[];
  stackAmount: number;
  betAmount: number;
}

interface ChipFlightVisual {
  readonly group: THREE.Group;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  readonly fromScale: number;
  readonly toScale: number;
  readonly startAt: number;
  readonly dur: number;
  readonly arc: number;
  readonly onLand?: () => void;
}

export interface XidachTabletop {
  readonly root: THREE.Group;
  setSeats(geoms: Readonly<Record<string, XidachSeatGeometry>>, seatCount: number): void;
  syncState(state: XidachDisplayState, now: number): void;
  dealCard(seatId: string, card: Card | null, now: number): void;
  /** True when at least one card really turned over; cards already face up stay put and make no sound. */
  revealSeat(seatId: string, cards: readonly Card[], now: number): boolean;
  flyChips(
    fromSeatId: string,
    toSeatId: string,
    amount: number,
    now: number,
    onLand?: () => void,
  ): void;
  playShuffle(now: number, onDone: () => void, onRiffle?: () => void): void;
  clearTableCards(): void;
  setReduced(v: boolean): void;
  setSpeed(speed: number): void;
  step(now: number, dt: number): void;
  hasActiveAnimations(): boolean;
  dispose(): void;
}

function drawDealerPuckTexture(label: string, sub: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = '#efe2c8';
  ctx.fillRect(0, 0, 256, 256);

  // Outer brass ring
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.strokeStyle = '#9c6b2d';
  ctx.lineWidth = 14;
  ctx.stroke();

  // Inner terracotta ring
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.fillStyle = '#331c1f';
  ctx.fill();
  ctx.strokeStyle = '#d4a359';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f8ead4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px "Alegreya Sans", system-ui, sans-serif';
  ctx.fillText(label, 128, sub ? 108 : 128);

  if (sub) {
    ctx.fillStyle = '#ffd978';
    ctx.font = '700 32px "Alegreya Sans", system-ui, sans-serif';
    ctx.fillText(sub, 128, 160);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createXidachTabletop(reducedInitial: boolean): XidachTabletop {
  const root = new THREE.Group();
  root.name = 'XidachTabletop';

  let reduced = reducedInitial;
  let speed = 1;
  let seatCount = 6;
  let geoms: Readonly<Record<string, XidachSeatGeometry>> = {};

  const backTex = cardBack();
  const sharedTextures = new Set<THREE.Texture>([backTex]);
  const faceTexCache = new Map<string, THREE.CanvasTexture>();

  const cardGeo = flatCard(BASE_CARD_WIDTH, 0.005, BASE_CARD_HEIGHT);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe9e2d6, roughness: 0.78 });
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.58 });
  const blankFaceMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 0.55 });

  const getFaceTexture = (cardCode: string): THREE.CanvasTexture => {
    let tex = faceTexCache.get(cardCode);
    if (!tex) {
      tex = createCardFaceTexture(cardCode);
      faceTexCache.set(cardCode, tex);
    }
    return tex;
  };

  // --- Central Deck ---
  const deckGeo = new THREE.BoxGeometry(0.24, DECK_SLAB_H, 0.34);
  const deckTopMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.58 });
  const deckMesh = new THREE.InstancedMesh(
    deckGeo,
    [edgeMat, edgeMat, deckTopMat, edgeMat, edgeMat, edgeMat],
    DECK_SLABS,
  );
  deckMesh.castShadow = true;
  deckMesh.frustumCulled = false;
  root.add(deckMesh);

  let deckCardsShown = DECK_SLABS;
  const deckDummy = new THREE.Object3D();

  const layoutDeckPile = (slabs: number) => {
    deckMesh.visible = slabs > 0;
    for (let i = 0; i < DECK_SLABS; i += 1) {
      deckDummy.position.set(
        XIDACH_DECK_POS[0],
        i < slabs ? XIDACH_DECK_POS[1] + i * (DECK_SLAB_H + 0.0002) : -9,
        XIDACH_DECK_POS[2],
      );
      deckDummy.rotation.set(0, 0, 0);
      deckDummy.scale.setScalar(1);
      deckDummy.updateMatrix();
      deckMesh.setMatrixAt(i, deckDummy.matrix);
    }
    deckMesh.instanceMatrix.needsUpdate = true;
  };
  layoutDeckPile(DECK_SLABS);

  let shuffleState: {
    startAt: number;
    dur: number;
    onDone: () => void;
    riffled: boolean;
    onRiffle?: () => void;
  } | null = null;

  // --- Dealer Clay Marker ("Cái") ---
  const puckGeo = new THREE.CylinderGeometry(0.105, 0.114, 0.026, 32);
  const puckEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xb98a55,
    roughness: 0.42,
    metalness: 0.18,
  });
  let puckTopTex = drawDealerPuckTexture('CÁI', '1/3');
  const puckTopMat = new THREE.MeshStandardMaterial({
    map: puckTopTex,
    roughness: 0.45,
    metalness: 0.04,
  });
  const dealerPuck = new THREE.Mesh(puckGeo, [puckEdgeMat, puckTopMat, puckEdgeMat]);
  dealerPuck.name = 'XidachDealerMarker';
  dealerPuck.castShadow = true;
  dealerPuck.receiveShadow = true;
  dealerPuck.position.set(0, 0.015, 0);
  root.add(dealerPuck);

  let puckLabelKey = 'CÁI|1/3';
  const puckTarget = new THREE.Vector3(0, 0.015, 0);
  let puckPlaced = false;

  const updatePuckLabel = (sub: string) => {
    const key = `CÁI|${sub}`;
    if (key === puckLabelKey) return;
    puckLabelKey = key;
    const old = puckTopTex;
    puckTopTex = drawDealerPuckTexture('CÁI', sub);
    puckTopMat.map = puckTopTex;
    puckTopMat.needsUpdate = true;
    old.dispose();
  };

  // --- Seat visuals & chip flights ---
  const seatsMap = new Map<string, SeatVisuals>();
  const chipFlights: ChipFlightVisual[] = [];
  const ringGeo = new THREE.RingGeometry(0.955, 1.0, 56);
  ringGeo.rotateX(-Math.PI / 2);

  const clearChildGroup = (g: THREE.Group) => {
    for (let i = g.children.length - 1; i >= 0; i -= 1) {
      const ch = g.children[i]!;
      disposeObject3DResources(ch, sharedTextures);
      g.remove(ch);
    }
  };

  const clearSeatCards = (sv: SeatVisuals) => {
    for (const c of sv.cards) {
      sv.cardGroup.remove(c.mesh);
      if (c.faceMat !== blankFaceMat) c.faceMat.dispose();
    }
    sv.cards.length = 0;
  };

  const disposeSeatVisuals = (sv: SeatVisuals) => {
    clearSeatCards(sv);
    clearChildGroup(sv.stackGroup);
    clearChildGroup(sv.betGroup);
    sv.ringMat.dispose();
    root.remove(sv.cardGroup, sv.stackGroup, sv.betGroup, sv.ringMesh);
  };

  const setSeats = (
    nextGeoms: Readonly<Record<string, XidachSeatGeometry>>,
    nextSeatCount: number,
  ) => {
    geoms = nextGeoms;
    seatCount = nextSeatCount;

    for (const [id, sv] of seatsMap) {
      if (!nextGeoms[id]) {
        disposeSeatVisuals(sv);
        seatsMap.delete(id);
      }
    }

    for (const [id, g] of Object.entries(nextGeoms)) {
      let sv = seatsMap.get(id);
      if (!sv) {
        const cardGroup = new THREE.Group();
        cardGroup.name = `XidachCards-${id}`;
        const stackGroup = new THREE.Group();
        stackGroup.name = `SeatStack-${id}`;
        const betGroup = new THREE.Group();
        betGroup.name = `XidachBet-${id}`;
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffd978,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.visible = false;
        root.add(cardGroup, stackGroup, betGroup, ringMesh);
        sv = {
          seatId: id,
          cardGroup,
          stackGroup,
          betGroup,
          ringMesh,
          ringMat,
          cards: [],
          stackAmount: -1,
          betAmount: -1,
        };
        seatsMap.set(id, sv);
      }

      sv.cardGroup.position.set(g.cardOrigin[0], g.cardOrigin[1], g.cardOrigin[2]);
      sv.cardGroup.rotation.set(0, g.cardRotY, 0);
      sv.stackGroup.position.set(g.stackPos[0], 0.008, g.stackPos[1]);
      sv.betGroup.position.set(g.betPos[0], 0.008, g.betPos[1]);
      sv.ringMesh.position.set(g.ringPos[0], 0.006, g.ringPos[1]);
      sv.ringMesh.scale.set(g.ringScale[0], 1, g.ringScale[1]);
    }
  };

  const applyCardFace = (cv: CardVisual, card: Card) => {
    const code = formatCard(card);
    if (cv.cardCode === code) return;
    cv.cardCode = code;
    const mat = new THREE.MeshStandardMaterial({
      map: getFaceTexture(code),
      roughness: 0.52,
    });
    if (cv.faceMat !== blankFaceMat) cv.faceMat.dispose();
    cv.faceMat = mat;
    const mats = cv.mesh.material as THREE.Material[];
    mats[2] = mat;
  };

  const updateFanTargets = (sv: SeatVisuals, isHero: boolean, snap: boolean) => {
    const anyUp = sv.cards.some((c) => c.faceUp);
    const slots = computeCardFan({
      count: sv.cards.length,
      isHero,
      faceUp: anyUp,
      seatCount,
    });
    for (let i = 0; i < sv.cards.length; i += 1) {
      const c = sv.cards[i]!;
      const slot = slots[i]!;
      const target: CardSlotTransform = {
        ...slot,
        rotZ: c.faceUp ? 0 : Math.PI,
      };
      c.target = target;
      if (snap) {
        c.curX = target.x;
        c.curY = target.y;
        c.curZ = target.z;
        c.curRotX = target.rotX;
        c.curRotY = target.rotY;
        c.curRotZ = target.rotZ;
        c.curScale = target.scale;
        c.mesh.position.set(c.curX, c.curY, c.curZ);
        c.mesh.rotation.set(c.curRotX, c.curRotY, c.curRotZ);
        c.mesh.scale.setScalar(c.curScale);
      }
    }
  };

  const syncPile = (
    group: THREE.Group,
    amount: number,
    prevAmount: number,
    scale: number,
    maxPerColumn: number,
  ): number => {
    if (amount === prevAmount) return prevAmount;
    clearChildGroup(group);
    if (amount > 0) {
      const pile = createChipPile(chipsForAmount(amount), {
        maxPerColumn,
        compactGrid: true,
        scale,
      });
      group.add(pile);
    }
    return amount;
  };

  const deckTopY = () => XIDACH_DECK_POS[1] + deckCardsShown * (DECK_SLAB_H + 0.0002);

  const dealCard = (seatId: string, card: Card | null, now: number) => {
    const sv = seatsMap.get(seatId);
    const g = geoms[seatId];
    if (!sv || !g) return;

    const faceUp = card !== null;
    const faceMat = card
      ? new THREE.MeshStandardMaterial({ map: getFaceTexture(formatCard(card)), roughness: 0.52 })
      : blankFaceMat;
    const mesh = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, faceMat, backMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    sv.cardGroup.add(mesh);

    const visual: CardVisual = {
      mesh,
      faceMat,
      cardCode: card ? formatCard(card) : null,
      faceUp,
      flight: reduced
        ? null
        : {
            startAt: now,
            dur: 280 / speed,
            fromWorld: new THREE.Vector3(XIDACH_DECK_POS[0], deckTopY(), XIDACH_DECK_POS[2]),
            fromRotY: -g.cardRotY,
            flipToUp: faceUp,
          },
      flip: null,
      target: { x: 0, y: 0.012, z: 0, rotX: 0, rotY: 0, rotZ: faceUp ? 0 : Math.PI, scale: 0.62 },
      curX: 0,
      curY: 0.012,
      curZ: 0,
      curRotX: 0,
      curRotY: 0,
      curRotZ: faceUp ? 0 : Math.PI,
      curScale: 0.62,
    };

    sv.cards.push(visual);
    updateFanTargets(sv, g.isHero, reduced);
    if (!reduced) {
      visual.curX = visual.target.x;
      visual.curY = visual.target.y;
      visual.curZ = visual.target.z;
      visual.curRotX = visual.target.rotX;
      visual.curRotY = visual.target.rotY;
      visual.curRotZ = Math.PI;
      visual.curScale = visual.target.scale;
    }
  };

  const revealSeat = (seatId: string, cards: readonly Card[], now: number): boolean => {
    const sv = seatsMap.get(seatId);
    const g = geoms[seatId];
    if (!sv || !g) return false;
    let turned = false;

    while (sv.cards.length < cards.length) {
      dealCard(seatId, cards[sv.cards.length]!, now);
    }

    for (let i = 0; i < cards.length; i += 1) {
      const cv = sv.cards[i]!;
      const card = cards[i]!;
      const wasDown = !cv.faceUp;
      turned ||= wasDown;
      applyCardFace(cv, card);
      cv.faceUp = true;
      if (wasDown && !reduced && !cv.flight) {
        cv.flip = {
          startAt: now + i * (55 / speed),
          dur: 260 / speed,
        };
      }
    }
    updateFanTargets(sv, g.isHero, reduced);
    return turned;
  };

  const syncSeatCardsFromState = (sv: SeatVisuals, seat: DisplayedSeat, g: XidachSeatGeometry, now: number) => {
    if (seat.cardCount === 0 && sv.cards.length > 0) {
      clearSeatCards(sv);
      return;
    }
    while (sv.cards.length < seat.cardCount) {
      const c = seat.cards?.[sv.cards.length] ?? null;
      dealCard(seat.seatId, c, now);
    }
    if (seat.cards) {
      let flippedAny = false;
      for (let i = 0; i < seat.cards.length && i < sv.cards.length; i += 1) {
        const cv = sv.cards[i]!;
        if (!cv.faceUp) {
          applyCardFace(cv, seat.cards[i]!);
          cv.faceUp = true;
          flippedAny = true;
          if (!reduced && !cv.flight) {
            cv.flip = { startAt: now + i * (55 / speed), dur: 260 / speed };
          }
        }
      }
      if (flippedAny) updateFanTargets(sv, g.isHero, reduced);
    }
  };

  const syncState = (state: XidachDisplayState, now: number) => {
    deckCardsShown = Math.max(1, Math.round((state.remainingDeckCount / 52) * DECK_SLABS));
    if (!shuffleState) {
      layoutDeckPile(deckCardsShown);
    }

    // Dealer marker position & label
    const dealerGeom = geoms[state.dealerSeatId];
    if (dealerGeom) {
      puckTarget.set(dealerGeom.dealerMarkerPos[0], 0.015, dealerGeom.dealerMarkerPos[1]);
      if (!puckPlaced || reduced) {
        dealerPuck.position.copy(puckTarget);
        puckPlaced = true;
      }
    }
    const sub =
      state.dealerMode === 'rotate'
        ? `${state.dealerRoundIndex}/${state.roundsPerDealer}`
        : '';
    updatePuckLabel(sub);

    const checkableSet = new Set(state.checkableSeatIds);

    for (const seat of state.seats) {
      const sv = seatsMap.get(seat.seatId);
      const g = geoms[seat.seatId];
      if (!sv || !g) continue;

      const shownBet =
        state.phase === 'betting' && seat.isHero && !seat.isDealer
          ? state.heroBet
          : seat.bet;

      sv.stackAmount = syncPile(sv.stackGroup, seat.stack, sv.stackAmount, g.stackScale, 10);
      sv.betAmount = syncPile(sv.betGroup, shownBet, sv.betAmount, g.betScale, 8);
      // while the deck is being shuffled the state still holds the last round's cards
      if (!shuffleState) syncSeatCardsFromState(sv, seat, g, now);

      const isActive = state.phase === 'playing' && state.activeSeatId === seat.seatId;
      const isCheckable = state.canHeroAct && checkableSet.has(seat.seatId);
      sv.ringMesh.visible = isActive || isCheckable;
      if (isCheckable) {
        sv.ringMat.color.setHex(0xe06b48);
        sv.ringMat.opacity = 0.78;
      } else if (isActive) {
        sv.ringMat.color.setHex(0xffd978);
        sv.ringMat.opacity = 0.55;
      }
    }
  };

  const flyChips = (
    fromSeatId: string,
    toSeatId: string,
    amount: number,
    now: number,
    onLand?: () => void,
  ) => {
    if (amount <= 0) return;
    const fromG = geoms[fromSeatId];
    const toG = geoms[toSeatId];
    if (!fromG || !toG) {
      onLand?.();
      return;
    }
    if (reduced) {
      onLand?.();
      return;
    }
    const pile = createChipPile(chipsForAmount(amount), {
      maxPerColumn: 8,
      compactGrid: true,
      scale: fromG.betScale,
    });
    const fromPos = new THREE.Vector3(fromG.betPos[0], 0.015, fromG.betPos[1]);
    const toPos = new THREE.Vector3(toG.stackPos[0], 0.015, toG.stackPos[1]);
    pile.position.copy(fromPos);
    root.add(pile);
    chipFlights.push({
      group: pile,
      from: fromPos,
      to: toPos,
      fromScale: fromG.betScale,
      toScale: toG.stackScale,
      startAt: now,
      dur: 420 / speed,
      arc: 0.22,
      onLand,
    });
  };

  const clearTableCards = () => {
    for (const sv of seatsMap.values()) {
      clearSeatCards(sv);
    }
  };

  const playShuffle = (now: number, onDone: () => void, onRiffle?: () => void) => {
    clearTableCards();
    if (reduced) {
      deckCardsShown = DECK_SLABS;
      layoutDeckPile(DECK_SLABS);
      onRiffle?.();
      onDone();
      return;
    }
    shuffleState = {
      startAt: now,
      dur: SHUFFLE_MS / speed,
      onDone,
      riffled: false,
      onRiffle,
    };
  };

  const invParent = new THREE.Matrix4();
  const localFrom = new THREE.Vector3();

  const step = (now: number, dt: number) => {
    const kSmooth = reduced ? 1 : 1 - Math.exp(-dt * 12);

    // Dealer marker glide
    if (puckPlaced) {
      dealerPuck.position.lerp(puckTarget, kSmooth);
    }

    // Riffle shuffle animation
    if (shuffleState) {
      const k = clamp01((now - shuffleState.startAt) / shuffleState.dur);
      if (!shuffleState.riffled && k >= 0.18) {
        shuffleState.riffled = true;
        shuffleState.onRiffle?.();
      }
      if (k >= 1) {
        const cb = shuffleState.onDone;
        shuffleState = null;
        deckCardsShown = DECK_SLABS;
        layoutDeckPile(DECK_SLABS);
        cb();
      } else {
        deckMesh.visible = true;
        const split = easeInOutCubic(clamp01(k / 0.22));
        const sq = easeInOutCubic(clamp01((k - 0.74) / 0.22));
        for (let i = 0; i < DECK_SLABS; i += 1) {
          const side = i % 2 ? 1 : -1;
          const lv = Math.floor(i / 2);
          const f = clamp01((k - 0.22 - (lv / (DECK_SLABS / 2)) * 0.36) / 0.15);
          const fe = easeOutCubic(f);
          const y0 = lv * (DECK_SLAB_H + 0.0002);
          const y1 = i * (DECK_SLAB_H + 0.0002);
          const wait = split * (1 - fe);
          deckDummy.position.set(
            XIDACH_DECK_POS[0] + side * (0.16 * wait + 0.04 * split * fe * (1 - sq)),
            XIDACH_DECK_POS[1] +
              (split < 1 && k < 0.22 ? y1 * (1 - split) + y0 * split : y0 + (y1 - y0) * fe) +
              wait * (0.028 + lv * 0.003),
            XIDACH_DECK_POS[2],
          );
          deckDummy.rotation.set(
            0,
            side * 0.1 * split * (1 - sq),
            side * -0.22 * wait - side * Math.sin(f * Math.PI) * 0.1,
          );
          deckDummy.scale.setScalar(1);
          deckDummy.updateMatrix();
          deckMesh.setMatrixAt(i, deckDummy.matrix);
        }
        deckMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Per-seat card flights, flips, and smooth fan reflow
    for (const sv of seatsMap.values()) {
      sv.cardGroup.updateMatrixWorld();
      invParent.copy(sv.cardGroup.matrixWorld).invert();

      for (const c of sv.cards) {
        if (c.flight) {
          const k = clamp01((now - c.flight.startAt) / c.flight.dur);
          const u = easeOutCubic(k);
          localFrom.copy(c.flight.fromWorld).applyMatrix4(invParent);
          const x = localFrom.x + (c.target.x - localFrom.x) * u;
          const z = localFrom.z + (c.target.z - localFrom.z) * u;
          const y = localFrom.y + (c.target.y - localFrom.y) * u + Math.sin(u * Math.PI) * 0.22;
          c.curX = x;
          c.curY = y;
          c.curZ = z;
          c.curScale = 0.72 + (c.target.scale - 0.72) * u;
          c.curRotX = c.target.rotX * u;
          c.curRotY = c.flight.fromRotY * (1 - u) + c.target.rotY * u;
          c.curRotZ = c.flight.flipToUp ? Math.PI * (1 - u) : Math.PI;
          if (k >= 1) {
            c.flight = null;
          }
        } else {
          c.curX += (c.target.x - c.curX) * kSmooth;
          c.curZ += (c.target.z - c.curZ) * kSmooth;
          c.curScale += (c.target.scale - c.curScale) * kSmooth;
          c.curRotX += (c.target.rotX - c.curRotX) * kSmooth;
          c.curRotY += (c.target.rotY - c.curRotY) * kSmooth;

          if (c.flip) {
            const fk = clamp01((now - c.flip.startAt) / c.flip.dur);
            if (now < c.flip.startAt) {
              c.curY += (c.target.y - c.curY) * kSmooth;
              c.curRotZ = Math.PI;
            } else {
              const fu = easeOutCubic(fk);
              c.curY = c.target.y + Math.sin(fu * Math.PI) * 0.14;
              c.curRotZ = Math.PI * (1 - fu);
              if (fk >= 1) c.flip = null;
            }
          } else {
            c.curY += (c.target.y - c.curY) * kSmooth;
            c.curRotZ += (c.target.rotZ - c.curRotZ) * kSmooth;
          }
        }

        c.mesh.position.set(c.curX, c.curY, c.curZ);
        c.mesh.rotation.set(c.curRotX, c.curRotY, c.curRotZ);
        c.mesh.scale.setScalar(c.curScale);
      }
    }

    // Direct seat-to-seat chip flights
    for (let i = chipFlights.length - 1; i >= 0; i -= 1) {
      const f = chipFlights[i]!;
      const k = clamp01((now - f.startAt) / f.dur);
      const u = easeOutCubic(k);
      f.group.position.lerpVectors(f.from, f.to, u);
      f.group.position.y += Math.sin(u * Math.PI) * f.arc;
      f.group.scale.setScalar(f.fromScale + (f.toScale - f.fromScale) * u);
      if (k >= 1) {
        root.remove(f.group);
        disposeObject3DResources(f.group, sharedTextures);
        chipFlights.splice(i, 1);
        f.onLand?.();
      }
    }
  };

  const hasActiveAnimations = (): boolean => {
    if (shuffleState !== null || chipFlights.length > 0) return true;
    for (const sv of seatsMap.values()) {
      for (const c of sv.cards) {
        if (c.flight !== null || c.flip !== null) return true;
      }
    }
    return false;
  };

  const dispose = () => {
    for (const sv of seatsMap.values()) {
      disposeSeatVisuals(sv);
    }
    seatsMap.clear();
    for (const f of chipFlights) {
      root.remove(f.group);
      disposeObject3DResources(f.group, sharedTextures);
    }
    chipFlights.length = 0;
    for (const tex of faceTexCache.values()) {
      tex.dispose();
    }
    faceTexCache.clear();
    puckTopTex.dispose();
    puckGeo.dispose();
    puckEdgeMat.dispose();
    puckTopMat.dispose();
    ringGeo.dispose();
    deckMesh.dispose();
    deckGeo.dispose();
    deckTopMat.dispose();
    edgeMat.dispose();
    backMat.dispose();
    blankFaceMat.dispose();
  };

  return {
    root,
    setSeats,
    syncState,
    dealCard,
    revealSeat,
    flyChips,
    playShuffle,
    clearTableCards,
    setReduced(v: boolean) {
      reduced = v;
    },
    setSpeed(nextSpeed: number) {
      speed = Math.max(0.25, Math.min(4, nextSpeed));
    },
    step,
    hasActiveAnimations,
    dispose,
  };
}
