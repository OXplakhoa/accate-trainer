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
  leaf,
  leafMat,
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
const PI = Math.PI;

/** a building face: dark wall, grid of windows, some of them lit */
export function facade(
  seed: number,
  cols: number,
  rows: number,
  wall: string,
  litRate: number,
  glassy = false,
): THREE.CanvasTexture {
  return tex(256, 512, (c) => {
    const r = prng(seed);
    c.fillStyle = wall;
    c.fillRect(0, 0, 256, 512);
    const w = 256 / cols,
      h = 512 / rows;
    for (let y = 0; y < rows; y++) {
      const rowLit = r() > 0.88;
      for (let x = 0; x < cols; x++) {
        const lit = rowLit || r() < litRate;
        const k = r();
        c.fillStyle = lit
          ? k < 0.62
            ? '#ffc674'
            : k < 0.85
              ? '#ffe2b0'
              : '#a9dcf0'
          : glassy
            ? 'rgba(120,150,190,.2)'
            : 'rgba(8,12,26,.55)';
        c.globalAlpha = lit ? 0.6 + r() * 0.4 : 1;
        c.fillRect(x * w + w * 0.18, y * h + h * 0.22, w * 0.64, h * 0.54);
        c.globalAlpha = 1;
      }
      if (!glassy && y % 2) {
        c.fillStyle = 'rgba(255,255,255,.05)';
        c.fillRect(0, y * h, 256, 2);
      }
    }
  });
}
function sky(): THREE.CanvasTexture {
  return tex(2048, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 1024);
    for (const [k, col] of [
      [0, '#0b1030'],
      [0.28, '#1c2352'],
      [0.48, '#47376f'],
      [0.62, '#8f4a70'],
      [0.74, '#d9705a'],
      [0.83, '#f5a662'],
      [1, '#f7c27d'],
    ] as const)
      g.addColorStop(k, col);
    c.fillStyle = g;
    c.fillRect(0, 0, 2048, 1024);
    const r = prng(41);
    for (let i = 0; i < 150; i++) {
      c.fillStyle = `rgba(240,240,255,${0.2 + r() * 0.6})`;
      c.beginPath();
      c.arc(r() * 2048, r() * 400, 0.7 + r() * 1.6, 0, 7);
      c.fill();
    }
    c.filter = 'blur(10px)';
    for (let i = 0; i < 34; i++) {
      const y = 420 + r() * 330,
        x = r() * 2048,
        w = 140 + r() * 380;
      c.fillStyle =
        y > 620 ? `rgba(255,190,140,${0.14 + r() * 0.2})` : `rgba(200,120,150,${0.1 + r() * 0.16})`;
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        c.ellipse(x + (k - 2) * w * 0.2, y + r() * 14, w * 0.24, 7 + r() * 13, 0, 0, 7);
        c.fill();
      }
    }
    c.filter = 'none';
  });
}
/** catenary string of bulbs; returns bulb sprites so they can breathe */
export function lights(
  p: THREE.Object3D,
  a: V3,
  b: V3,
  sag: number,
  n: number,
  bulbs: THREE.Sprite[],
) {
  const at = (t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ];
  const pts: V3[] = [];
  for (let i = 0; i <= 24; i++) pts.push(at(i / 24));
  tube(p, pts, 0.007, mat(0x14161f, 0.7), 60);
  for (let i = 0; i < n; i++) {
    const q = at((i + 0.5) / n);
    cyl(p, 0.017, 0.02, 0.05, mat(0x14161f, 0.6), [q[0], q[1] - 0.05, q[2]], 10);
    ball(p, 0.04, glowMat(0xffe0a3, 1.15), [q[0], q[1] - 0.085, q[2]], [1, 1.2, 1]);
    bulbs.push(halo(p, 0.52, 0xffb458, [q[0], q[1] - 0.085, q[2]], 0.62));
  }
}
function cloth(
  p: THREE.Object3D,
  kind: 'shirt' | 'towel' | 'shorts',
  color: number,
  at: V3,
  stripe?: string,
): THREE.Group {
  const s = new THREE.Shape();
  if (kind === 'shirt') {
    s.moveTo(-0.12, 0);
    s.lineTo(-0.36, -0.13);
    s.lineTo(-0.29, -0.31);
    s.lineTo(-0.2, -0.26);
    s.lineTo(-0.21, -0.68);
    s.lineTo(0.21, -0.68);
    s.lineTo(0.2, -0.26);
    s.lineTo(0.29, -0.31);
    s.lineTo(0.36, -0.13);
    s.lineTo(0.12, 0);
    s.quadraticCurveTo(0, -0.09, -0.12, 0);
  } else if (kind === 'shorts') {
    s.moveTo(-0.19, 0);
    s.lineTo(-0.24, -0.42);
    s.lineTo(-0.03, -0.42);
    s.lineTo(0, -0.18);
    s.lineTo(0.03, -0.42);
    s.lineTo(0.24, -0.42);
    s.lineTo(0.19, 0);
  } else {
    s.moveTo(-0.24, 0);
    s.lineTo(-0.24, -0.78);
    s.lineTo(0.24, -0.78);
    s.lineTo(0.24, 0);
  }
  s.closePath();
  const g = new THREE.ShapeGeometry(s, 6);
  const uv = g.attributes.uv!,
    ps = g.attributes.position!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) + 0.5, ps.getY(i) + 1);
  const m = new THREE.MeshStandardMaterial({
    color: stripe ? 0xffffff : color,
    roughness: 0.95,
    side: THREE.DoubleSide,
    map: stripe
      ? tex(128, 128, (c) => {
          c.fillStyle = '#' + color.toString(16).padStart(6, '0');
          c.fillRect(0, 0, 128, 128);
          c.fillStyle = stripe;
          for (let i = 0; i < 128; i += 22) c.fillRect(0, i, 128, 9);
        })
      : null,
  });
  const gr = new THREE.Group();
  gr.add(new THREE.Mesh(g, m));
  for (const x of kind === 'towel' ? [-0.18, 0.18] : [-0.13, 0.13])
    box(gr, [0.018, 0.075, 0.03], mat(0xe5b04e, 0.6), [x, -0.045, 0], 0, 0.004);
  gr.position.set(...at);
  p.add(gr);
  return gr;
}
function bougainvillea(p: THREE.Object3D, at: V3, seed: number) {
  const r = prng(seed);
  const g = new THREE.Group();
  lathe(
    g,
    [
      [0, 0],
      [0.17, 0],
      [0.25, 0.36],
      [0.28, 0.37],
      [0.28, 0.44],
      [0.23, 0.44],
      [0, 0.4],
    ],
    mat(0xa9573a, 0.8),
    [0, 0, 0],
  );
  const w = mat(0x5a4030, 0.9);
  const N = 420;
  const geo = leaf(0.085, 0.075, 0.9, leafMat(0xffffff)).geometry;
  const pet = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide }),
    N,
  );
  const d = new THREE.Object3D(),
    c = new THREE.Color();
  let k = 0;
  const pink = [0xd9306f, 0xe8487f, 0xc22766, 0xf0719a],
    grn = [0x3d7a48, 0x55934f];
  for (let i = 0; i < 9; i++) {
    const a = r() * PI * 2,
      R = 0.3 + r() * 0.42,
      h = 0.75 + r() * 0.55;
    const e: V3 = [Math.cos(a) * R, 0.42 + h, Math.sin(a) * R * 0.6];
    const mid: V3 = [e[0] * 0.35, 0.42 + h * 0.72, e[2] * 0.35];
    const tip: V3 = [e[0] * 1.35, 0.42 + h * 0.72, e[2] * 1.3];
    tube(g, [[0, 0.38, 0], mid, e, tip], 0.012, w, 14);
    for (let j = 0; j < 46 && k < N; j++, k++) {
      const t = r();
      const b0 = t < 0.5 ? mid : e,
        b1 = t < 0.5 ? e : tip;
      const u = (t * 2) % 1;
      d.position.set(
        b0[0] + (b1[0] - b0[0]) * u + (r() - 0.5) * 0.24,
        b0[1] + (b1[1] - b0[1]) * u + (r() - 0.5) * 0.24,
        b0[2] + (b1[2] - b0[2]) * u + (r() - 0.5) * 0.24,
      );
      d.rotation.set(r() * 6, r() * 6, r() * 6);
      d.scale.setScalar(0.75 + r() * 0.8);
      d.updateMatrix();
      pet.setMatrixAt(k, d.matrix);
      pet.setColorAt(
        k,
        c.setHex(r() > 0.24 ? pink[Math.floor(r() * 4)]! : grn[Math.floor(r() * 2)]!),
      );
    }
  }
  pet.count = k;
  g.add(pet);
  g.position.set(...at);
  p.add(g);
  contact(p, 1, 1, [at[0], at[1] + 0.012, at[2]], 0.6);
  return g;
}
export function cat(p: THREE.Object3D, at: V3, ry: number) {
  const g = new THREE.Group();
  const o = mat(0xe08a3c, 0.9),
    w = mat(0xf3e6d2, 0.9),
    k = mat(0x2a1c16, 0.7);
  ball(g, 0.15, o, [0, 0.13, 0], [1.5, 0.86, 0.95]);
  ball(g, 0.1, o, [0.22, 0.2, 0.02], [1, 0.92, 1]);
  ball(g, 0.055, w, [0.29, 0.175, 0.03], [0.9, 0.7, 1]);
  for (const z of [-0.05, 0.07]) {
    const e = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 4), o), [0.21, 0.31, z]);
    e.rotation.y = 0.8;
    tube(
      g,
      [
        [0.305, 0.215, z * 0.8 - 0.012],
        [0.313, 0.208, z * 0.8],
        [0.305, 0.215, z * 0.8 + 0.012],
      ],
      0.004,
      k,
      6,
    );
  }
  for (let i = 0; i < 3; i++) {
    const s = add(
      g,
      new THREE.Mesh(
        new THREE.TorusGeometry(0.128 - i * 0.008, 0.011, 6, 20, PI),
        mat(0xb8622a, 0.9),
      ),
      [-0.12 + i * 0.09, 0.13, 0],
    );
    s.rotation.y = PI / 2;
  }
  const tail = new THREE.Group();
  tail.position.set(-0.2, 0.1, 0.05);
  tube(
    tail,
    [
      [0, 0, 0],
      [-0.05, -0.07, 0.07],
      [-0.03, -0.2, 0.09],
      [0.03, -0.29, 0.08],
    ],
    0.025,
    o,
    16,
  );
  g.add(tail);
  g.position.set(...at);
  g.rotation.y = ry;
  p.add(g);
  return tail;
}

