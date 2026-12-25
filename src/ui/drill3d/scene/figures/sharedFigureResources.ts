import { crease } from '../smoothGeometry';
import * as THREE from '../smoothGeometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIGURE_COLORS } from '../palette';

export type FigureLod = 0 | 1;

export interface SharedFigureResources {
  readonly figureMatte: THREE.MeshStandardMaterial;
  readonly figureSheen: THREE.MeshStandardMaterial;
  readonly figureFx: THREE.MeshBasicMaterial;
  readonly figureOutline: THREE.MeshBasicMaterial;
  readonly nongShellMat: THREE.MeshStandardMaterial;
  readonly getTemplate: (
    key: string,
    factory: () => THREE.BufferGeometry,
  ) => THREE.BufferGeometry;
  readonly dispose: () => void;
}

/**
 * Creates the single shared material set (4 shared materials + `nongShellMat`, <= 5 total
 * across all 9 rivals) and geometry template cache per docs/06-character-bible.md §1.5 & §1.6.
 */
export function createSharedFigureResources(): SharedFigureResources {
  const figureMatte = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  });
  figureMatte.name = 'figureMatte';

  const figureSheen = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.3,
  });
  figureSheen.name = 'figureSheen';

  const figureFx = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  figureFx.name = 'figureFx';

  const figureOutline = new THREE.MeshBasicMaterial({
    color: FIGURE_COLORS.outline,
    side: THREE.BackSide,
  });
  figureOutline.name = 'figureOutline';

  const nongShellMat = new THREE.MeshStandardMaterial({
    color: FIGURE_COLORS.nongNormal,
    roughness: 0.72,
    metalness: 0.06,
  });
  nongShellMat.name = 'nongShellMat';

  const templates = new Map<string, THREE.BufferGeometry>();

  const getTemplate = (
    key: string,
    factory: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry => {
    let geo = templates.get(key);
    if (!geo) {
      geo = factory();
      templates.set(key, geo);
    }
    return geo;
  };

  const dispose = () => {
    for (const geo of templates.values()) {
      geo.dispose();
    }
    templates.clear();
    figureMatte.dispose();
    figureSheen.dispose();
    figureFx.dispose();
    figureOutline.dispose();
    nongShellMat.dispose();
  };

  return {
    figureMatte,
    figureSheen,
    figureFx,
    figureOutline,
    nongShellMat,
    getTemplate,
    dispose,
  };
}

/**
 * Returns a fresh non-indexed BufferGeometry guaranteed to contain only
 * `position`, `normal`, `uv`, and `color` attributes ready for `mergeGeometries`.
 */
export function normalizeForMerge(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();

  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  const pos = geo.attributes.position;
  if (!pos) {
    throw new Error('Cannot normalize BufferGeometry without a position attribute.');
  }

  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
  }

  if (!geo.attributes.color) {
    const colors = new Float32Array(pos.count * 3);
    colors.fill(1);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  for (const attrName of Object.keys(geo.attributes)) {
    if (
      attrName !== 'position' &&
      attrName !== 'normal' &&
      attrName !== 'uv' &&
      attrName !== 'color'
    ) {
      geo.deleteAttribute(attrName);
    }
  }

  geo.clearGroups();
  return geo;
}

const SCRATCH_COLOR = new THREE.Color();

/**
 * Clones/normalizes a geometry and paints every vertex with the exact RGB color for `hex`
 * (stored in linear-sRGB so Three.js `SRGBColorSpace` output matches `hex`).
 */
