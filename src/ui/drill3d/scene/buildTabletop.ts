import * as THREE from 'three';
import { DENOMINATIONS, RIVAL_IDS, type ChipCounts, type RivalId } from '../../../engine';
import type { PublicTableSeat, TableSeatId } from '../../sandbox/types';
import type { LessonHighlight, SceneRival, SceneTableSnapshot } from '../contract';
import { createActionBubbleTexture, formatSeatActionBubble } from './actionBubble';
import {
  buildChipStacks,
  CHIP_DENOMS,
  CHIP_RADIUS,
  chipsForAmount,
  countTotalChips,
  getUnseenHearts,
  layoutChipColumns,
  parseCard,
} from './outs';
import * as flights from './flights';
import { createMatteMaterial, disposeObject3DResources, SCENE_COLORS } from './palette';
import {
  ACTION_BUBBLE_SCALE,
  computeCompactBubbleScale,
  computeHeroBubbleScale,
  computeSeatLayouts,
  DEFAULT_SEAT_LAYOUTS,
  getTableRivalOrder,
  HERO_ACTION_BUBBLE_SCALE,
  HERO_CARD_Y,
  heroFoldOffset,
  type SeatLayout,
  type SeatLayoutMap,
} from './seatLayout';
import {
  ALL_SCENE_RIVALS,
  getEffectiveHighlight,
  getOccupiedRivals,
  isLiveSnapshot,
  isRivalCardsVisible,
  shouldShowOuts,
  shouldShowRiverPlaceholder,
} from './snapshot';
import {
  ALL_SEAT_IDS,
  computeRestingChipAllocation,
  computeTableChipAllocation,
  getLiveEventKey,
  getPlanDurationMs,
  isChipPlanReconcilable,
  type TableAnimation,
  type TableChipAllocation,
} from './tableMotion';
import {
  createCardBackTexture,
  createCardFaceTexture,
  createChipEdgeTexture,
  createChipTopTexture,
  createRiverSlotTexture,
} from './textures';
import { skin } from './skin';

export { ACTION_BUBBLE_SCALE, computeHeroBubbleScale, HERO_ACTION_BUBBLE_SCALE };
export type { SeatLayout };

export interface TabletopRig {
  readonly root: THREE.Group;
  readonly updateSpot: (spot: SceneTableSnapshot) => void;
  readonly updateHighlight: (highlight: LessonHighlight) => void;
  readonly playAnimations?: (animations: readonly TableAnimation[], nowMs: number) => void;
  readonly stepAnimations?: (nowMs: number) => boolean;
  readonly snapAnimations?: () => void;
  readonly hasActiveAnimations?: () => boolean;
}

export interface ChipPileOptions {
  readonly maxPerColumn?: number;
  readonly scale?: number;
  /** Uses a compact near-square column grid (<=3 cols) to keep crowded multi-seat stacks inside the felt. */
  readonly compactGrid?: boolean;
  /** Arranges real physical chips into 1-2 tall towers (Đại gia §6 Decision 3) without adding fake chips. */
  readonly stackStyle?: 'standard' | 'tower';
}

const CARD_W = 0.31;
const CARD_H = 0.43;
const CARD_THICK = 0.008;
const CHIP_HEIGHT = 0.022;

// Enlarged and slightly angled community cards for crisp index-corner legibility at 1440x900 and 390x844
const BOARD_CARD_SCALE = 1.24;
const BOARD_XS: readonly number[] = [-0.84, -0.42, 0.0, 0.42, 0.84];
const BOARD_Z = -0.26;
const BOARD_Y = 0.044;
const BOARD_TILT_X = 0.14;

// Slightly trimmed community-card footprint for 5–10 seat tables only (4-seat Drill & Live stay unchanged)
const CROWDED_BOARD_CARD_SCALE = 1.04;
const CROWDED_BOARD_XS: readonly number[] = [-0.68, -0.34, 0.0, 0.34, 0.68];
const CROWDED_BOARD_Z = -0.21;

// Pot placed left-center clear of board and Hero cards across Arrival, Decision, and Review cameras
const PLAIN_POT_POS = { x: -0.58, z: 0.26 } as const;
/** Clay table: the pot lies nearer the player, clear of the flop. */
const CLAY_POT_POS = { x: -0.5, z: 0.44 } as const;
const potPos = () => (skin.clay ? CLAY_POT_POS : PLAIN_POT_POS);
const CALL_POS = { x: 0.6, z: 0.56 } as const;
const FALLBACK_DEAL_ORIGIN: readonly [number, number, number] = [0.0, 0.06, -0.72];

const HERO_CARD_OFFSETS: readonly { readonly x: number; readonly z: number; readonly rotY: number }[] = [
  { x: -0.175, z: 0.96, rotY: 0.065 },
  { x: 0.175, z: 0.96, rotY: -0.065 },
];

const FOLDED_CARD_OPACITY = 0.42;
const ALL_TABLE_SEATS: readonly TableSeatId[] = ALL_SEAT_IDS;

export const SEAT_LAYOUTS: Readonly<Record<TableSeatId, SeatLayout>> = DEFAULT_SEAT_LAYOUTS;

export function getDealOrigin(
  dealerSeatId: TableSeatId | null | undefined,
  layouts?: SeatLayoutMap,
): readonly [number, number, number] {
  if (!dealerSeatId) {
    return FALLBACK_DEAL_ORIGIN;
  }
  const layout = layouts?.[dealerSeatId] ?? SEAT_LAYOUTS[dealerSeatId];
  return layout ? layout.dealOrigin : FALLBACK_DEAL_ORIGIN;
}

const HERO_CARD_TILT_X = 0.36;

export const TABLETOP_METRICS = {
  boardCardScale: BOARD_CARD_SCALE,
  boardXs: BOARD_XS,
  boardZ: BOARD_Z,
  boardY: BOARD_Y,
  get potPos() {
    return potPos();
  },
  callPos: CALL_POS,
  heroCardZ: HERO_CARD_OFFSETS[0]!.z,
  heroCardY: HERO_CARD_Y,
  heroCardTiltX: HERO_CARD_TILT_X,
  bubbleScale: ACTION_BUBBLE_SCALE,
} as const;

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  const inv = 1 - clamped;
  return 1 - inv * inv * inv;
}

function serializeChipCounts(chips: ChipCounts): string {
  return DENOMINATIONS.map((d) => chips[d]).join(',');
}

function cardGeometry(faceDown = false): THREE.BufferGeometry {
  return skin.clay
    ? flights.flatCard(CARD_W, CARD_THICK, CARD_H, faceDown)
    : new THREE.BoxGeometry(CARD_W, CARD_THICK, CARD_H);
}

function createCardMesh(
  frontTex: THREE.Texture,
  backTex: THREE.Texture,
  options: { readonly ghost?: boolean; readonly transparent?: boolean; readonly opacity?: number } = {},
): THREE.Mesh {
  const ghost = options.ghost ?? false;
  const opacity = options.opacity ?? 1;
  const transparent = options.transparent ?? (ghost || opacity < 1);

  const sideMat = createMatteMaterial(ghost ? 0xf3d4d4 : 0xeee5d5, {
    roughness: 0.9,
    transparent,
    opacity,
  });
  const frontMat = createMatteMaterial(0xffffff, {
    map: frontTex,
    roughness: ghost ? 0.65 : 0.78,
    metalness: 0.01,
    emissive: ghost ? 0xffe4e6 : 0x000000,
    emissiveIntensity: ghost ? 0.25 : 0,
    transparent,
    opacity,
  });
  const backMat = createMatteMaterial(0xffffff, {
    map: backTex,
    roughness: 0.82,
    transparent,
    opacity,
  });

  // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z, -z
  const mesh = new THREE.Mesh(cardGeometry(), [
    sideMat,
    sideMat,
    frontMat,
    backMat,
    sideMat,
    sideMat,
  ]);
  mesh.castShadow = !ghost && opacity >= 0.85;
  mesh.receiveShadow = !ghost;
  return mesh;
}

/**
 * Single-material face-down card mesh (1 draw call instead of 6, no shadow cast).
 * Used strictly for face-down/folded rival hole cards and flying deal backs;
 * face-up board, Hero, and showdown cards continue to use `createCardMesh`.
 */
