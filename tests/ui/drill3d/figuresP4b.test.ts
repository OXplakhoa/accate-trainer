import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyChips, initialDistribution, RIVAL_IDS, type ChipCounts, type RivalId } from '../../../src/engine';
import type { SceneTableSnapshot } from '../../../src/ui/drill3d/contract';
import type {
  FigureExpression,
  FigureFrameContext,
  FigureReactionKind,
  RivalFigure,
} from '../../../src/ui/drill3d/scene/figures/rivalRig';
import type { FigureLod } from '../../../src/ui/drill3d/scene/figures/sharedFigureResources';
import { computeSeatLayouts, type SeatLayout } from '../../../src/ui/drill3d/scene/seatLayout';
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

const P4B_RIVALS = ['da', 'ca', 'cao', 'soi', 'dien', 'nong'] as const satisfies readonly RivalId[];
const ALL_EXPRESSIONS: readonly FigureExpression[] = [
  'neutral',
  'focused',
  'happy',
  'annoyed',
  'scared',
  'smug',
  'angry',
];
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
    const visible = isAncestorVisible(mesh);
    if (visible) {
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
  const expR = Math.round((expectedHex >> 16) & 0xff);
  const expG = Math.round((expectedHex >> 8) & 0xff);
  const expB = Math.round(expectedHex & 0xff);

  const tmp = new three.Color();
  const srgb = { r: 0, g: 0, b: 0 };
  let found = false;

  obj.traverse((child) => {
    if (found) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const colAttr = mesh.geometry.attributes.color as THREE.BufferAttribute | undefined;
    if (!colAttr) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.color) {
        mat.color.getRGB(srgb, three.SRGBColorSpace);
        const r = Math.round(srgb.r * 255);
        const g = Math.round(srgb.g * 255);
        const b = Math.round(srgb.b * 255);
        if (
          Math.abs(r - expR) <= channelTolerance &&
          Math.abs(g - expG) <= channelTolerance &&
          Math.abs(b - expB) <= channelTolerance
        ) {
          found = true;
        }
      }
      return;
    }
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

describe('P4b shared 3D character rig & 6 characters (§5.1 & §5.2)', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports buildRivalRig, registers all 6 P4b rivals, matches rail hand rest ±0.005 u, and keeps all rest arm/hand vertices y >= 0.125', async () => {
    const three = await import('three');
    const { buildRivalRig, RAIL_HAND_REST_L, RAIL_HAND_REST_R } = await import(
      '../../../src/ui/drill3d/scene/figures/rivalRig'
    );
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure, RIVAL_FIGURE_REGISTRY } = await import(
      '../../../src/ui/drill3d/scene/rivalRegistry'
    );

    expect(typeof buildRivalRig).toBe('function');
    expect(Object.keys(RIVAL_FIGURE_REGISTRY).sort()).toEqual([
      'bay',
      'ca',
      'cao',
      'da',
      'dai-gia',
      'dien',
      'nong',
      'soi',
      'tho',
    ]);

    const shared = createSharedFigureResources();
    const tenLayouts = computeSeatLayouts(RIVAL_IDS);

    // Check `'rail'` characters (Cáo, Nóng, Đại gia) hit RAIL_HAND_REST_L/R within ±0.005 u
    const railRivals: readonly RivalId[] = ['cao', 'nong', 'dai-gia'];
    const invRoot = new three.Matrix4();
    const handLocal = new three.Vector3();

    for (const id of RIVAL_IDS) {
      const built = buildRivalFigure(id, tenLayouts[id]!, shared, 0);
      built.group.updateMatrixWorld(true);
      invRoot.copy(built.group.matrixWorld).invert();

      if (railRivals.includes(id)) {
        built.figure.joints.handL.getWorldPosition(handLocal).applyMatrix4(invRoot);
        expect(Math.abs(handLocal.x - RAIL_HAND_REST_L[0]), `${id} handL.x`).toBeLessThanOrEqual(0.005);
        expect(Math.abs(handLocal.y - RAIL_HAND_REST_L[1]), `${id} handL.y`).toBeLessThanOrEqual(0.005);
        expect(Math.abs(handLocal.z - RAIL_HAND_REST_L[2]), `${id} handL.z`).toBeLessThanOrEqual(0.005);

        built.figure.joints.handR.getWorldPosition(handLocal).applyMatrix4(invRoot);
        expect(Math.abs(handLocal.x - RAIL_HAND_REST_R[0]), `${id} handR.x`).toBeLessThanOrEqual(0.005);
        expect(Math.abs(handLocal.y - RAIL_HAND_REST_R[1]), `${id} handR.y`).toBeLessThanOrEqual(0.005);
        expect(Math.abs(handLocal.z - RAIL_HAND_REST_R[2]), `${id} handR.z`).toBeLessThanOrEqual(0.005);
      }

      // Every vertex of every arm/hand mesh must be y >= 0.125 at rest
      const v = new three.Vector3();
      for (const armJoint of [
        built.figure.joints.upperArmL,
        built.figure.joints.upperArmR,
      ]) {
        armJoint.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
          const pos = mesh.geometry.attributes.position;
          let minY = Infinity;
          for (let i = 0; i < pos.count; i += 1) {
            v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            if (v.y < minY) minY = v.y;
          }
          if (pos.count > 0) {
            expect(minY, `${id} ${mesh.name} vertex min.y`).toBeGreaterThanOrEqual(0.125);
          }
        });
      }

      built.figure.dispose();
    }

    shared.dispose();
  });

  it('solves 2-bone analytic IK toward betPos/stackPos/cardPos/muckPos across 4/7/10 seats with elbow outside torso and zero NaN/flips', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const scenarios: readonly (readonly RivalId[])[] = [
      ['ca', 'cao', 'nong'],
      ['da', 'ca', 'cao', 'soi', 'dien', 'nong'],
      [...RIVAL_IDS],
    ];

    const chestInv = new three.Matrix4();
    const elbowInChest = new three.Vector3();
    const handWorld = new three.Vector3();
    const restHandWorld = new three.Vector3();

    for (const rivals of scenarios) {
      const layouts = computeSeatLayouts(rivals);
      const seatCount = rivals.length + 1;
      const lod: FigureLod = seatCount >= 7 ? 1 : 0;

      for (const id of rivals) {
        const layout = layouts[id]!;
        const built = buildRivalFigure(id, layout, shared, lod);
        built.group.updateMatrixWorld(true);
        built.figure.joints.handR.getWorldPosition(restHandWorld);

        const frame = makeFrame(three, layout, { seatCount, timeSec: 1.0 });
        const targets = [
          frame.ownSeat.betPos,
          frame.ownSeat.stackPos,
          frame.ownSeat.cardPos,
          frame.ownSeat.muckPos,
        ];

        for (const target of targets) {
          built.figure.setPoseTarget({
            reachR: { target, weight: 1.0, palm: 'push' },
            reachL: { target, weight: 0.6, palm: 'down' },
          });
          built.figure.update(0.05, frame);
          built.group.updateMatrixWorld(true);

          chestInv.copy(built.figure.joints.chest.matrixWorld).invert();
          built.figure.joints.foreArmL.getWorldPosition(elbowInChest).applyMatrix4(chestInv);
          expect(Number.isFinite(elbowInChest.x)).toBe(true);
          expect(elbowInChest.x, `${seatCount}s ${id} left elbow outside torso`).toBeGreaterThan(0.12);

          built.figure.joints.foreArmR.getWorldPosition(elbowInChest).applyMatrix4(chestInv);
          expect(Number.isFinite(elbowInChest.x)).toBe(true);
          expect(elbowInChest.x, `${seatCount}s ${id} right elbow outside torso`).toBeLessThan(-0.12);

          built.figure.joints.handR.getWorldPosition(handWorld);
          expect(Number.isFinite(handWorld.x) && Number.isFinite(handWorld.y) && Number.isFinite(handWorld.z)).toBe(true);
          expect(handWorld.distanceTo(target)).toBeLessThan(restHandWorld.distanceTo(target) + 0.08);
        }

        built.figure.dispose();
      }
    }

    shared.dispose();
  });

  it('supports all 7 expressions with 180 ms blend and strictly 1 visible mouth mesh at every step', async () => {
    const three = await import('three');
    const { EXPRESSION_BLEND_MS, MOUTH_SHAPES } = await import(
      '../../../src/ui/drill3d/scene/figures/rivalRig'
    );
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layout = computeSeatLayouts(['ca', 'cao', 'nong']).cao!;
    const built = buildRivalFigure('cao', layout, shared, 0);
    const frame = makeFrame(three, layout);

    const countVisibleMouths = (): number => {
      let count = 0;
      for (const child of built.figure.joints.mouth.children) {
        if (child.visible) count += 1;
      }
      return count;
    };

    expect(built.figure.joints.mouth.children).toHaveLength(MOUTH_SHAPES.length);
    expect(countVisibleMouths()).toBe(1);

    for (const expr of ALL_EXPRESSIONS) {
      built.figure.setExpression(expr, { weight: 1 });
      built.figure.update(0.06, { ...frame, timeSec: 0.06 });
      expect(countVisibleMouths(), `mid-blend ${expr}`).toBe(1);
      const midBrow = built.figure.joints.browL.rotation.z;

      built.figure.update((EXPRESSION_BLEND_MS + 20) / 1000, { ...frame, timeSec: 0.28 });
      expect(countVisibleMouths(), `end-blend ${expr}`).toBe(1);
      const endBrow = built.figure.joints.browL.rotation.z;

      if (expr === 'angry') {
        expect(endBrow).toBeGreaterThan(midBrow);
        expect(endBrow).toBeGreaterThan(0.15);
      } else if (expr === 'scared') {
        expect(endBrow).toBeLessThan(-0.1);
      } else if (expr === 'smug') {
        expect(built.figure.joints.browL.rotation.z).toBeGreaterThan(0);
        expect(built.figure.joints.browR.rotation.z).toBeGreaterThan(0);
      }
    }

    built.figure.dispose();
    shared.dispose();
  });

  it('uses <= 5 unique material UUIDs across all 9 rivals and meets LOD0/LOD1 triangle, draw-call, shadow, and outline budgets', async () => {
    const three = await import('three');
    const { countGeometryTriangles, createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);
    const allMaterialUuids = new Set<string>();

    for (const lod of [0, 1] as const) {
      const triLimit = lod === 0 ? 6000 : 3500;
      const castShadowLimit = lod === 0 ? 4 : 2;
      const seatCount = lod === 0 ? 4 : 10;

      for (const id of RIVAL_IDS) {
        const built = buildRivalFigure(id, layouts[id]!, shared, lod);
        const frame = makeFrame(three, layouts[id]!, { seatCount });
        built.figure.update(0.016, frame);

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
          `${id} LOD${lod} tris ${stats.trianglesExcludingOutline} > ${triLimit}`,
        ).toBeLessThanOrEqual(triLimit);
        expect(
          stats.visibleMeshes,
          `${id} LOD${lod} visible meshes ${stats.visibleMeshes} > 12`,
        ).toBeLessThanOrEqual(12);
        expect(
          stats.castShadowMeshes,
          `${id} LOD${lod} castShadow ${stats.castShadowMeshes} > ${castShadowLimit}`,
        ).toBeLessThanOrEqual(castShadowLimit);
        expect(stats.headReceiveShadow, `${id} LOD${lod} head.receiveShadow`).toBe(false);
        expect(stats.receiveShadowNames, `${id} LOD${lod} receiveShadow`).toEqual(['TorsoMesh']);

        const outline = built.group.getObjectByName('HeadOutline')!;
        expect(outline).toBeDefined();
        const isLightHead = id === 'dai-gia' || id === 'tho' || id === 'bay' || id === 'nong';
        if (isLightHead || lod === 1) {
          expect(outline.visible, `${id} LOD${lod} outline must be visible`).toBe(true);
        }

        if (id === 'nong') {
          built.figure.setReducedMotion(true);
          built.figure.setMood({ tilt: 1 });
          built.figure.update(0.016, { ...frame, reducedMotion: true });
          const tiltStats = measureFigureStats(built.figure, countGeometryTriangles);
          expect(tiltStats.visibleMeshes, `nong LOD${lod} tilted meshes`).toBeLessThanOrEqual(14);
        }

        built.figure.dispose();
      }
    }

    expect(allMaterialUuids.size).toBeLessThanOrEqual(5);
    shared.dispose();
  });

  it('enforces reduced motion (§2.4): 2 s transform invariance, Điên hipsLift = 0.14 preserved, Nóng instant tilt & 2 static steam puffs', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);

    for (const id of P4B_RIVALS) {
      const layout = layouts[id]!;
      const built = buildRivalFigure(id, layout, shared, 0);
      built.figure.setReducedMotion(true);
      const frame = makeFrame(three, layout, { reducedMotion: true });
      built.figure.update(0, frame);

      if (id === 'dien') {
        expect(built.figure.joints.hips.position.y).toBeCloseTo(-0.3 + 0.14, 4);
      }

      const snapshotTransforms = (): number[] => {
        const values: number[] = [];
        const joints = built.figure.joints;
        const bodyJoints = [
          joints.hips,
          joints.spine,
          joints.chest,
          joints.neck,
          joints.head,
          joints.upperArmL,
          joints.foreArmL,
          joints.handL,
          joints.upperArmR,
          joints.foreArmR,
          joints.handR,
        ];
        for (const j of bodyJoints) {
          values.push(
            j.position.x,
            j.position.y,
            j.position.z,
            j.quaternion.x,
            j.quaternion.y,
            j.quaternion.z,
            j.quaternion.w,
            j.scale.x,
            j.scale.y,
            j.scale.z,
          );
        }
        return values;
      };

      const before = snapshotTransforms();
      built.figure.playReaction('all-in', { frame });
      for (let step = 1; step <= 40; step += 1) {
        built.figure.update(0.05, { ...frame, timeSec: step * 0.05 });
      }
      const after = snapshotTransforms();

      expect(after).toEqual(before);
      built.figure.dispose();
    }

    const nongLayout = layouts.nong!;
    const nongBuilt = buildRivalFigure('nong', nongLayout, shared, 0);
    expect(shared.nongShellMat.color.getHex()).toBe(0xf0cba4);

    nongBuilt.figure.setReducedMotion(true);
    nongBuilt.figure.setMood({ tilt: 1 });
    nongBuilt.figure.update(0.016, makeFrame(three, nongLayout, { reducedMotion: true }));
    expect(shared.nongShellMat.color.getHex()).toBe(0xe26252);
    const steamMesh = nongBuilt.group.getObjectByName('FxNongSteam') as THREE.Mesh;
    expect(steamMesh.visible).toBe(true);

    nongBuilt.figure.setMood({ tilt: 0 });
    nongBuilt.figure.setReducedMotion(false);
    expect(shared.nongShellMat.color.getHex()).toBe(0xf0cba4);

    nongBuilt.figure.setMood({ tilt: 1 });
    for (let i = 0; i < 6; i += 1) {
      nongBuilt.figure.update(0.05, makeFrame(three, nongLayout, { timeSec: i * 0.05 }));
    }
    const midInHex = shared.nongShellMat.color.getHex();
    expect(midInHex).not.toBe(0xf0cba4);
    expect(midInHex).not.toBe(0xe26252);

    for (let i = 0; i < 12; i += 1) {
      nongBuilt.figure.update(0.05, makeFrame(three, nongLayout, { timeSec: 0.3 + i * 0.05 }));
    }
    expect(shared.nongShellMat.color.getHex()).toBe(0xe26252);

    nongBuilt.figure.setMood({ tilt: 0 });
    for (let i = 0; i < 20; i += 1) {
      nongBuilt.figure.update(0.05, makeFrame(three, nongLayout, { timeSec: 1.0 + i * 0.05 }));
    }
    expect(shared.nongShellMat.color.getHex()).not.toBe(0xf0cba4);
    for (let i = 0; i < 24; i += 1) {
      nongBuilt.figure.update(0.05, makeFrame(three, nongLayout, { timeSec: 2.0 + i * 0.05 }));
    }
    expect(shared.nongShellMat.color.getHex()).toBe(0xf0cba4);

    nongBuilt.figure.dispose();
    shared.dispose();
  });

  it('leaks 0 geometries across 4 -> 10 -> 4 seat switches and full dispose()', async () => {
    const three = await import('three');
    const { buildCharacters } = await import('../../../src/ui/drill3d/scene/buildCharacters');

    const disposedIds = new Set<string>();
    const origDispose = three.BufferGeometry.prototype.dispose;
    vi.spyOn(three.BufferGeometry.prototype, 'dispose').mockImplementation(function (
      this: THREE.BufferGeometry,
    ) {
      disposedIds.add(this.uuid);
      return origDispose.call(this);
    });

    const collectRivalGeometryIds = (root: THREE.Object3D): Set<string> => {
      const ids = new Set<string>();
      for (const child of root.children) {
        if (child.name === 'HeroPresence') continue;
        child.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            ids.add(mesh.geometry.uuid);
          }
        });
      }
      return ids;
    };

    const chars = buildCharacters(['ca', 'cao', 'nong']);
    const fourSeatGeos1 = collectRivalGeometryIds(chars.root);
    expect(fourSeatGeos1.size).toBeGreaterThan(0);

    const tenLayouts = computeSeatLayouts(RIVAL_IDS);
    chars.setSeatLayouts(RIVAL_IDS, tenLayouts);
    for (const id of fourSeatGeos1) {
      expect(disposedIds.has(id), `LOD0 geometry ${id} leaked after 4 -> 10 switch`).toBe(true);
    }

    const tenSeatGeos = collectRivalGeometryIds(chars.root);
    expect(tenSeatGeos.size).toBeGreaterThan(0);

    const fourLayouts = computeSeatLayouts(['ca', 'cao', 'nong']);
    chars.setSeatLayouts(['ca', 'cao', 'nong'], fourLayouts);
    for (const id of tenSeatGeos) {
      expect(disposedIds.has(id), `LOD1 geometry ${id} leaked after 10 -> 4 switch`).toBe(true);
    }

    const fourSeatGeos2 = collectRivalGeometryIds(chars.root);
    expect(fourSeatGeos2.size).toBe(fourSeatGeos1.size);

    chars.dispose();
    for (const id of fourSeatGeos2) {
      expect(disposedIds.has(id), `geometry ${id} leaked after chars.dispose()`).toBe(true);
    }
  });

  it('verifies vertex-color hex accuracy (±2 RGB), §3 head heights (±0.04 u), and Đá smallest vs Điên largest reaction amplitude', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(RIVAL_IDS);

    const expectedSpecs: Readonly<
      Record<
        (typeof P4B_RIVALS)[number],
        { readonly targetHeight: number; readonly hexChecks: readonly number[] }
      >
    > = {
      da: { targetHeight: 0.9, hexChecks: [0x7c8a85, 0xcdd8d3, 0x3e4a47, 0x9cb0aa, 0xb5651d] },
      ca: { targetHeight: 0.96, hexChecks: [0x62bcdc, 0x3f93b8, 0x1f5368, 0xf1e8d8, 0xe9dcc4] },
      cao: { targetHeight: 1.02, hexChecks: [0xe5883e, 0x6b3c1c, 0xfaf5e8, 0x8f3d32, 0xc79e59] },
      soi: { targetHeight: 0.84, hexChecks: [0xa9aec8, 0x2b2c3a, 0xf0c451, 0xe8d2a6, 0xc9ccd6] },
      dien: { targetHeight: 1.2, hexChecks: [0xf6c7a8, 0xf07167, 0xffd166, 0x7c2432] },
      nong: { targetHeight: 1.1, hexChecks: [0xf0cba4, 0x5a3a28, 0xc79045, 0xc19654] },
    };

    const peakLeanDelta: Record<string, number> = {};
    const peakHandDelta: Record<string, number> = {};

    for (const id of P4B_RIVALS) {
      const layout = layouts[id]!;
      const built = buildRivalFigure(id, layout, shared, 0);
      built.group.updateMatrixWorld(true);

      const headPivot = built.figure.joints.head;
      const box = new three.Box3();
      const v = new three.Vector3();
      headPivot.traverseVisible((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || mesh.name === 'HeadOutline' || !mesh.geometry?.attributes?.position) return;
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(v);
        }
      });

      const spec = expectedSpecs[id]!;
      expect(
        Math.abs(box.max.y - spec.targetHeight),
        `${id} head top ${box.max.y.toFixed(3)} vs target ${spec.targetHeight}`,
      ).toBeLessThanOrEqual(0.04);

      for (const hex of spec.hexChecks) {
        expect(
          hasVertexColorMatchingHex(three, built.group, hex, 2),
          `${id} missing hex #${hex.toString(16).padStart(6, '0')}`,
        ).toBe(true);
      }

      const restLean = built.figure.joints.spine.rotation.x;
      const restHipsY = built.figure.joints.hips.position.y;
      const restHandR = built.figure.joints.handR.getWorldPosition(new three.Vector3());
      const frame = makeFrame(three, layout);
      const dur = built.figure.playReaction('all-in', { frame, isAllInSized: true });
      let maxBodyAmp = 0;
      let maxHandAmp = 0;
      const curHandR = new three.Vector3();
      for (let step = 1; step <= 24; step += 1) {
        built.figure.update(dur / 24000, { ...frame, timeSec: (step * dur) / 24000 });
        built.group.updateMatrixWorld(true);
        const bodyAmp =
          Math.abs(built.figure.joints.spine.rotation.x - restLean) +
          Math.abs(built.figure.joints.hips.position.y - restHipsY) * 2;
        built.figure.joints.handR.getWorldPosition(curHandR);
        const handAmp = curHandR.distanceTo(restHandR);
        if (bodyAmp > maxBodyAmp) maxBodyAmp = bodyAmp;
        if (handAmp > maxHandAmp) maxHandAmp = handAmp;
      }
      peakLeanDelta[id] = maxBodyAmp;
      peakHandDelta[id] = maxHandAmp;

      built.figure.dispose();
    }

    for (const id of P4B_RIVALS) {
      if (id !== 'da') {
        expect(peakLeanDelta.da!, `da (${peakLeanDelta.da}) < ${id} (${peakLeanDelta[id]})`).toBeLessThanOrEqual(
          peakLeanDelta[id]! + 0.02,
        );
      }
      if (id !== 'dien') {
        expect(
          peakLeanDelta.dien! + peakHandDelta.dien!,
          `dien total amplitude > ${id}`,
        ).toBeGreaterThan(peakLeanDelta[id]! + peakHandDelta[id]! * 0.5);
      }
    }
    expect(peakLeanDelta.dien!).toBeGreaterThan(peakLeanDelta.da!);

    shared.dispose();
  });

  it('keeps all 8 reactions of all 6 P4b rivals clear of board, pot, Hero cards, and Hero stack at 0/25/50/75/100% across 4/7/10 seats', async () => {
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
      ['ca', 'cao', 'nong'],
      ['da', 'ca', 'cao', 'soi', 'dien', 'nong'],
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
    const projectObj = (
      obj: THREE.Object3D,
      vpMatrix: THREE.Matrix4,
      w: number,
      h: number,
    ): Rect => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const projectPosWithMvp = (
        pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
        mvp: THREE.Matrix4,
      ): void => {
        const te = mvp.elements;
        const e0 = te[0]!;
        const e1 = te[1]!;
        const e3 = te[3]!;
        const e4 = te[4]!;
        const e5 = te[5]!;
        const e7 = te[7]!;
        const e8 = te[8]!;
        const e9 = te[9]!;
        const e11 = te[11]!;
        const e12 = te[12]!;
        const e13 = te[13]!;
        const e15 = te[15]!;
        for (let i = 0; i < pos.count; i += 1) {
          const lx = pos.getX(i);
          const ly = pos.getY(i);
          const lz = pos.getZ(i);
          const invW = 1 / (e3 * lx + e7 * ly + e11 * lz + e15);
          const ndcX = (e0 * lx + e4 * ly + e8 * lz + e12) * invW;
          const ndcY = (e1 * lx + e5 * ly + e9 * lz + e13) * invW;
          const sx = (ndcX * 0.5 + 0.5) * w;
          const sy = (-ndcY * 0.5 + 0.5) * h;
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
            projectPosWithMvp(pos, scratchMvp);
          }
          return;
        }
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
        const pos = mesh.geometry.attributes.position;
        scratchMvp.multiplyMatrices(vpMatrix, mesh.matrixWorld);
        projectPosWithMvp(pos, scratchMvp);
      });
      return { minX, maxX, minY, maxY };
    };

    // 12 edges of an axis-aligned box whose 8 corners are indexed by bit0=x, bit1=y, bit2=z.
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
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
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
        const vpMatrix = new three.Matrix4().multiplyMatrices(
          cam.projectionMatrix,
          cam.matrixWorldInverse,
        );

        const forbidden: { readonly label: string; readonly rect: Rect }[] = [
          ...[0, 1, 2, 3, 4].map((idx) => ({
            label: `BoardCard-${idx}`,
            rect: projectObj(tabletop.root.getObjectByName(`BoardCard-${idx}`)!, vpMatrix, vp.w, vp.h),
          })),
          {
            label: 'HeroCards',
            rect: projectObj(tabletop.root.getObjectByName('HeroCards')!, vpMatrix, vp.w, vp.h),
          },
          {
            label: 'HeroStack',
            rect: projectObj(tabletop.root.getObjectByName('SeatStack-hero')!, vpMatrix, vp.w, vp.h),
          },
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

      const targetRivals = rivals.filter((id) => (P4B_RIVALS as readonly RivalId[]).includes(id));
      for (const id of targetRivals) {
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

            // §4.2: project every visible above-table character mesh individually (torso lower pelvis below y=0.05 is occluded beneath the table)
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
              const m0 = mw[0]!;
              const m1 = mw[1]!;
              const m2 = mw[2]!;
              const m4 = mw[4]!;
              const m5 = mw[5]!;
              const m6 = mw[6]!;
              const m8 = mw[8]!;
              const m9 = mw[9]!;
              const m10 = mw[10]!;
              const m12 = mw[12]!;
              const m13 = mw[13]!;
              const m14 = mw[14]!;

              let minWorldY = Infinity;
              let maxWorldY = -Infinity;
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

              // Every vertex is a convex combination of the 8 OBB corners; if all corners are below yCut, aboveTableCount === 0.
              if (maxWorldY < yCut) continue;

              // Build exact convex hull of (OBB_world ∩ { y >= yCut }) via 12-edge clipping when the box straddles yCut.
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
                  const oa = a * 3;
                  const ob = b * 3;
                  const ya = cornerWorld[oa + 1]!;
                  const yb = cornerWorld[ob + 1]!;
                  if ((ya < yCut) !== (yb < yCut)) {
                    const t = (yCut - ya) / (yb - ya);
                    const dst = hullCount * 3;
                    clippedWorld[dst] = cornerWorld[oa]! + t * (cornerWorld[ob]! - cornerWorld[oa]!);
                    clippedWorld[dst + 1] = yCut;
                    clippedWorld[dst + 2] =
                      cornerWorld[oa + 2]! + t * (cornerWorld[ob + 2]! - cornerWorld[oa + 2]!);
                    hullCount += 1;
                  }
                }
              }

              // Lazily compute world-space above-table vertices once across all 4 viewports if any viewport needs exact fallback.
              let aboveTableCount = -1;

              for (const { vp, vpMatrix, forbidden } of vpData) {
                const te = vpMatrix.elements;
                const e0 = te[0]!;
                const e1 = te[1]!;
                const e3 = te[3]!;
                const e4 = te[4]!;
                const e5 = te[5]!;
                const e7 = te[7]!;
                const e8 = te[8]!;
                const e9 = te[9]!;
                const e11 = te[11]!;
                const e12 = te[12]!;
                const e13 = te[13]!;
                const e15 = te[15]!;
                let cMinX = Infinity;
                let cMaxX = -Infinity;
                let cMinY = Infinity;
                let cMaxY = -Infinity;
                let conservativeValid = true;
                for (let p = 0; p < hullCount; p += 1) {
                  const off = p * 3;
                  const wx = hullPts[off]!;
                  const wy = hullPts[off + 1]!;
                  const wz = hullPts[off + 2]!;
                  const cw = e3 * wx + e7 * wy + e11 * wz + e15;
                  if (cw <= 1e-6) {
                    conservativeValid = false;
                    break;
                  }
                  const invW = 1 / cw;
                  const ndcX = (e0 * wx + e4 * wy + e8 * wz + e12) * invW;
                  const ndcY = (e1 * wx + e5 * wy + e9 * wz + e13) * invW;
                  const sx = (ndcX * 0.5 + 0.5) * vp.w;
                  const sy = (-ndcY * 0.5 + 0.5) * vp.h;
                  if (sx < cMinX) cMinX = sx;
                  if (sx > cMaxX) cMaxX = sx;
                  if (sy < cMinY) cMinY = sy;
                  if (sy > cMaxY) cMaxY = sy;
                }

                if (conservativeValid) {
                  const conservativeRect: Rect = {
                    minX: cMinX - 1e-4,
                    maxX: cMaxX + 1e-4,
                    minY: cMinY - 1e-4,
                    maxY: cMaxY + 1e-4,
                  };
                  let mayOverlap = false;
                  for (const zone of forbidden) {
                    if (overlaps(conservativeRect, zone.rect)) {
                      mayOverlap = true;
                      break;
                    }
                  }
                  if (!mayOverlap) continue;
                }

                // Exact per-vertex above-table fallback when the conservative hull overlaps any forbidden zone (or crosses camera plane).
                if (aboveTableCount < 0) {
                  const pos = mesh.geometry.attributes.position!;
                  if (aboveWorldBuf.length < pos.count * 3) {
                    aboveWorldBuf = new Float64Array(pos.count * 3);
                  }
                  aboveTableCount = 0;
                  for (let i = 0; i < pos.count; i += 1) {
                    const lx = pos.getX(i);
                    const ly = pos.getY(i);
                    const lz = pos.getZ(i);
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

                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;
                for (let i = 0; i < aboveTableCount; i += 1) {
                  const off = i * 3;
                  const wx = aboveWorldBuf[off]!;
                  const wy = aboveWorldBuf[off + 1]!;
                  const wz = aboveWorldBuf[off + 2]!;
                  const invW = 1 / (e3 * wx + e7 * wy + e11 * wz + e15);
                  const ndcX = (e0 * wx + e4 * wy + e8 * wz + e12) * invW;
                  const ndcY = (e1 * wx + e5 * wy + e9 * wz + e13) * invW;
                  const sx = (ndcX * 0.5 + 0.5) * vp.w;
                  const sy = (-ndcY * 0.5 + 0.5) * vp.h;
                  if (sx < minX) minX = sx;
                  if (sx > maxX) maxX = sx;
                  if (sy < minY) minY = sy;
                  if (sy > maxY) maxY = sy;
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
  }, 30000);

  it('runs deterministic 30 s idle cycles (breathing, blinking, fidgeting, gaze) across all 6 P4b rivals', async () => {
    const three = await import('three');
    const { createSharedFigureResources } = await import(
      '../../../src/ui/drill3d/scene/figures/sharedFigureResources'
    );
    const { buildRivalFigure } = await import('../../../src/ui/drill3d/scene/rivalRegistry');

    const shared = createSharedFigureResources();
    const layouts = computeSeatLayouts(P4B_RIVALS);

    for (const id of P4B_RIVALS) {
      const layout = layouts[id]!;
      const built = buildRivalFigure(id, layout, shared, 0);
      const chest = built.group.getObjectByName('RivalChest')!;
      let minBreath = Infinity;
      let maxBreath = -Infinity;
      let blinkCount = 0;
      let prevBlink = false;
      let maxHeadYawDiff = 0;
      const initYaw = built.figure.joints.head.rotation.y;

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

        const isBlinking = built.figure.joints.lids.scale.y > 1.4;
        if (isBlinking && !prevBlink) blinkCount += 1;
        prevBlink = isBlinking;

        const yawDiff = Math.abs(built.figure.joints.head.rotation.y - initYaw);
        if (yawDiff > maxHeadYawDiff) maxHeadYawDiff = yawDiff;
      }

      expect(maxBreath - minBreath, `${id} breathing amplitude`).toBeGreaterThan(0.01);
      expect(blinkCount, `${id} blinks in 30 s`).toBeGreaterThanOrEqual(2);
      expect(maxHeadYawDiff, `${id} gaze movement`).toBeGreaterThan(0.05);

      built.figure.dispose();
    }

    shared.dispose();
  });
});