export function paint(source: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const geo = normalizeForMerge(source);
  const pos = geo.attributes.position!;
  SCRATCH_COLOR.setHex(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    colors[i * 3] = SCRATCH_COLOR.r;
    colors[i * 3 + 1] = SCRATCH_COLOR.g;
    colors[i * 3 + 2] = SCRATCH_COLOR.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/**
 * Repaints an existing BufferGeometry in place (used for Nóng's brow/mouth color switch at tilt t >= 0.5).
 */
export function repaintInPlace(geo: THREE.BufferGeometry, hex: number): void {
  const colorAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!colorAttr) {
    return;
  }
  SCRATCH_COLOR.setHex(hex);
  for (let i = 0; i < colorAttr.count; i += 1) {
    colorAttr.setXYZ(i, SCRATCH_COLOR.r, SCRATCH_COLOR.g, SCRATCH_COLOR.b);
  }
  colorAttr.needsUpdate = true;
}

export interface PartTransform {
  readonly pos?: readonly [number, number, number];
  readonly rot?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

const SCRATCH_MAT4 = new THREE.Matrix4();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_SCALE = new THREE.Vector3();

function flipTriangleWinding(geo: THREE.BufferGeometry): void {
  const attrs = [
    geo.attributes.position,
    geo.attributes.normal,
    geo.attributes.uv,
    geo.attributes.color,
  ];
  const pos = geo.attributes.position!;
  for (let i = 0; i + 2 < pos.count; i += 3) {
    for (const attr of attrs) {
      if (!attr) continue;
      const itemSize = attr.itemSize;
      for (let k = 0; k < itemSize; k += 1) {
        const a = attr.array[(i + 1) * itemSize + k]!;
        const b = attr.array[(i + 2) * itemSize + k]!;
        (attr.array as Float32Array)[(i + 1) * itemSize + k] = b;
        (attr.array as Float32Array)[(i + 2) * itemSize + k] = a;
      }
      attr.needsUpdate = true;
    }
  }
}

/**
 * Clones a source geometry, applies optional position/rotation/scale transform (fixing winding
 * automatically if mirrored), and paints it with `hex`. Safe to pass cached templates.
 */
export function placePart(
  source: THREE.BufferGeometry,
  hex: number,
  transform?: PartTransform,
): THREE.BufferGeometry {
  const geo = paint(source, hex);
  if (transform) {
    const p = transform.pos ?? [0, 0, 0];
    const r = transform.rot ?? [0, 0, 0];
    const s = transform.scale ?? [1, 1, 1];
    SCRATCH_POS.set(p[0], p[1], p[2]);
    SCRATCH_EULER.set(r[0], r[1], r[2], 'XYZ');
    SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
    SCRATCH_SCALE.set(s[0], s[1], s[2]);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    geo.applyMatrix4(SCRATCH_MAT4);
    if (s[0] * s[1] * s[2] < 0) {
      flipTriangleWinding(geo);
      crease(geo);
    }
  }
  return geo;
}

export interface FabricDetailOptions {
  /** Axis coordinate along which crease rings lie ('y' for torso, 'z' for sleeves). */
  readonly axis: 'y' | 'z';
  /** Coordinate positions along `axis` where subtle fabric folds & AO creases occur. */
  readonly creaseCoords: readonly number[];
  /** Seam/hem coordinates along `axis` darkened by 0.85. */
  readonly seamCoords?: readonly number[];
  /** Maximum normal displacement in table units (default 0.005). */
  readonly foldAmplitude?: number;
  /** Shoulder/top highlight coordinate (multiplies vertex color up to 1.04 clamped). */
  readonly highlightCoord?: number;
}

/**
 * One-time build-phase procedural fabric folds + vertex AO per docs/06-character-bible.md §1.5.
 * Never runs per frame; operates directly on vertex positions and colors before merge.
 */
export function applyFabricFoldsAndAo(
  geo: THREE.BufferGeometry,
  options: FabricDetailOptions,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute;
  if (!pos || !norm || !col) {
    return geo;
  }

  const amp = options.foldAmplitude ?? 0.005;
  const seams = options.seamCoords ?? [];

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    const coord = options.axis === 'y' ? y : z;
    const angle = options.axis === 'y' ? Math.atan2(x, z) : Math.atan2(y, x);

    let creaseWeight = 0;
    for (const c of options.creaseCoords) {
      const dist = Math.abs(coord - c);
      if (dist < 0.045) {
        const w = 1 - dist / 0.045;
        if (w > creaseWeight) creaseWeight = w;
      }
    }

    if (creaseWeight > 0 && amp > 0) {
      const disp = amp * creaseWeight * Math.sin(angle * 3 + coord * 38);
      pos.setXYZ(i, x + nx * disp, y + ny * disp, z + nz * disp);
    }

    let ao = 1.0;
    if (creaseWeight > 0) {
      ao *= 1 - 0.18 * creaseWeight;
    }
    if (ny < -0.3) {
      ao *= 0.9;
    }
    for (const s of seams) {
      if (Math.abs(coord - s) < 0.016) {
        ao *= 0.85;
      }
    }
    if (options.highlightCoord !== undefined && Math.abs(coord - options.highlightCoord) < 0.05 && ny > 0.35) {
      ao *= 1.04;
    }

    const r = Math.min(1, col.getX(i) * ao);
    const g = Math.min(1, col.getY(i) * ao);
    const b = Math.min(1, col.getZ(i) * ao);
    col.setXYZ(i, r, g, b);
  }

  pos.needsUpdate = true;
  col.needsUpdate = true;
  crease(geo, 70);
  return geo;
}

/**
 * Merges an array of already-normalized BufferGeometries into a single draw-call geometry
 * and disposes every intermediate input geometry immediately.
 */
export function mergeParts(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) {
    throw new Error('mergeParts requires at least one BufferGeometry.');
  }
  const normalized = parts.map((p) => {
    const out = normalizeForMerge(p);
    p.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) {
    g.dispose();
  }
  if (!merged) {
    throw new Error('mergeGeometries returned null; check attribute compatibility.');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Creates a non-indexed BufferGeometry copy without color attribute for use with `nongShellMat`
 * (or any non-vertexColor material), disposing input geometries.
 */
export function mergeShellParts(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeParts(parts);
  merged.deleteAttribute('color');
  return merged;
}

/**
 * Counts triangles in a BufferGeometry (works for both indexed and non-indexed).
 */
export function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  if (geo.index) {
    return geo.index.count / 3;
  }
  const pos = geo.attributes.position;
  return pos ? pos.count / 3 : 0;
}
