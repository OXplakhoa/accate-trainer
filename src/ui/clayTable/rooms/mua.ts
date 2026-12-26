import {
  THREE,
  F,
  add,
  ball,
  box,
  contact,
  cyl,
  glowMat,
  halo,
  lathe,
  mat,
  plane,
  plant,
  point,
  prng,
  rod,
  tex,
  texMat,
  tube,
  type Room,
  type V3,
} from './kit';
import { glass, stool } from './cafe';
import { cat, facade, lights } from './rooftop';
import { bake, sign } from './city';
const PI = Math.PI;
const EDGE = -3.05,
  B = -5.75;

/** rain between you and a building smears its windows: blur the painted facade, more with distance */
function soft(t: THREE.CanvasTexture, px: number): THREE.CanvasTexture {
  const s = t.image as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = s.width;
  c.height = s.height;
  const x = c.getContext('2d')!;
  x.drawImage(s, 0, 0);
  x.filter = `blur(${px}px)`;
  x.globalAlpha = 0.85;
  x.drawImage(s, 0, 0);
  x.filter = `blur(${px * 3}px)`;
  x.globalCompositeOperation = 'lighter';
  x.globalAlpha = 0.5;
  x.drawImage(s, 0, 0);
  t.image = c;
  t.needsUpdate = true;
  return t;
}
export function mua(): Room {
  const root = new THREE.Group();
  const r = prng(91);
  const steel = mat(0x9aa4b2, 0.35, 0.2),
    rust = mat(0x4b4246, 0.7, 0.15),
    blk = mat(0x15171f, 0.55),
    conc = mat(0x59606b, 0.6),
    woodL = mat(0x9a6a44, 0.65);

  // low cloud lit from below by the city
  const sk = tex(1024, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0a1220');
    g.addColorStop(0.45, '#14233a');
    g.addColorStop(0.72, '#2a3f58');
    g.addColorStop(0.86, '#5a5560');
    g.addColorStop(1, '#6d5a58');
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 512);
    c.filter = 'blur(16px)';
    for (let i = 0; i < 40; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(130,150,180,.11)' : 'rgba(6,12,24,.22)';
      c.beginPath();
      c.ellipse(r() * 1024, 60 + r() * 330, 70 + r() * 150, 14 + r() * 30, 0, 0, 7);
      c.fill();
    }
    c.filter = 'none';
  });
  sk.wrapS = THREE.MirroredRepeatWrapping;
  sk.repeat.x = 4;
  const skM = new THREE.MeshBasicMaterial({
    map: sk,
    toneMapped: false,
    fog: false,
    side: THREE.BackSide,
  });
  add(root, new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 17, 60, 1, true), skM), [0, 1.8, 0]);

  // three depths of building; each further one is paler, which is what rain haze does
  const layer = (n: number, wall: string[], lit: number, tint: number) =>
    wall.map((w, i) => {
      const m = new THREE.MeshBasicMaterial({
        map: soft(facade(200 + n * 10 + i, 5 + i, 13 + i, w, lit), 3 + n * 2.5),
        toneMapped: false,
        fog: false,
      });
      m.color.setHex(tint);
      return m;
    });
  const L = [
    layer(0, ['#1d2836', '#222b3c', '#26303a'], 0.3, 0xffffff),
    layer(1, ['#2b3a4e', '#31405a'], 0.24, 0xd2dcea),
    layer(2, ['#42536a', '#4a5a70'], 0.14, 0xb9c6d8),
  ];
  const cap = [0x141c28, 0x243144, 0x3d4d63].map(
    (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false }),
  );
  const tower = (a: number, R: number, w: number, h: number, l: number) => {
    const m = L[l]![Math.floor(r() * L[l]!.length)]!;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h + 10, 1.6), [m, m, cap[l]!, cap[l]!, m, m]);
    b.position.set(Math.sin(a) * R, h - (h + 10) / 2, -Math.cos(a) * R);
    b.rotation.y = -a;
    root.add(b);
    if (l < 2 && r() > 0.5) {
      const q = cyl(root, 0.22, 0.22, 0.45, cap[l]!, [Math.sin(a) * R, h, -Math.cos(a) * R], 12);
      void q;
    }
  };
  for (let a = -2; a < 2; a += 0.075 + r() * 0.035)
    tower(a, 30, 2.2 + r() * 1.5, -1.4 + r() * 2.9, 2);
  for (let a = -2; a < 2; a += 0.12 + r() * 0.06) tower(a, 21, 2 + r() * 1.3, -1.9 + r() * 2.1, 1);
  for (let a = -2; a < 2; a += 0.17 + r() * 0.1)
    tower(a, 14.5, 1.9 + r() * 1.1, -2.1 + r() * 1.3, 0);

  // neon on the rooftops opposite: red, amber, jade, white. Each one flickers alone.
  const sg = [
    sign(
      root,
      'KARAOKE',
      {
        w: 0.62,
        h: 2.35,
        bg: '#1b0e14',
        fg: '#ff4a3d',
        glow: 0xff4030,
        vertical: true,
        tubes: true,
      },
      [-4.75, 0.42, -11.2],
      0.24,
    ),
    sign(
      root,
      'PHỞ 24H',
      { w: 2.3, h: 0.72, bg: '#1c130c', fg: '#ffb13d', glow: 0xffa030, tubes: true },
      [-1.75, 0.95, -12.2],
      0.08,
    ),
    sign(
      root,
      'KHÁCH SẠN',
      { w: 0.6, h: 2.4, bg: '#0a1a18', fg: '#3fe0a4', glow: 0x2fd79a, vertical: true, tubes: true },
      [1.75, 0.36, -11.6],
      -0.06,
    ),
    sign(
      root,
      'BIDA',
      { w: 1.6, h: 0.72, bg: '#0d1520', fg: '#9ad8ff', glow: 0x70bdf2, tubes: true },
      [4.0, 0.95, -12.0],
      -0.2,
    ),
    sign(
      root,
      'LẨU DÊ',
      { w: 2.0, h: 0.7, bg: '#1c0f0c', fg: '#ff7a3c', glow: 0xff6a30, tubes: true },
      [7.6, 0.45, -11.4],
      -0.42,
    ),
    sign(
      root,
      'NHÀ NGHỈ',
      { w: 0.6, h: 2.4, bg: '#160f1c', fg: '#ff8fa8', glow: 0xff6f90, vertical: true, tubes: true },
      [-9.0, 0.9, -10.4],
      0.55,
    ),
    sign(
      root,
      'ỐC ĐÊM',
      { w: 1.9, h: 0.7, bg: '#0a1a18', fg: '#ffd27a', glow: 0xffb84a, tubes: true },
      [11.6, 1.0, -8.6],
      -0.8,
    ),
  ];
  for (const s of sg) {
    s.halo.material.opacity = 0.62;
    const p = s.g.position;
    rod(root, [p.x, -4, p.z - 0.2], [p.x, p.y, p.z - 0.2], 0.05, cap[0]!);
  }

  // roof: dry tiles under the awning, a mirror of water beyond it
  const tl = tex(
    1024,
    1024,
    (c) => {
      c.fillStyle = '#23272e';
      c.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          c.fillStyle = `hsl(${204 + r() * 16} ${9 + r() * 6}% ${30 + r() * 7}%)`;
          c.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
        }
      for (let i = 0; i < 8000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(210,225,240,.06)';
        c.fillRect(r() * 1024, r() * 1024, 3, 2);
      }
    },
    [4.6, 4],
  );
  plane(root, 15, 13.4, texMat(tl, 0.5), [0, F, 0.95], [-PI / 2, 0, 0]);
  const wetT = tex(1024, 256, (c) => {
    const g0 = c.createLinearGradient(0, 0, 0, 256);
    g0.addColorStop(0, 'rgba(16,26,40,.94)');
    g0.addColorStop(0.8, 'rgba(16,26,40,.72)');
    g0.addColorStop(1, 'rgba(16,26,40,0)');
    c.fillStyle = g0;
    c.fillRect(0, 0, 1024, 256);
    c.filter = 'blur(4px)';
    c.globalCompositeOperation = 'lighter';
    for (const [x, w, col] of [
      [330, 34, '255,64,48'],
      [445, 96, '255,160,50'],
      [585, 34, '60,220,160'],
      [690, 70, '120,200,255'],
      [820, 80, '255,110,50'],
      [170, 34, '255,110,140'],
      [950, 60, '255,190,80'],
    ] as const)
      for (let y = 0; y < 250; y += 5) {
        const k = Math.sin((y / 250) * PI) * (0.5 + r() * 0.5);
        c.fillStyle = `rgba(${col},${0.95 * k})`;
        const o = (r() - 0.5) * 12,
          ww = w * (0.6 + r() * 0.6);
        c.fillRect(x + o - ww / 2, y, ww, 4);
      }
    c.filter = 'none';
  });
  plane(
    root,
    14,
    3.1,
    new THREE.MeshBasicMaterial({
      map: wetT,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    [0, F + 0.008, B + 1.55],
    [-PI / 2, 0, 0],
  ).receiveShadow = false;
  // rippling rings where drops land
  const RN = 60;
  const ringM = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const rings = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.86, 1, 22).rotateX(-PI / 2),
    ringM,
    RN,
  );
  rings.frustumCulled = false;
  root.add(rings);
  const rp = Array.from({ length: RN }, () => ({
    x: (r() - 0.5) * 12,
    z: EDGE - 0.1 - r() * 2.4,
    p: r(),
  }));

  // parapet and rail, thin enough to keep the skyline open
  const pr = new THREE.Group();
  box(pr, [14.4, 0.42, 0.2], conc, [0, F, B]);
  box(pr, [14.5, 0.06, 0.28], mat(0x707884, 0.35), [0, F + 0.42, B]);
  rod(pr, [-7.2, F + 1.05, B], [7.2, F + 1.05, B], 0.03, steel);
  rod(pr, [-7.2, F + 0.76, B], [7.2, F + 0.76, B], 0.014, steel);
  for (let x = -7.2; x <= 7.21; x += 1.44)
    rod(pr, [x, F + 0.42, B], [x, F + 1.05, B], 0.022, steel);
  for (const s of [-1, 1]) {
    box(pr, [0.2, 0.42, 12], conc, [s * 7.2, F, 0.2]);
    rod(pr, [s * 7.2, F + 1.05, B], [s * 7.2, F + 1.05, 6], 0.03, steel);
    rod(pr, [s * 7.2, F + 0.76, B], [s * 7.2, F + 0.76, 6], 0.014, steel);
  }
  root.add(bake(pr));

  // corrugated awning. It rises with the camera, so it is always seen from below and never covers the table.
  const aw = new THREE.Group();
  const cg = new THREE.PlaneGeometry(13, 2.1, 260, 1).rotateX(-PI / 2);
  const cp = cg.attributes.position!;
  for (let i = 0; i < cp.count; i++)
    cp.setY(i, Math.sin(cp.getX(i) * 26) * 0.03 + (cp.getZ(i) + 1.05) * 0.24);
  cg.computeVertexNormals();
  const sheet = new THREE.Mesh(
    cg,
    new THREE.MeshStandardMaterial({
      color: 0x6f8791,
      roughness: 0.55,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
  );
  sheet.position.set(0, 2.36, EDGE + 1.05);
  sheet.receiveShadow = true;
  aw.add(sheet);
  const fr = new THREE.Group();
  box(fr, [13, 0.09, 0.07], rust, [0, 2.21, EDGE + 0.14]);
  for (let x = -6; x <= 6; x += 2)
    rod(fr, [x, 2.27, EDGE + 0.05], [x, 2.76, EDGE + 2.1], 0.026, rust);
  aw.add(bake(fr));
  const bulbs: THREE.Sprite[] = [];
  const bg = new THREE.Group();
  for (const [a, b] of [
    [-5.2, 0],
    [0, 5.2],
  ] as const)
    lights(bg, [a, 2.24, EDGE + 0.24], [b, 2.24, EDGE + 0.24], 0.16, 8, bulbs);
  aw.add(bake(bg));
  root.add(aw);
  const po = new THREE.Group();
  for (const x of [-5.2, 5.2]) {
    cyl(po, 0.045, 0.05, 6.5, rust, [x, F, EDGE + 0.14], 14);
    box(po, [0.24, 0.05, 0.24], conc, [x, F, EDGE + 0.14]);
  }
  root.add(bake(po));
  // water leaving the corrugations: thin falling beads
  const DN = 130;
  const drops = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.0045, 0.008, 0.17, 5),
    new THREE.MeshBasicMaterial({
      color: 0xcfe4f5,
      transparent: true,
      opacity: 0.62,
      toneMapped: false,
    }),
    DN,
  );
  drops.frustumCulled = false;
  root.add(drops);
  const dp = Array.from({ length: DN }, (_, i) => ({
    x: (Math.floor((i / DN) * 53) - 26) * ((PI * 2) / 26),
    p: r(),
    s: 0.85 + r() * 0.3,
  }));

  // the rain itself, curtains at four depths
  const rain: { t: THREE.Texture; v: number }[] = [];
  const curtain = (
    g: THREE.BufferGeometry,
    at: V3,
    rep: [number, number],
    op: number,
    v: number,
    len: number,
  ) => {
    const t = tex(
      512,
      512,
      (c) => {
        for (let i = 0; i < 150; i++) {
          const x = r() * 512,
            y = r() * 512,
            l = len * (0.6 + r() * 0.8);
          c.lineWidth = 0.8 + r() * 1.1;
          c.strokeStyle = `rgba(200,222,245,${0.14 + r() * 0.36})`;
          for (const o of [0, -512]) {
            c.beginPath();
            c.moveTo(x, y + o);
            c.lineTo(x - l * 0.07, y + l + o);
            c.stroke();
          }
        }
      },
      rep,
    );
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        opacity: op,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(...at);
    m.renderOrder = 2;
    root.add(m);
    rain.push({ t, v });
  };
  curtain(new THREE.PlaneGeometry(14, 7), [0, 2.6, EDGE - 0.35], [6, 2.4], 0.6, 2.5, 70);
  curtain(new THREE.PlaneGeometry(14, 7), [0, 2.6, EDGE - 1.6], [8, 3.2], 0.55, 2.3, 60);
  curtain(
    new THREE.CylinderGeometry(8.4, 8.4, 10, 40, 1, true, PI * 0.42, PI * 1.16),
    [0, 1.8, 0],
    [13, 3.6],
    0.5,
    2.0,
    50,
  );
  curtain(
    new THREE.CylinderGeometry(12.4, 12.4, 12, 40, 1, true, PI * 0.42, PI * 1.16),
    [0, 1.8, 0],
    [18, 4.6],
    0.42,
    1.7,
    44,
  );

  // out in the wet: tank, potted plants, one forgotten stool
  const tk = new THREE.Group();
  const cap2 = add(
    tk,
    new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1.15, 8, 32), steel),
    [0, 1.3, 0],
  );
  cap2.rotation.z = PI / 2;
  for (let i = 0; i < 7; i++) {
    const t = add(
      tk,
      new THREE.Mesh(new THREE.TorusGeometry(0.503, 0.012, 6, 36), mat(0x77818f, 0.4, 0.2)),
      [-0.54 + i * 0.18, 1.3, 0],
    );
    t.rotation.y = PI / 2;
  }
  for (const x of [-0.55, 0.55])
    for (const z of [-0.36, 0.36]) rod(tk, [x, 0, z * 1.1], [x, 1.0, z], 0.028, rust);
  for (const z of [-0.37, 0.37]) {
    rod(tk, [-0.55, 0.9, z], [0.55, 0.9, z], 0.026, rust);
    rod(tk, [-0.55, 0.15, z], [0.55, 0.85, z], 0.014, rust);
  }
  add(root, bake(tk), [-5.5, F, B + 0.95], 0.15);
  for (const [x, p, s, len] of [
    [-3.4, 0x9c4b38, 3, 0.95],
    [-0.75, 0x3f6f7a, 8, 0.8],
    [2.9, 0x9c4b38, 12, 1.0],
    [5.6, 0xc9bca6, 6, 0.9],
  ] as const)
    plant(root, [x, F, B + 0.5], {
      pot: p,
      leaf: [0x3f8a5c, 0x2f6d4c, 0x62a56c],
      n: 20,
      len,
      wid: 0.15,
      bend: 1.0,
      potR: 0.2,
      potH: 0.36,
      seed: s,
      spread: 0.45,
    });
  stool(root, [4.15, F, -4.35], 0xcf3b2b, 0.4);

  // under cover: a hotpot still boiling on the side table
  const hp = new THREE.Group();
  box(hp, [0.95, 0.04, 0.72], steel, [0, 0.62, 0], 0, 0.012);
  for (const x of [-0.4, 0.4])
    for (const z of [-0.29, 0.29]) rod(hp, [x, 0.62, z], [x * 0.95, 0, z * 0.95], 0.017, steel);
  box(hp, [0.38, 0.09, 0.3], mat(0x2f3a46, 0.5), [-0.12, 0.66, 0], 0, 0.02);
  lathe(
    hp,
    [
      [0, 0],
      [0.15, 0],
      [0.2, 0.05],
      [0.215, 0.14],
      [0.225, 0.145],
      [0.205, 0.145],
      [0.19, 0.06],
      [0, 0.03],
    ],
    mat(0xc6ccd2, 0.28, 0.2),
    [-0.12, 0.76, 0],
    32,
  );
  cyl(hp, 0.198, 0.19, 0.012, mat(0xc4472a, 0.25), [-0.12, 0.865, 0], 28);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.3,
      q = r() * 0.16;
    box(
      hp,
      [0.05, 0.02, 0.035],
      mat([0x5f9a48, 0xe9d9b0, 0xd9742f, 0x8e3b2a][i % 4]!, 0.6),
      [-0.12 + Math.cos(a) * q, 0.872, Math.sin(a) * q],
      a,
      0.006,
    );
  }
  for (const s of [-1, 1]) box(hp, [0.05, 0.025, 0.09], blk, [-0.12 + s * 0.24, 0.86, 0]);
  for (const [x, z] of [
    [0.24, 0.17],
    [0.33, -0.1],
  ] as const) {
    lathe(
      hp,
      [
        [0, 0],
        [0.045, 0],
        [0.085, 0.055],
        [0.08, 0.055],
        [0, 0.015],
      ],
      mat(0xe9e4d8, 0.4),
      [x, 0.66, z],
      22,
    );
    rod(hp, [x - 0.11, 0.725, z + 0.05], [x + 0.12, 0.72, z - 0.02], 0.004, woodL);
  }
  const hb = bake(hp);
  glass(hb, [-0.38, 0.66, 0.24], false);
  add(root, hb, [3.95, F, -2.15], -0.35);
  contact(root, 1.7, 1.4, [3.95, F + 0.012, -2.15], 0.6);
  // gas flame, wet umbrella left open to dry, bucket under the leak, crate with the cat
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    void a;
  }
  const fl = halo(root, 0.5, 0x4aa8ff, [3.84, F + 0.78, -1.98], 0.45);
  const um = new THREE.Group();
  for (let i = 0; i < 8; i++)
    add(
      um,
      new THREE.Mesh(
        new THREE.ConeGeometry(0.62, 0.32, 4, 2, true, (i / 8) * PI * 2, PI / 4),
        new THREE.MeshStandardMaterial({
          color: i % 2 ? 0xd94a35 : 0xc13a2b,
          roughness: 0.4,
          side: THREE.DoubleSide,
          emissive: i % 2 ? 0x7a1a10 : 0x5c120b,
          emissiveIntensity: 0.7,
        }),
      ),
      [0, 0, 0],
    );
  rod(um, [0, 0.24, 0], [0, -0.72, 0], 0.011, steel);
  tube(
    um,
    [
      [0, -0.7, 0],
      [0, -0.8, 0.01],
      [0.05, -0.84, 0.02],
      [0.1, -0.79, 0.02],
    ],
    0.017,
    woodL,
    12,
  );
  um.rotation.set(-1.15, 0, 0.5);
  um.position.set(-2.25, F + 0.5, EDGE + 0.45);
  root.add(bakeKeep(um));
  contact(root, 1.4, 1.1, [-2.25, F + 0.012, EDGE + 0.45], 0.5);
  const bk = new THREE.Group();
  const bm = mat(0x2c6cab, 0.4);
  bm.side = THREE.DoubleSide;
  lathe(
    bk,
    [
      [0, 0.01],
      [0.13, 0],
      [0.18, 0.3],
      [0.19, 0.31],
    ],
    bm,
    [0, 0, 0],
    28,
  );
  cyl(bk, 0.165, 0.16, 0.01, mat(0x6f97b8, 0.08), [0, 0.22, 0]);
  add(root, bk, [2.2, F, EDGE + 0.42]);
  contact(root, 0.8, 0.8, [2.2, F + 0.012, EDGE + 0.42], 0.55);
  const leak = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xdcecf8, toneMapped: false }),
  );
  leak.scale.y = 2;
  root.add(leak);
  const cr = new THREE.Group();
  const cm = mat(0xc8a23e, 0.5);
  for (const y of [0, 0.15, 0.3]) {
    for (const z of [-0.22, 0.22]) box(cr, [0.66, 0.08, 0.025], cm, [0, y, z]);
    for (const x of [-0.33, 0.33]) box(cr, [0.025, 0.08, 0.46], cm, [x, y, 0]);
  }
  for (const x of [-0.33, 0.33])
    for (const z of [-0.22, 0.22]) box(cr, [0.05, 0.4, 0.05], cm, [x, 0, z]);
  box(cr, [0.72, 0.05, 0.5], mat(0x7a3f4a, 0.95), [0, 0.39, 0], 0, 0.02);
  const crg = new THREE.Group();
  crg.add(bake(cr));
  const tail = cat(crg, [0, 0.44, 0], 0.15);
  add(root, crg, [-4.1, F, -2.35], 0.4);
  contact(root, 1.3, 1, [-4.1, F + 0.012, -2.35], 0.6);

  const stT = tex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,238,220,.55)');
    g.addColorStop(1, 'rgba(255,238,220,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const steam = Array.from({ length: 7 }, () => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: stT, transparent: true, depthWrite: false }),
    );
    s.renderOrder = 3;
    root.add(s);
    return s;
  });

  contact(root, 5.4, 3.9, [0, F + 0.016, 0], 0.7);
  const hemi = new THREE.HemisphereLight(0x8fb0dc, 0x3f4650, 0.72);
  root.add(hemi);
  const spot = new THREE.SpotLight(0xffdcae, 12.5, 9.5, PI * 0.37, 0.8, 1.45);
  spot.position.set(0, 2.7, -0.2);
  spot.target.position.set(0, 0, -0.12);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.95;
  spot.shadow.camera.far = 7.5;
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.022;
  root.add(spot, spot.target);
  point(root, 0xffe2c8, 6, 6, [0, 0.7, 3.5], 1.45);
  for (const x of [-3.4, 3.4]) point(root, 0xffb768, 6, 5, [x, 1.75, EDGE + 0.75], 1.4);
  const rl = point(root, 0xff4a38, 3.5, 6, [-4.2, 0.5, B + 0.8], 1.3);
  point(root, 0x38dca0, 3, 6, [1.9, 0.5, B + 0.8], 1.3);
  const rim = new THREE.DirectionalLight(0x86b4f0, 0.95);
  rim.position.set(0.8, 2.2, -5);
  root.add(rim);

  const d = new THREE.Object3D(),
    col = new THREE.Color();
  let lift = 0;
  const tick = (t: number, dt: number) => {
    for (const c of rain) c.t.offset.y = (c.t.offset.y + dt * c.v) % 1;
    rp.forEach((q, i) => {
      const c = t * 1.7 + q.p,
        k = c % 1,
        s = Math.floor(c);
      d.position.set(((((q.x + s * 2.37 + 6) % 12) + 12) % 12) - 6, F + 0.018, q.z);
      d.scale.setScalar(0.015 + k * 0.13);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      rings.setMatrixAt(i, d.matrix);
      rings.setColorAt(i, col.setRGB(0.42, 0.5, 0.58).multiplyScalar((1 - k) ** 1.6));
    });
    rings.instanceMatrix.needsUpdate = true;
    rings.instanceColor!.needsUpdate = true;
    dp.forEach((q, i) => {
      const k = (t * 1.25 * q.s + q.p) % 1;
      const top = 2.3 + lift;
      d.position.set(q.x, top - k * k * (top - F), EDGE - 0.02);
      d.scale.set(1, 0.35 + k * 1.1, 1);
      d.updateMatrix();
      drops.setMatrixAt(i, d.matrix);
    });
    drops.instanceMatrix.needsUpdate = true;
    const lk = (t * 0.7) % 1;
    leak.position.set(
      2.2,
      2.25 + lift - Math.min(1, lk * 1.5) ** 2 * (2.25 + lift - F - 0.22),
      EDGE + 0.42,
    );
    leak.visible = lk < 0.667;
    steam.forEach((s, i) => {
      const k = (t * 0.3 + i / 7) % 1;
      s.position.set(3.84 + Math.sin(k * 5 + i * 2) * 0.09, F + 0.95 + k * 1.15, -2.19);
      s.scale.setScalar(0.26 + k * 0.7);
      s.material.opacity = 0.42 * Math.sin(k * PI);
    });
    bulbs.forEach((b, i) => {
      b.material.opacity = 0.56 + Math.sin(t * 1.5 + i * 1.9) * 0.06;
    });
    fl.material.opacity = 0.42 + Math.sin(t * 13) * 0.06;
    const f = t % 9 > 8.75 ? 0.35 : 1;
    sg[0]!.face.color.setScalar(f);
    sg[0]!.halo.material.opacity = 0.62 * f;
    rl.intensity = 3.5 * f;
    tail.rotation.x = Math.sin(t * 1.4) * 0.25;
    // distant lightning: one slow swell behind the clouds, never a strobe
    const lz = t % 23;
    const bolt = lz > 21 ? Math.sin(((lz - 21) / 2) * PI) ** 2 : 0;
    skM.color.setScalar(1 + bolt * 0.7);
    hemi.intensity = 0.72 + bolt * 0.35;
  };
  tick(0.4, 0);
  return {
    root,
    view: { t: [0, 0.6, -0.3] },
    bg: 0x0d1622,
    fog: [0x1a2838, 16, 60],
    exposure: 1.1,
    felt: ['#8c3f45', '#6b2d35', '#43191f'],
    rail: 0x3a2a22,
    tick,
    cam(c) {
      lift = Math.max(0, c.position.y - 2.42) * 1.12;
      aw.position.y = lift;
    },
  };
}
/** the umbrella keeps its own tilt */
function bakeKeep(g: THREE.Group): THREE.Group {
  const o = new THREE.Group();
  o.position.copy(g.position);
  o.rotation.copy(g.rotation);
  g.position.set(0, 0, 0);
  g.rotation.set(0, 0, 0);
  o.add(bake(g));
  return o;
}
void ball;
void glowMat;
