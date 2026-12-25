import {
  THREE,
  F,
  prng,
  mat,
  glowMat,
  add,
  box,
  lathe,
  rod,
  tube,
  tex,
  texMat,
  plane,
  halo,
  contact,
  point,
  type Room,
  type V3,
} from './kit';
const PI = Math.PI;
/** Basement bar: one hard lamp over the table, a backlit bottle wall, everything else falls to black. */
export function cellar(): Room {
  const root = new THREE.Group(),
    r = prng(8);
  const brick = tex(
    1024,
    512,
    (c) => {
      c.fillStyle = '#1a1412';
      c.fillRect(0, 0, 1024, 512);
      for (let y = 0; y < 16; y++)
        for (let x = -1; x < 13; x++) {
          const l = 19 + r() * 12;
          c.fillStyle = `hsl(${8 + r() * 14} ${26 + r() * 16}% ${l}%)`;
          c.fillRect(x * 80 + (y % 2) * 40 + 3, y * 32 + 3, 74, 26);
          c.fillStyle = 'rgba(255,220,190,.07)';
          c.fillRect(x * 80 + (y % 2) * 40 + 3, y * 32 + 3, 74, 3);
        }
      for (let i = 0; i < 7000; i++) {
        c.fillStyle = r() > 0.6 ? 'rgba(0,0,0,.2)' : 'rgba(255,220,200,.05)';
        c.fillRect(r() * 1024, r() * 512, 2, 2);
      }
    },
    [2, 1.3],
  );
  const bm = new THREE.MeshStandardMaterial({
    map: brick,
    bumpMap: brick,
    bumpScale: 2.2,
    roughness: 0.92,
  });
  const BZ = -4.1;
  plane(root, 13, 4.4, bm, [0, F + 2.2, BZ]);
  plane(root, 10, 4.4, bm, [-5.6, F + 2.2, 0], [0, PI / 2, 0]);
  plane(root, 10, 4.4, bm, [5.6, F + 2.2, 0], [0, -PI / 2, 0]);
  const wood = (base: string, rep: [number, number]) =>
    tex(
      1024,
      512,
      (c) => {
        c.fillStyle = base;
        c.fillRect(0, 0, 1024, 512);
        for (let y = 0; y < 8; y++) {
          c.fillStyle = `rgba(${r() > 0.5 ? '255,190,140' : '0,0,0'},${r() * 0.09})`;
          c.fillRect(0, y * 64, 1024, 64);
          for (let i = 0; i < 26; i++) {
            c.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.13})`;
            c.lineWidth = 1 + r() * 1.5;
            const v = y * 64 + r() * 64;
            c.beginPath();
            c.moveTo(0, v);
            c.bezierCurveTo(340, v + r() * 8 - 4, 680, v + r() * 8 - 4, 1024, v);
            c.stroke();
          }
          c.fillStyle = 'rgba(0,0,0,.6)';
          c.fillRect(0, y * 64, 1024, 2.5);
          c.fillRect(r() * 1024, y * 64, 2.5, 64);
        }
      },
      rep,
    );
  plane(root, 13, 11, texMat(wood('#4b2f21', [2.2, 3.2]), 0.46), [0, F, 1.1], [-PI / 2, 0, 0]);
  plane(root, 13, 11, mat(0x120d0c, 0.95), [0, 3.1, 1.1], [PI / 2, 0, 0]);
  for (let x = -5; x <= 5; x += 1.65)
    box(root, [0.2, 0.24, 5.2], mat(0x2a1a13, 0.8), [x, 2.86, -1.8]);
  // bar with a worn front, brass foot rail, stools
  const oak = texMat(wood('#5d3521', [1, 0.5]), 0.36),
    dark = mat(0x17100e, 0.5),
    brass = mat(0xb58a5b, 0.25, 0.9),
    red = new THREE.MeshStandardMaterial({ color: 0x8e2420, roughness: 0.34 });
  box(root, [7.6, 1.02, 0.6], oak, [0, F, BZ + 1.05], 0, 0.02);
  box(
    root,
    [7.8, 0.07, 0.76],
    new THREE.MeshPhysicalMaterial({
      color: 0x4a2817,
      roughness: 0.2,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    }),
    [0, F + 1.02, BZ + 1.05],
    0,
    0.02,
  );
  for (let x = -3.4; x <= 3.4; x += 0.85)
    box(root, [0.62, 0.66, 0.02], dark, [x, F + 0.2, BZ + 1.355], 0, 0.008);
  rod(root, [-3.8, F + 0.16, BZ + 1.5], [3.8, F + 0.16, BZ + 1.5], 0.022, brass);
  for (const x of [-3.1, -1.9, 1.9, 3.1]) {
    const g = new THREE.Group();
    lathe(
      g,
      [
        [0, 0],
        [0.2, 0],
        [0.19, 0.025],
        [0.03, 0.05],
        [0.028, 0.66],
      ],
      brass,
      [0, 0, 0],
    );
    lathe(
      g,
      [
        [0, 0.66],
        [0.19, 0.66],
        [0.205, 0.7],
        [0.19, 0.75],
        [0, 0.765],
      ],
      red,
      [0, 0, 0],
    );
    add(root, g, [x, F, BZ + 1.78]);
    contact(root, 0.8, 0.8, [x, F + 0.012, BZ + 1.78], 0.6);
  }
  // backlit shelves
  const back = tex(512, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#7a2f12');
    g.addColorStop(0.5, '#e08a45');
    g.addColorStop(1, '#8a3512');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    for (const x of [0, 512]) {
      const h = c.createRadialGradient(x, 128, 0, x, 128, 230);
      h.addColorStop(0, 'rgba(20,4,0,.75)');
      h.addColorStop(1, 'rgba(20,4,0,0)');
      c.fillStyle = h;
      c.fillRect(0, 0, 512, 256);
    }
  });
  const bk = new THREE.MeshBasicMaterial({ map: back, color: new THREE.Color(0.85, 0.85, 0.85) });
  plane(root, 5.4, 1.66, bk, [0, F + 2.2, BZ + 0.03]);
  const cols = [0x3a5a2c, 0x7a3410, 0xb8752e, 0x2f4d5c, 0x8f1f1c, 0xd9c6a0, 0x46301c];
  const shapes: [number, number][][] = [
    [
      [0, 0],
      [0.05, 0],
      [0.052, 0.19],
      [0.02, 0.25],
      [0.018, 0.33],
      [0.022, 0.34],
      [0, 0.34],
    ],
    [
      [0, 0],
      [0.062, 0],
      [0.066, 0.12],
      [0.06, 0.17],
      [0.02, 0.2],
      [0.02, 0.27],
      [0.026, 0.28],
      [0, 0.28],
    ],
    [
      [0, 0],
      [0.04, 0],
      [0.042, 0.23],
      [0.018, 0.3],
      [0.016, 0.4],
      [0, 0.4],
    ],
  ];
  const geos = shapes.map(
    (s) =>
      new THREE.LatheGeometry(
        s.map((p) => new THREE.Vector2(...p)),
        18,
      ),
  );
  const spots: { g: number; m: THREE.Matrix4; c: THREE.Color }[] = [];
  for (const y of [1.42, 1.96, 2.5]) {
    box(root, [5.5, 0.045, 0.3], dark, [0, F + y - 0.045, BZ + 0.2], 0, 0.006);
    for (let x = -2.62; x < 2.64; x += 0.125 + r() * 0.05) {
      if (r() < 0.1) continue;
      const g = Math.floor(r() * 3),
        k = 0.9 + r() * 0.2;
      spots.push({
        g,
        m: new THREE.Matrix4().compose(
          new THREE.Vector3(x, F + y, BZ + 0.2 + (r() - 0.5) * 0.09),
          new THREE.Quaternion(),
          new THREE.Vector3(k, k, k),
        ),
        c: new THREE.Color(cols[Math.floor(r() * 7)]!),
      });
    }
  }
  const gl = new THREE.MeshPhysicalMaterial({
    roughness: 0.08,
    transparent: true,
    opacity: 0.86,
    clearcoat: 1,
  });
  geos.forEach((g, gi) => {
    const l = spots.filter((s) => s.g === gi),
      im = new THREE.InstancedMesh(g, gl, l.length);
    l.forEach((s, i) => {
      im.setMatrixAt(i, s.m);
      im.setColorAt(i, s.c);
    });
    root.add(im);
  });
  for (const x of [-2.78, 2.78]) box(root, [0.09, 1.86, 0.36], dark, [x, F + 1.32, BZ + 0.2]);
  // neon: a hand of two cards, drawn as tube
  const neon = (pts: V3[], col: number, closed = true) =>
    tube(root, pts, 0.013, glowMat(col, 1.5), 60, closed);
  const nx = -4.1,
    ny = 1.35,
    nz = BZ + 0.09;
  const cardN = (cx: number, a: number, col: number) => {
    const p: V3[] = [];
    const w = 0.23,
      h = 0.34,
      k = 0.07;
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const)
      for (const q of [0, 1]) {
        const ex = (sx === sy) === (q === 0) ? [sx * w, sy * (h - k)] : [sx * (w - k), sy * h];
        const X = ex[0]!,
          Y = ex[1]!;
        p.push([
          cx + X * Math.cos(a) - Y * Math.sin(a),
          ny + X * Math.sin(a) + Y * Math.cos(a),
          nz,
        ]);
      }
    neon(p, col);
  };
  cardN(nx - 0.12, 0.2, 0xff5a4a);
  cardN(nx + 0.2, -0.16, 0xffe3d0);
  const nh = halo(root, 2, 0xff4a3a, [nx, ny, nz + 0.1], 0.5);
  // dartboard on the other side
  const db = tex(256, 256, (c) => {
    c.fillStyle = '#0d0b0a';
    c.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < 20; i++) {
        const R = [112, 100, 66, 56][k]!;
        c.fillStyle = k % 2 === 0 ? (i % 2 ? '#9a2c24' : '#24594a') : i % 2 ? '#d8c6a2' : '#1c1816';
        c.beginPath();
        c.moveTo(128, 128);
        c.arc(128, 128, R, (i / 20) * PI * 2 - 0.157, ((i + 1) / 20) * PI * 2 - 0.157);
        c.fill();
      }
    c.fillStyle = '#24594a';
    c.beginPath();
    c.arc(128, 128, 12, 0, 7);
    c.fill();
    c.fillStyle = '#9a2c24';
    c.beginPath();
    c.arc(128, 128, 5, 0, 7);
    c.fill();
  });
  const dbm = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.06, 40), [
    dark,
    texMat(db, 0.8),
    dark,
  ]);
  dbm.rotation.x = PI / 2;
  dbm.position.set(4.1, 1.35, BZ + 0.05);
  root.add(dbm);
  // the lamp: enamel cone on a cord, with a visible shaft of light and drifting smoke
  const pend = new THREE.Group();
  pend.position.set(0, 3.1, -0.15);
  rod(pend, [0, 0, 0], [0, -0.42, 0], 0.012, dark);
  const en = new THREE.MeshPhysicalMaterial({
    color: 0x1d2a2b,
    roughness: 0.2,
    clearcoat: 1,
    side: THREE.DoubleSide,
  });
  lathe(
    pend,
    [
      [0.05, -0.36],
      [0.07, -0.44],
      [0.2, -0.5],
      [0.5, -0.68],
      [0.52, -0.7],
    ],
    en,
    [0, 0, 0],
    48,
  );
  const bul = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 12), glowMat(0xffe2b8, 1.6));
  bul.position.y = -0.62;
  pend.add(bul);
  halo(pend, 1.1, 0xffc98a, [0, -0.66, 0], 0.55);
  root.add(pend);
  const beamT = tex(8, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 256);
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 2.5, 2.5, 48, 1, true),
    new THREE.MeshBasicMaterial({
      map: beamT,
      color: 0xffc58c,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  beam.position.set(0, 1.15, -0.15);
  root.add(beam);
  const smT = tex(128, 128, (c) => {
    for (let i = 0; i < 26; i++) {
      const x = 34 + r() * 60,
        y = 34 + r() * 60,
        q = 14 + r() * 26,
        g = c.createRadialGradient(x, y, 0, x, y, q);
      g.addColorStop(0, 'rgba(255,255,255,.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  });
  const smoke: THREE.Sprite[] = [];
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smT,
        color: 0xffd9b4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    root.add(s);
    smoke.push(s);
  }
  contact(root, 5.4, 3.9, [0, F + 0.016, 0], 0.75);
  root.add(new THREE.HemisphereLight(0xb4b8bd, 0x3a261c, 0.62));
  const sp = new THREE.SpotLight(0xffdcae, 19, 9.5, PI * 0.33, 0.45, 1.5);
  sp.position.set(0, 2.5, -0.15);
  sp.target.position.set(0, 0, -0.1);
  sp.castShadow = true;
  sp.shadow.mapSize.set(2048, 2048);
  sp.shadow.camera.near = 0.6;
  sp.shadow.bias = -0.0006;
  sp.shadow.normalBias = 0.02;
  sp.shadow.radius = 4;
  root.add(sp, sp.target);
  point(root, 0xffe2c8, 4.6, 5.5, [0, 0.7, 3.4], 1.4);
  point(root, 0xff9a4c, 12, 6, [0, 1.4, BZ + 0.9], 1.3);
  const np = point(root, 0xff6a4a, 5, 5.5, [nx + 0.5, 1.2, BZ + 0.9], 1.3);
  point(root, 0xffc48a, 7, 6.5, [4.6, 1.6, -1], 1.4);
  const rim = new THREE.DirectionalLight(0xffa365, 0.9);
  rim.position.set(0, 1.6, -5);
  root.add(rim);
  return {
    root,
    view: { t: [0, 0.46, -0.3] },
    bg: 0x080606,
    fog: [0x0c0807, 9, 24],
    exposure: 1.1,
    felt: ['#74363a', '#54252b', '#311419'],
    rail: 0x2a1610,
    tick(t) {
      const a = Math.sin(t * 0.8) * 0.018;
      pend.rotation.z = a;
      sp.position.x = a * 0.6;
      const f = t % 13 > 12.8 ? 0.4 : 1;
      nh.material.opacity = 0.5 * f;
      np.intensity = 5 * f;
      smoke.forEach((s, i) => {
        const k = (t * 0.035 + i / 12) % 1;
        s.position.set(
          Math.sin(i * 2.4 + t * 0.09) * 1.5,
          0.35 + k * 1.9,
          -0.3 + Math.cos(i * 1.7 + t * 0.07) * 1.1,
        );
        s.scale.setScalar(0.9 + k * 1.5);
        s.material.opacity = Math.sin(k * PI) * 0.16;
        s.material.rotation = t * 0.03 + i;
      });
    },
    cam(c) {
      beam.visible = pend.visible = c.position.y < 2.3 || c.position.z > 3.4;
    },
  };
}