function createFaceDownCardMesh(
  backTex: THREE.Texture,
  options: { readonly transparent?: boolean; readonly opacity?: number } = {},
): THREE.Mesh {
  const opacity = options.opacity ?? 1;
  const transparent = options.transparent ?? opacity < 1;
  const backMat = createMatteMaterial(0xffffff, {
    map: backTex,
    roughness: 0.82,
    transparent,
    opacity,
  });
  const mesh = new THREE.Mesh(cardGeometry(true), backMat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

/** Zero-allocation recursive opacity setter for fold-seat interpolation. */
function setObjectOpacity(obj: THREE.Object3D, opacity: number): void {
  const transparent = opacity < 0.999;
  const mesh = obj as THREE.Mesh;
  if (mesh.isMesh) {
    const matOrList = mesh.material;
    if (Array.isArray(matOrList)) {
      for (let i = 0; i < matOrList.length; i += 1) {
        const mat = matOrList[i] as THREE.MeshStandardMaterial | undefined;
        if (mat && 'opacity' in mat) {
          mat.transparent = transparent;
          mat.opacity = opacity;
        }
      }
    } else if (matOrList && 'opacity' in matOrList) {
      const mat = matOrList as THREE.MeshStandardMaterial;
      mat.transparent = transparent;
      mat.opacity = opacity;
    }
  }
  const children = obj.children;
  for (let i = 0; i < children.length; i += 1) {
    setObjectOpacity(children[i]!, opacity);
  }
}

function createHeartOutlineFrame(): THREE.Mesh {
  const outerW = CARD_W + 0.036;
  const outerH = CARD_H + 0.036;
  const innerW = CARD_W + 0.006;
  const innerH = CARD_H + 0.006;

  const shape = new THREE.Shape();
  shape.moveTo(-outerW / 2, -outerH / 2);
  shape.lineTo(outerW / 2, -outerH / 2);
  shape.lineTo(outerW / 2, outerH / 2);
  shape.lineTo(-outerW / 2, outerH / 2);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-innerW / 2, -innerH / 2);
  hole.lineTo(innerW / 2, -innerH / 2);
  hole.lineTo(innerW / 2, innerH / 2);
  hole.lineTo(-innerW / 2, innerH / 2);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mat = createMatteMaterial(SCENE_COLORS.highlightOuts, {
    roughness: 0.5,
    emissive: SCENE_COLORS.highlightOuts,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.9,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return mesh;
}

function createHighlightRing(
  innerRadius: number,
  outerRadius: number,
  color: number,
  scaleX = 1,
  scaleZ = 1,
  options: { readonly emissiveIntensity?: number; readonly opacity?: number } = {},
): THREE.Mesh {
  const geo = new THREE.RingGeometry(innerRadius, outerRadius, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = createMatteMaterial(color, {
    roughness: 0.45,
    emissive: color,
    emissiveIntensity: options.emissiveIntensity ?? 0.65,
    transparent: true,
    opacity: options.opacity ?? 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(scaleX, 1, scaleZ);
  mesh.position.y = 0.006;
  mesh.visible = false;
  return mesh;
}

/**
 * Chip cylinder with top and bottom caps merged into a single geometry group
 * so each chip mesh renders in 2 draw calls (side + caps) instead of 3.
 */
function createChipCylinderGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(CHIP_RADIUS, CHIP_RADIUS, CHIP_HEIGHT, 24);
  if (geometry.groups.length === 3) {
    const side = geometry.groups[0]!;
    const top = geometry.groups[1]!;
    const bottom = geometry.groups[2]!;
    if (top.start + top.count === bottom.start) {
      geometry.clearGroups();
      geometry.addGroup(side.start, side.count, 0);
      geometry.addGroup(top.start, top.count + bottom.count, 1);
    }
  }
  return skin.chip(geometry);
}

function buildChipStackMesh(
  count: number,
  edgeTex: THREE.Texture,
  topTex: THREE.Texture,
  x: number,
  z: number,
  transparent = false,
  opacity = 1,
): THREE.Group {
  const stack = new THREE.Group();
  stack.position.set(x, 0, z);

  const edgeMat = createMatteMaterial(0xffffff, {
    map: edgeTex,
    roughness: 0.78,
    transparent,
    opacity,
  });
  const topMat = createMatteMaterial(0xffffff, {
    map: topTex,
    roughness: 0.76,
    transparent,
    opacity,
  });
  const chipGeo = createChipCylinderGeometry();

  for (let i = 0; i < count; i += 1) {
    const chip = new THREE.Mesh(chipGeo, [edgeMat, topMat]);
    const jitterX = Math.sin(i * 2.3 + x * 5) * 0.003;
    const jitterZ = Math.cos(i * 1.9 + z * 5) * 0.003;
    chip.position.set(jitterX, CHIP_HEIGHT * 0.5 + i * CHIP_HEIGHT, jitterZ);
    chip.rotation.y = i * 0.55;
    chip.castShadow = !transparent;
    chip.receiveShadow = true;
    stack.add(chip);
  }

  return stack;
}

/** A compact pile with one instanced mesh per denomination; dispose with the scene helpers. */
export function createChipPile(chips: ChipCounts, options: ChipPileOptions = {}): THREE.Group {
  const group = new THREE.Group();
  const placementsByDenom = new Map<
    number,
    { readonly spec: (typeof CHIP_DENOMS)[keyof typeof CHIP_DENOMS]; readonly items: { x: number; y: number; z: number; level: number }[] }
  >();

  if (options.stackStyle === 'tower') {
    const totalChips = countTotalChips(chips);
    if (totalChips === 0) {
      return group;
    }
    const towerCount = totalChips <= 18 ? 1 : 2;
    const offsets = layoutChipColumns(towerCount, 2);
    const towerCap0 = Math.ceil(totalChips / towerCount);

    let placed = 0;
    for (const d of [...DENOMINATIONS].reverse()) {
      const count = chips[d];
      if (count <= 0) continue;
      const items: { x: number; y: number; z: number; level: number }[] = [];
      for (let k = 0; k < count; k += 1) {
        const colIdx = towerCount === 2 && placed >= towerCap0 ? 1 : 0;
        const level = colIdx === 0 ? placed : placed - towerCap0;
        const offset = offsets[colIdx]!;
        items.push({
          x: offset.x,
          y: CHIP_HEIGHT * (level + 0.5),
          z: offset.z,
          level,
        });
        placed += 1;
      }
      placementsByDenom.set(d, { spec: CHIP_DENOMS[d], items });
    }
  } else {
    const stacks = buildChipStacks(chips, options.maxPerColumn ?? 10);
    const maxCols = options.compactGrid
      ? skin.clay
        ? Math.min(2, stacks.length)
        : Math.min(3, Math.max(1, Math.ceil(Math.sqrt(stacks.length))))
      : 5;
    const offsets = layoutChipColumns(stacks.length, maxCols);
    for (let column = 0; column < stacks.length; column += 1) {
      const stack = stacks[column]!;
      const { x, z } = offsets[column]!;
      let entry = placementsByDenom.get(stack.denom.value);
      if (!entry) {
        entry = { spec: stack.denom, items: [] };
        placementsByDenom.set(stack.denom.value, entry);
      }
      for (let i = 0; i < stack.count; i += 1) {
        entry.items.push({ x, y: CHIP_HEIGHT * (i + 0.5), z, level: i });
      }
    }
  }

  const dummy = new THREE.Object3D();
  for (const { spec, items } of placementsByDenom.values()) {
    if (items.length === 0) continue;
    const edge = createChipEdgeTexture(spec.bodyHex, spec.stripeHex);
    const top = createChipTopTexture(spec.bodyHex, spec.stripeHex, spec.accentHex, String(spec.value));
    const mats = skin.clay
      ? [
          createMatteMaterial(0xffffff, { map: edge, roughness: 0.34 }),
          createMatteMaterial(0xffffff, { map: top, roughness: 0.3 }),
        ]
      : [createMatteMaterial(0xffffff, { map: edge }), createMatteMaterial(0xffffff, { map: top })];
    const geometry = createChipCylinderGeometry();
    const mesh = new THREE.InstancedMesh(geometry, [mats[0]!, mats[1]!], items.length);
    for (let i = 0; i < items.length; i += 1) {
      const p = items[i]!;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.y = p.level * 0.55;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  if (options.scale !== undefined && options.scale !== 1) {
    group.scale.setScalar(options.scale);
  }
  return group;
}

interface DealCardFlight {
  readonly mesh: THREE.Mesh;
  readonly targetCardObj: THREE.Object3D | null;
  readonly seatId: TableSeatId;
  readonly cardSlotIdx: number;
  readonly startDelayMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly originPos: readonly [number, number, number];
  readonly endPos: readonly [number, number, number];
  readonly endRotY: number;
}

interface BoardCardFlight {
  readonly holder: THREE.Group;
  readonly originPos: readonly [number, number, number];
  readonly targetX: number;
  /** Place inside its street's packet: card `i` of `n`, first slot `x0`, slots `gap` apart. */
  readonly i: number;
  readonly n: number;
  readonly x0: number;
  readonly gap: number;
  readonly river: boolean;
  readonly startDelayMs: number;
  readonly endMs: number;
  readonly durationMs: number;
}

interface ChipFlight {
  readonly group: THREE.Group;
  readonly baseScale: number;
  readonly startDelayMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly startPos: readonly [number, number, number];
  readonly endPos: readonly [number, number, number];
  readonly arcHeight: number;
  readonly shrinkAtEnd: boolean;
  /** -1 = uninitialized, 0 = pending, 1 = flying, 2 = landed */
  phase: number;
}

interface ActiveAnimationRun {
  readonly eventKey: string;
  readonly startTimeMs: number;
  readonly totalDurationMs: number;
  readonly animations: readonly TableAnimation[];
  readonly dealFlyingCards: readonly DealCardFlight[];
  readonly boardCardFlights: readonly BoardCardFlight[];
  readonly chipFlights: readonly ChipFlight[];
  lastElapsedMs: number;
}

export function buildTabletop(initialSpot: SceneTableSnapshot): TabletopRig {
  const POT_POS = potPos();
  const FOLD = heroFoldOffset();
  const root = new THREE.Group();
  root.name = 'Tabletop';

  const cardBackTex = createCardBackTexture();
  const sharedTextures = new Set<THREE.Texture>([cardBackTex]);

  const clearGroup = (group: THREE.Group) => {
    for (let i = group.children.length - 1; i >= 0; i -= 1) {
      const child = group.children[i]!;
      disposeObject3DResources(child, sharedTextures);
      group.remove(child);
    }
  };

  let activeRivalOrder: readonly RivalId[] = getTableRivalOrder(initialSpot);
  let activeSeatLayouts: SeatLayoutMap = computeSeatLayouts(activeRivalOrder);
  let activeLayoutKey = activeRivalOrder.join(',');

  const getActiveLayout = (seatId: TableSeatId): SeatLayout =>
    activeSeatLayouts[seatId] ?? SEAT_LAYOUTS[seatId];

  const isMultiSeatTable = (): boolean => activeRivalOrder.length >= 4;

  const getActiveBoardLayout = (): {
    readonly scale: number;
    readonly xs: readonly number[];
    readonly z: number;
  } =>
    isMultiSeatTable()
      ? { scale: CROWDED_BOARD_CARD_SCALE, xs: CROWDED_BOARD_XS, z: CROWDED_BOARD_Z }
      : { scale: BOARD_CARD_SCALE, xs: BOARD_XS, z: BOARD_Z };

  // --- Rival hole card groups (all 9 rivals supported; hidden when unoccupied) ---
  const rivalCardGroups = {} as Record<SceneRival, THREE.Group>;
  const rivalCardKeys = {} as Record<SceneRival, string>;

  for (const rival of RIVAL_IDS) {
    const pair = new THREE.Group();
    pair.name = `RivalCards-${rival}`;
    const layout = getActiveLayout(rival);
    pair.position.set(layout.cardPos[0], layout.cardPos[1], layout.cardPos[2]);
    pair.rotation.y = layout.cardRotY;
    pair.visible = false;
    root.add(pair);
    rivalCardGroups[rival] = pair;
    rivalCardKeys[rival] = '';
  }

  // --- Live-only per-seat visuals (stacks, bets, actor glow, winner highlight, action bubbles) ---
  const liveSeatsRoot = new THREE.Group();
  liveSeatsRoot.name = 'LiveSeats';
  root.add(liveSeatsRoot);

  const seatStackGroups = {} as Record<TableSeatId, THREE.Group>;
  const seatBetGroups = {} as Record<TableSeatId, THREE.Group>;
  const seatActorRings = {} as Record<TableSeatId, THREE.Mesh>;
  const seatWinnerRings = {} as Record<TableSeatId, THREE.Mesh>;
  const seatBubbles = {} as Record<TableSeatId, THREE.Sprite | null>;
  const seatStackKeys = {} as Record<TableSeatId, string>;
  const seatBetKeys = {} as Record<TableSeatId, string>;
  const seatBubbleKeys = {} as Record<TableSeatId, string>;

  for (const seatId of ALL_TABLE_SEATS) {
    const layout = getActiveLayout(seatId);
    seatBubbles[seatId] = null;
    seatStackKeys[seatId] = '';
    seatBetKeys[seatId] = '';
    seatBubbleKeys[seatId] = '';

    const stackGroup = new THREE.Group();
    stackGroup.name = `SeatStack-${seatId}`;
    stackGroup.position.set(layout.stackPos[0], 0, layout.stackPos[1]);
    stackGroup.rotation.y = seatId === 'hero' || !isMultiSeatTable() ? 0 : layout.cardRotY;
    liveSeatsRoot.add(stackGroup);
    seatStackGroups[seatId] = stackGroup;

    const betGroup = new THREE.Group();
    betGroup.name = `SeatBet-${seatId}`;
    betGroup.position.set(layout.betPos[0], 0, layout.betPos[1]);
    liveSeatsRoot.add(betGroup);
    seatBetGroups[seatId] = betGroup;

    const actorRing = createHighlightRing(
      0.24,
      0.32,
      SCENE_COLORS.highlightPot,
      layout.actorRingScale[0],
      layout.actorRingScale[1],
      { emissiveIntensity: 0.72, opacity: 0.85 },
    );
    actorRing.name = `SeatActorRing-${seatId}`;
    actorRing.position.set(layout.actorRingPos[0], 0.0055, layout.actorRingPos[1]);
    actorRing.rotation.y = layout.cardRotY;
    liveSeatsRoot.add(actorRing);
    seatActorRings[seatId] = actorRing;

    const winnerRing = createHighlightRing(
      0.31,
      0.41,
      SCENE_COLORS.highlightTotal,
      layout.actorRingScale[0] * 1.08,
      layout.actorRingScale[1] * 1.08,
      { emissiveIntensity: 0.88, opacity: 0.92 },
    );
    winnerRing.name = `SeatWinnerRing-${seatId}`;
    winnerRing.position.set(layout.actorRingPos[0], 0.0062, layout.actorRingPos[1]);
    winnerRing.rotation.y = layout.cardRotY;
    liveSeatsRoot.add(winnerRing);
    seatWinnerRings[seatId] = winnerRing;
  }

  // Decorative fixture seat chip stacks + dealer puck (shown in Drill fixture mode only; hidden in live mode)
  const fixtureSeatPropsGroup = new THREE.Group();
  fixtureSeatPropsGroup.name = 'FixtureSeatProps';
  const seatStacks: readonly {
    x: number;
    z: number;
    body: string;
    stripe: string;
    accent: string;
    label: string;
    count: number;
  }[] = [
    // Cá
    { x: -1.42, z: -0.34, body: CHIP_DENOMS[10].bodyHex, stripe: CHIP_DENOMS[10].stripeHex, accent: CHIP_DENOMS[10].accentHex, label: '10', count: 5 },
    { x: -1.28, z: -0.26, body: CHIP_DENOMS[100].bodyHex, stripe: CHIP_DENOMS[100].stripeHex, accent: CHIP_DENOMS[100].accentHex, label: '100', count: 3 },
    // Cáo
    { x: 0.46, z: -0.95, body: CHIP_DENOMS[100].bodyHex, stripe: CHIP_DENOMS[100].stripeHex, accent: CHIP_DENOMS[100].accentHex, label: '100', count: 6 },
    { x: 0.6, z: -0.88, body: CHIP_DENOMS[50].bodyHex, stripe: CHIP_DENOMS[50].stripeHex, accent: CHIP_DENOMS[50].accentHex, label: '50', count: 3 },
    // Nóng
    { x: 1.42, z: -0.34, body: CHIP_DENOMS[50].bodyHex, stripe: CHIP_DENOMS[50].stripeHex, accent: CHIP_DENOMS[50].accentHex, label: '50', count: 5 },
    { x: 1.28, z: -0.26, body: CHIP_DENOMS[5].bodyHex, stripe: CHIP_DENOMS[5].stripeHex, accent: CHIP_DENOMS[5].accentHex, label: '5', count: 4 },
    // Hero personal reserve stack (left side of Hero)
    { x: -0.94, z: 0.82, body: CHIP_DENOMS[100].bodyHex, stripe: CHIP_DENOMS[100].stripeHex, accent: CHIP_DENOMS[100].accentHex, label: '100', count: 5 },
    { x: -0.78, z: 0.88, body: CHIP_DENOMS[10].bodyHex, stripe: CHIP_DENOMS[10].stripeHex, accent: CHIP_DENOMS[10].accentHex, label: '10', count: 6 },
  ];

  for (const s of seatStacks) {
    const edgeTex = createChipEdgeTexture(s.body, s.stripe);
    const topTex = createChipTopTexture(s.body, s.stripe, s.accent, s.label);
    fixtureSeatPropsGroup.add(buildChipStackMesh(s.count, edgeTex, topTex, s.x, s.z));
  }

  // Dealer button puck near Cáo/Cá (fixture mode only)
  const dealerBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.088, 0.024, 24),
    createMatteMaterial(SCENE_COLORS.ivory, { roughness: 0.72 }),
  );
  dealerBtn.position.set(-0.92, 0.013, -0.62);
  dealerBtn.castShadow = true;
  fixtureSeatPropsGroup.add(dealerBtn);
  root.add(fixtureSeatPropsGroup);

  // Subtle empty River slot marker on the felt (5th board card position)
  const riverSlotX = BOARD_XS[4] ?? 0.84;
  const riverSlotZ = BOARD_Z;
  const riverSlotTex = createRiverSlotTexture();
  const riverSlot = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD_W * BOARD_CARD_SCALE, CARD_H * BOARD_CARD_SCALE),
    createMatteMaterial(0xffffff, {
      map: riverSlotTex,
      roughness: 0.9,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  riverSlot.rotation.x = -Math.PI / 2;
  riverSlot.position.set(riverSlotX, 0.004, riverSlotZ);
  root.add(riverSlot);

  // --- Highlight Rings & Visual Indicators (Drill lessons + Pot halo) ---
  const potRing = createHighlightRing(0.34, 0.4, SCENE_COLORS.highlightPot, 1.24, 0.96);
  potRing.position.set(POT_POS.x, 0.006, POT_POS.z);
  root.add(potRing);

  const callRing = createHighlightRing(0.22, 0.275, SCENE_COLORS.highlightCall, 1.15, 1.0);
  callRing.position.set(CALL_POS.x, 0.006, CALL_POS.z);
  root.add(callRing);

  const totalRing = createHighlightRing(0.82, 0.89, SCENE_COLORS.highlightTotal, 1.24, 0.62);
  totalRing.position.set((POT_POS.x + CALL_POS.x) / 2, 0.0055, (POT_POS.z + CALL_POS.z) / 2);
  totalRing.rotation.y = -0.24;
  root.add(totalRing);

  const riverOutsRing = createHighlightRing(
    0.22 * BOARD_CARD_SCALE,
    0.27 * BOARD_CARD_SCALE,
    SCENE_COLORS.highlightOuts,
    0.95,
    1.22,
  );
  riverOutsRing.position.set(riverSlotX, 0.006, riverSlotZ);
  root.add(riverOutsRing);

  // Dynamic groups rebuilt when spot cards/amounts change
  const boardGroup = new THREE.Group();
  boardGroup.name = 'BoardCards';
  root.add(boardGroup);

  const heroCardsGroup = new THREE.Group();
  heroCardsGroup.name = 'HeroCards';
  root.add(heroCardsGroup);

  const potChipsGroup = new THREE.Group();
  potChipsGroup.name = 'PotChips';
  potChipsGroup.position.set(POT_POS.x, 0, POT_POS.z);
  root.add(potChipsGroup);

  const callChipsGroup = new THREE.Group();
  callChipsGroup.name = 'CallChips';
  callChipsGroup.position.set(CALL_POS.x, 0, CALL_POS.z);
  root.add(callChipsGroup);

  const outsFanGroup = new THREE.Group();
  outsFanGroup.name = 'OutsFan';
  outsFanGroup.position.set(riverSlotX, 0.24, riverSlotZ - 0.02);
  outsFanGroup.visible = false;
  root.add(outsFanGroup);

  const animFxGroup = new THREE.Group();
  animFxGroup.name = 'TableAnimFx';
  root.add(animFxGroup);

  let boardCardHolders: THREE.Group[] = [];
  let seenHeartFrames: THREE.Mesh[] = [];
  let currentHighlight: LessonHighlight = null;
  let currentSpot: SceneTableSnapshot = initialSpot;
  let currentCardsKey = '';
  let potChipsKey = '';
  let activeRun: ActiveAnimationRun | null = null;

  const findLiveSeat = (spot: SceneTableSnapshot, seatId: TableSeatId): PublicTableSeat | undefined =>
    spot.live?.seats.find((s) => s.id === seatId);

  const setCenterPotChips = (chips: ChipCounts) => {
    const nextKey = countTotalChips(chips) > 0 ? serializeChipCounts(chips) : 'empty';
    if (potChipsKey === nextKey) {
      return;
    }
    clearGroup(potChipsGroup);
    if (nextKey !== 'empty') {
      potChipsGroup.add(createChipPile(chips));
    }
    potChipsKey = nextKey;
  };

  const applyLiveChipAllocation = (allocation: TableChipAllocation) => {
    setCenterPotChips(allocation.centerPot);

    for (let i = 0; i < ALL_TABLE_SEATS.length; i += 1) {
      const seatId = ALL_TABLE_SEATS[i]!;
      const layout = getActiveLayout(seatId);

      const stackChips = allocation.seatStacks[seatId];
      const useCompactStackGrid = seatId !== 'hero' && isMultiSeatTable();
      const stackStyle = layout.stackStyle ?? 'standard';
      const nextStackKey =
        countTotalChips(stackChips) > 0
          ? `${layout.stackScale}:${useCompactStackGrid ? 'C' : 'N'}:${stackStyle}:${serializeChipCounts(stackChips)}`
          : 'empty';
      if (seatStackKeys[seatId] !== nextStackKey) {
        const stackGroup = seatStackGroups[seatId];
        clearGroup(stackGroup);
        if (nextStackKey !== 'empty') {
          stackGroup.add(
            createChipPile(stackChips, {
              maxPerColumn: 16,
              scale: layout.stackScale,
              compactGrid: useCompactStackGrid,
              stackStyle,
            }),
          );
        }
        seatStackKeys[seatId] = nextStackKey;
      }

      const betChips = allocation.seatBets[seatId];
      const nextBetKey =
        countTotalChips(betChips) > 0
          ? `${layout.betScale}:${serializeChipCounts(betChips)}`
          : 'empty';
      const betGroup = seatBetGroups[seatId];
      if (seatBetKeys[seatId] !== nextBetKey) {
        clearGroup(betGroup);
        if (nextBetKey !== 'empty') {
          betGroup.add(createChipPile(betChips, { scale: layout.betScale }));
        }
        seatBetKeys[seatId] = nextBetKey;
      }
      betGroup.visible = true;
    }
  };

  const clearSeatBubble = (seatId: TableSeatId) => {
    const existing = seatBubbles[seatId];
    if (existing) {
      const mat = existing.material;
      if (mat.map) {
        mat.map.dispose();
        mat.map = null;
      }
      mat.dispose();
      liveSeatsRoot.remove(existing);
      seatBubbles[seatId] = null;
    }
    seatBubbleKeys[seatId] = '';
  };

  const resolveBubbleScale = (
    seatId: TableSeatId,
    layout: SeatLayout,
    texture: THREE.Texture,
  ): { readonly x: number; readonly y: number } => {
    if (!layout.compactBubble) {
      return layout.bubbleScale;
    }
    const image = texture.image as { readonly width?: number; readonly height?: number } | undefined;
    if (image && typeof image.width === 'number' && typeof image.height === 'number') {
      if (seatId === 'hero' && layout.bubbleScale.y === HERO_ACTION_BUBBLE_SCALE.y) {
        return computeHeroBubbleScale(image.width, image.height);
      }
      return computeCompactBubbleScale(
        layout.bubbleScale.y,
        image.width,
        image.height,
        layout.bubbleScale,
      );
    }
    return layout.bubbleScale;
  };

  const updateSeatBubble = (seatId: TableSeatId, seat: PublicTableSeat | undefined, showLive: boolean) => {
    const spec = showLive && seat ? formatSeatActionBubble(seat) : null;
    if (!spec) {
      clearSeatBubble(seatId);
      return;
    }

    const layout = getActiveLayout(seatId);
    const compactVariant: 'hero' | 'rival' = seatId === 'hero' ? 'hero' : 'rival';
    const nextKey = `${layout.compactBubble ? `C:${compactVariant}` : 'N'}:${layout.bubbleScale.y}:${spec.tone}:${spec.label}`;
    const textureOptions = layout.compactBubble
      ? { compact: true, compactVariant }
      : undefined;
    let sprite = seatBubbles[seatId];
    if (!sprite) {
      const texture = createActionBubbleTexture(spec, textureOptions);
      const scale = resolveBubbleScale(seatId, layout, texture);
      const bubbleMat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      sprite = new THREE.Sprite(bubbleMat);
      sprite.name = `SeatBubble-${seatId}`;
      sprite.position.set(layout.bubblePos[0], layout.bubblePos[1], layout.bubblePos[2]);
      sprite.scale.set(scale.x, scale.y, 1);
      liveSeatsRoot.add(sprite);
      seatBubbles[seatId] = sprite;
      seatBubbleKeys[seatId] = nextKey;
      return;
    }

    sprite.position.set(layout.bubblePos[0], layout.bubblePos[1], layout.bubblePos[2]);
    if (seatBubbleKeys[seatId] !== nextKey) {
      const mat = sprite.material;
      const prevMap = mat.map;
      const nextTexture = createActionBubbleTexture(spec, textureOptions);
      const scale = resolveBubbleScale(seatId, layout, nextTexture);
      mat.map = nextTexture;
      mat.needsUpdate = true;
      sprite.scale.set(scale.x, scale.y, 1);
      prevMap?.dispose();
      seatBubbleKeys[seatId] = nextKey;
    }
    sprite.visible = true;
  };

  const syncDynamicSeatLayouts = (spot: SceneTableSnapshot) => {
    const nextOrder = getTableRivalOrder(spot);
    const nextKey = nextOrder.join(',');
    if (nextKey === activeLayoutKey) {
      return;
    }
    activeRivalOrder = nextOrder;
    activeSeatLayouts = computeSeatLayouts(nextOrder);
    activeLayoutKey = nextKey;

    for (const seatId of ALL_TABLE_SEATS) {
      const layout = getActiveLayout(seatId);
      seatStackGroups[seatId].position.set(layout.stackPos[0], 0, layout.stackPos[1]);
      seatStackGroups[seatId].rotation.y =
        seatId === 'hero' || !isMultiSeatTable() ? 0 : layout.cardRotY;
      seatBetGroups[seatId].position.set(layout.betPos[0], 0, layout.betPos[1]);

      const actorRing = seatActorRings[seatId];
      actorRing.position.set(layout.actorRingPos[0], 0.0055, layout.actorRingPos[1]);
      actorRing.rotation.y = layout.cardRotY;
      actorRing.scale.set(layout.actorRingScale[0], 1, layout.actorRingScale[1]);

      const winnerRing = seatWinnerRings[seatId];
      winnerRing.position.set(layout.actorRingPos[0], 0.0062, layout.actorRingPos[1]);
      winnerRing.rotation.y = layout.cardRotY;
      winnerRing.scale.set(layout.actorRingScale[0] * 1.08, 1, layout.actorRingScale[1] * 1.08);

      const sprite = seatBubbles[seatId];
      if (sprite) {
        sprite.position.set(layout.bubblePos[0], layout.bubblePos[1], layout.bubblePos[2]);
      }
    }
    for (const rival of RIVAL_IDS) {
      const pair = rivalCardGroups[rival];
      const layout = getActiveLayout(rival);
      pair.position.set(layout.cardPos[0], layout.cardPos[1], layout.cardPos[2]);
      pair.rotation.y = layout.cardRotY;
      // Force card rebuild if scale changed across seat counts
      if (rivalCardKeys[rival] !== '') {
        clearGroup(pair);
        rivalCardKeys[rival] = '';
      }
    }
  };

  const getRivalCardScale = (revealed: boolean): number => {
    const rivalCount = activeRivalOrder.length;
    if (rivalCount <= 3) {
      return revealed ? 0.92 : 0.78;
    }
    if (rivalCount <= 5) {
      return revealed ? 0.66 : 0.56;
    }
    return revealed ? 0.62 : 0.52;
  };

  const getRivalCardOffsetX = (revealed: boolean): number => {
    if (!isMultiSeatTable()) {
      return revealed ? 0.145 : 0.075;
    }
    const scale = getRivalCardScale(revealed);
    return revealed ? 0.158 * scale : 0.095 * scale;
  };

  const rebuildRivalCards = (
    rival: SceneRival,
    mode: 'face-down' | 'folded' | 'revealed',
    revealedCards: readonly string[] | null,
  ) => {
    const pair = rivalCardGroups[rival];
    clearGroup(pair);
    const layout = getActiveLayout(rival);

    if (mode === 'revealed' && revealedCards && revealedCards.length > 0) {
      const scale = getRivalCardScale(true);
      const offsetX = getRivalCardOffsetX(true);
      pair.position.set(layout.cardPos[0], layout.cardPos[1], layout.cardPos[2]);
      pair.rotation.y = layout.cardRotY;
      revealedCards.slice(0, 2).forEach((cardStr, i) => {
        // Strictly use revealedCards for face textures
        const faceTex = createCardFaceTexture(cardStr);
        const card = createCardMesh(faceTex, cardBackTex);
        card.scale.set(scale, 1, scale);
        card.position.set(i === 0 ? -offsetX : offsetX, 0.025 + i * 0.003, 0);
        card.rotation.x = 0.16;
        card.rotation.y = i === 0 ? 0.08 : -0.08;
        card.userData.cardKind = 'revealed';
        pair.add(card);
      });
      return;
    }

    const folded = mode === 'folded';
    const pos = folded ? layout.muckPos : layout.cardPos;
    const scale = getRivalCardScale(false);
    const offsetX = getRivalCardOffsetX(false);
    pair.position.set(pos[0], pos[1], pos[2]);
    pair.rotation.y = layout.cardRotY;

    for (let i = 0; i < 2; i += 1) {
      // Face-down cards use a single back material (1 draw call, no shadow cast) — never a hidden hole card
      const card = createFaceDownCardMesh(cardBackTex, {
        transparent: folded,
        opacity: folded ? FOLDED_CARD_OPACITY : 1,
      });
      card.scale.set(scale, 1, scale);
      card.position.set(i === 0 ? -offsetX : offsetX, i * 0.003, i === 0 ? 0.01 : -0.01);
      card.rotation.y = i === 0 ? 0.14 : -0.14;
      card.userData.cardKind = folded ? 'folded' : 'face-down';
      pair.add(card);
    }
  };

  const restoreRestingTransforms = () => {
    const isLive = isLiveSnapshot(currentSpot);
    const boardLayout = getActiveBoardLayout();
    const revealedOffsetX = getRivalCardOffsetX(true);
    const downOffsetX = getRivalCardOffsetX(false);

    // Restore board cards to resting grid positions
    for (let idx = 0; idx < boardCardHolders.length; idx += 1) {
      const holder = boardCardHolders[idx]!;
      const bx = boardLayout.xs[idx] ?? riverSlotX;
      holder.visible = true;
      holder.position.set(bx, BOARD_Y, boardLayout.z);
      holder.rotation.set(BOARD_TILT_X, 0, 0);
    }

    // Restore Hero card group & per-card resting transform & opacity
    const heroSeat = findLiveSeat(currentSpot, 'hero');
    const heroFolded = isLive && heroSeat?.status === 'folded';
    heroCardsGroup.visible = !isLive || (heroSeat?.status !== 'out' && currentSpot.heroCards.length > 0);
    heroCardsGroup.position.set(
      heroFolded ? FOLD.x : 0,
      heroFolded ? FOLD.y : 0,
      heroFolded ? FOLD.z : 0,
    );
    for (let i = 0; i < heroCardsGroup.children.length; i += 1) {
      heroCardsGroup.children[i]!.visible = true;
    }
    setObjectOpacity(heroCardsGroup, heroFolded ? FOLDED_CARD_OPACITY : 1);

    // Restore rival card groups resting transform, per-card visibility, flip & opacity
    const drillRivalSet = new Set<SceneRival>(ALL_SCENE_RIVALS);
    for (let rIdx = 0; rIdx < RIVAL_IDS.length; rIdx += 1) {
      const rival = RIVAL_IDS[rIdx]!;
      const pair = rivalCardGroups[rival];
      const layout = getActiveLayout(rival);
      const seat = findLiveSeat(currentSpot, rival);
      const isVisible = !isLive
        ? drillRivalSet.has(rival)
        : currentSpot.live?.street !== null &&
          (seat ? seat.status !== 'out' : isRivalCardsVisible(currentSpot, rival));
      pair.visible = isVisible;

      const isFolded = isLive && seat?.status === 'folded';
      const pos = isFolded ? layout.muckPos : layout.cardPos;
      pair.position.set(pos[0], pos[1], pos[2]);
      pair.rotation.set(0, layout.cardRotY, 0);
      setObjectOpacity(pair, isFolded ? FOLDED_CARD_OPACITY : 1);

      for (let i = 0; i < pair.children.length; i += 1) {
        const child = pair.children[i]!;
        child.visible = true;
        if (child.userData.cardKind === 'revealed') {
          child.position.set(i === 0 ? -revealedOffsetX : revealedOffsetX, 0.025 + i * 0.003, 0);
          child.rotation.set(0.16, i === 0 ? 0.08 : -0.08, 0);
        } else {
          child.position.set(i === 0 ? -downOffsetX : downOffsetX, i * 0.003, i === 0 ? 0.01 : -0.01);
          child.rotation.set(0, i === 0 ? 0.14 : -0.14, 0);
        }
      }
    }

    // Restore resting stationary chips in live mode and winner ring resting scale/opacity
    if (isLive && currentSpot.live) {
      applyLiveChipAllocation(computeRestingChipAllocation(currentSpot.live));
    }

    for (let i = 0; i < ALL_TABLE_SEATS.length; i += 1) {
      const seatId = ALL_TABLE_SEATS[i]!;
      seatBetGroups[seatId].visible = isLive;
      const layout = getActiveLayout(seatId);
      const winnerRing = seatWinnerRings[seatId];
      winnerRing.scale.set(layout.actorRingScale[0] * 1.08, 1, layout.actorRingScale[1] * 1.08);
      const mat = winnerRing.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.92;
    }
  };

  const snapAnimations = () => {
    if (activeRun !== null) {
      clearGroup(animFxGroup);
      activeRun = null;
    }
    restoreRestingTransforms();
  };

  const applyHighlightState = (highlight: LessonHighlight) => {
    currentHighlight = highlight;
    const isLive = isLiveSnapshot(currentSpot);
    const effective = getEffectiveHighlight(currentSpot, highlight);
    const showOuts = shouldShowOuts(currentSpot, highlight);

    potRing.visible = (effective === 'pot' || effective === 'total') && currentSpot.pot > 0;
    callRing.visible = !isLive && (effective === 'call' || effective === 'total') && currentSpot.call > 0;
    totalRing.visible = !isLive && effective === 'total';
    riverOutsRing.visible = showOuts;
    outsFanGroup.visible = showOuts;

    potChipsGroup.position.y = effective === 'pot' || effective === 'total' ? 0.032 : 0;
    callChipsGroup.position.y = !isLive && (effective === 'call' || effective === 'total') ? 0.036 : 0;

    for (let i = 0; i < seenHeartFrames.length; i += 1) {
      seenHeartFrames[i]!.visible = showOuts;
    }
  };

  const updateLiveSeats = (spot: SceneTableSnapshot, preserveFlightChips: boolean) => {
    const isLive = isLiveSnapshot(spot);
    liveSeatsRoot.visible = isLive;

    if (!isLive || !spot.live) {
      // Drill mode: dispose any live bubbles/stacks/bets and ensure all 3 rivals show face-down cards
      for (let i = 0; i < ALL_TABLE_SEATS.length; i += 1) {
        const seatId = ALL_TABLE_SEATS[i]!;
        clearSeatBubble(seatId);
        if (seatStackKeys[seatId] !== '') {
          clearGroup(seatStackGroups[seatId]);
          seatStackKeys[seatId] = '';
        }
        if (seatBetKeys[seatId] !== '') {
          clearGroup(seatBetGroups[seatId]);
          seatBetKeys[seatId] = '';
        }
        seatActorRings[seatId].visible = false;
        seatWinnerRings[seatId].visible = false;
      }
      const drillRivalSet = new Set<SceneRival>(ALL_SCENE_RIVALS);
      for (const rival of RIVAL_IDS) {
        if (drillRivalSet.has(rival)) {
          if (rivalCardKeys[rival] !== 'drill:face-down') {
            rebuildRivalCards(rival, 'face-down', null);
            rivalCardKeys[rival] = 'drill:face-down';
          }
          rivalCardGroups[rival].visible = true;
        } else {
          if (rivalCardGroups[rival].children.length > 0 || rivalCardKeys[rival] !== '') {
            clearGroup(rivalCardGroups[rival]);
            rivalCardKeys[rival] = '';
          }
          rivalCardGroups[rival].visible = false;
        }
      }
      return;
    }

    const live = spot.live;
    const occupiedSet = new Set<SceneRival>(getOccupiedRivals(spot));
    const inHand = live.street !== null;

    // Update rival cards (strictly face-down unless seat.revealedCards is non-null; dispose when hidden/out/idle)
    for (const rival of RIVAL_IDS) {
      const seat = findLiveSeat(spot, rival);
      if (!inHand || (seat ? seat.status === 'out' : !occupiedSet.has(rival))) {
        if (rivalCardGroups[rival].children.length > 0 || rivalCardKeys[rival] !== '') {
          clearGroup(rivalCardGroups[rival]);
          rivalCardKeys[rival] = '';
        }
        rivalCardGroups[rival].visible = false;
        continue;
      }

      const isFolded = seat?.status === 'folded';
      const hasReveal =
        !isFolded &&
        seat?.revealedCards !== null &&
        seat?.revealedCards !== undefined &&
        seat.revealedCards.length > 0;

      const cardMode: 'face-down' | 'folded' | 'revealed' = isFolded
        ? 'folded'
        : hasReveal
          ? 'revealed'
          : 'face-down';
      const nextCardKey =
        cardMode === 'revealed'
          ? `live:revealed:${seat!.revealedCards!.join(',')}`
          : `live:${cardMode}`;

      if (rivalCardKeys[rival] !== nextCardKey) {
        rebuildRivalCards(rival, cardMode, hasReveal ? seat!.revealedCards : null);
        rivalCardKeys[rival] = nextCardKey;
      }
      rivalCardGroups[rival].visible = true;
    }

    // Update stationary chip piles (conserving chips: centerPot = potChips - Σ streetChips,
    // or preserving mid-flight withheld piles on same-key updates)
    if (!preserveFlightChips) {
      applyLiveChipAllocation(computeRestingChipAllocation(live));
    }

    // Update actor glow, winner highlight, and action bubble per seat
    for (const seatId of ALL_TABLE_SEATS) {
      const seat = findLiveSeat(spot, seatId);

      const isActor = seat
        ? seat.isActor
        : seatId !== 'hero' && live.activeRival === seatId && occupiedSet.has(seatId);
      seatActorRings[seatId].visible = inHand && isActor;
      seatWinnerRings[seatId].visible = inHand && Boolean(seat?.isWinner);

      updateSeatBubble(seatId, seat, inHand);
    }
  };

  const updateSpot = (spot: SceneTableSnapshot) => {
    currentSpot = spot;
    const isLive = isLiveSnapshot(spot);
    syncDynamicSeatLayouts(spot);

    // Same-key update during an active flight: keep mid-flight chip & card state intact
    let preserveFlightState = false;
    if (activeRun !== null) {
      if (isLive && spot.live && getLiveEventKey(spot.live) === activeRun.eventKey) {
        const midAllocation = computeTableChipAllocation(
          spot.live,
          activeRun.animations,
          activeRun.lastElapsedMs,
        );
        if (midAllocation.reconcilable) {
          preserveFlightState = true;
          applyLiveChipAllocation(midAllocation);
        } else {
          snapAnimations();
        }
      } else {
        snapAnimations();
      }
    }

    fixtureSeatPropsGroup.visible = !isLive;
    callChipsGroup.visible = !isLive;
    riverSlot.visible = shouldShowRiverPlaceholder(spot);

    updateLiveSeats(spot, preserveFlightState);

    // Drill pot pile (live pot pile is managed by applyLiveChipAllocation)
    if (!isLive) {
      setCenterPotChips(chipsForAmount(spot.pot));
    }

    const heroSeat = findLiveSeat(spot, 'hero');
    const heroStatus = isLive ? (heroSeat?.status ?? 'active') : 'active';
    const boardLayout = getActiveBoardLayout();
    const cardsKey = [
      isLive ? 'L' : 'D',
      isMultiSeatTable() ? 'M' : 'C',
      isLive ? '0' : String(spot.call),
      heroStatus,
      spot.heroCards.join(','),
      spot.board.join(','),
    ].join(':');

    if (cardsKey === currentCardsKey) {
      applyHighlightState(currentHighlight);
      return;
    }
    currentCardsKey = cardsKey;

    clearGroup(boardGroup);
    clearGroup(heroCardsGroup);
    clearGroup(callChipsGroup);
    clearGroup(outsFanGroup);
    boardCardHolders = [];
    seenHeartFrames = [];

    // 1. Community Cards (0-5 enlarged, slightly tilted cards for crisp legibility)
    spot.board.slice(0, 5).forEach((cardStr, idx) => {
      const bx = boardLayout.xs[idx] ?? riverSlotX;
      const faceTex = createCardFaceTexture(cardStr);
      const holder = new THREE.Group();
      holder.name = `BoardCard-${idx}`;
      holder.position.set(bx, BOARD_Y, boardLayout.z);
      holder.rotation.x = BOARD_TILT_X;

      const cardMesh = createCardMesh(faceTex, cardBackTex);
      cardMesh.scale.set(boardLayout.scale, 1, boardLayout.scale);
      holder.add(cardMesh);

      if (!isLive && parseCard(cardStr).isHeart) {
        const frame = createHeartOutlineFrame();
        frame.scale.set(boardLayout.scale, 1, boardLayout.scale);
        frame.position.y = -0.004;
        holder.add(frame);
        seenHeartFrames.push(frame);
      }

      boardGroup.add(holder);
      boardCardHolders.push(holder);
    });

    // 2. Hero Hole Cards (0-2 cards; hidden when status is 'out', slid & faded when 'folded')
    const heroFolded = isLive && heroStatus === 'folded';
    const showHeroCards = !isLive || (heroStatus !== 'out' && spot.heroCards.length > 0);
    heroCardsGroup.visible = showHeroCards;
    heroCardsGroup.position.set(
      heroFolded ? FOLD.x : 0,
      heroFolded ? FOLD.y : 0,
      heroFolded ? FOLD.z : 0,
    );

    if (showHeroCards) {
      spot.heroCards.slice(0, 2).forEach((cardStr, idx) => {
        const offset = HERO_CARD_OFFSETS[idx] ?? { x: 0, z: 0.96, rotY: 0 };
        const faceTex = createCardFaceTexture(cardStr);
        const cardHolder = new THREE.Group();
        cardHolder.position.set(offset.x, HERO_CARD_Y, offset.z);
        cardHolder.rotation.y = offset.rotY;
        cardHolder.rotation.x = heroFolded ? 0.1 : HERO_CARD_TILT_X;

        const cardMesh = createCardMesh(faceTex, cardBackTex, {
          transparent: heroFolded,
          opacity: heroFolded ? FOLDED_CARD_OPACITY : 1,
        });
        cardMesh.scale.set(1.04, 1, 1.04);
        cardHolder.add(cardMesh);

        if (!isLive && parseCard(cardStr).isHeart) {
          const frame = createHeartOutlineFrame();
          frame.scale.set(1.06, 1, 1.06);
          frame.position.y = -0.004;
          cardHolder.add(frame);
          seenHeartFrames.push(frame);
        }

        heroCardsGroup.add(cardHolder);
      });
    }

    // 3. Hypothetical Call pile strictly in Drill mode
    if (!isLive && spot.call > 0) {
      callChipsGroup.add(createChipPile(chipsForAmount(spot.call)));
    }

    // 4. Ghostly Unseen Heart Outs Fan (Drill mode only — live mode shows no assumption ghost outs)
    if (!isLive) {
      const unseenHearts = getUnseenHearts(spot);
      const total = unseenHearts.length;
      unseenHearts.forEach((heartCard, idx) => {
        const norm = total > 1 ? idx / (total - 1) - 0.5 : 0;
        const faceTex = createCardFaceTexture(heartCard, { ghost: true });
        const ghostCard = createCardMesh(faceTex, cardBackTex, { ghost: true, opacity: 0.86 });
        ghostCard.scale.set(0.62, 0.6, 0.62);
        ghostCard.rotation.order = 'ZYX';
        ghostCard.rotation.x = Math.PI / 2 - 0.34;
        ghostCard.rotation.z = -norm * 0.58;
        ghostCard.position.set(
          norm * 0.64,
          0.11 + (1 - Math.abs(norm * 2)) * 0.08,
          idx * 0.008 - 0.04,
        );
        outsFanGroup.add(ghostCard);
      });
    }

    applyHighlightState(currentHighlight);
  };

  const playAnimations = (animations: readonly TableAnimation[], nowMs: number) => {
    snapAnimations();
    if (!isLiveSnapshot(currentSpot) || !currentSpot.live || animations.length === 0) {
      return;
    }

    const totalDurationMs = getPlanDurationMs(animations);
    if (totalDurationMs <= 0) {
      return;
    }

    if (!isChipPlanReconcilable(currentSpot.live, animations)) {
      return;
    }

    const dealFlyingCards: DealCardFlight[] = [];
    const boardCardFlights: BoardCardFlight[] = [];
    const chipFlights: ChipFlight[] = [];

    for (const anim of animations) {
      switch (anim.type) {
        case 'deal-hand': {
          const originPos = getDealOrigin(
            anim.dealerSeatId ?? currentSpot.live.dealerSeatId,
            activeSeatLayouts,
          );
          let orderIdx = 0;
          for (let cardSlotIdx = 0; cardSlotIdx < anim.cardsPerSeat; cardSlotIdx += 1) {
            for (const seatId of anim.seatIds) {
              const layout = getActiveLayout(seatId);
              const flyingCard = createFaceDownCardMesh(cardBackTex);
              const scale = seatId === 'hero' ? 0.92 : getRivalCardScale(false);
              flyingCard.scale.set(scale, 1, scale);
              flyingCard.position.set(originPos[0], originPos[1], originPos[2]);
              flyingCard.visible = false;
              animFxGroup.add(flyingCard);

              const slotOffsetX = cardSlotIdx === 0 ? -0.075 : 0.075;
              const endPos: readonly [number, number, number] =
                seatId === 'hero'
                  ? [
                      HERO_CARD_OFFSETS[cardSlotIdx]?.x ?? 0,
                      HERO_CARD_Y,
                      HERO_CARD_OFFSETS[cardSlotIdx]?.z ?? 0.96,
                    ]
                  : [layout.cardPos[0] + slotOffsetX, layout.cardPos[1] + 0.01, layout.cardPos[2]];

              const targetCardObj =
                seatId === 'hero'
                  ? (heroCardsGroup.children[cardSlotIdx] ?? null)
                  : (rivalCardGroups[seatId].children[cardSlotIdx] ?? null);

              const startDelayMs = anim.delayMs + orderIdx * anim.staggerMs;
              dealFlyingCards.push({
                mesh: flyingCard,
                targetCardObj,
                seatId,
                cardSlotIdx,
                startDelayMs,
                endMs: startDelayMs + anim.cardDurationMs,
                durationMs: anim.cardDurationMs,
                originPos,
                endPos,
                endRotY: layout.cardRotY,
              });
              orderIdx += 1;
            }
          }
          break;
        }

        case 'deal-board': {
          const originPos = getDealOrigin(
            anim.dealerSeatId ?? currentSpot.live.dealerSeatId,
            activeSeatLayouts,
          );
          const activeBoard = getActiveBoardLayout();
          for (let idx = anim.fromIndex; idx < anim.toIndex; idx += 1) {
            const holder = boardCardHolders[idx];
            if (!holder) {
              continue;
            }
            const startDelayMs = anim.delayMs + (idx - anim.fromIndex) * anim.staggerMs;
            boardCardFlights.push({
              holder,
              originPos,
              targetX: activeBoard.xs[idx] ?? riverSlotX,
              i: idx - anim.fromIndex,
              n: anim.toIndex - anim.fromIndex,
              x0: activeBoard.xs[anim.fromIndex]!,
              gap: activeBoard.xs[1]! - activeBoard.xs[0]!,
              river: idx === 4,
              startDelayMs,
              endMs: startDelayMs + anim.cardDurationMs,
              durationMs: anim.cardDurationMs,
            });
          }
          break;
        }

        case 'bet-chips': {
          const layout = getActiveLayout(anim.seatId);
          const from = skin.clay ? flights.betFrom(anim.seatId, layout.stackPos) : layout.stackPos;
          const pile = createChipPile(anim.chips, { scale: layout.betScale });
          pile.userData.fly = {
            kind: anim.ante ? 'sweep' : 'bet',
            chips: anim.chips,
            seat: anim.seatId,
            a: anim.ante ? layout.stackScale : flights.betSize(anim.seatId, layout.betScale),
            b: anim.toPot ? 1 : layout.betScale,
          } satisfies flights.FlyTag;
          pile.position.set(from[0], 0.01, from[1]);
          pile.visible = false;
          animFxGroup.add(pile);
          const endPos: readonly [number, number, number] = anim.toPot
            ? [POT_POS.x, 0.01, POT_POS.z]
            : [layout.betPos[0], 0.01, layout.betPos[1]];
          chipFlights.push({
            group: pile,
            baseScale: layout.betScale,
            startDelayMs: anim.delayMs,
            endMs: anim.delayMs + anim.durationMs,
            durationMs: anim.durationMs,
            startPos: [from[0], 0.01, from[1]],
            endPos,
            arcHeight: anim.toPot ? 0.11 : 0.12,
            shrinkAtEnd: Boolean(anim.toPot),
            phase: -1,
          });
          break;
        }

        case 'street-sweep': {
          for (const source of anim.fromSeats) {
            const layout = getActiveLayout(source.seatId);
            const pile = createChipPile(source.chips, { scale: layout.betScale });
            pile.userData.fly = {
              kind: 'sweep',
              chips: source.chips,
              seat: source.seatId,
              a: layout.betScale,
              b: 1,
            } satisfies flights.FlyTag;
            pile.position.set(layout.betPos[0], 0.01, layout.betPos[1]);
            pile.visible = false;
            animFxGroup.add(pile);
            chipFlights.push({
              group: pile,
              baseScale: layout.betScale,
              startDelayMs: anim.delayMs,
              endMs: anim.delayMs + anim.durationMs,
              durationMs: anim.durationMs,
              startPos: [layout.betPos[0], 0.01, layout.betPos[1]],
              endPos: [POT_POS.x, 0.01, POT_POS.z],
              arcHeight: 0.08,
              shrinkAtEnd: true,
              phase: -1,
            });
          }
          break;
        }

        case 'payout': {
          for (const transfer of anim.transfers) {
            const layout = getActiveLayout(transfer.seatId);
            const pile = createChipPile(transfer.chips, { scale: layout.betScale });
            pile.userData.fly = {
              kind: 'payout',
              chips: transfer.chips,
              seat: transfer.seatId,
              a: 1,
              b: layout.stackScale,
            } satisfies flights.FlyTag;
            pile.position.set(POT_POS.x, 0.01, POT_POS.z);
            pile.visible = false;
            animFxGroup.add(pile);
            chipFlights.push({
              group: pile,
              baseScale: layout.betScale,
              startDelayMs: anim.delayMs,
              endMs: anim.delayMs + anim.durationMs,
              durationMs: anim.durationMs,
              startPos: [POT_POS.x, 0.01, POT_POS.z],
              endPos: [layout.stackPos[0], 0.01, layout.stackPos[1]],
              arcHeight: 0.13,
              shrinkAtEnd: true,
              phase: -1,
            });
          }
          break;
        }

        case 'fold-seat':
        case 'showdown-reveal':
          break;
      }
    }

    activeRun = {
      eventKey: getLiveEventKey(currentSpot.live),
      startTimeMs: nowMs,
      totalDurationMs,
      animations,
      dealFlyingCards,
      boardCardFlights,
      chipFlights,
      lastElapsedMs: 0,
    };

    // Apply t=0 frame immediately so cards/chips start cleanly at their origin
    stepAnimations(nowMs);
  };

  const stepAnimations = (nowMs: number): boolean => {
    if (activeRun === null) {
      return false;
    }

    const run = activeRun;
    const elapsed = Math.max(0, nowMs - run.startTimeMs) * flights.rate();
    if (elapsed >= run.totalDurationMs) {
      snapAnimations();
      return false;
    }
    run.lastElapsedMs = elapsed;

    // 1. Deal hand flying cards — per-card visibility settling (zero per-frame Map allocation)
    const dealCards = run.dealFlyingCards;
    for (let i = 0; i < dealCards.length; i += 1) {
      const card = dealCards[i]!;
      const local = elapsed - card.startDelayMs;
      if (local < 0) {
        card.mesh.visible = false;
        if (card.targetCardObj) {
          card.targetCardObj.visible = false;
        }
      } else if (elapsed < card.endMs) {
        card.mesh.visible = true;
        flights.card(card, local / card.durationMs);
        if (card.targetCardObj) {
          card.targetCardObj.visible = false;
        }
      } else {
        card.mesh.visible = skin.clay && flights.keep(card);
        if (card.targetCardObj) {
          card.targetCardObj.visible = true;
        }
      }
    }

    // 2. Deal board cards from dealer origin
    const activeBoardZ = getActiveBoardLayout().z;
    const boardFlights = run.boardCardFlights;
    for (let i = 0; i < boardFlights.length; i += 1) {
      const bf = boardFlights[i]!;
      const local = elapsed - bf.startDelayMs;
      if (local < 0) {
        bf.holder.visible = false;
      } else if (elapsed < bf.endMs) {
        bf.holder.visible = true;
        flights.board(bf, local / bf.durationMs, BOARD_Y, BOARD_TILT_X, activeBoardZ);
      } else {
        bf.holder.visible = true;
        bf.holder.position.set(bf.targetX, BOARD_Y, activeBoardZ);
        bf.holder.rotation.set(BOARD_TILT_X, 0, 0);
      }
    }

    // 3. Flying chip piles (bet, street-sweep, payout) with phase-gated stationary pile updates
    const chipFlights = run.chipFlights;
    let chipPhaseChanged = false;
    for (let i = 0; i < chipFlights.length; i += 1) {
      const flight = chipFlights[i]!;
      const local = elapsed - flight.startDelayMs;
      let nextPhase: number;
      if (local < 0) {
        nextPhase = 0;
        flight.group.visible = false;
      } else if (elapsed < flight.endMs) {
        nextPhase = 1;
        flight.group.visible = true;
        flights.chip(flight, local / flight.durationMs);
      } else {
        nextPhase = 2;
        flight.group.visible = false;
      }

      if (nextPhase !== flight.phase) {
        flight.phase = nextPhase;
        chipPhaseChanged = true;
      }
    }

    if (chipPhaseChanged && currentSpot.live) {
      applyLiveChipAllocation(computeTableChipAllocation(currentSpot.live, run.animations, elapsed));
    }

    // 4. Direct-transform animations (fold-seat, showdown-reveal, winner pulse) — zero closures
    const anims = run.animations;
    for (let a = 0; a < anims.length; a += 1) {
      const anim = anims[a]!;
      if (anim.type === 'fold-seat') {
        const local = elapsed - anim.delayMs;
        const u = local <= 0 ? 0 : easeOutCubic(local / anim.durationMs);
        const opacity = 1 + (FOLDED_CARD_OPACITY - 1) * u;
        if (anim.seatId === 'hero') {
          flights.fold(anim, heroCardsGroup, [0, 0, 0], [FOLD.x, FOLD.y, FOLD.z], local);
          setObjectOpacity(heroCardsGroup, opacity);
        } else {
          const layout = getActiveLayout(anim.seatId);
          const pair = rivalCardGroups[anim.seatId];
          flights.fold(anim, pair, layout.cardPos, layout.muckPos, local);
          setObjectOpacity(pair, opacity);
        }
      } else if (anim.type === 'showdown-reveal') {
        if (anim.seatId !== 'hero') {
          const pair = rivalCardGroups[anim.seatId];
          const local = elapsed - anim.delayMs;
          flights.reveal(
            anim,
            pair.children,
            getRivalCardOffsetX(false),
            getRivalCardOffsetX(true),
            local,
            getActiveLayout(anim.seatId).cardPos[0],
          );
        }
      } else if (anim.type === 'payout') {
        const local = elapsed - anim.delayMs;
        const u = local <= 0 ? 0 : Math.min(1, local / anim.durationMs);
        const pulse = Math.sin(u * Math.PI);
        const winners = anim.winnerIds;
        for (let w = 0; w < winners.length; w += 1) {
          const winnerId = winners[w]!;
          const layout = getActiveLayout(winnerId);
          const ring = seatWinnerRings[winnerId];
          ring.visible = true;
          const scaleBoost = 1 + pulse * 0.14;
          ring.scale.set(
            layout.actorRingScale[0] * 1.08 * scaleBoost,
            1,
            layout.actorRingScale[1] * 1.08 * scaleBoost,
          );
          const mat = ring.material as THREE.MeshStandardMaterial;
          mat.opacity = 0.65 + pulse * 0.35;
        }
      }
    }

    return true;
  };

  updateSpot(initialSpot);

  return {
    root,
    updateSpot,
    updateHighlight: applyHighlightState,
    playAnimations,
    stepAnimations,
    snapAnimations,
    hasActiveAnimations: () => activeRun !== null,
  };
}
