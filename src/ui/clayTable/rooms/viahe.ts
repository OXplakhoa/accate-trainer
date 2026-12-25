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
  point,
  prng,
  rod,
  tex,
  texMat,
  tube,
  type Room,
  type V3,
} from './kit';
import { glass, motorbike, stool } from './cafe';
import { lights } from './rooftop';
import { bake, rider, sign } from './city';
const PI = Math.PI;
const RD = F - 0.15;

/** one tube house, painted at ~120 px/m: shop on the ground floor, somebody still awake upstairs */
function house(kind: number, seed: number): THREE.CanvasTexture {
  return tex(512, 768, (c) => {
    const r = prng(seed);
    const wall = ['#5b4a3c', '#39505a', '#5a3b38', '#4c5145', '#54465c', '#3b4458'][seed % 6]!;
    c.fillStyle = wall;
    c.fillRect(0, 0, 512, 768);
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '0,0,0' : '255,220,170'},${r() * 0.07})`;
      c.fillRect(r() * 512, r() * 420, 20 + r() * 90, 60 + r() * 200);
    }
    // upstairs
    const win = (x: number, y: number, w: number, h: number, on: boolean) => {
      c.fillStyle = '#1a1c24';
      c.fillRect(x - 7, y - 7, w + 14, h + 14);
      if (on) {
        const g = c.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, '#ffdca0');
        g.addColorStop(1, '#d98f4a');
        c.fillStyle = g;
      } else c.fillStyle = '#222c3c';
      c.fillRect(x, y, w, h);
      if (on) {
        c.fillStyle = 'rgba(120,50,30,.5)';
        c.fillRect(x, y, w * 0.2, h);
        c.fillRect(x + w * 0.82, y, w * 0.18, h);
      }
      c.fillStyle = '#1a1c24';
      c.fillRect(x + w / 2 - 3, y, 6, h);
      c.fillRect(x, y + h * 0.34, w, 5);
    };
    for (const y of [24, 196]) {
      win(76, y, 130, 124, r() > 0.45);
      win(306, y, 130, 124, r() > 0.6);
      c.fillStyle = 'rgba(0,0,0,.35)';
      c.fillRect(0, y + 146, 512, 9);
    }
    // ground floor opening
    const T = 420,
      B = 768;
    c.fillStyle = '#15161c';
    c.fillRect(26, T, 460, B - T);
    if (kind === 2 || kind === 6) {
      for (let y = T + 8; y < B; y += 15) {
        c.fillStyle = kind === 2 ? '#4d5a66' : '#6a5548';
        c.fillRect(36, y, 440, 11);
        c.fillStyle = 'rgba(255,255,255,.1)';
        c.fillRect(36, y, 440, 3);
      }
      if (kind === 2) {
        c.save();
        c.translate(256, 640);
        c.rotate(-0.03);
        c.fillStyle = 'rgba(178,44,34,.85)';
        c.font = '800 44px Arial';
        c.textAlign = 'center';
        c.fillText('KHOAN CẮT', 0, 0);
        c.fillText('BÊ TÔNG', 0, 50);
        c.restore();
      }
      return;
    }
    const cool = kind === 3;
    const g = c.createLinearGradient(0, T, 0, B);
    g.addColorStop(0, cool ? '#f2fff8' : '#ffe6b4');
    g.addColorStop(0.55, cool ? '#bfe6d8' : '#f0ad62');
    g.addColorStop(1, cool ? '#5d8c80' : '#8a4f2c');
    c.fillStyle = g;
    c.fillRect(36, T + 8, 440, B - T - 8);
    c.fillStyle = '#fffdf4';
    c.fillRect(120, T + 16, 270, 9);
    const cols = ['#d2412f', '#f0b63d', '#2e8b7d', '#efe9da', '#2f62a8', '#e5773a', '#7a3f6a'];
    if (kind === 1 || kind === 3) {
      for (let s = 0; s < 5; s++) {
        const y = T + 88 + s * 52;
        c.fillStyle = cool ? '#7fa79b' : '#7a4a2a';
        c.fillRect(44, y, 424, 6);
        for (let x = 48; x < 460;) {
          const w = 9 + r() * 20,
            h = 20 + r() * 22;
          c.fillStyle = cool && r() > 0.35 ? '#ffffff' : cols[Math.floor(r() * 7)]!;
          c.fillRect(x, y - h, w, h);
          x += w + 3;
        }
      }
      c.fillStyle = cool ? '#e6f4ee' : '#b06c3c';
      c.fillRect(150, 690, 250, 78);
    }
    if (kind === 1)
      for (let i = 0; i < 15; i++) {
        c.fillStyle = cols[i % 7]!;
        c.fillRect(48 + i * 29, T + 14, 22, 34 + (i % 3) * 13);
      }
    if (kind === 0 || kind === 5) {
      c.fillStyle = '#c9cfd2';
      c.fillRect(56, 634, 170, 134);
      c.fillStyle = 'rgba(255,240,205,.95)';
      c.fillRect(64, 560, 154, 70);
      for (let i = 0; i < 8; i++) {
        c.fillStyle = kind ? '#c9812f' : '#a4583a';
        c.beginPath();
        c.ellipse(80 + i * 18, 604 + (i % 2) * 12, 15, 7, 0.4, 0, 7);
        c.fill();
      }
      for (const x of [290, 390]) {
        c.fillStyle = '#7c4b2c';
        c.fillRect(x - 36, 680, 76, 9);
        c.fillRect(x - 4, 689, 7, 60);
        c.fillStyle = '#2b2f3a';
        c.beginPath();
        c.arc(x, 612, 19, 0, 7);
        c.fill();
        c.fillStyle = cols[((x / 10) % 7) | 0]!;
        c.beginPath();
        c.ellipse(x, 668, 33, 40, 0, 0, 7);
        c.fill();
      }
    }
    if (kind === 4) {
      c.fillStyle = '#6d7681';
      c.fillRect(44, T + 20, 424, 140);
      for (let i = 0; i < 26; i++) {
        c.fillStyle = '#23272e';
        const x = 60 + (i % 13) * 31,
          y = T + 46 + Math.floor(i / 13) * 62;
        c.fillRect(x, y, 6, 34);
        c.beginPath();
        c.arc(x + 3, y, 8, 0, 7);
        c.fill();
      }
      for (const x of [130, 240, 350]) {
        c.strokeStyle = '#1b1c20';
        c.lineWidth = 17;
        c.beginPath();
        c.arc(x, 700, 42, 0, 7);
        c.stroke();
      }
    }
    if (kind === 7) {
      for (const x of [80, 260]) {
        c.fillStyle = '#dff1f4';
        c.fillRect(x, T + 60, 140, 130);
        c.fillStyle = '#9c2f28';
        c.fillRect(x + 36, 656, 70, 62);
        c.fillRect(x + 42, 590, 58, 62);
        c.fillStyle = '#30343c';
        c.fillRect(x + 62, 718, 18, 40);
      }
    }
  });
}
export function viahe(): Room {
  const root = new THREE.Group();
  const r = prng(77);
  const steel = mat(0xb4babd, 0.32, 0.2),
    conc = mat(0x8c8579, 0.95),
    blk = mat(0x191a1f, 0.6),
    cream = mat(0xeee2c8, 0.7),
    red = 0xcf3b2b,
    blu = 0x2c6cab;

  // pavement: yellow-and-grey street tiles with four grooves each, a few replaced badly
  const pav = tex(
    1024,
    1024,
    (c) => {
      c.fillStyle = '#3b352e';
      c.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const old = r() > 0.88;
          const warm = (x + y) % 2 === 0;
          c.fillStyle = old
            ? `hsl(28 8% ${40 + r() * 6}%)`
            : warm
              ? `hsl(${36 + r() * 6} 16% ${49 + r() * 7}%)`
              : `hsl(14 17% ${35 + r() * 6}%)`;
          c.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
          c.fillStyle = 'rgba(20,12,8,.32)';
          if (!old)
            for (let i = 1; i < 4; i++)
              if (warm) c.fillRect(x * 128 + 2, y * 128 + i * 32 - 2, 124, 5);
              else c.fillRect(x * 128 + i * 32 - 2, y * 128 + 2, 5, 124);
        }
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = r() > 0.45 ? 'rgba(0,0,0,.13)' : 'rgba(255,225,180,.07)';
        c.fillRect(r() * 1024, r() * 1024, 3, 3);
      }
      for (let i = 0; i < 9; i++) {
        const x = r() * 1024,
          y = r() * 1024,
          R = 40 + r() * 90;
        const g = c.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, 'rgba(18,12,10,.34)');
        g.addColorStop(1, 'rgba(18,12,10,0)');
        c.fillStyle = g;
        c.fillRect(x - R, y - R, R * 2, R * 2);
      }
    },
    [22, 5],
  );
  plane(root, 70, 14, texMat(pav, 0.82), [0, F, 3.4], [-PI / 2, 0, 0]);
  box(root, [70, 0.2, 0.26], conc, [0, RD - 0.04, -3.68], 0, 0.03);
  for (let x = -24; x < 24; x += 2.4)
    box(root, [1.2, 0.012, 0.262], mat(0xc8a23e, 0.85), [x, F + 0.006, -3.68], 0, 0.003);
  const asp = tex(
    1024,
    512,
    (c) => {
      c.fillStyle = '#30323a';
      c.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 12000; i++) {
        const v = r();
        c.fillStyle = v > 0.6 ? 'rgba(200,200,215,.09)' : 'rgba(0,0,0,.2)';
        c.fillRect(r() * 1024, r() * 512, 2, 2);
      }
      for (let i = 0; i < 4; i++) {
        c.fillStyle = 'rgba(10,10,14,.3)';
        c.fillRect(r() * 900, r() * 460, 90 + r() * 200, 26 + r() * 30);
      }
      c.fillStyle = '#e9dcb4';
      c.globalAlpha = 0.8;
      c.fillRect(0, 246, 420, 18);
    },
    [14, 1],
  );
  plane(root, 70, 6.3, texMat(asp, 0.62), [0, RD, -6.95], [-PI / 2, 0, 0]);
  box(root, [70, 0.2, 0.26], conc, [0, RD - 0.04, -10.1], 0, 0.03);
  plane(root, 70, 2, mat(0x5c5148, 0.95), [0, F, -11.1], [-PI / 2, 0, 0]);

  // the row opposite
  const kinds = [6, 1, 2, 3, 0, 2, 7, 4, 5, 6, 1, 2];
  const W = 4.2,
    ZS = -11.7;
  const hm = new Map<number, THREE.MeshBasicMaterial>();
  const names: Record<number, [string, string, string, number]> = {
    0: ['PHỞ BÒ', '#b7281e', '#ffe27a', 0xff7a48],
    1: ['TẠP HÓA', '#1f4f94', '#ffffff', 0x79a8ff],
    3: ['NHÀ THUỐC', '#0f7a55', '#f2fff8', 0x63e0a8],
    4: ['SỬA XE', '#e2b32c', '#3a1510', 0xffc95e],
    5: ['BÁNH MÌ', '#e8dcc0', '#b82c1e', 0xffc88a],
    7: ['HỚT TÓC', '#8f2433', '#ffe9d2', 0xff7a78],
  };
  const N = 26;
  const rowG = new THREE.Group();
  for (let i = 0; i < N; i++) {
    const k = kinds[(i + 7) % kinds.length]!,
      x = (i - (N - 1) / 2) * W;
    const key = (i + 7) % kinds.length;
    let m = hm.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: house(k, 100 + key), toneMapped: false });
      m.color.setScalar(0.9);
      hm.set(key, m);
    }
    plane(root, W, 6.3, m, [x, F + 3.15, ZS]).receiveShadow = false;
    box(rowG, [0.14, 6.3, 0.3], mat(0x2b2723, 0.95), [x - W / 2, F, ZS + 0.1]);
    box(rowG, [W - 0.1, 0.12, 0.85], mat(0x4a4039, 0.95), [x, F + 3.32, ZS + 0.4]);
    for (let q = 0; q < 11; q++)
      rod(
        rowG,
        [x - 1.9 + q * 0.38, F + 3.44, ZS + 0.78],
        [x - 1.9 + q * 0.38, F + 4.05, ZS + 0.78],
        0.014,
        blk,
      );
    rod(rowG, [x - 1.95, F + 4.05, ZS + 0.78], [x + 1.95, F + 4.05, ZS + 0.78], 0.02, blk);
    const s = names[k];
    if (s && Math.abs(x) < 22)
      sign(root, s[0], { w: 3.1, h: 0.62, bg: s[1], fg: s[2], glow: s[3], k: 0.95 }, [
        x,
        F + 2.72,
        ZS + 0.98,
      ]);
    if (s && k !== 3) {
      const aw = box(rowG, [3.7, 0.03, 0.95], mat([0xa9382b, 0x2f5d7c, 0x7c6a33][i % 3]!, 0.85), [
        x,
        F + 2.42,
        ZS + 0.62,
      ]);
      aw.rotation.x = 0.28;
    }
  }
  root.add(bake(rowG));

  // concrete pole and the cable tangle every street here has
  const cab = new THREE.Group();
  for (const x of [-9.4, 7.6]) {
    cyl(cab, 0.13, 0.17, 7.5, conc, [x, F, -10.45], 14);
    box(cab, [0.5, 0.62, 0.26], mat(0x5f646b, 0.6), [x + 0.05, F + 2.1, -10.2]);
    box(cab, [1.5, 0.1, 0.1], conc, [x, 2.86, -10.35]);
  }
  for (let i = 0; i < 11; i++) {
    const y = 2.75 + i * 0.075,
      s = 0.2 + r() * 0.45,
      z = -10.3 + r() * 0.15;
    for (const [a, b] of [
      [-34, -9.4],
      [-9.4, 7.6],
      [7.6, 34],
    ] as const) {
      const pts: V3[] = [];
      for (let q = 0; q <= 14; q++) {
        const t = q / 14;
        pts.push([a + (b - a) * t, y - s * 4 * t * (1 - t), z]);
      }
      tube(cab, pts, 0.014, blk, 40);
    }
  }
  for (let i = 0; i < 3; i++) {
    const c = add(
      cab,
      new THREE.Mesh(new THREE.TorusGeometry(0.26 + i * 0.05, 0.014, 6, 28), blk),
      [7.45 + i * 0.1, 2.25, -10.15],
    );
    void c;
  }
  root.add(bake(cab));

  // sodium light falls on the road in pools
  const pool = tex(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,176,84,.6)');
    g.addColorStop(0.5, 'rgba(255,150,60,.2)');
    g.addColorStop(1, 'rgba(255,140,50,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
  const poolM = new THREE.MeshBasicMaterial({
    map: pool,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.6,
  });
  for (const x of [-13, -4.2, 4.6, 13.4])
    plane(root, 9, 6.6, poolM, [x, RD + 0.012, -6.9], [-PI / 2, 0, 0]).receiveShadow = false;

  // tamarind: whitewashed foot, forked trunk, fronds hanging into the light
  const tr = new THREE.Group();
  const bark = texMat(
    tex(
      256,
      512,
      (c) => {
        c.fillStyle = '#5b4636';
        c.fillRect(0, 0, 256, 512);
        for (let i = 0; i < 900; i++) {
          c.fillStyle = r() > 0.5 ? 'rgba(20,12,8,.32)' : 'rgba(190,150,110,.16)';
          c.fillRect(r() * 256, r() * 512, 2 + r() * 4, 16 + r() * 50);
        }
      },
      [2, 2],
    ),
    0.98,
  );
  const TX = -3.55,
    TZ = -2.95;
  tube(
    tr,
    [
      [TX, F - 0.05, TZ],
      [TX + 0.05, F + 1.0, TZ],
      [TX - 0.06, F + 2.1, TZ],
      [TX + 0.1, F + 3.0, TZ - 0.05],
      [TX + 0.16, F + 3.7, TZ],
    ],
    0.235,
    bark,
    30,
  );
  lathe(
    tr,
    [
      [0.43, 0],
      [0.33, 0.08],
      [0.262, 0.28],
      [0.246, 1.02],
      [0.242, 1.04],
    ],
    mat(0xe4ddcb, 0.95),
    [TX + 0.02, F, TZ],
    20,
  );
  for (const [a, b, c2] of [
    [-1.5, 3.3, -0.4],
    [1.7, 3.25, -0.3],
    [0.9, 3.6, 0.9],
    [-0.9, 3.6, 0.8],
  ] as const)
    tube(
      tr,
      [
        [TX, F + 2.35, TZ],
        [TX + a * 0.4, F + 2.95, TZ + c2 * 0.4],
        [TX + a, F + b, TZ + c2],
        [TX + a * 1.7, F + b + 0.35, TZ + c2 * 1.6],
      ],
      0.085,
      bark,
      18,
    );
  root.add(tr);
  for (const s of [-1, 1]) {
    box(root, [1.24, 0.1, 0.1], conc, [TX, F, TZ + s * 0.58]);
    box(root, [0.1, 0.1, 1.06], conc, [TX + s * 0.57, F, TZ]);
  }
  plane(root, 1.1, 1.1, mat(0x3a2a1e, 1), [TX, F + 0.02, TZ], [-PI / 2, 0, 0]);
  contact(root, 2.2, 2, [TX, F + 0.012, TZ], 0.55);
  const lg = new THREE.PlaneGeometry(0.036, 0.085);
  const FR = 270,
    PL = 22;
  const lm = new THREE.InstancedMesh(
    lg,
    new THREE.MeshStandardMaterial({
      roughness: 0.75,
      side: THREE.DoubleSide,
      emissive: 0x33420f,
      emissiveIntensity: 0.25,
    }),
    FR * PL,
  );
  const d = new THREE.Object3D(),
    col = new THREE.Color();
  let n = 0;
  const fr = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    side = new THREE.Vector3();
  for (let f = 0; f < FR; f++) {
    const a = r() * PI * 2,
      R = Math.sqrt(r()) * 2.2;
    fr.set(
      TX + 0.1 + Math.cos(a) * R * 1.12,
      2.42 + r() * 1.25 + R * 0.05,
      TZ + 0.1 + Math.sin(a) * R * 0.62,
    );
    dir.set(Math.cos(a + (r() - 0.5)), -0.75 - r() * 0.8, Math.sin(a + (r() - 0.5))).normalize();
    side.crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const g = Math.floor(r() * 4);
    for (let i = 0; i < PL; i++) {
      const s = i % 2 ? 1 : -1,
        t = Math.floor(i / 2) * 0.042;
      d.position
        .copy(fr)
        .addScaledVector(dir, t)
        .addScaledVector(side, s * 0.045);
      d.position.y -= t * t * 0.6;
      d.lookAt(
        d.position.x + side.x * 0.2 + (r() - 0.5) * 0.3,
        d.position.y + 1,
        d.position.z + 0.5 + r() * 0.4,
      );
      d.rotateZ(s * 1.15);
      d.updateMatrix();
      lm.setMatrixAt(n, d.matrix);
      lm.setColorAt(n++, col.setHex([0x6f9a3e, 0x55822f, 0x8bb04a, 0x3f6b2c][g]!));
    }
  }
  root.add(lm);

  // coffee cart: steel body, glass case, a red parasol over it
  const ct = new THREE.Group();
  box(ct, [1.72, 0.82, 0.72], steel, [0, 0.22, 0], 0, 0.02);
  box(ct, [1.82, 0.05, 0.82], mat(0xd3d8da, 0.28, 0.2), [0, 1.04, 0], 0, 0.015);
  for (const x of [-0.62, 0.62]) {
    const w = add(ct, new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 26), blk), [
      x,
      0.22,
      0.38,
    ]);
    void w;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI;
      rod(
        ct,
        [x + Math.cos(a) * 0.18, 0.22 + Math.sin(a) * 0.18, 0.38],
        [x - Math.cos(a) * 0.18, 0.22 - Math.sin(a) * 0.18, 0.38],
        0.005,
        steel,
      );
    }
  }
  for (const x of [-0.84, 0.2])
    for (const z of [-0.32, 0.32]) box(ct, [0.025, 0.6, 0.025], steel, [x, 1.09, z], 0, 0.004);
  box(ct, [1.1, 0.03, 0.7], steel, [-0.32, 1.69, 0]);
  box(ct, [1.0, 0.014, 0.6], cream, [-0.32, 1.36, -0.04]);
  box(ct, [0.96, 0.02, 0.03], glowMat(0xfff0cf), [-0.32, 1.66, 0.28], 0, 0.004);
  const jar = [0x4a2412, 0xe6c98c, 0xb8482c, 0x7fa04a, 0xe39a3b];
  for (let i = 0; i < 5; i++) {
    cyl(ct, 0.075, 0.075, 0.17, mat(jar[i]!, 0.35), [-0.72 + i * 0.2, 1.375, 0.03], 18);
    cyl(ct, 0.08, 0.08, 0.03, mat(red, 0.4), [-0.72 + i * 0.2, 1.545, 0.03], 18);
  }
  for (let i = 0; i < 6; i++) {
    const m = mat([0xd2412f, 0xf0b63d, 0xefe9da][i % 3]!, 0.3);
    cyl(ct, 0.042, 0.042, 0.13, m, [-0.74 + i * 0.165, 1.09, 0.14], 16);
  }
  for (let i = 0; i < 3; i++) glass(ct, [0.34 + i * 0.16, 1.09, 0.18 - (i % 2) * 0.12], i !== 1);
  cyl(ct, 0.13, 0.13, 0.32, mat(0xc4cacd, 0.25, 0.2), [0.7, 1.09, -0.16]);
  cyl(ct, 0.135, 0.1, 0.05, blk, [0.7, 1.41, -0.16]);
  const CX = 3.72,
    CZ = -2.75;
  const ctg = new THREE.Group();
  ctg.add(bake(ct));
  sign(
    ctg,
    'CÀ PHÊ',
    { w: 1.06, h: 0.32, bg: '#a92a20', fg: '#ffe9c4', glow: 0xff7a4a, k: 0.95 },
    [-0.32, 1.9, 0.3],
  ).halo.material.opacity = 0.2;
  add(root, ctg, [CX, F, CZ], -0.2);
  contact(root, 2.7, 1.6, [CX, F + 0.012, CZ], 0.7);
  const um = new THREE.Group();
  const seg = 8,
    UR = 1.42;
  for (let i = 0; i < seg; i++) {
    const g = new THREE.ConeGeometry(UR, 0.52, 6, 3, true, (i / seg) * PI * 2, (PI * 2) / seg);
    const m = new THREE.MeshStandardMaterial({
      color: i % 2 ? 0xf1e4c6 : 0xcc3a2a,
      roughness: 0.8,
      side: THREE.DoubleSide,
      emissive: i % 2 ? 0x6a4520 : 0x5a120a,
      emissiveIntensity: 0.55,
    });
    add(um, new THREE.Mesh(g, m), [0, 0.26, 0]);
    const a0 = (i / seg) * PI * 2,
      a1 = ((i + 1) / seg) * PI * 2;
    const v = new THREE.BufferGeometry();
    const P = (a: number, y: number) => [Math.sin(a) * UR, y, Math.cos(a) * UR];
    const mid = (a0 + a1) / 2;
    v.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([...P(a0, 0), ...P(a1, 0), ...P(mid, -0.17)], 3),
    );
    v.computeVertexNormals();
    um.add(new THREE.Mesh(v, m));
  }
  cyl(um, 0.022, 0.022, 2.4, steel, [0, -2.0, 0]);
  ball(um, 0.04, blk, [0, 0.53, 0]);
  add(root, um, [CX + 0.2, 1.62, CZ - 0.42], 0.2);
  um.rotation.z = -0.05;
  halo(root, 1.5, 0xffc070, [CX - 0.2, 0.75, CZ + 0.3], 0.18);

  // low tables, plastic stools, glasses left behind
  const low = (x: number, z: number, ry: number, c1: number, c2: number) => {
    const g = new THREE.Group();
    box(g, [0.56, 0.035, 0.56], mat(c1, 0.42), [0, 0.42, 0], 0, 0.015);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        box(g, [0.05, 0.42, 0.05], mat(c1, 0.42), [a * 0.22, 0, b * 0.22], 0, 0.012);
    stool(g, [-0.62, 0, 0.1], c2, 0.2);
    stool(g, [0.6, 0, -0.16], c2, 0.7);
    const b = bake(g);
    glass(b, [-0.1, 0.455, 0.06], true);
    glass(b, [0.12, 0.455, -0.08], false);
    add(root, b, [x, F, z], ry);
    contact(root, 2.1, 1.3, [x, F + 0.013, z], 0.6);
  };
  low(-5.0, -1.75, 0.35, blu, red);
  low(5.55, -1.7, -0.3, red, blu);
  low(-6.9, -2.6, -0.2, red, blu);
  const stk = new THREE.Group();
  for (let i = 0; i < 7; i++) stool(stk, [0, i * 0.085, 0], i % 3 === 1 ? blu : red, i * 0.13);
  add(root, bake(stk), [2.35, F, -3.05]);
  contact(root, 0.9, 0.9, [2.35, F + 0.013, -3.05], 0.6);
  // parked by the kerb
  for (const [x, a, pc] of [
    [-1.62, 0.16, 0x2b6f7a],
    [0.98, 0.2, 0xe9e3d4],
  ] as const) {
    const b = bake(motorbike(pc));
    add(root, b, [x, F, -3.15], a);
    b.rotation.x = -0.09;
    contact(root, 1.9, 0.8, [x, F + 0.014, -3.15], 0.6, [-PI / 2, 0, a]);
  }

  // string lights from the tree to the lamp post
  const bulbs: THREE.Sprite[] = [];
  const pg = new THREE.Group();
  cyl(pg, 0.05, 0.075, 6, mat(0x3f4a4c, 0.6), [5.35, F, -3.3], 14);
  cyl(pg, 0.13, 0.16, 0.3, mat(0x3f4a4c, 0.6), [5.35, F, -3.3], 14);
  root.add(bake(pg));
  const sg = new THREE.Group();
  lights(sg, [TX + 0.2, 2.3, TZ + 0.1], [5.35, 2.42, -3.3], 0.42, 14, bulbs);
  root.add(bake(sg));

  // traffic: near lane comes from the left, far lane from the right
  type Mv = { g: THREE.Group; v: number; x0: number };
  const mv: Mv[] = [];
  const beam = tex(256, 128, (c) => {
    const g = c.createRadialGradient(20, 64, 0, 20, 64, 230);
    g.addColorStop(0, 'rgba(255,240,205,.75)');
    g.addColorStop(0.5, 'rgba(255,225,170,.2)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 56);
    c.lineTo(256, 4);
    c.lineTo(256, 124);
    c.lineTo(0, 72);
    c.fill();
  });
  const beamM = new THREE.MeshBasicMaterial({
    map: beam,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.55,
  });
  const paint = [0x2f5f9a, 0xe6e2d8, 0x23262e, 0xb9322a, 0x2d7a72, 0x8a8f98];
  const go = (x0: number, z: number, v: number, sh: number, he: number, two = false) => {
    const g = motorbike(paint[mv.length % 6]);
    rider(g, sh, he);
    if (two) {
      const q = new THREE.Group();
      rider(q, 0xe7b9b4, 0xf0ece2, 0x6b3f56);
      q.position.x = -0.36;
      g.add(q);
    }
    const b = bake(g);
    halo(b, 0.85, 0xffe9bd, [0.62, 0.86, 0], 0.85);
    halo(b, 0.42, 0xff3a26, [-0.92, 0.6, 0], 0.85);
    plane(b, 3.2, 1.5, beamM, [2.2, 0.03, 0], [-PI / 2, 0, 0]).receiveShadow = false;
    contact(b, 2, 0.7, [0, 0.02, 0], 0.55);
    b.position.set(x0, RD, z);
    if (v < 0) b.rotation.y = PI;
    root.add(b);
    mv.push({ g: b, v, x0 });
  };
  go(-4.4, -5.05, 3.3, 0x3f7f8a, 0xe9e4d8);
  go(3.0, -5.5, 3.0, 0xd8a13b, 0x2b3a55, true);
  go(-14, -5.3, 3.6, 0xb5463a, 0x20242c);
  go(5.8, -8.1, -3.4, 0xe6e0d2, 0xc23a2c);
  go(-1.8, -8.6, -3.0, 0x4c6a9a, 0xe6b23e, true);
  go(16, -8.3, -3.7, 0x6a8a55, 0xf0ece2);

  // steam from the phở pot opposite, leaves drifting down
  const stT = tex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,240,220,.5)');
    g.addColorStop(1, 'rgba(255,240,220,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const steam = Array.from({ length: 5 }, () => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: stT, transparent: true, depthWrite: false, opacity: 0.4 }),
    );
    root.add(s);
    return s;
  });
  const fall = Array.from({ length: 9 }, (_, i) => {
    const m = new THREE.Mesh(
      lg,
      new THREE.MeshStandardMaterial({ color: 0xa9b04a, side: THREE.DoubleSide, roughness: 0.8 }),
    );
    root.add(m);
    return { m, x: TX - 1 + r() * 4.2, z: -3.4 + r() * 1.0, p: i * 1.37 };
  });

  contact(root, 5.4, 3.9, [0, F + 0.016, 0], 0.7);
  root.add(new THREE.HemisphereLight(0x93a6dc, 0x5a4a48, 0.85));
  const spot = new THREE.SpotLight(0xffd6a0, 12.5, 9.5, PI * 0.37, 0.8, 1.45);
  spot.position.set(0, 2.7, -0.2);
  spot.target.position.set(0, 0, -0.12);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.95;
  spot.shadow.camera.far = 7.5;
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.022;
  root.add(spot, spot.target);
  point(root, 0xffe2c4, 6, 6, [0, 0.7, 3.5], 1.45);
  point(root, 0xffb864, 6, 4.8, [CX - 0.35, 0.95, CZ + 0.75], 1.4);
  point(root, 0xffac5a, 7, 5.5, [-2.5, 1.85, -2.0], 1.4);
  point(root, 0xffb878, 11, 11, [0.5, 2.6, -6.6], 1.3);
  const sod = new THREE.DirectionalLight(0xffa566, 0.75);
  sod.position.set(1.4, 2.4, -4.5);
  root.add(sod);
  const tick = (t: number) => {
    for (const m of mv) {
      m.g.position.x = ((((m.x0 + m.v * t + 22) % 44) + 44) % 44) - 22;
      m.g.position.y = RD + Math.sin(t * 7 + m.x0) * 0.006;
    }
    bulbs.forEach((b, i) => {
      b.material.opacity = 0.58 + Math.sin(t * 1.4 + i * 1.7) * 0.06;
    });
    steam.forEach((s, i) => {
      const k = (t * 0.22 + i / 5) % 1;
      s.position.set(-3.2 + Math.sin(k * 5 + i) * 0.12, F + 1.5 + k * 1.3, ZS + 0.9);
      s.scale.setScalar(0.4 + k * 0.9);
      s.material.opacity = 0.4 * Math.sin(k * PI);
    });
    fall.forEach((f) => {
      const k = ((t * 0.11 + f.p) % 1.4) / 1.4;
      f.m.position.set(f.x + Math.sin(t * 0.9 + f.p * 4) * 0.22, 2.7 - k * 3.5, f.z);
      f.m.rotation.set(t * 1.3 + f.p, t * 0.8, f.p * 3);
    });
    um.rotation.z = -0.05 + Math.sin(t * 0.7) * 0.008;
  };
  tick(0);
  return {
    root,
    view: { t: [0, 0.6, -0.3] },
    bg: 0x0c0f1a,
    fog: [0x15131c, 15, 42],
    exposure: 1.1,
    felt: ['#2f6f73', '#215356', '#12363a'],
    rail: 0x3a2a22,
    tick,
  };
}
