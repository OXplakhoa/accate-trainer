import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DENOMINATIONS,
  emptyChips,
  initialDistribution,
  RIVAL_IDS,
  type ChipCounts,
  type RivalId,
} from '../../../src/engine';
import type { SceneTableSnapshot } from '../../../src/ui/drill3d/contract';
import type {
  FigureFrameContext,
  FigureReactionKind,
  RivalFigure,
} from '../../../src/ui/drill3d/scene/figures/rivalRig';
import type { FigureLod } from '../../../src/ui/drill3d/scene/figures/sharedFigureResources';
import {
  computeSeatLayouts,
  HERO_SEAT_LAYOUT,
  type SeatLayout,
} from '../../../src/ui/drill3d/scene/seatLayout';
import type { PublicTableSeat, TableSeatId } from '../../../src/ui/sandbox/types';

vi.mock('../../../src/ui/drill3d/scene/textures', async () => {
  const three = await import('three');
  const makeTex = (name: string) => {
    const tex = new three.Texture();
    tex.name = name;
    return tex;
  };
  return {
    createCardBackTexture: () => makeTex('card-back'),
    createCardFaceTexture: (card: string) => makeTex(`card-face:${card}`),
    createChipEdgeTexture: () => makeTex('chip-edge'),
    createChipTopTexture: (_b: string, _s: string, _a: string, label: string) =>
      makeTex(`chip:${label}`),
    createRiverSlotTexture: () => makeTex('river-slot'),
    createWoodTexture: () => makeTex('wood'),
    createFeltTexture: () => makeTex('felt'),
    createWallArtTexture: () => makeTex('wall-art'),
  };
});

vi.mock('../../../src/ui/drill3d/scene/actionBubble', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/ui/drill3d/scene/actionBubble')>();
  const three = await import('three');
  return {
    ...actual,
    createActionBubbleTexture: (
      spec: { label: string; tone: string },
      options?: { compact?: boolean; compactVariant?: 'hero' | 'rival' },
    ) => {
      const tex = new three.Texture();
      tex.name = `bubble:${spec.label}`;
      if (options?.compact) {
        const isRival = options.compactVariant === 'rival';
        const layout = isRival
          ? actual.computeRivalCompactBubbleLayout(194.84)
          : actual.computeHeroActionBubbleLayout(194.84);
        tex.image = { width: layout.canvasWidth, height: layout.canvasHeight };
        tex.userData.bubbleLayout = layout;
      } else {
        tex.image = {
          width: actual.ACTION_BUBBLE_CANVAS.width,
          height: actual.ACTION_BUBBLE_CANVAS.height,
        };
      }
      return tex;
    },
  };
});

const P4C_RIVALS = ['dai-gia', 'tho', 'bay'] as const satisfies readonly RivalId[];
const ALL_REACTIONS: readonly FigureReactionKind[] = [
  'check',
  'call',
  'bet',
  'raise',
  'fold',
  'all-in',
  'win',
  'lose',
  'declare',
];

function makeFrame(
  three: typeof THREE,
  layout: SeatLayout,
  overrides: Partial<FigureFrameContext> = {},
): FigureFrameContext {
  return {
    timeSec: 0,
    activeSeatHead: null,
    lastAggressorHead: null,
    heroHead: new three.Vector3(0, 0.72, 1.8),
    potCenter: new three.Vector3(0, 0.04, 0.12),
    boardCenter: new three.Vector3(0, 0.02, -0.22),
    ownSeat: {
      betPos: new three.Vector3(layout.betPos[0], 0.01, layout.betPos[1]),
      stackPos: new three.Vector3(layout.stackPos[0], 0.01, layout.stackPos[1]),
      cardPos: new three.Vector3(layout.cardPos[0], layout.cardPos[1], layout.cardPos[2]),
      muckPos: new three.Vector3(layout.muckPos[0], layout.muckPos[1], layout.muckPos[2]),
    },
    isHeroDecision: false,
    seatCount: 4,
    reducedMotion: false,
    ...overrides,
  };
}

function measureFigureStats(
  figure: RivalFigure,
  countGeometryTriangles: (geo: THREE.BufferGeometry) => number,
): {
  readonly trianglesExcludingOutline: number;
  readonly visibleMeshes: number;
  readonly castShadowMeshes: number;
  readonly receiveShadowNames: readonly string[];
  readonly headReceiveShadow: boolean;
} {
  let trianglesExcludingOutline = 0;
  let visibleMeshes = 0;
  let castShadowMeshes = 0;
  const receiveShadowNames: string[] = [];
  let headReceiveShadow = false;

  const isAncestorVisible = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  };

  figure.joints.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (isAncestorVisible(mesh)) {
      visibleMeshes += 1;
      if (mesh.name !== 'HeadOutline') {
        trianglesExcludingOutline += countGeometryTriangles(mesh.geometry);
      }
    }
    if (mesh.castShadow) {
      castShadowMeshes += 1;
    }
    if (mesh.receiveShadow) {
      receiveShadowNames.push(mesh.name);
      if (mesh.parent === figure.joints.head) {
        headReceiveShadow = true;
      }
    }
  });

  return {
    trianglesExcludingOutline,
    visibleMeshes,
    castShadowMeshes,
    receiveShadowNames,
    headReceiveShadow,
  };
}