export function rooftop(): Room {
  const root = new THREE.Group();
  const B = -4.35;
  const r = prng(23);
  const conc = mat(0x8d8790, 0.92),
    concD = mat(0x625d6c, 0.94),
    steel = mat(0xb4bccb, 0.34, 0.22),
    rust = mat(0x5a4a4c, 0.7, 0.3),
    blk = mat(0x1b1c26, 0.6),
    woodL = mat(0xa2704a, 0.7);
  // sky + city
  const skT = sky();
  skT.wrapS = THREE.MirroredRepeatWrapping;
  skT.repeat.x = 4;
  const sk = add(
    root,
    new THREE.Mesh(
      new THREE.CylinderGeometry(38, 38, 13, 72, 1, true),
      new THREE.MeshBasicMaterial({
        map: skT,
        toneMapped: false,
        fog: false,
        side: THREE.BackSide,
      }),
    ),
    [0, -0.1, 0],
  );
  sk.receiveShadow = false;
  const F1 = [0, 1, 2, 3].map(
    (i) =>
      new THREE.MeshBasicMaterial({
        map: facade(
          50 + i,
          6 + i,
          20 + i * 2,
          ['#232748', '#2a2a4d', '#1f2542', '#30294c'][i]!,
          0.36,
        ),
        toneMapped: false,
        fog: false,
      }),
  );
  const F2 = [0, 1, 2].map(
    (i) =>
      new THREE.MeshBasicMaterial({
        map: facade(70 + i, 8, 24, ['#4a3a66', '#54406a', '#433a64'][i]!, 0.24),
        toneMapped: false,
        fog: false,
      }),
  );
  const top = new THREE.MeshBasicMaterial({ color: 0x1b1d38, fog: false, toneMapped: false }),
    topFar = new THREE.MeshBasicMaterial({ color: 0x3b325a, fog: false, toneMapped: false });
  const tower = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    m: THREE.Material,
    t: THREE.Material,
  ) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h + 14, d), [m, m, t, t, m, m]);
    b.position.set(x, h - (h + 14) / 2, z);
    root.add(b);
    return b;
  };
  for (let x = -26; x < 26; x += 1.7 + r() * 1.3)
    tower(
      x,
      -29 - r() * 3,
      1.5 + r() * 1.1,
      1.6,
      -3.3 + r() * 1.9,
      F2[Math.floor(r() * 3)]!,
      topFar,
    );
  for (let x = -17; x < 17; x += 1.6 + r() * 1.5) {
    const z = -15 - r() * 5;
    const h = -2.3 + r() * 1.35;
    const w = 1.4 + r() * 1.2;
    tower(x, z, w, 1.8, h, F1[Math.floor(r() * 4)]!, top);
    if (r() > 0.45) {
      const c = cyl(root, 0.17, 0.17, 0.36, topFar, [x + 0.2, h + 0.12, z], 14);
      void c;
    }
    if (r() > 0.6) {
      rod(root, [x - 0.4, h, z], [x - 0.4, h + 0.7, z], 0.015, top);
      rod(root, [x - 0.65, h + 0.55, z], [x - 0.15, h + 0.55, z], 0.012, top);
    }
  }
  for (const s of [-1, 1])
    for (let a = 0.72; a < 2.1; a += 0.055 + r() * 0.04) {
      const R = 27 + r() * 5;
      const b = tower(
        s * Math.sin(a) * R,
        -Math.cos(a) * R,
        1.6 + r() * 1.2,
        1.6,
        -3.3 + r() * 1.9,
        F2[Math.floor(r() * 3)]!,
        topFar,
      );
      b.rotation.y = -s * a;
      if (r() > 0.45) {
        const q = tower(
          s * Math.sin(a) * 17,
          -Math.cos(a) * 17,
          1.5 + r(),
          1.6,
          -2.4 + r() * 1.3,
          F1[Math.floor(r() * 4)]!,
          top,
        );
        q.rotation.y = -s * a;
      }
    }
  // two skyline shapes everybody in the city knows: stepped tower + tapered one with a helipad
  const glass = new THREE.MeshBasicMaterial({
    map: facade(90, 5, 26, '#3a3f74', 0.42, true),
    toneMapped: false,
    fog: false,
  });
  const LX = 4.6,
    LZ = -25;
  for (const [dx, h, w] of [
    [0, 0.95, 0.5],
    [-0.42, 0.35, 0.42],
    [0.42, 0.1, 0.42],
    [-0.78, -0.6, 0.38],
    [0.78, -0.85, 0.38],
    [0, -0.2, 1.0],
  ] as const)
    tower(LX + dx, LZ + (w > 1 ? -0.1 : 0.2), w, 0.8, h, glass, topFar);
  rod(root, [LX, 0.95, LZ], [LX, 1.6, LZ], 0.03, topFar);
  const beacon = halo(root, 0.9, 0xff4436, [LX, 1.6, LZ + 0.3], 0.9);
  const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.95, 14, 28, 1), [
    glass,
    topFar,
    topFar,
  ]);
  bt.position.set(-5.6, 0.9 - 7, -24);
  bt.scale.z = 0.7;
  root.add(bt);
  const heli = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.16, 28), topFar);
  heli.position.set(-5.1, -0.35, -23.6);
  root.add(heli);
  const heliG = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.025, 6, 40), glowMat(0xffd08a));
  heliG.rotation.x = PI / 2;
  heliG.position.set(-5.1, -0.26, -23.6);
  root.add(heliG);
  halo(root, 12, 0xff8a55, [0, -2.2, -23], 0.3).scale.set(50, 5, 1);

  // roof: hexagonal terracotta, a little uneven
  const hex = tex(
    1024,
    887,
    (c) => {
      c.fillStyle = '#3d2a2c';
      c.fillRect(0, 0, 1024, 887);
      const R = 85.33,
        hh = R * 0.866;
      for (let q = -1; q < 9; q++)
        for (let k = -1; k < 7; k++) {
          const cx = q * R * 1.5,
            cy = k * hh * 2 + (((q % 2) + 2) % 2 ? hh : 0);
          const rr = prng(((q + 8) % 8) * 31 + ((k + 6) % 6) * 7 + 3)();
          c.fillStyle = `hsl(${14 + rr * 8} ${24 + rr * 8}% ${29 + rr * 8}%)`;
          c.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * PI) / 3;
            c.lineTo(cx + Math.cos(a) * R * 0.955, cy + Math.sin(a) * R * 0.955);
          }
          c.fill();
        }
      for (let i = 0; i < 6000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.1)' : 'rgba(255,220,190,.05)';
        c.fillRect(r() * 1024, r() * 887, 3, 2);
      }
    },
    [3.9, 4],
  );
  plane(root, 12.4, 13, texMat(hex, 0.8), [0, F, 2.05], [-PI / 2, 0, 0]);
  // parapet in breeze blocks, light passes through the holes
  const blockG = (() => {
    const s = new THREE.Shape();
    const h = 0.21;
    s.moveTo(-h, -h);
    s.lineTo(h, -h);
    s.lineTo(h, h);
    s.lineTo(-h, h);
    s.closePath();
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      const p = new THREE.Path();
      p.absellipse(Math.cos(a) * 0.112, Math.sin(a) * 0.112, 0.082, 0.052, 0, PI * 2, true, a);
      s.holes.push(p);
    }
    const c = new THREE.Path();
    c.absarc(0, 0, 0.034, 0, PI * 2, true);
    s.holes.push(c);
    return new THREE.ExtrudeGeometry(s, {
      depth: 0.1,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
      curveSegments: 10,
    });
  })();
  const bm = mat(0xb9aeb0, 0.9);
  const wallRun = (n: number, place: (i: number, y: number, d: THREE.Object3D) => void) => {
    const im = new THREE.InstancedMesh(blockG, bm, n * 2);
    const d = new THREE.Object3D();
    let k = 0;
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < n; i++) {
        place(i, F + 0.14 + 0.215 + row * 0.43, d);
        d.updateMatrix();
        im.setMatrixAt(k++, d.matrix);
      }
    im.receiveShadow = true;
    root.add(im);
  };
  wallRun(26, (i, y, d) => {
    d.position.set(-5.375 + i * 0.43, y, B - 0.05);
    d.rotation.y = 0;
  });
  for (const s of [-1, 1])
    wallRun(24, (i, y, d) => {
      d.position.set(s * 5.62, y, B + 0.25 + i * 0.43);
      d.rotation.y = PI / 2;
    });
  box(root, [11.6, 0.14, 0.22], concD, [0, F, B]);
  box(root, [11.6, 0.09, 0.3], conc, [0, F + 1.0, B], 0, 0.02);
  for (const s of [-1, 1]) {
    box(root, [0.22, 0.14, 11], concD, [s * 5.66, F, 1.1]);
    box(root, [0.3, 0.09, 11], conc, [s * 5.66, F + 1.0, 1.1], 0, 0.02);
  }
  for (const x of [-5.66, -1.9, 1.9, 5.66]) {
    box(root, [0.3, 1.14, 0.3], conc, [x, F, B], 0, 0.02);
    box(root, [0.36, 0.07, 0.36], concD, [x, F + 1.12, B], 0, 0.015);
  }
  contact(root, 12, 1.2, [0, F + 0.01, B + 0.4], 0.55);

  // stainless water tank on its frame: every roof here has one
  const tk = new THREE.Group();
  const body = add(
    tk,
    new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 1.25, 10, 40), steel),
    [0, 1.42, 0],
  );
  body.rotation.z = PI / 2;
  for (let i = 0; i < 8; i++) {
    const t = add(
      tk,
      new THREE.Mesh(new THREE.TorusGeometry(0.523, 0.012, 6, 44), mat(0x8d96a6, 0.4, 0.2)),
      [-0.6 + i * 0.171, 1.42, 0],
    );
    t.rotation.y = PI / 2;
  }
  cyl(tk, 0.17, 0.17, 0.07, steel, [0, 1.92, 0]);
  for (const x of [-0.6, 0.6]) {
    for (const z of [-0.36, 0.36]) rod(tk, [x, 0, z * 1.15], [x, 1.08, z], 0.028, rust);
    rod(tk, [x, 0.95, -0.4], [x, 0.95, 0.4], 0.028, rust);
    rod(tk, [x, 0.25, -0.4], [x, 0.9, 0.4], 0.016, rust);
  }
  rod(tk, [-0.6, 0.95, 0.38], [0.6, 0.95, 0.38], 0.028, rust);
  rod(tk, [-0.6, 0.2, 0.4], [0.6, 0.9, 0.38], 0.016, rust);
  tube(
    tk,
    [
      [0.98, 1.05, 0.1],
      [1.12, 0.95, 0.12],
      [1.13, 0.4, 0.12],
      [1.13, 0, 0.12],
    ],
    0.026,
    mat(0x4d7fb5, 0.5),
    20,
  );
  add(root, tk, [-3.75, F, B + 0.95], 0.12);
  contact(root, 2.7, 1.8, [-3.75, F + 0.012, B + 0.95], 0.65);

  // poles, string lights, laundry
  const pole = (x: number, z: number, h: number) => {
    cyl(root, 0.026, 0.03, h, rust, [x, F, z]);
    ball(root, 0.04, rust, [x, F + h, z]);
    cyl(root, 0.17, 0.2, 0.16, conc, [x, F, z]);
  };
  pole(-5.2, B + 0.35, 3.15);
  pole(5.2, B + 0.35, 3.15);
  pole(-5.2, 1.6, 3.5);
  pole(5.2, 1.6, 3.5);
  const bulbs: THREE.Sprite[] = [];
  lights(root, [-5.2, 2.32, B + 0.35], [5.2, 2.32, B + 0.35], 0.62, 17, bulbs);
  lights(root, [-5.2, 2.3, B + 0.35], [5.2, 2.65, 1.6], 0.5, 13, bulbs);
  lights(root, [5.2, 2.3, B + 0.35], [-5.2, 2.65, 1.6], 0.5, 13, bulbs);
  rod(root, [2.0, 1.32, B + 0.75], [5.2, 1.4, B + 0.75], 0.006, blk);
  cyl(root, 0.022, 0.026, 2.16, rust, [2.0, F, B + 0.75]);
  cyl(root, 0.022, 0.026, 2.24, rust, [5.2, F, B + 0.75]);
  const cl = [
    cloth(root, 'shirt', 0xf0e9dc, [2.52, 1.33, B + 0.75]),
    cloth(root, 'towel', 0xd95f4a, [3.2, 1.35, B + 0.75], '#f3dcc2'),
    cloth(root, 'shorts', 0x35608f, [3.78, 1.36, B + 0.75]),
    cloth(root, 'shirt', 0xe9b44c, [4.5, 1.38, B + 0.75]),
  ];
  // paper lantern over the table
  const ln = new THREE.Group();
  const lp: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const a = -PI / 2 + (i / 20) * PI;
    lp.push([Math.max(0.09, Math.cos(a) * 0.36), Math.sin(a) * 0.3]);
  }
  const lt = tex(512, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#e2582f');
    g.addColorStop(0.55, '#ffb45c');
    g.addColorStop(1, '#ef6a35');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = 'rgba(120,30,14,.55)';
    for (let i = 0; i < 16; i++) c.fillRect(i * 32, 0, 3, 256);
  });
  lathe(ln, lp, new THREE.MeshBasicMaterial({ map: lt, toneMapped: false }), [0, 0, 0], 40);
  for (const y of [0.28, -0.33]) cyl(ln, 0.1, 0.1, 0.05, blk, [0, y, 0]);
  rod(ln, [0, 0.33, 0], [0, 1.6, 0], 0.007, blk);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    rod(
      ln,
      [Math.cos(a) * 0.03, -0.33, Math.sin(a) * 0.03],
      [Math.cos(a) * 0.045, -0.62, Math.sin(a) * 0.045],
      0.007,
      mat(0xd8452f, 0.8),
    );
  }
  const LG = new THREE.Group();
  LG.position.set(0, 3.95, -0.35);
  ln.position.y = -0.55;
  LG.add(ln);
  LG.add(halo(LG, 1.9, 0xff9a4a, [0, -0.55, 0], 0.4));
  root.add(LG);

  // plants along the parapet + the resident cat
  bougainvillea(root, [-2.25, F, B + 0.5], 5);
  bougainvillea(root, [5.05, F, B + 1.35], 9);
  plant(root, [1.45, F, B + 0.5], {
    pot: 0x4b7f8c,
    leaf: [0x4f8f63, 0x7fb06d, 0x3b7452],
    n: 17,
    len: 0.98,
    wid: 0.12,
    bend: 0.32,
    potR: 0.2,
    potH: 0.36,
    seed: 4,
    spread: 0.24,
  });
  plant(root, [-0.95, F, B + 0.45], {
    pot: 0xd9cbb4,
    leaf: [0x3f8455, 0x5ba066],
    n: 24,
    len: 0.72,
    wid: 0.16,
    bend: 1.5,
    potR: 0.19,
    potH: 0.34,
    seed: 14,
    spread: 0.65,
  });
  for (const [x, c, s] of [
    [-0.35, 0xb4573a, 2],
    [0.05, 0x6d8f8a, 7],
    [0.42, 0xb4573a, 11],
  ] as const)
    plant(root, [x + 0.35, F + 1.09, B], {
      pot: c,
      leaf: [0x6aa35c, 0x3f7d50, 0x8fbf6a],
      n: 18,
      len: 0.24,
      wid: 0.08,
      bend: 1.1,
      potR: 0.085,
      potH: 0.13,
      seed: s,
      spread: 0.75,
    });
  const tail = cat(root, [-1.12, F + 1.09, B + 0.03], -0.25);
  // cooler of ice with cans, plastic crate as a side table
  const co = new THREE.Group();
  box(co, [0.72, 0.4, 0.46], mat(0x2f6fa8, 0.45), [0, 0, 0], 0, 0.04);
  box(co, [0.75, 0.05, 0.49], mat(0xe9e6de, 0.5), [0, 0.38, 0], 0, 0.02);
  const ice = mat(0xd9ecf5, 0.18);
  for (let i = 0; i < 46; i++) {
    const b = box(
      co,
      [0.07, 0.07, 0.07],
      ice,
      [(r() - 0.5) * 0.6, 0.38 + r() * 0.05, (r() - 0.5) * 0.36],
      r() * 3,
      0.012,
    );
    b.rotation.x = r();
  }
  for (let i = 0; i < 6; i++) {
    const c = cyl(
      co,
      0.036,
      0.036,
      0.15,
      mat([0xd2412f, 0x2e8b7d, 0xe0a13e][i % 3]!, 0.25, 0.5),
      [-0.24 + i * 0.095, 0.4, (i % 2) * 0.16 - 0.07],
      16,
    );
    c.rotation.z = (r() - 0.5) * 0.7;
  }
  add(root, co, [3.62, F, -2.55], -0.45);
  contact(root, 1.3, 1, [3.62, F + 0.012, -2.55], 0.65);
  const cr = new THREE.Group();
  const cm = mat(0xd2553a, 0.5);
  for (const y of [0, 0.14, 0.28]) {
    for (const z of [-0.2, 0.2]) box(cr, [0.56, 0.07, 0.025], cm, [0, y, z]);
    for (const x of [-0.28, 0.28]) box(cr, [0.025, 0.07, 0.42], cm, [x, y, 0]);
  }
  for (const x of [-0.28, 0.28])
    for (const z of [-0.2, 0.2]) box(cr, [0.05, 0.36, 0.05], cm, [x, 0, z]);
  box(cr, [0.62, 0.03, 0.46], woodL, [0, 0.36, 0]);
  const rad = new THREE.Group();
  box(rad, [0.36, 0.2, 0.11], mat(0xe9dfcc, 0.5), [0, 0, 0], 0, 0.03);
  box(rad, [0.17, 0.13, 0.01], blk, [-0.06, 0.035, 0.056]);
  cyl(rad, 0.03, 0.03, 0.02, mat(0xd8503c), [0.11, 0.09, 0.05]).rotation.x = PI / 2;
  rod(rad, [0.14, 0.2, 0], [-0.02, 0.52, 0], 0.005, steel);
  add(cr, rad, [0.02, 0.39, 0], 0.2);
  add(root, cr, [4.55, F, -2.35], -0.3);
  contact(root, 1.05, 0.9, [4.55, F + 0.012, -2.35], 0.6);
  // antenna mast
  rod(root, [-5.35, F, B + 1.9], [-5.35, 2.9, B + 1.9], 0.02, rust);
  for (let i = 0; i < 5; i++)
    rod(root, [-5.6 + i * 0.12, 2.7, B + 1.6], [-5.6 + i * 0.12, 2.7, B + 2.2], 0.008, steel);
  rod(root, [-5.65, 2.7, B + 1.9], [-5.05, 2.7, B + 1.9], 0.01, steel);
  // mat under the table
  const mt = tex(1024, 720, (c) => {
    c.translate(512, 360);
    const el = (a: number, b: number, col: string) => {
      c.fillStyle = col;
      c.beginPath();
      c.ellipse(0, 0, a, b, 0, 0, 7);
      c.fill();
    };
    el(512, 360, '#2b3350');
    el(490, 340, '#c8a884');
    for (let i = 1; i < 22; i++) {
      c.strokeStyle = i % 5 === 0 ? '#7e4a3c' : 'rgba(110,80,60,.5)';
      c.lineWidth = i % 5 === 0 ? 9 : 2;
      c.beginPath();
      c.ellipse(0, 0, 490 - i * 15, 340 - i * 13.5, 0, 0, 7);
      c.stroke();
    }
  });
  plane(
    root,
    6.5,
    4.6,
    new THREE.MeshStandardMaterial({ map: mt, roughness: 1, transparent: true, alphaTest: 0.5 }),
    [0, F + 0.012, 0],
    [-PI / 2, 0, 0],
  );
  contact(root, 5.4, 3.9, [0, F + 0.02, 0], 0.65);

  root.add(new THREE.HemisphereLight(0x9fa4e0, 0x7a4a44, 0.75));
  const spot = new THREE.SpotLight(0xffd9a4, 12, 9.5, PI * 0.37, 0.8, 1.45);
  spot.position.set(0, 2.7, -0.2);
  spot.target.position.set(0, 0, -0.12);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.95;
  spot.shadow.camera.far = 7.5;
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.022;
  root.add(spot, spot.target);
  point(root, 0xffdcc0, 6, 6, [0, 0.7, 3.5], 1.45);
  for (const x of [-2.9, 2.9]) point(root, 0xffae5c, 4.6, 4.4, [x, 1.6, B + 0.8], 1.5);
  const dusk = new THREE.DirectionalLight(0xff8a66, 1.15);
  dusk.position.set(-1.6, 1.5, -5);
  root.add(dusk);
  const moon = new THREE.DirectionalLight(0x8ea2ff, 0.3);
  moon.position.set(3, 4, 3);
  root.add(moon);
  return {
    root,
    view: { t: [0, 0.42, -0.3] },
    bg: 0x0d1234,
    fog: [0x4a3560, 16, 60],
    exposure: 1.08,
    felt: ['#3a5d9a', '#2b4676', '#1a2c52'],
    rail: 0x3a2a22,
    tick(t) {
      bulbs.forEach((b, i) => {
        b.material.opacity = 0.6 + Math.sin(t * 1.6 + i * 1.9) * 0.07;
      });
      cl.forEach((c, i) => {
        c.rotation.x = Math.sin(t * 1.25 + i * 0.8) * 0.13 + 0.05;
        c.rotation.y = Math.sin(t * 0.9 + i) * 0.1;
      });
      tail.rotation.x = Math.sin(t * 1.5) * 0.28;
      LG.rotation.z = Math.sin(t * 0.8) * 0.025;
      beacon.material.opacity = Math.sin(t * 2.6) > 0.2 ? 0.95 : 0.12;
    },
  };
}
