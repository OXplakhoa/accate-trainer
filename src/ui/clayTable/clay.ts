import { THREE } from './rooms/kit';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { rigHand } from './hands';
import type { RivalFigureJoints } from '../drill3d/scene/figures/rivalRig';
import ban from './assets/models/ban.glb?url';
import bay from './assets/models/bay.glb?url';
import ca from './assets/models/ca.glb?url';
import cao from './assets/models/cao.glb?url';
import chipUrl from './assets/models/chip.glb?url';
import da from './assets/models/da.glb?url';
import daiGia from './assets/models/dai-gia.glb?url';
import dien from './assets/models/dien.glb?url';
import ghe from './assets/models/ghe.glb?url';
import nong from './assets/models/nong.glb?url';
import soi from './assets/models/soi.glb?url';
import tay from './assets/models/tay.glb?url';
import tho from './assets/models/tho.glb?url';

const MODELS: Record<string, string> = {
  ban,
  bay,
  ca,
  cao,
  chip: chipUrl,
  da,
  'dai-gia': daiGia,
  dien,
  ghe,
  nong,
  soi,
  tay,
  tho,
};
/** Soft Blender meshes for the rigs the game already builds. Only `mesh.geometry` changes hands: joints, IK, blinking and gaze stay the game's own. */
type Geos = Record<string, THREE.BufferGeometry>;
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
const bank: Record<string, Geos> = {};
const lidInfo: Record<
  string,
  {
    eyes: number[][];
    color: number[];
    open?: number;
    tilt?: number;
    ratio?: number;
    lash?: number[];
    groups?: Record<string, number[][]>;
    brows?: number[][];
    browRest?: number[][];
    ears?: number[];
    shoulder?: number[];
    hide?: string[];
    mouthAt?: number[];
  }