function hasVertexColorMatchingHex(
  three: typeof THREE,
  obj: THREE.Object3D,
  expectedHex: number,
  channelTolerance = 2,
): boolean {
  const expR = (expectedHex >> 16) & 0xff;
  const expG = (expectedHex >> 8) & 0xff;
  const expB = expectedHex & 0xff;

  const tmp = new three.Color();
  const srgb = { r: 0, g: 0, b: 0 };
  let found = false;

  obj.traverse((child) => {
    if (found) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const colAttr = mesh.geometry.attributes.color as THREE.BufferAttribute | undefined;
    if (!colAttr) return;
    for (let i = 0; i < colAttr.count; i += 1) {
      tmp.setRGB(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
      tmp.getRGB(srgb, three.SRGBColorSpace);
      const r = Math.round(srgb.r * 255);
      const g = Math.round(srgb.g * 255);
      const b = Math.round(srgb.b * 255);
      if (
        Math.abs(r - expR) <= channelTolerance &&
        Math.abs(g - expG) <= channelTolerance &&
        Math.abs(b - expB) <= channelTolerance
      ) {
        found = true;
        return;
      }
    }
  });
  return found;
}

describe('P4c 3D characters (Đại gia, Thỏ, Bẫy) + Đại gia tower stack (§3.6–§3.8, §5, §6)', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers all 9 rivals (0 placeholders), shares <= 5 material UUIDs, and meets LOD0/LOD1 budgets & hex palettes', async () => {
    const three = await import('three');
    const { countGeometryTriangles, createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure, RIVAL_FIGURE_REGISTRY } = await import(
      '../../../src/ui/drill3d/scene/rivalRegistry'
    );

    expect(Object.keys(RIVAL_FIGURE_REGISTRY).sort()).toEqual([...RIVAL_IDS].sort());

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);
    const allMaterialUuids = new Set<string>();

    const expectedSpecs: Readonly<
      Record<
        (typeof P4C_RIVALS)[number],
        { readonly targetHeight: number; readonly hexChecks: readonly number[] }
      >
    > = {
      'dai-gia': {
        targetHeight: 1.0,
        hexChecks: [0xf0cba4, 0xefe3c8, 0xf3cf7a, 0x7d5c16, 0x65501e, 0xfdf6e3, 0x1b2421, 0xc73b3a, 0x6b4226, 0xff7a3d],
      },
      tho: {
        targetHeight: 1.12,
        hexChecks: [0xf3f5ef, 0xe8ece2, 0xe6b0b0, 0xb7cba9, 0x4e5c4c, 0xc6d8b9],
      },
      bay: {
        targetHeight: 0.88,
        hexChecks: [0xecd2b8, 0x2e2236, 0xcfa6e8, 0x472c54, 0x2c1738, 0xedc28d, 0xc79e59],
      },
    };

    for (const lod of [0, 1] as const) {
      const triLimit = lod === 0 ? 6000 : 3500;
      const castShadowLimit = lod === 0 ? 4 : 2;
      const seatCount = lod === 0 ? 4 : 10;

      for (const id of RIVAL_IDS) {
        const built = buildRivalFigure(id, layouts[id]!, shared, lod);
        expect(Boolean(built.group.userData.isPlaceholder)).toBe(false);
        const frame = makeFrame(three, layouts[id]!, { seatCount });
        built.figure.update(0.016, frame);
        built.group.updateMatrixWorld(true);

        built.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m) allMaterialUuids.add(m.uuid);
          }
        });

        const stats = measureFigureStats(built.figure, countGeometryTriangles);
        expect(
          stats.trianglesExcludingOutline,
          `${id} LOD${lod} tris ${stats.trianglesExcludingOutline} <= ${triLimit}`,
        ).toBeLessThanOrEqual(triLimit);
        expect(
          stats.visibleMeshes,
          `${id} LOD${lod} visible meshes ${stats.visibleMeshes} <= 12`,
        ).toBeLessThanOrEqual(12);
        expect(
          stats.castShadowMeshes,
          `${id} LOD${lod} castShadow ${stats.castShadowMeshes} <= ${castShadowLimit}`,
        ).toBeLessThanOrEqual(castShadowLimit);
        expect(stats.headReceiveShadow, `${id} LOD${lod} head.receiveShadow`).toBe(false);
        expect(stats.receiveShadowNames, `${id} LOD${lod} receiveShadow`).toEqual(['TorsoMesh']);

        const outline = built.group.getObjectByName('HeadOutline')!;
        expect(outline).toBeDefined();
        if (P4C_RIVALS.includes(id as (typeof P4C_RIVALS)[number]) || lod === 1) {
          expect(outline.visible, `${id} LOD${lod} lightHead/LOD1 outline visible`).toBe(true);
        }

        if (lod === 0 && id in expectedSpecs) {
          const spec = expectedSpecs[id as (typeof P4C_RIVALS)[number]];
          const headBox = new three.Box3();
          const v = new three.Vector3();
          built.figure.joints.head.traverseVisible((child) => {
            const m = child as THREE.Mesh;
            if (!m.isMesh || m.name === 'HeadOutline' || !m.geometry?.attributes?.position) return;
            const pos = m.geometry.attributes.position;
            for (let i = 0; i < pos.count; i += 1) {
              v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
              headBox.expandByPoint(v);
            }
          });
          expect(
            Math.abs(headBox.max.y - spec.targetHeight),
            `${id} head top ${headBox.max.y.toFixed(3)} vs ${spec.targetHeight}`,
          ).toBeLessThanOrEqual(0.04);

          if (id === 'dai-gia') {
            // Wide fedora brim ~0.62 u
            expect(headBox.max.x - headBox.min.x).toBeGreaterThanOrEqual(0.58);
          }

          for (const hex of spec.hexChecks) {
            expect(
              hasVertexColorMatchingHex(three, built.group, hex, 2),
              `${id} missing hex #${hex.toString(16).padStart(6, '0')}`,
            ).toBe(true);
          }
        }

        built.figure.dispose();
      }
    }

    expect(allMaterialUuids.size).toBeLessThanOrEqual(5);
    shared.dispose();
  });

  it('keeps rest arms/hands y >= 0.125 and solves 2-bone IK reach across 4/7/10 seats for Đại gia, Thỏ, and Bẫy', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const scenarios: readonly (readonly RivalId[])[] = [
      ['dai-gia', 'tho', 'bay'],
      ['da', 'ca', 'cao', 'dai-gia', 'tho', 'bay'],
      [...RIVAL_IDS],
    ];

    const chestInv = new three.Matrix4();
    const elbowInChest = new three.Vector3();
    const handWorld = new three.Vector3();
    const restHandWorld = new three.Vector3();
    const v = new three.Vector3();

    for (const rivals of scenarios) {
      const layouts = computeSeatLayouts(rivals);
      const seatCount = rivals.length + 1;
      const lod: FigureLod = seatCount >= 7 ? 1 : 0;

      for (const id of P4C_RIVALS) {
        const layout = layouts[id]!;
        const built = buildRivalFigure(id, layout, shared, lod);
        built.group.updateMatrixWorld(true);

        // Verify rest arm/hand vertices y >= 0.125
        for (const armJoint of [built.figure.joints.upperArmL, built.figure.joints.upperArmR]) {
          armJoint.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
            const pos = mesh.geometry.attributes.position;
            let minY = Infinity;
            for (let i = 0; i < pos.count; i += 1) {
              v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
              if (v.y < minY) minY = v.y;
            }
            expect(minY, `${seatCount}s ${id} ${mesh.name} rest min.y`).toBeGreaterThanOrEqual(0.125);
          });
        }

        built.figure.joints.handR.getWorldPosition(restHandWorld);
        const frame = makeFrame(three, layout, { seatCount, timeSec: 1.0 });
        for (const target of [
          frame.ownSeat.betPos,
          frame.ownSeat.stackPos,
          frame.ownSeat.cardPos,
          frame.ownSeat.muckPos,
        ]) {
          built.figure.setPoseTarget({
            reachR: { target, weight: 1.0, palm: 'push' },
            reachL: { target, weight: 0.6, palm: 'down' },
          });
          built.figure.update(0.05, frame);
          built.group.updateMatrixWorld(true);

          chestInv.copy(built.figure.joints.chest.matrixWorld).invert();
          built.figure.joints.foreArmL.getWorldPosition(elbowInChest).applyMatrix4(chestInv);
          expect(Number.isFinite(elbowInChest.x)).toBe(true);
          expect(elbowInChest.x, `${seatCount}s ${id} elbowL`).toBeGreaterThan(0.11);

          built.figure.joints.foreArmR.getWorldPosition(elbowInChest).applyMatrix4(chestInv);
          expect(Number.isFinite(elbowInChest.x)).toBe(true);
          expect(elbowInChest.x, `${seatCount}s ${id} elbowR`).toBeLessThan(-0.11);

          built.figure.joints.handR.getWorldPosition(handWorld);
          expect(Number.isFinite(handWorld.x) && Number.isFinite(handWorld.y) && Number.isFinite(handWorld.z)).toBe(true);
          expect(handWorld.distanceTo(target)).toBeLessThan(restHandWorld.distanceTo(target) + 0.08);
        }

        built.figure.dispose();
      }
    }

    shared.dispose();
  });

  it('enforces reduced motion 2 s invariance, Bẫy smirk on every check, Thỏ ear fold on scared, and Đại gia win-only smoke puff', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);

    // 1. Reduced motion 2 s transform invariance across all 3 P4c characters
    for (const id of P4C_RIVALS) {
      const layout = layouts[id]!;
      const built = buildRivalFigure(id, layout, shared, 0);
      built.figure.setReducedMotion(true);
      const frame = makeFrame(three, layout, { reducedMotion: true });
      built.figure.update(0, frame);

      const snapshotTransforms = (): number[] => {
        const values: number[] = [];
        const j = built.figure.joints;
        for (const obj of [
          j.hips, j.spine, j.chest, j.neck, j.head,
          j.upperArmL, j.foreArmL, j.handL, j.upperArmR, j.foreArmR, j.handR,
        ]) {
          values.push(
            obj.position.x, obj.position.y, obj.position.z,
            obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w,
            obj.scale.x, obj.scale.y, obj.scale.z,
          );
        }
        return values;
      };

      const before = snapshotTransforms();
      built.figure.playReaction('win', { frame });
      for (let step = 1; step <= 40; step += 1) {
        built.figure.update(0.05, { ...frame, timeSec: step * 0.05 });
      }
      expect(snapshotTransforms()).toEqual(before);

      if (id === 'dai-gia') {
        expect(built.group.getObjectByName('FxCigarSmoke')!.visible).toBe(false);
        expect(built.group.getObjectByName('PropCigar')!.visible).toBe(true);
      }
      built.figure.dispose();
    }

    // 2. Bẫy shows smirk on EVERY check regardless of context (§4.4)
    const bayBuilt = buildRivalFigure('bay', layouts.bay!, shared, 0);
    const bayFrame = makeFrame(three, layouts.bay!);
    for (const amount of [undefined, 0, 50, 500]) {
      bayBuilt.figure.playReaction('check', { frame: bayFrame, amount });
      bayBuilt.figure.update(0.2, { ...bayFrame, timeSec: 0.2 });
      const smirkMesh = bayBuilt.figure.joints.mouth.getObjectByName('Mouth_smirk')!;
      expect(smirkMesh.visible).toBe(true);
    }
    bayBuilt.figure.dispose();

    // 3. Thỏ ears fold back toward ~0.95 u on fold / lose / all-in (scared)
    const thoBuilt = buildRivalFigure('tho', layouts.tho!, shared, 0);
    const thoFrame = makeFrame(three, layouts.tho!);
    const measureEarsTopY = (): number => {
      thoBuilt.group.updateMatrixWorld(true);
      const ears = thoBuilt.group.getObjectByName('ThoEars')!;
      const box = new three.Box3().setFromObject(ears);
      return box.max.y;
    };
    thoBuilt.figure.update(0.016, thoFrame);
    const uprightY = measureEarsTopY();
    expect(uprightY).toBeGreaterThanOrEqual(1.07);

    const durFold = thoBuilt.figure.playReaction('lose', { frame: thoFrame });
    for (let s = 1; s <= 10; s += 1) {
      thoBuilt.figure.update((durFold * 0.5) / 10000, { ...thoFrame, timeSec: (s * durFold * 0.5) / 10000 });
    }
    const foldedY = measureEarsTopY();
    expect(foldedY).toBeLessThan(uprightY - 0.1);
    expect(foldedY).toBeLessThanOrEqual(0.99);
    thoBuilt.figure.dispose();

    // 4. Đại gia win-only 600 ms smoke puff going UP and BACK (-Z local), hidden at idle & after 600 ms
    const dgBuilt = buildRivalFigure('dai-gia', layouts['dai-gia']!, shared, 0);
    const dgFrame = makeFrame(three, layouts['dai-gia']!);
    const smoke = dgBuilt.group.getObjectByName('FxCigarSmoke')!;
    const cigarGroup = dgBuilt.group.getObjectByName('DaiGiaCigarGroup')!;
    expect(smoke.visible).toBe(false);
    expect(cigarGroup.parent).toBe(dgBuilt.figure.joints.props.handR);

    dgBuilt.figure.playReaction('win', { frame: dgFrame });
    for (let s = 1; s <= 6; s += 1) {
      dgBuilt.figure.update(0.05, { ...dgFrame, timeSec: s * 0.05 });
    }
    expect(cigarGroup.parent).toBe(dgBuilt.figure.joints.props.mouth);
    expect(smoke.visible).toBe(true);
    expect(smoke.position.y).toBeGreaterThan(0.05);
    expect(smoke.position.z).toBeLessThan(-0.05);

    for (let s = 7; s <= 14; s += 1) {
      dgBuilt.figure.update(0.05, { ...dgFrame, timeSec: s * 0.05 });
    }
    expect(smoke.visible).toBe(false);
    dgBuilt.figure.dispose();

    shared.dispose();
  });

  it('arranges Đại gia real stack into 1-2 tall towers with exact INV-1 per-denom counts, felt norm <= 0.97, and byte-identical 4-seat non-Đại-gia layouts', async () => {
    const three = await import('three');
    const { buildTabletop, createChipPile } = await import(
      '../../../src/ui/drill3d/scene/buildTabletop'
    );
    const { TABLE_METRICS } = await import('../../../src/ui/drill3d/scene/buildRoomAndTable');

    // 1. 4-seat non-Đại-gia layouts stay byte-identical
    const fourClassic = computeSeatLayouts(['ca', 'cao', 'nong']);
    expect(fourClassic.hero).toEqual(HERO_SEAT_LAYOUT);
    expect('stackStyle' in fourClassic.ca!).toBe(false);
    expect('stackStyle' in fourClassic.cao!).toBe(false);
    expect('stackStyle' in fourClassic.nong!).toBe(false);

    // 2. Exact INV-1 chip conservation & 1-2 column count for tower vs standard
    const sampleChips: ChipCounts = { 5: 6, 10: 5, 50: 4, 100: 2 }; // 17 chips -> 1 tower vs 4 standard cols
    const bigChips: ChipCounts = { 5: 8, 10: 8, 50: 6, 100: 4 }; // 26 chips -> 2 towers vs 4 standard cols

    for (const [chips, expectedTowerCols] of [
      [sampleChips, 1],
      [bigChips, 2],
    ] as const) {
      const tower = createChipPile(chips, { scale: 0.44, stackStyle: 'tower' });
      const standard = createChipPile(chips, { scale: 0.44, compactGrid: true });

      const countPerDenom = (grp: THREE.Object3D): Record<number, number> => {
        const counts: Record<number, number> = { 5: 0, 10: 0, 50: 0, 100: 0 };
        const cols = new Set<string>();
        const mat = new three.Matrix4();
        const pos = new three.Vector3();
        for (const child of grp.children) {
          const inst = child as THREE.InstancedMesh;
          expect(inst.isInstancedMesh).toBe(true);
          const mats = inst.material as THREE.MeshStandardMaterial[];
          const denom = Number(mats[1]!.map!.name.split(':')[1]);
          counts[denom] = (counts[denom] ?? 0) + inst.count;
          for (let i = 0; i < inst.count; i += 1) {
            inst.getMatrixAt(i, mat);
            pos.setFromMatrixPosition(mat);
            cols.add(`${pos.x.toFixed(3)},${pos.z.toFixed(3)}`);
          }
        }
        expect(Object.isExtensible(cols)).toBe(true);
        (counts as Record<string, number>)._cols = cols.size;
        return counts;
      };

      const towerStats = countPerDenom(tower) as Record<string, number>;
      const stdStats = countPerDenom(standard) as Record<string, number>;

      for (const d of DENOMINATIONS) {
        expect(towerStats[d], `tower INV-1 denom ${d}`).toBe(chips[d]);
        expect(stdStats[d]).toBe(chips[d]);
      }
      expect(towerStats._cols).toBe(expectedTowerCols);
      expect(stdStats._cols).toBe(4);
    }

    // 3. Real tabletop 10-seat SeatStack-dai-gia uses tower layout and stays within felt norm <= 0.97
    const dist = initialDistribution(10).perPlayer;
    const spot: SceneTableSnapshot = {
      pot: 500,
      call: 0,
      heroCards: ['A♥', 'K♦'],
      board: ['Q♥', '8♦', '5♣', '2♠', '10♣'],
      live: {
        potChips: { 5: 0, 10: 50, 50: 0, 100: 0 },
        handNumber: 1,
        timelineLength: 10,
        dealerSeatId: 'hero',
        street: 'river',
        occupiedRivals: RIVAL_IDS,
        activeRival: null,
        activePlayerName: 'Hero',
        payoutTransfers: [],
        seats: [
          {
            id: 'hero',
            stackChips: dist,
            streetChips: emptyChips(),
            status: 'active',
            lastAction: null,
            isActor: true,
            isWinner: false,
            revealedCards: ['A♥', 'K♦'],
          },
          ...RIVAL_IDS.map((id) => ({
            id: id as TableSeatId,
            stackChips: id === 'dai-gia' ? bigChips : dist,
            streetChips: emptyChips(),
            status: 'active' as const,
            lastAction: null,
            isActor: false,
            isWinner: false,
            revealedCards: null,
          })),
        ],
      },
    };
    const rig = buildTabletop(spot);
    rig.root.updateMatrixWorld(true);
    const dgStack = rig.root.getObjectByName('SeatStack-dai-gia')!;
    const v = new three.Vector3();
    const instMat = new three.Matrix4();
    const worldMat = new three.Matrix4();
    let maxNorm = -Infinity;
    let totalInstances = 0;
    const cols = new Set<string>();
    dgStack.traverseVisible((child) => {
      const inst = child as THREE.InstancedMesh;
      if (!inst.isInstancedMesh || !inst.geometry?.attributes?.position) return;
      totalInstances += inst.count;
      const pos = inst.geometry.attributes.position;
      for (let m = 0; m < inst.count; m += 1) {
        inst.getMatrixAt(m, instMat);
        const cp = new three.Vector3().setFromMatrixPosition(instMat);
        cols.add(`${cp.x.toFixed(3)},${cp.z.toFixed(3)}`);
        worldMat.multiplyMatrices(inst.matrixWorld, instMat);
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(worldMat);
          const norm = Math.hypot(v.x / TABLE_METRICS.feltRx, v.z / TABLE_METRICS.feltRz);
          if (norm > maxNorm) maxNorm = norm;
        }
      }
    });
    expect(totalInstances).toBe(bigChips[5] + bigChips[10] + bigChips[50] + bigChips[100]);
    expect(cols.size).toBe(2);
    expect(maxNorm).toBeLessThanOrEqual(0.97);
  });

  it('keeps all 8 reactions of Đại gia, Thỏ, and Bẫy clear of board, pot, Hero cards, and Hero stack across 4/7/10 seats × 4 viewports', async () => {
    const three = await import('three');
    const { buildTabletop, TABLETOP_METRICS } = await import(
      '../../../src/ui/drill3d/scene/buildTabletop'
    );
    const { CHIP_RADIUS } = await import('../../../src/ui/drill3d/scene/outs');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');
    const { computeAdaptiveFov, computeCameraPreset } = await import(
      '../../../src/ui/drill3d/scene/sceneController'
    );

    const viewports = [
      { label: '320x700', w: 306, h: 306 },
      { label: '390x844', w: 370, h: 308 },
      { label: '1280x800', w: 870, h: 652 },
      { label: '1440x900', w: 999, h: 678 },
    ] as const;

    const scenarios: readonly (readonly RivalId[])[] = [
      ['dai-gia', 'tho', 'bay'],
      ['da', 'ca', 'cao', 'dai-gia', 'tho', 'bay'],
      [...RIVAL_IDS],
    ];

    interface Rect {
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
    }

    const overlaps = (a: Rect, b: Rect): boolean =>
      a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY;

    const scratchInstMat = new three.Matrix4();
    const scratchMvp = new three.Matrix4();
    const scratchWorldMat = new three.Matrix4();
    const projectObj = (obj: THREE.Object3D, vpMatrix: THREE.Matrix4, w: number, h: number): Rect => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const projectPos = (pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, mvp: THREE.Matrix4) => {
        const te = mvp.elements;
        for (let i = 0; i < pos.count; i += 1) {
          const lx = pos.getX(i);
          const ly = pos.getY(i);
          const lz = pos.getZ(i);
          const invW = 1 / (te[3]! * lx + te[7]! * ly + te[11]! * lz + te[15]!);
          const sx = ((te[0]! * lx + te[4]! * ly + te[8]! * lz + te[12]!) * invW * 0.5 + 0.5) * w;
          const sy = (-(te[1]! * lx + te[5]! * ly + te[9]! * lz + te[13]!) * invW * 0.5 + 0.5) * h;
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        }
      };
      obj.traverseVisible((child) => {
        const inst = child as THREE.InstancedMesh;
        if (inst.isInstancedMesh && inst.geometry?.attributes?.position) {
          const pos = inst.geometry.attributes.position;
          for (let m = 0; m < inst.count; m += 1) {
            inst.getMatrixAt(m, scratchInstMat);
            scratchWorldMat.multiplyMatrices(inst.matrixWorld, scratchInstMat);
            scratchMvp.multiplyMatrices(vpMatrix, scratchWorldMat);
            projectPos(pos, scratchMvp);
          }
          return;
        }
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
        scratchMvp.multiplyMatrices(vpMatrix, mesh.matrixWorld);
        projectPos(mesh.geometry.attributes.position, scratchMvp);
      });
      return { minX, maxX, minY, maxY };
    };

    const obbEdges: readonly (readonly [number, number])[] = [
      [0, 1], [2, 3], [4, 5], [6, 7],
      [0, 2], [1, 3], [4, 6], [5, 7],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    type LocalBounds = readonly [number, number, number, number, number, number];
    const localBoundsCache = new Map<THREE.BufferGeometry, LocalBounds | null>();
    const getLocalBounds = (geo: THREE.BufferGeometry): LocalBounds | null => {
      const cached = localBoundsCache.get(geo);
      if (cached !== undefined) return cached;
      const pos = geo.attributes.position;
      if (!pos || pos.count === 0) {
        localBoundsCache.set(geo, null);
        return null;
      }
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      const bounds: LocalBounds = [minX, minY, minZ, maxX, maxY, maxZ];
      localBoundsCache.set(geo, bounds);
      return bounds;
    };

    const cornerWorld = new Float64Array(8 * 3);
    const clippedWorld = new Float64Array(12 * 3);
    let aboveWorldBuf = new Float64Array(1024 * 3);
    const visibleMeshes: THREE.Mesh[] = [];
    const yCut = 0.05 - 1e-6;
    const shared = createSharedFigureResources();
    const makeChips = (partial: Partial<ChipCounts>): ChipCounts => ({ ...emptyChips(), ...partial });

    for (const rivals of scenarios) {
      const seatCount = rivals.length + 1;
      const lod: FigureLod = seatCount >= 7 ? 1 : 0;
      const layouts = computeSeatLayouts(rivals);
      const dist = initialDistribution(seatCount).perPlayer;
      const seats: PublicTableSeat[] = [
        {
          id: 'hero',
          stackChips: dist,
          streetChips: makeChips({ 10: 5 }),
          status: 'active',
          lastAction: { type: 'bet', amount: 50 },
          isActor: true,
          isWinner: false,
          revealedCards: ['A♥', 'K♦'],
        },
        ...rivals.map((id) => ({
          id: id as TableSeatId,
          stackChips: dist,
          streetChips: makeChips({ 10: 5 }),
          status: 'active' as const,
          lastAction: { type: 'call' as const, amount: 50 },
          isActor: false,
          isWinner: false,
          revealedCards: null,
        })),
      ];
      const spot: SceneTableSnapshot = {
        pot: seatCount * 50,
        call: 0,
        heroCards: ['A♥', 'K♦'],
        board: ['Q♥', '8♦', '5♣', '2♠', '10♣'],
        live: {
          potChips: makeChips({ 10: seatCount * 5 }),
          handNumber: 1,
          timelineLength: 10,
          dealerSeatId: 'hero',
          street: 'river',
          occupiedRivals: rivals,
          activeRival: null,
          activePlayerName: 'Hero',
          payoutTransfers: [],
          seats,
        },
      };
      const tabletop = buildTabletop(spot);
      tabletop.root.updateMatrixWorld(true);

      const preset = computeCameraPreset('decision', seatCount);
      const vpData = viewports.map((vp) => {
        const aspect = vp.w / vp.h;
        const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
        const cam = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
        cam.position.set(...preset.position);
        cam.lookAt(...preset.target);
        cam.updateMatrixWorld(true);
        cam.updateProjectionMatrix();
        const vpMatrix = new three.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

        const forbidden: { readonly label: string; readonly rect: Rect }[] = [
          ...[0, 1, 2, 3, 4].map((idx) => ({
            label: `BoardCard-${idx}`,
            rect: projectObj(tabletop.root.getObjectByName(`BoardCard-${idx}`)!, vpMatrix, vp.w, vp.h),
          })),
          { label: 'HeroCards', rect: projectObj(tabletop.root.getObjectByName('HeroCards')!, vpMatrix, vp.w, vp.h) },
          { label: 'HeroStack', rect: projectObj(tabletop.root.getObjectByName('SeatStack-hero')!, vpMatrix, vp.w, vp.h) },
          {
            label: 'Pot',
            rect: (() => {
              const pts: { x: number; y: number }[] = [];
              const cx = TABLETOP_METRICS.potPos.x;
              const cz = TABLETOP_METRICS.potPos.z;
              for (const x of [cx - 0.32 - CHIP_RADIUS, cx + 0.32 + CHIP_RADIUS]) {
                for (const y of [0, 0.22]) {
                  for (const z of [cz - 0.08 - CHIP_RADIUS, cz + 0.08 + CHIP_RADIUS]) {
                    const p = new three.Vector3(x, y, z).project(cam);
                    pts.push({ x: (p.x * 0.5 + 0.5) * vp.w, y: (-p.y * 0.5 + 0.5) * vp.h });
                  }
                }
              }
              return {
                minX: Math.min(...pts.map((p) => p.x)),
                maxX: Math.max(...pts.map((p) => p.x)),
                minY: Math.min(...pts.map((p) => p.y)),
                maxY: Math.max(...pts.map((p) => p.y)),
              };
            })(),
          },
        ];
        return { vp, vpMatrix, forbidden };
      });

      for (const id of P4C_RIVALS) {
        const layout = layouts[id]!;
        const built = buildRivalFigure(id, layout, shared, lod);
        const frame = makeFrame(three, layout, { seatCount });

        for (const kind of ALL_REACTIONS) {
          const durMs = built.figure.playReaction(kind, { frame, isAllInSized: kind === 'all-in' });
          let prevT = 0;
          for (const pct of [0, 0.25, 0.5, 0.75, 1.0]) {
            const dt = ((pct - prevT) * durMs) / 1000;
            prevT = pct;
            built.figure.update(dt, { ...frame, timeSec: (pct * durMs) / 1000 });
            built.group.updateMatrixWorld(true);

            visibleMeshes.length = 0;
            built.group.traverseVisible((child) => {
              const mesh = child as THREE.Mesh;
              if (mesh.isMesh && mesh.geometry?.attributes?.position) {
                visibleMeshes.push(mesh);
              }
            });

            for (const mesh of visibleMeshes) {
              const bounds = getLocalBounds(mesh.geometry);
              if (!bounds) continue;
              const [bx0, by0, bz0, bx1, by1, bz1] = bounds;
              const mw = mesh.matrixWorld.elements;
              const m0 = mw[0]!, m1 = mw[1]!, m2 = mw[2]!;
              const m4 = mw[4]!, m5 = mw[5]!, m6 = mw[6]!;
              const m8 = mw[8]!, m9 = mw[9]!, m10 = mw[10]!;
              const m12 = mw[12]!, m13 = mw[13]!, m14 = mw[14]!;

              let minWorldY = Infinity, maxWorldY = -Infinity;
              for (let c = 0; c < 8; c += 1) {
                const lx = (c & 1) !== 0 ? bx1 : bx0;
                const ly = (c & 2) !== 0 ? by1 : by0;
                const lz = (c & 4) !== 0 ? bz1 : bz0;
                const wx = m0 * lx + m4 * ly + m8 * lz + m12;
                const wy = m1 * lx + m5 * ly + m9 * lz + m13;
                const wz = m2 * lx + m6 * ly + m10 * lz + m14;
                const off = c * 3;
                cornerWorld[off] = wx;
                cornerWorld[off + 1] = wy;
                cornerWorld[off + 2] = wz;
                if (wy < minWorldY) minWorldY = wy;
                if (wy > maxWorldY) maxWorldY = wy;
              }
              if (maxWorldY < yCut) continue;

              let hullPts: Float64Array;
              let hullCount: number;
              if (minWorldY >= yCut) {
                hullPts = cornerWorld;
                hullCount = 8;
              } else {
                hullPts = clippedWorld;
                hullCount = 0;
                for (let c = 0; c < 8; c += 1) {
                  const off = c * 3;
                  if (cornerWorld[off + 1]! >= yCut) {
                    const dst = hullCount * 3;
                    clippedWorld[dst] = cornerWorld[off]!;
                    clippedWorld[dst + 1] = cornerWorld[off + 1]!;
                    clippedWorld[dst + 2] = cornerWorld[off + 2]!;
                    hullCount += 1;
                  }
                }
                for (const [a, b] of obbEdges) {
                  const oa = a * 3, ob = b * 3;
                  const ya = cornerWorld[oa + 1]!, yb = cornerWorld[ob + 1]!;
                  if ((ya < yCut) !== (yb < yCut)) {
                    const t = (yCut - ya) / (yb - ya);
                    const dst = hullCount * 3;
                    clippedWorld[dst] = cornerWorld[oa]! + t * (cornerWorld[ob]! - cornerWorld[oa]!);
                    clippedWorld[dst + 1] = yCut;
                    clippedWorld[dst + 2] = cornerWorld[oa + 2]! + t * (cornerWorld[ob + 2]! - cornerWorld[oa + 2]!);
                    hullCount += 1;
                  }
                }
              }

              let aboveTableCount = -1;
              for (const { vp, vpMatrix, forbidden } of vpData) {
                const te = vpMatrix.elements;
                let cMinX = Infinity, cMaxX = -Infinity, cMinY = Infinity, cMaxY = -Infinity;
                let conservativeValid = true;
                for (let p = 0; p < hullCount; p += 1) {
                  const off = p * 3;
                  const wx = hullPts[off]!, wy = hullPts[off + 1]!, wz = hullPts[off + 2]!;
                  const cw = te[3]! * wx + te[7]! * wy + te[11]! * wz + te[15]!;
                  if (cw <= 1e-6) { conservativeValid = false; break; }
                  const invW = 1 / cw;
                  const sx = ((te[0]! * wx + te[4]! * wy + te[8]! * wz + te[12]!) * invW * 0.5 + 0.5) * vp.w;
                  const sy = (-(te[1]! * wx + te[5]! * wy + te[9]! * wz + te[13]!) * invW * 0.5 + 0.5) * vp.h;
                  if (sx < cMinX) cMinX = sx; if (sx > cMaxX) cMaxX = sx;
                  if (sy < cMinY) cMinY = sy; if (sy > cMaxY) cMaxY = sy;
                }
                if (conservativeValid) {
                  const conservativeRect: Rect = {
                    minX: cMinX - 1e-4, maxX: cMaxX + 1e-4,
                    minY: cMinY - 1e-4, maxY: cMaxY + 1e-4,
                  };
                  let mayOverlap = false;
                  for (const zone of forbidden) {
                    if (overlaps(conservativeRect, zone.rect)) { mayOverlap = true; break; }
                  }
                  if (!mayOverlap) continue;
                }

                if (aboveTableCount < 0) {
                  const pos = mesh.geometry.attributes.position!;
                  if (aboveWorldBuf.length < pos.count * 3) {
                    aboveWorldBuf = new Float64Array(pos.count * 3);
                  }
                  aboveTableCount = 0;
                  for (let i = 0; i < pos.count; i += 1) {
                    const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
                    const wy = m1 * lx + m5 * ly + m9 * lz + m13;
                    if (wy < 0.05) continue;
                    const off = aboveTableCount * 3;
                    aboveWorldBuf[off] = m0 * lx + m4 * ly + m8 * lz + m12;
                    aboveWorldBuf[off + 1] = wy;
                    aboveWorldBuf[off + 2] = m2 * lx + m6 * ly + m10 * lz + m14;
                    aboveTableCount += 1;
                  }
                }
                if (aboveTableCount === 0) break;

                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (let i = 0; i < aboveTableCount; i += 1) {
                  const off = i * 3;
                  const wx = aboveWorldBuf[off]!, wy = aboveWorldBuf[off + 1]!, wz = aboveWorldBuf[off + 2]!;
                  const invW = 1 / (te[3]! * wx + te[7]! * wy + te[11]! * wz + te[15]!);
                  const sx = ((te[0]! * wx + te[4]! * wy + te[8]! * wz + te[12]!) * invW * 0.5 + 0.5) * vp.w;
                  const sy = (-(te[1]! * wx + te[5]! * wy + te[9]! * wz + te[13]!) * invW * 0.5 + 0.5) * vp.h;
                  if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
                  if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
                }
                const meshRect: Rect = { minX, maxX, minY, maxY };
                for (const zone of forbidden) {
                  expect(
                    overlaps(meshRect, zone.rect),
                    `${seatCount}s ${vp.label} ${id} ${kind}@${Math.round(pct * 100)}% ${mesh.name} intersects ${zone.label}`,
                  ).toBe(false);
                }
              }
            }
          }
        }
        built.figure.dispose();
      }
    }

    shared.dispose();
  });

  it('leaks 0 geometries across 4 -> 10 -> 4 seat switches with all 9 real characters and runs 30 s idle cycles cleanly', async () => {
    const three = await import('three');
    const { buildCharacters } = await import('../../../src/ui/drill3d/scene/buildCharacters');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const disposedIds = new Set<string>();
    const origDispose = three.BufferGeometry.prototype.dispose;
    vi.spyOn(three.BufferGeometry.prototype, 'dispose').mockImplementation(function (
      this: THREE.BufferGeometry,
    ) {
      disposedIds.add(this.uuid);
      return origDispose.call(this);
    });

    const collectRivalGeos = (root: THREE.Object3D): Set<string> => {
      const ids = new Set<string>();
      for (const child of root.children) {
        if (child.name === 'HeroPresence') continue;
        child.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && m.geometry) ids.add(m.geometry.uuid);
        });
      }
      return ids;
    };

    const chars = buildCharacters(['dai-gia', 'tho', 'bay']);
    const geos4a = collectRivalGeos(chars.root);
    chars.setSeatLayouts(RIVAL_IDS, computeSeatLayouts(RIVAL_IDS));
    for (const id of geos4a) {
      expect(disposedIds.has(id), `LOD0 geo ${id} leaked after 4->10`).toBe(true);
    }

    const geos10 = collectRivalGeos(chars.root);
    chars.setSeatLayouts(['dai-gia', 'tho', 'bay'], computeSeatLayouts(['dai-gia', 'tho', 'bay']));
    for (const id of geos10) {
      expect(disposedIds.has(id), `LOD1 geo ${id} leaked after 10->4`).toBe(true);
    }

    const geos4b = collectRivalGeos(chars.root);
    expect(geos4b.size).toBe(geos4a.size);
    chars.dispose();
    for (const id of geos4b) {
      expect(disposedIds.has(id), `geo ${id} leaked on dispose`).toBe(true);
    }

    // 30 s deterministic idle log checks for Đại gia, Thỏ, Bẫy
    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);
    for (const id of P4C_RIVALS) {
      const layout = layouts[id]!;
      const built = buildRivalFigure(id, layout, shared, 0);
      const chest = built.group.getObjectByName('RivalChest')!;
      let minBreath = Infinity;
      let maxBreath = -Infinity;
      let blinks = 0;
      let prevBlink = false;
      let maxYaw = 0;
      let peekedGlasses = false;
      const dt = 0.05;
      for (let i = 1; i <= 600; i += 1) {
        const t = i * dt;
        const activeHead =
          Math.floor(t / 5) % 2 === 0
            ? new three.Vector3(-1.5, 0.72, -1.0)
            : new three.Vector3(1.5, 0.72, -1.0);
        built.figure.update(
          dt,
          makeFrame(three, layout, {
            timeSec: t,
            activeSeatHead: activeHead,
            lastAggressorHead: activeHead,
            seatCount: 7,
          }),
        );
        if (chest.scale.y < minBreath) minBreath = chest.scale.y;
        if (chest.scale.y > maxBreath) maxBreath = chest.scale.y;
        const isBlink = built.figure.joints.lids.scale.y > 1.4;
        if (isBlink && !prevBlink) blinks += 1;
        prevBlink = isBlink;
        maxYaw = Math.max(maxYaw, Math.abs(built.figure.joints.head.rotation.y));
        if (id === 'dai-gia') {
          const glasses = built.group.getObjectByName('DaiGiaGlassesGroup')!;
          if (glasses.position.y < -0.005) peekedGlasses = true;
        }
      }

      expect(maxBreath - minBreath, `${id} breath`).toBeGreaterThan(0.01);
      expect(maxYaw, `${id} gaze yaw`).toBeGreaterThan(0.05);
      if (id === 'dai-gia') {
        expect(blinks).toBe(0);
        expect(peekedGlasses).toBe(true);
      } else if (id === 'tho') {
        expect(blinks).toBeGreaterThanOrEqual(8);
      } else if (id === 'bay') {
        expect(blinks).toBeGreaterThanOrEqual(3);
        expect(blinks).toBeLessThanOrEqual(6);
      }

      built.figure.dispose();
    }
    shared.dispose();
  });
});