> = {};
const loader = new GLTFLoader();
const NONE = new THREE.BufferGeometry();
NONE.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
NONE.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
NONE.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
NONE.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3));
let loading: Promise<unknown> | null = null;
/** Fetched once per page; a failed download can be tried again by the next table. */
export function loadClay(): Promise<unknown> {
  loading ??= Promise.all(Object.entries(MODELS).map(loadModel)).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
async function loadModel([id, url]: [string, string]) {
  const g = await loader.loadAsync(url);
  const out: Geos = {};
  g.scene.traverse((o) => {
    const m = o as Part;
    if (m.isMesh) {
      const n = m.geometry.attributes.position!.count;
      m.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      out[m.name] = m.geometry;
    }
  });
  const x = (g.asset as { extras?: { lids?: (typeof lidInfo)[string] } }).extras?.lids;
  if (x) lidInfo[id] = x;
  // which stuff each triangle is made of becomes one small vertex attribute, so a figure still draws with a single material
  if (x?.groups)
    for (const [n, gs] of Object.entries(x.groups)) if (out[n]) out[n] = withLook(out[n]!, gs);
  bank[id] = out;
}
/** [roughness, specular strength, own light] for fur, fabric, gloss, eye, eye highlight: the same five surfaces as in Blender. */
const LOOK = [
  [0.72, 0.6, 0.1],
  [0.96, 0.25, 0],
  [0.24, 1, 0],
  [0.3, 0.8, 0.16],
  [0.4, 0.5, 0.85],
];
function withLook(g: THREE.BufferGeometry, groups: number[][]) {
  const n = g.attributes.position!.count,
    ix = g.index!,
    want = new Int8Array(n).fill(-1);
  for (const [s, c, m] of groups) for (let i = s!; i < s! + c!; i++) want[ix.getX(i)] = m!;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(LOOK[Math.max(0, want[i]!)]!, i * 3);
  g.setAttribute('look', new THREE.BufferAttribute(a, 3));
  return g;
}
const plush = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
plush.name = 'plush';
plush.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 look; varying vec3 vLook;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLook;')
    .replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = vLook.x;',
    )
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLook.z;',
    )
    .replace(
      '#include <lights_physical_fragment>',
      '#include <lights_physical_fragment>\nmaterial.specularColor *= vLook.y; material.specularColorBlended *= vLook.y;',
    );
};
function makeLids(src: Part, id: string, on: boolean) {
  const head = src.parent!.parent!,
    info = lidInfo[id]!;
  let g = head.getObjectByName('ClayLids');
  if (!g && on) {
    g = new THREE.Group();
    g.name = 'ClayLids';
    info.eyes.forEach(([x, y, z, r]) => {
      const geo = new THREE.SphereGeometry(
        r! * (info.ratio ?? 1.075),
        28,
        12,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      );
      const n = geo.attributes.position!.count,
        col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const k = 1 - 0.38 * Math.max(0, 1 - geo.attributes.position!.getY(i) / (r! * 0.22));
        const edge = info.lash && geo.attributes.position!.getY(i) < r! * 0.14;
        col.set(edge ? info.lash! : info.color.map((c) => c * k), i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, src.material);
      m.position.set(x!, y!, z!);
      m.rotation.order = 'ZXY';
      m.receiveShadow = true;
      g!.add(m);
    });
    head.add(g);
  }
  if (g) g.visible = on;
}
/** Roll the lids over the eyeballs by the amount the game wants (0 open .. 1 shut), leaning with the brows. */
export function stepLids(joints: RivalFigureJoints, id: string) {
  const g = joints.head.getObjectByName('ClayLids');
  if (!g?.visible) return;
  const info = lidInfo[id]!,
    a = Math.min(
      info.lash ? 0.74 : 1,
      Math.max(0, (joints.lids.scale.y - 0.75) / 0.9) + (info.open ?? 0),
    );
  g.children.forEach((m, i) => {
    m.rotation.x = -1.1 + a * 2.45;
    m.rotation.z =
      (i ? joints.browR : joints.browL).rotation.z * 0.6 * (1 - a) +
      (i ? -1 : 1) * (info.tilt ?? 0);
  });
}
/** The new bodies have narrower shoulders; the game's arm solver starts from wherever this puts them. */
export const shX = (id: string, x: number) => lidInfo[id]?.shoulder?.[0] || x;
export const shY = (id: string, y: number) => lidInfo[id]?.shoulder?.[1] || y;
/** Swap every mesh whose name the model provides; `on = false` puts the original geometry back. */
export function dress(root: THREE.Object3D, id: string, on: boolean) {
  const geos = bank[id];
  if (!geos) return;
  const lip = lidInfo[id]?.mouthAt;
  root.traverse((o) => {
    const m = o as Part;
    // new faces keep their mouth elsewhere; whatever sits between the lips (cigar, toothpick) moves by the same amount
    if (lip && (m.name === 'JointMouth' || m.name === 'PropSlotMouth')) {
      const p = m.position,
        k = m.userData;
      k.at ??= p.clone();
      if (on) p.set(id === 'soi' ? k.at.x * 0.4 : k.at.x, lip[1]!, lip[2]!);
      else p.copy(k.at);
      return;
    }
    if (!m.isMesh) return;
    const u = m.userData,
      g = geos[m.name] ?? (m.name ? undefined : geos[m.parent?.name ?? '']);
    if (m.name === '' && m.parent?.name === 'ThoEars' && lidInfo[id]?.ears) {
      const p = m.parent,
        e = lidInfo[id]!.ears!;
      p.userData.at ??= p.position.clone();
      if (on) p.position.set(e[0]!, e[1]!, e[2]!);
      else p.position.copy(p.userData.at);
    }
    if (g) {
      u.codeGeo ??= m.geometry;
      u.codeMat ??= m.material;
      m.geometry = on ? g : u.codeGeo;
      m.material = on && g.attributes.look ? plush : u.codeMat;
    }
    if (lidInfo[id]?.hide?.includes(m.name)) {
      u.codeGeo ??= m.geometry;
      m.geometry = on ? NONE : u.codeGeo;
    }
    // game lids are stretched along the head's axis, which slides them across big eyes: hidden here, rolled in stepLids instead
    if (m.name === 'LidsMesh' && lidInfo[id]) {
      u.codeGeo ??= m.geometry;
      m.geometry = on ? NONE : u.codeGeo;
      makeLids(m, id, on);
    }
    // the ink outline is an enlarged copy of the old head; soft meshes read by shading, so it gets an empty shape
    if (m.name === 'HeadOutline') {
      u.codeGeo ??= m.geometry;
      m.geometry = on ? NONE : u.codeGeo;
    }
  });
}
/** Joints that the new bodies need elsewhere (brows, ears, shoulders). The game writes brows and shoulders every frame, so this runs after it, as an offset. */
export function stepFace(joints: RivalFigureJoints, id: string) {
  // Da's sip is aimed at the old, taller mouth: same arc, 10 cm lower at its top. Read back from x, so running twice is harmless.
  if (id === 'da') {
    const g = (joints.root.userData.tea ??= joints.root.getObjectByName('PropIcedTea'));
    if (g) g.position.y = 0.125 + 0.33 * ((g.position.x + 0.34) / 0.28);
  }
  const info = lidInfo[id];
  if (!info?.brows) return;
  const head = joints.head,
    u = (head.userData.face ??= find(head, id));
  [joints.browL, joints.browR].forEach((j, i) => {
    const d = j.userData,
      rest = info.browRest![i]!,
      at = info.brows![i]!;
    if (j.position.y !== d.mine) d.lift = j.position.y - rest[1]!;
    j.position.set(at[0]!, at[1]! + d.lift * 1.15, at[2]!);
    d.mine = j.position.y;
  });
  if (u.shut) {
    const grin = u.mouth?.visible ?? true,
      want = grin ? bank[id]!['Head' + u.cap]! : bank[id]!['Head' + u.cap + '_shut']!;
    if (u.head.geometry !== want) u.head.geometry = want;
  }
}
function find(head: THREE.Object3D, id: string) {
  const cap = id[0]!.toUpperCase() + id.slice(1);
  return {
    cap,
    head: head.getObjectByName('Head' + cap),
    mouth: head.getObjectByName('Mouth_grin'),
    shut: !!bank[id]!['Head' + cap + '_shut'],
  };
}
/** Instanced chairs: the game's material keeps its colour, a twin with baked shade is used while the soft mesh is on. */
export function dressInstanced(root: THREE.Object3D, id: string, on: boolean) {
  root.traverse((o) => {
    const m = o as Part;
    const g = bank[id]?.[m.name];
    if (!m.isMesh || !g) return;
    const u = m.userData;
    u.codeGeo ??= m.geometry;
    u.codeMat ??= m.material;
    if (!u.clayMat) {
      u.clayMat = u.codeMat.clone();
      u.clayMat.color = u.codeMat.color;
      u.clayMat.vertexColors = true;
      u.clayMat.map = null;
      u.clayMat.bumpMap = null;
      u.clayMat.normalMap = null;
      u.clayMat.roughnessMap = null;
    }
    m.geometry = on ? g : u.codeGeo;
    m.material = on ? u.clayMat : u.codeMat;
  });
}
const handSkin = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.84,
  metalness: 0.02,
});
/** Meshes of a model as a ready group: used where the code version is built from many loose parts (the player's hands). */
export function clayGroup(id: string, names: string[]) {
  const g = new THREE.Group();
  for (const n of names) {
    const geo = bank[id]?.[n];
    if (geo) {
      const m = new THREE.Mesh(geo, handSkin);
      m.name = 'Clay' + n;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
  }
  return g;
}
/** The baked hands sat on the wrong arms (thumbs outside). Left arm takes the mesh with its thumb on the right. */
export const clayHands = () => [
  rigHand(bank.tay!.Hand_R!, handSkin, 1),
  rigHand(bank.tay!.Hand_L!, handSkin, -1),
];
/** Show either the soft group or the original parts of `holder`. */
export function swapGroup(holder: THREE.Object3D, soft: THREE.Group, on: boolean) {
  on = on && soft.children.length > 0;
  if (soft.parent !== holder) holder.add(soft);
  for (const ch of holder.children) if (!ch.name.startsWith('ClayGroup')) ch.visible = !on;
  soft.name = 'ClayGroup';
  soft.visible = on;
}

/** Soft chip: the model has no texture coordinates, so they are laid on here to match the game's two chip textures (0 = edge, 1 = face). */
let chip: THREE.BufferGeometry | null = null;
function softChip() {
  if (chip || !bank.chip?.Chip) return chip;
  const g = bank.chip.Chip.toNonIndexed(),
    p = g.attributes.position!,
    n = p.count,
    R = 0.072,
    H = 0.022,
    uv = new Float32Array(n * 2),
    nr = g.attributes.normal!,
    side: number[] = [],
    face: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const ny = (nr.getY(i) + nr.getY(i + 1) + nr.getY(i + 2)) / 3;
    (Math.abs(ny) > 0.62 ? face : side).push(i);
  }
  for (const i of face)
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = 0.5 + (p.getX(k) / R) * 0.5;
      uv[k * 2 + 1] = 0.5 - (p.getZ(k) / R) * 0.5;
    }
  for (const i of side) {
    const u = [0, 1, 2].map(
        (k) => (Math.atan2(p.getX(i + k), p.getZ(i + k)) / (Math.PI * 2) + 1) % 1,
      ),
      top = Math.max(...u);
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = top - u[k]! > 0.5 ? u[k]! + 1 : u[k]!;
      uv[(i + k) * 2 + 1] = 0.5 + p.getY(i + k) / H;
    }
  }
  const order = [...side, ...face],
    pick = (a: (i: number, x: number) => number | undefined, w: number) => {
      const o = new Float32Array(n * w);
      order.forEach((t, q) => {
        for (let k = 0; k < 3; k++)
          for (let x = 0; x < w; x++) o[(q * 3 + k) * w + x] = a(t + k, x)!;
      });
      return new THREE.BufferAttribute(o, w);
    };
  chip = new THREE.BufferGeometry();
  chip.setAttribute(
    'position',
    pick((i: number, x: number) => p.getComponent(i, x), 3),
  );
  chip.setAttribute(
    'normal',
    pick((i: number, x: number) => nr.getComponent(i, x), 3),
  );
  chip.setAttribute(
    'uv',
    pick((i: number, x: number) => uv[i * 2 + x], 2),
  );
  chip.addGroup(0, side.length * 3, 0);
  chip.addGroup(side.length * 3, face.length * 3, 1);
  return chip;
}
export const chipGeo = (code: THREE.BufferGeometry) => softChip() ?? code;
/** Soft table. The rail, the wood under it and the legs replace the code parts; the felt (and its betting line) stays the game's. */
export function dressTable(oval: THREE.Object3D, on: boolean) {
  const geos = bank.ban;
  if (!geos) return;
  const parts = oval.children.filter((x) => x.name !== 'ClayTable').slice(2) as Part[];
  let g = oval.getObjectByName('ClayTable');
  if (!g) {
    g = new THREE.Group();
    g.name = 'ClayTable';
    const rail = parts[0]!.material,
      dark = parts[2]!.material;
    const like = (m: THREE.MeshStandardMaterial, rough: number) => {
      const k = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: rough,
        metalness: 0.02,
      });
      if (m !== rail) k.color = m.color;
      return k;
    };
    const mats: Record<string, THREE.Material> = {
      TableRail: like(rail, 0.46),
      TableWood: like(dark, 0.4),
      TableLegs: like(dark, 0.5),
      TableTrim: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xb98a55,
        roughness: 0.34,
        metalness: 0.75,
      }),
    };
    for (const [n, geo] of Object.entries(geos)) {
      const m = new THREE.Mesh(geo, mats[n] ?? mats.TableWood!);
      m.name = 'Clay' + n;
      m.castShadow = n !== 'TableTrim';
      m.receiveShadow = true;
      m.material.userData.rail = true;
      g.add(m);
    }
    oval.add(g);
  }
  for (const x of parts) x.visible = !on;
  g.visible = on;
}
/** The player's own chair, dressed from the same model and materials as the rivals' chairs. */
export function dressHeroChair(holder: THREE.Object3D, rivals: THREE.Object3D, on: boolean) {
  let g = holder.getObjectByName('ClayGroup') as THREE.Group | undefined;
  if (!g) {
    g = new THREE.Group();
    rivals.traverse((o) => {
      const m = o as THREE.InstancedMesh,
        geo = bank.ghe?.[m.name];
      if (m.isInstancedMesh && geo) {
        const k = new THREE.Mesh(geo, m.userData.clayMat ?? m.material);
        k.castShadow = k.receiveShadow = true;
        g!.add(k);
      }
    });
  }
  swapGroup(holder, g, on);
}
/** Leather for the soft rail: each room's rail colour, lifted a little so the padding reads under low light. */
export function railColor(oval: THREE.Object3D, hex: number) {
  const m = (oval.getObjectByName('ClayTableRail') as Part | undefined)?.material;
  if (!m) return;
  const h = { h: 0, s: 0, l: 0 };
  m.color.set(hex).getHSL(h);
  m.color.setHSL(h.h, Math.min(0.62, h.s * 1.08), Math.min(0.27, h.l * 1.45));
}
