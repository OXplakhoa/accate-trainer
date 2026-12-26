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
  plaster,
  point,
  prng,
  rod,
  tex,
  texMat,
  tube,
  wallWithHole,
  type Room,
  type V3,
} from './kit';

type Stroke = [number, number][];
const arc = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  n = 18,
): Stroke =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
const PI = Math.PI;
/** single-line letters drawn by hand, so the neon is real bent tube and needs no font file */
const GLYPH: Record<string, { w: number; s: Stroke[] }> = {
  C: { w: 0.72, s: [arc(0.38, 0.5, 0.36, 0.5, 0.75, 2 * PI - 0.75)] },
  À: {
    w: 0.78,
    s: [
      [
        [0, 0],
        [0.37, 1],
        [0.74, 0],
      ],
      [
        [0.14, 0.36],
        [0.6, 0.36],
      ],
      [
        [0.22, 1.32],
        [0.44, 1.14],
      ],
    ],
  },
  P: {
    w: 0.64,
    s: [[[0, 0], [0, 1], [0.3, 1], ...arc(0.3, 0.74, 0.28, 0.26, PI / 2, -PI / 2, 14), [0, 0.48]]],
  },
  H: {
    w: 0.7,
    s: [
      [
        [0, 0],
        [0, 1],
      ],
      [
        [0.6, 0],
        [0.6, 1],
      ],
      [
        [0, 0.5],
        [0.6, 0.5],
      ],
    ],
  },
  Ê: {
    w: 0.6,
    s: [
      [
        [0.5, 0],
        [0, 0],
        [0, 1],
        [0.5, 1],
      ],
      [
        [0, 0.5],
        [0.42, 0.5],
      ],
      [
        [0.06, 1.14],
        [0.26, 1.34],
        [0.46, 1.14],
      ],
    ],
  },
};
function layout(text: string, gap = 0.16): { strokes: Stroke[]; w: number } {
  const strokes: Stroke[] = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') {
      x += 0.44;
      continue;
    }
    const g = GLYPH[ch]!;
    for (const s of g.s) strokes.push(s.map(([a, b]) => [a + x, b]));
    x += g.w + gap;
  }
  return { strokes, w: x - gap };
}
function neon(
  p: THREE.Object3D,
  strokes: Stroke[],
  scale: number,
  at: V3,
  core: number,
  glow: string,
  W: number,
  H: number,
) {
  const g = new THREE.Group();
  const m = glowMat(core, 1);
  for (const s of strokes) {
    const path = new THREE.CurvePath<THREE.Vector3>();
    const v = s.map(([x, y]) => new THREE.Vector3(x * scale, y * scale, 0.07));
    for (let i = 0; i + 1 < v.length; i++) path.add(new THREE.LineCurve3(v[i]!, v[i + 1]!));
    g.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          path as unknown as THREE.Curve<THREE.Vector3>,
          Math.max(8, v.length * 5),
          0.0165,
          8,
        ),
        m,
      ),
    );
    for (const q of [v[0]!, v[v.length - 1]!]) {
      ball(g, 0.0165, m, [q.x, q.y, q.z]);
      rod(g, [q.x, q.y, 0.07], [q.x, q.y, 0], 0.007, mat(0x3a3a40, 0.5));
    }
  }
  // the halo follows the letters because it is the same strokes, blurred
  const px = 260,
    pad = 0.75;
  const cw = Math.round((W + pad * 2) * px),
    chh = Math.round((H + pad * 2) * px);
  const t = tex(cw, chh, (c) => {
    c.lineCap = c.lineJoin = 'round';
    for (const [bl, lw, a] of [
      [95, 22, 0.9],
      [44, 14, 0.8],
      [16, 9, 0.9],
    ] as const) {
      c.save();
      c.shadowColor = glow;
      c.shadowBlur = bl;
      c.strokeStyle = glow;
      c.globalAlpha = a;
      c.lineWidth = lw;
      for (const s of strokes) {
        c.beginPath();
        s.forEach(([x, y], i) => {
          const X = (x * scale + pad) * px,
            Y = chh - (y * scale + pad) * px;
          if (i) c.lineTo(X, Y);
          else c.moveTo(X, Y);
        });
        c.stroke();
      }
      c.restore();
    }
  });
  const hm = new THREE.MeshBasicMaterial({
    map: t,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    opacity: 0.8,
  });
  const hp = plane(g, W + pad * 2, H + pad * 2, hm, [W / 2, H / 2, 0.012]);
  hp.receiveShadow = false;
  g.position.set(...at);
  p.add(g);
  return { tube: m, halo: hm, group: g };
}
function rainStreet(): THREE.CanvasTexture {
  return tex(1024, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#0a1322');
    g.addColorStop(0.55, '#1a2c44');
    g.addColorStop(0.72, '#22344a');
    g.addColorStop(1, '#0f1a28');
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 1024);
    const r = prng(31);
    // shop fronts opposite, blurred by rain
    c.filter = 'blur(5px)';
    for (let i = 0; i < 6; i++) {
      const x = i * 180 - 20;
      c.fillStyle = ['#132338', '#1a2b40', '#102034'][i % 3]!;
      c.fillRect(x, 150 + r() * 120, 172, 620);
      c.fillStyle = ['#ff9a5a', '#7fd6e8', '#ffd27a', '#ff6a55'][i % 4]!;
      c.globalAlpha = 0.85;
      c.fillRect(x + 18, 470, 134, 34);
      c.globalAlpha = 0.65;
      c.fillStyle = '#ffcf8d';
      c.fillRect(x + 24, 520, 122, 170);
      c.globalAlpha = 1;
      for (let k = 0; k < 4; k++)
        if (r() > 0.4) {
          c.fillStyle = 'rgba(255,214,150,.7)';
          c.fillRect(x + 24 + (k % 2) * 66, 300 + Math.floor(k / 2) * 76, 44, 46);
        }
    }
    c.filter = 'blur(9px)';
    for (let i = 0; i < 26; i++) {
      c.fillStyle = [
        'rgba(255,170,90,.75)',
        'rgba(255,90,70,.7)',
        'rgba(150,215,255,.6)',
        'rgba(255,225,160,.7)',
      ][i % 4]!;
      c.beginPath();
      c.arc(r() * 1024, 560 + r() * 170, 9 + r() * 22, 0, 7);
      c.fill();
    }
    // wet road picks the lights up as long smears
    for (let i = 0; i < 30; i++) {
      const x = r() * 1024;
      const col = ['255,170,90', '255,90,70', '140,210,255', '255,215,150'][i % 4]!;
      const q = c.createLinearGradient(0, 770, 0, 1010);
      q.addColorStop(0, `rgba(${col},.5)`);
      q.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = q;
      c.fillRect(x, 770, 10 + r() * 34, 240);
    }
    c.filter = 'none';
  });
}
export function motorbike(body = 0xb9322a): THREE.Group {
  const g = new THREE.Group();
  const red = mat(body, 0.32, 0.2),
    blk = mat(0x16181c, 0.6),
    chr = mat(0xb9c0c6, 0.25, 0.85),
    seatM = mat(0x2b2320, 0.8);
  for (const x of [-0.6, 0.6]) {
    const w = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 36), blk), [
      x,
      0.28,
      0,
    ]);
    void w;
    add(g, new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 32), chr), [x, 0.28, 0]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI;
      rod(
        g,
        [x + Math.cos(a) * 0.2, 0.28 + Math.sin(a) * 0.2, 0],
        [x - Math.cos(a) * 0.2, 0.28 - Math.sin(a) * 0.2, 0],
        0.003,
        chr,
      );
    }
  }
  tube(
    g,
    [
      [-0.62, 0.56, 0],
      [-0.3, 0.56, 0],
      [0.02, 0.42, 0],
      [0.3, 0.5, 0],
      [0.46, 0.78, 0],
    ],
    0.075,
    red,
  );
  box(g, [0.72, 0.09, 0.2], seatM, [-0.3, 0.62, 0], 0, 0.04);
  box(g, [0.36, 0.2, 0.2], blk, [-0.02, 0.24, 0], 0, 0.05);
  rod(g, [0.6, 0.28, 0.06], [0.44, 0.86, 0.03], 0.018, chr);
  tube(
    g,
    [
      [0.36, 0.95, -0.28],
      [0.44, 0.92, -0.12],
      [0.45, 0.9, 0.12],
      [0.36, 0.95, 0.28],
    ],
    0.015,
    chr,
  );
  ball(g, 0.085, red, [0.5, 0.86, 0]);
  ball(g, 0.06, glowMat(0xfff0cc), [0.55, 0.86, 0]);
  const fd = add(
    g,
    new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 20, 2.1), red),
    [0.6, 0.28, 0],
  );
  fd.rotation.z = 0.5;
  const ra = add(
    g,
    new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 20, 2.1), red),
    [-0.6, 0.28, 0],
  );
  ra.rotation.z = 0.5;
  rod(g, [-0.15, 0.2, 0.13], [-0.85, 0.27, 0.13], 0.035, chr);
  for (const s of [-1, 1]) {
    rod(g, [0.4, 0.94, s * 0.2], [0.43, 1.12, s * 0.26], 0.007, chr);
    ball(g, 0.05, blk, [0.43, 1.14, s * 0.27], [0.3, 0.8, 1.1]);
  }
  return g;
}
export function stool(p: THREE.Object3D, at: V3, color: number, ry = 0) {
  const g = new THREE.Group();
  const m = mat(color, 0.42);
  cyl(g, 0.145, 0.16, 0.05, m, [0, 0.34, 0], 28);
  const t = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 32), m), [0, 0.355, 0]);
  t.rotation.x = PI / 2;
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    const l = box(
      g,
      [0.075, 0.36, 0.03],
      m,
      [Math.cos(a) * 0.165, 0, Math.sin(a) * 0.165],
      -a + PI / 2,
      0.012,
    );
    l.rotation.order = 'YXZ';
    l.rotation.x = -0.1;
  }
  const h = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.012, 6, 28), m), [0, 0.13, 0]);
  h.rotation.x = PI / 2;
  g.position.set(...at);
  g.rotation.y = ry;
  p.add(g);
  return g;
}
/** a glass of iced coffee, optionally with a phin dripping on top */
export function glass(p: THREE.Object3D, at: V3, phin: boolean, milk = true) {
  const g = new THREE.Group();
  const gl = new THREE.MeshStandardMaterial({
    color: 0xdfeff2,
    roughness: 0.08,
    transparent: true,
    opacity: 0.3,
    metalness: 0.1,
  });
  if (milk) cyl(g, 0.04, 0.038, 0.03, mat(0xf2e2c4, 0.4), [0, 0.006, 0], 18);
  cyl(g, 0.044, 0.041, phin ? 0.035 : 0.09, mat(0x3a1a0e, 0.25), [0, milk ? 0.036 : 0.006, 0], 18);
  const o = add(
    g,
    new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.15, 20, 1, true), gl),
    [0, 0.075, 0],
  );
  o.renderOrder = 3;
  if (phin) {
    const al = mat(0xc4c9cc, 0.28, 0.8);
    cyl(g, 0.075, 0.075, 0.008, al, [0, 0.152, 0]);
    cyl(g, 0.048, 0.043, 0.075, al, [0, 0.158, 0]);
    cyl(g, 0.052, 0.052, 0.012, al, [0, 0.232, 0]);
    ball(g, 0.012, mat(0x1e1e20), [0, 0.252, 0]);
  }
  g.position.set(...at);
  p.add(g);
  return g;
}

export function cafe(): Room {
  const root = new THREE.Group();
  const B = -4.4;
  const r = prng(17);
  const steel = mat(0xaab2b8, 0.32, 0.75),
    woodD = mat(0x5a3926, 0.6),
    woodL = mat(0x9a6a42, 0.62),
    blk = mat(0x1b1d22, 0.55),
    cream = mat(0xe9dfcc, 0.7),
    coral = mat(0xd8503c, 0.45);

  // floor: worn checker, wet by the door
  const chk = tex(
    1024,
    1024,
    (c) => {
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const d = (x + y) % 2;
          c.fillStyle = d ? '#2a3440' : '#8a8175';
          c.fillRect(x * 128, y * 128, 128, 128);
          c.fillStyle = `rgba(${d ? '120,140,160' : '60,48,40'},${r() * 0.16})`;
          c.fillRect(x * 128, y * 128, 128, 128);
          c.strokeStyle = 'rgba(14,18,24,.8)';
          c.lineWidth = 3;
          c.strokeRect(x * 128, y * 128, 128, 128);
        }
      for (let i = 0; i < 7000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.045)';
        c.fillRect(r() * 1024, r() * 1024, 3, 2);
      }
    },
    [4.5, 4],
  );
  plane(root, 18, 16, texMat(chk, 0.36), [0, F, 0], [-PI / 2, 0, 0]);

  // back wall: deep navy paint over white tile, doorway on the right
  const door: [number, number, number, number] = [2.55, F + 0.02, 4.75, 1.82];
  const paint = texMat(plaster('#27405c', '#15263b', '#48678a', 14), 0.92);
  wallWithHole(root, [-6, 6], [F, 4.2], door, paint, B);
  const tile = tex(
    512,
    512,
    (c) => {
      for (let y = 0; y < 8; y++)
        for (let x = -1; x < 5; x++) {
          const v = 206 + r() * 22;
          c.fillStyle = `rgb(${v},${v - 3},${v - 14})`;
          const X = x * 128 + (y % 2) * 64;
          c.fillRect(X + 2, y * 64 + 2, 124, 60);
          c.fillStyle = 'rgba(255,255,255,.3)';
          c.fillRect(X + 5, y * 64 + 5, 116, 4);
        }
      c.globalCompositeOperation = 'destination-over';
      c.fillStyle = '#75777a';
      c.fillRect(0, 0, 512, 512);
    },
    [1, 1],
  );
  const tiles = (x0: number, x1: number, h: number) => {
    const t = tile.clone();
    t.repeat.set((x1 - x0) / 0.62, h / 0.62);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    plane(root, x1 - x0, h, texMat(t, 0.22), [(x0 + x1) / 2, F + h / 2, B + 0.012]);
    box(root, [x1 - x0, 0.05, 0.05], coral, [(x0 + x1) / 2, F + h, B + 0.02]);
  };
  tiles(-5.6, door[0] - 0.06, 1.5);
  tiles(door[2] + 0.06, 5.6, 1.5);
  for (const s of [-1, 1]) {
    plane(root, 12, 5.02, paint, [s * 5.6, F + 2.51, 1.6], [0, (-s * PI) / 2, 0]);
    const t = tile.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(12 / 0.62, 1.5 / 0.62);
    t.needsUpdate = true;
    plane(root, 12, 1.5, texMat(t, 0.25), [s * 5.585, F + 0.75, 1.6], [0, (-s * PI) / 2, 0]);
    box(root, [0.05, 0.05, 12], coral, [s * 5.57, F + 1.5, 1.6]);
    contact(root, 1.2, 11, [s * 5.15, F + 0.01, 1], 0.55);
  }
  contact(root, 8.2, 1.3, [-1.6, F + 0.01, B + 0.4], 0.6);
  plane(root, 12, 12, mat(0x2f4358, 0.95), [0, 4.2, 1.6], [PI / 2, 0, 0]);

  // doorway to a rainy street: view plane, rain sheets, bike under the awning
  const vw = plane(
    root,
    6.2,
    5,
    new THREE.MeshBasicMaterial({ map: rainStreet(), toneMapped: false, fog: false }),
    [3.9, 0.95, B - 3.0],
  );
  vw.receiveShadow = false;
  plane(root, 5.4, 3, mat(0x1a222c, 0.18, 0.1), [3.7, F - 0.03, B - 1.5], [-PI / 2, 0, 0]);
  const rain: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const t = tex(
      512,
      512,
      (c) => {
        c.lineWidth = 1.6 - k * 0.3;
        for (let i = 0; i < 130; i++) {
          const x = r() * 512,
            y = r() * 512,
            l = 26 + r() * 44;
          c.strokeStyle = `rgba(205,228,250,${0.16 + r() * 0.34})`;
          for (const o of [0, -512]) {
            c.beginPath();
            c.moveTo(x, y + o);
            c.lineTo(x - l * 0.1, y + l + o);
            c.stroke();
          }
        }
      },
      [1.6 + k * 0.5, 1.2 + k * 0.4],
    );
    const m = plane(
      root,
      4.6,
      3.6,
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
        toneMapped: false,
      }),
      [3.7, 0.9, B - 0.55 - k * 0.75],
    );
    m.receiveShadow = false;
    rain.push(m);
  }
  const bike = motorbike();
  add(root, bike, [3.72, F, B - 0.42], PI + 0.18);
  contact(root, 1.9, 0.7, [3.72, F - 0.02, B - 0.42], 0.6);
  const [dx0, , dx1, dy1] = door;
  for (const x of [dx0, dx1]) box(root, [0.1, dy1 - F, 0.2], blk, [x, F, B]);
  box(root, [dx1 - dx0 + 0.1, 0.1, 0.2], blk, [(dx0 + dx1) / 2, dy1, B]);
  // rolling shutter pulled two thirds up, with its slats
  for (let i = 0; i < 7; i++)
    box(
      root,
      [dx1 - dx0 - 0.08, 0.064, 0.035],
      mat(0x5f7788, 0.45, 0.5),
      [(dx0 + dx1) / 2, dy1 - 0.07 - i * 0.07, B - 0.02],
      0,
      0.012,
    );
  cyl(root, 0.012, 0.012, 0.16, steel, [(dx0 + dx1) / 2, dy1 - 0.66, B]);

  // counter on the left with everything a cà phê stand needs
  const ct = new THREE.Group();
  box(ct, [2.5, 1.06, 0.62], mat(0x20344b, 0.7), [0, 0, 0], 0, 0.02);
  for (let i = 0; i < 11; i++)
    box(ct, [0.17, 0.84, 0.02], mat(0x2c4662, 0.65), [-1.12 + i * 0.224, 0.1, 0.315], 0, 0.008);
  box(ct, [2.66, 0.065, 0.76], woodL, [0, 1.06, 0.02], 0, 0.02);
  const mc = new THREE.Group();
  box(mc, [0.66, 0.34, 0.36], mat(0xc9cfd3, 0.26, 0.7), [0, 0.12, 0], 0, 0.045);
  box(mc, [0.7, 0.05, 0.42], blk, [0, 0, 0.02], 0, 0.015);
  box(mc, [0.62, 0.05, 0.38], coral, [0, 0.46, 0], 0, 0.02);
  for (const x of [-0.17, 0.17]) {
    cyl(mc, 0.045, 0.05, 0.05, blk, [x, 0.25, 0.2]);
    rod(mc, [x, 0.26, 0.22], [x, 0.24, 0.38], 0.015, woodD);
  }
  ball(mc, 0.022, glowMat(0x9ff0c0), [0.26, 0.36, 0.185]);
  for (let i = 0; i < 4; i++) cyl(mc, 0.05, 0.04, 0.07, cream, [-0.21 + i * 0.14, 0.51, 0]);
  add(ct, mc, [-0.66, 1.125, -0.02], 0.08);
  for (let i = 0; i < 3; i++) glass(ct, [0.02 + i * 0.17, 1.125, 0.16 - (i % 2) * 0.05], i !== 1);
  for (const [x, col] of [
    [0.66, 0x5a2d17],
    [0.86, 0xd9a24e],
    [1.06, 0x8a4a28],
  ] as const) {
    cyl(ct, 0.075, 0.075, 0.19, mat(col, 0.5), [x, 1.125, -0.06]);
    cyl(ct, 0.08, 0.08, 0.035, steel, [x, 1.315, -0.06]);
  }
  add(root, ct, [-3.35, F, B + 1.1], 0.1);
  contact(root, 3.3, 1.5, [-3.35, F + 0.014, B + 1.2], 0.75);
  // back-lit shelves
  const bot = [0xc04a34, 0x2f7f86, 0xe0a13e, 0x8c3b2e, 0xd9d2bd, 0x4b6fa0, 0xb86b34];
  const bottleG = new Map<number, THREE.Material>();
  bot.forEach((c) =>
    bottleG.set(
      c,
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.18,
        emissive: c,
        emissiveIntensity: 0.16,
      }),
    ),
  );
  for (const [i, y] of [0.98, 1.5].entries()) {
    box(root, [2.45, 0.05, 0.27], woodL, [-3.4, y, B + 0.15]);
    box(root, [2.36, 0.012, 0.02], glowMat(0xffd6a0), [-3.4, y - 0.013, B + 0.05]);
    plane(
      root,
      2.45,
      0.5,
      new THREE.MeshBasicMaterial({
        map: tex(8, 128, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 128);
          g.addColorStop(0, 'rgba(255,178,98,.75)');
          g.addColorStop(1, 'rgba(255,160,80,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, 8, 128);
        }),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
      [-3.4, y - 0.26, B + 0.025],
    ).receiveShadow = false;
    let x = -4.52;
    while (x < -2.32) {
      const k = r();
      const col = bot[Math.floor(r() * 7)]!,
        m = bottleG.get(col)!;
      if (k < 0.55) {
        const h = 0.24 + r() * 0.1,
          R = 0.036 + r() * 0.012;
        lathe(
          root,
          [
            [0, 0],
            [R, 0],
            [R, h * 0.58],
            [R * 0.36, h * 0.78],
            [R * 0.36, h],
            [0, h],
          ],
          m,
          [x, y + 0.05, B + 0.15],
          16,
        );
        cyl(root, R * 0.42, R * 0.42, 0.02, blk, [x, y + 0.05 + h, B + 0.15], 12);
        box(
          root,
          [R * 1.5, h * 0.24, 0.004],
          cream,
          [x, y + 0.05 + h * 0.2, B + 0.15 + R],
          0,
          0.001,
        );
        x += R * 2 + 0.035;
      } else if (k < 0.8) {
        for (let q = 0; q < 2 + (i % 2); q++)
          cyl(root, 0.052, 0.042, 0.058, cream, [x + 0.02, y + 0.05 + q * 0.05, B + 0.15], 18);
        x += 0.14;
      } else {
        cyl(root, 0.066, 0.066, 0.15, mat(0x6a3a20, 0.45), [x + 0.03, y + 0.05, B + 0.15], 20);
        cyl(root, 0.07, 0.07, 0.03, steel, [x + 0.03, y + 0.2, B + 0.15], 20);
        x += 0.17;
      }
    }
  }
  plant(root, [-4.35, 2.05, B + 0.2], {
    pot: 0xd8503c,
    leaf: [0x3f7d63, 0x5b9a76],
    n: 24,
    len: 0.62,
    wid: 0.085,
    bend: 2.7,
    potR: 0.11,
    potH: 0.16,
    seed: 11,
    spread: 1.2,
  });
  box(root, [2.45, 0.05, 0.27], woodL, [-3.4, 2.0, B + 0.15]);

  // neon: the one loud thing in the room
  const L = layout('CÀ PHÊ');
  const S = 0.52;
  const N = neon(
    root,
    L.strokes,
    S,
    [-(L.w * S) / 2 + 0.04, 1.12, B + 0.02],
    0xffd9cc,
    '#ff4a30',
    L.w * S,
    S * 1.32,
  );
  const cup: Stroke[] = [
    [
      [0, 0.5],
      [0.06, 0.12],
      [0.18, 0],
      [0.5, 0],
      [0.62, 0.12],
      [0.68, 0.5],
      [0, 0.5],
    ],
    arc(0.68, 0.3, 0.15, 0.13, 1.35, -1.5, 12),
    [
      [-0.1, -0.12],
      [0.78, -0.12],
    ],
  ];
  const steam: Stroke[] = [0.2, 0.48].map((x) =>
    Array.from(
      { length: 13 },
      (_, i) => [x + Math.sin(i * 0.55) * 0.055, 0.64 + i * 0.035] as [number, number],
    ),
  );
  neon(root, cup, 0.46, [1.42, 1.18, B + 0.02], 0xd8f4ff, '#37a9d8', 0.36, 0.3);
  const ST = neon(root, steam, 0.46, [1.42, 1.18, B + 0.02], 0xd8f4ff, '#37a9d8', 0.36, 0.45);
  // chalk price board under the sign
  const brd = tex(640, 300, (c) => {
    c.fillStyle = '#1c2227';
    c.fillRect(0, 0, 640, 300);
    const R = prng(4);
    for (let i = 0; i < 40; i++) {
      c.fillStyle = 'rgba(255,255,255,.022)';
      c.fillRect(R() * 640, R() * 300, 160, 14);
    }
    c.fillStyle = '#f0ead9';
    c.font = '600 50px "Segoe Print","Comic Sans MS",Arial,sans-serif';
    [
      ['Đen đá', '15'],
      ['Sữa đá', '20'],
      ['Bạc xỉu', '22'],
    ].forEach(([a, b], i) => {
      c.textAlign = 'left';
      c.fillText(a!, 44, 84 + i * 84);
      c.textAlign = 'right';
      c.fillStyle = '#ff9c7c';
      c.fillText(b!, 596, 84 + i * 84);
      c.fillStyle = '#f0ead9';
    });
  });
  box(root, [1.36, 0.68, 0.04], woodL, [-1.36, 0.28, B + 0.04]);
  plane(root, 1.27, 0.595, texMat(brd, 0.9), [-1.36, 0.62, B + 0.084]);

  contact(root, 5.4, 3.9, [0, F + 0.012, 0], 0.72);
  // drinks fridge beside the door: cool light against the coral
  const fr = new THREE.Group();
  box(fr, [0.86, 2.02, 0.6], mat(0xd9dee0, 0.35, 0.2), [0, 0, 0], 0, 0.04);
  box(fr, [0.72, 1.44, 0.02], glowMat(0xbfe9f2, 0.72), [0, 0.18, 0.296], 0, 0.01);
  box(fr, [0.8, 0.24, 0.03], coral, [0, 1.72, 0.295], 0, 0.02);
  for (let i = 0; i < 3; i++) ball(fr, 0.042, cream, [-0.16 + i * 0.16, 1.84, 0.31], [1, 1.3, 0.3]);
  const can = [0xd2412f, 0xf0b63d, 0x2e8b7d, 0xefe9da, 0x2f62a8, 0xe5773a];
  for (let s = 0; s < 4; s++) {
    const y = 0.24 + s * 0.345;
    box(fr, [0.7, 0.015, 0.05], steel, [0, y - 0.015, 0.32], 0, 0.004);
    for (let i = 0; i < 7; i++) {
      const c = can[(s * 2 + Math.floor(i / 2)) % 6]!;
      if (s % 2) {
        cyl(fr, 0.038, 0.038, 0.15, mat(c, 0.3, 0.2), [-0.29 + i * 0.097, y, 0.325], 14);
      } else {
        cyl(fr, 0.034, 0.036, 0.15, mat(c, 0.25), [-0.29 + i * 0.097, y, 0.325], 14);
        cyl(fr, 0.013, 0.03, 0.07, mat(c, 0.25), [-0.29 + i * 0.097, y + 0.15, 0.325], 12);
      }
    }
  }
  const gls = new THREE.MeshStandardMaterial({
    color: 0xcdeef5,
    transparent: true,
    opacity: 0.12,
    roughness: 0.05,
  });
  const gp = plane(fr, 0.72, 1.44, gls, [0, 0.9, 0.375]);
  gp.renderOrder = 4;
  for (const x of [-0.375, 0.375]) box(fr, [0.05, 1.5, 0.05], steel, [x, 0.15, 0.36]);
  rod(fr, [0.31, 0.7, 0.42], [0.31, 1.15, 0.42], 0.014, blk);
  add(root, fr, [1.98, F, B + 0.42], -0.04);
  contact(root, 1.5, 1.3, [1.98, F + 0.014, B + 0.5], 0.75);
  halo(root, 2.1, 0x9fe2f5, [1.98, F + 1, B + 0.9], 0.13);
  point(root, 0xa8e6f5, 3.4, 3.4, [2.0, 0.35, B + 1.2], 1.5);

  // plastic stools and a low table by the right wall
  const red = 0xc93a2c,
    blu = 0x2f6da8;
  for (let i = 0; i < 6; i++)
    stool(root, [-5.02, F + i * 0.085, -2.35], i % 2 ? red : blu, i * 0.12);
  stool(root, [5.05, F, -3.55], red, 0.4);
  stool(root, [4.15, F, -2.75], blu, 0.8);
  const lt = new THREE.Group();
  box(lt, [0.62, 0.035, 0.62], steel, [0, 0.46, 0]);
  for (const x of [-0.27, 0.27])
    for (const z of [-0.27, 0.27]) rod(lt, [x, 0.46, z], [x * 0.85, 0, z * 0.85], 0.014, steel);
  glass(lt, [-0.1, 0.495, 0.08], true);
  glass(lt, [0.14, 0.495, -0.06], false);
  add(root, lt, [4.86, F, -2.85], 0.3);
  contact(root, 1.9, 1.8, [4.72, F + 0.013, -3.0], 0.6);
  contact(root, 0.9, 0.9, [-5.02, F + 0.013, -2.35], 0.65);
  // right wall posters
  const poster = (bg: string, fg: string, k: number) =>
    tex(300, 420, (c) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, 300, 420);
      c.fillStyle = fg;
      if (k) {
        c.beginPath();
        c.arc(150, 170, 92, 0, 7);
        c.fill();
        c.fillStyle = bg;
        c.beginPath();
        c.moveTo(98, 150);
        c.lineTo(202, 150);
        c.lineTo(186, 238);
        c.lineTo(114, 238);
        c.fill();
      } else for (let i = 0; i < 7; i++) c.fillRect(34, 50 + i * 38, 232 - i * 26, 20);
      c.fillStyle = fg;
      c.fillRect(60, 330, 180, 14);
      c.fillRect(90, 356, 120, 9);
    });
  plane(
    root,
    0.72,
    1,
    texMat(poster('#e9dcc0', '#c4432f', 1)),
    [5.57, 1.42, -3.0],
    [0, -PI / 2, 0],
  );
  plane(
    root,
    0.72,
    1,
    texMat(poster('#d8793f', '#1d2f45', 0)),
    [5.57, 1.36, -1.9],
    [0, -PI / 2, 0],
  );

  // enamel pendants: one low over the table, two over the bar
  const pend = (x: number, y: number, z: number, s: number, col: number) => {
    const g = new THREE.Group();
    rod(g, [0, 0.4, 0], [0, 3, 0], 0.009 / s, blk);
    const out: [number, number][] = [
      [0.055, 0.42],
      [0.07, 0.3],
      [0.15, 0.25],
      [0.36, 0.1],
      [0.46, 0.0],
    ];
    const m = mat(col, 0.35);
    m.side = THREE.DoubleSide;
    lathe(g, out, m, [0, 0, 0], 48);
    lathe(
      g,
      out.map(([a, b]) => [a - 0.012, b - 0.012]),
      new THREE.MeshBasicMaterial({ color: 0xffe3b4, side: THREE.BackSide, toneMapped: false }),
      [0, 0, 0],
      48,
    );
    ball(g, 0.075, glowMat(0xfff2d2, 1.2), [0, 0.09, 0]);
    const t = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.012, 8, 56), cream), [0, 0, 0]);
    t.rotation.x = PI / 2;
    g.scale.setScalar(s);
    g.position.set(x, y, z);
    root.add(g);
    return g;
  };
  const P0 = pend(0, 2.62, -0.35, 0.92, 0xd8503c);
  const h0 = halo(root, 1.5, 0xffc27a, [0, 2.66, -0.3], 0.4);
  for (const x of [-3.95, -2.85]) {
    pend(x, 1.42, B + 1.25, 0.36, 0xe9dfcc);
    halo(root, 0.95, 0xffb765, [x, 1.4, B + 1.27], 0.5);
  }
  point(root, 0xffbf78, 4.2, 3.4, [-3.4, 1.3, B + 1.35], 1.6);

  point(root, 0x5f8fd0, 9, 7, [0, 2.7, -1.6], 1.3);
  for (const s of [-1, 1]) point(root, 0xffb27a, 3.6, 4.6, [s * 4.6, 1.5, 0.2], 1.4);
  root.add(new THREE.HemisphereLight(0xb9cbe6, 0x4a3a38, 0.4));
  const spot = new THREE.SpotLight(0xffe6c0, 13, 9.5, PI * 0.36, 0.78, 1.45);
  spot.position.set(0, 2.72, -0.2);
  spot.target.position.set(0, 0, -0.12);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.95;
  spot.shadow.camera.far = 7.5;
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.022;
  root.add(spot, spot.target);
  point(root, 0xffe6cc, 6, 6, [0, 0.7, 3.5], 1.45);
  const nl = point(root, 0xff5a3c, 6.5, 4.6, [0, 1.35, B + 0.75], 1.4);
  point(root, 0x8fb8e8, 2.4, 3.6, [3.7, 0.7, B + 0.7], 1.4);
  const rimL = new THREE.DirectionalLight(0xff7a58, 0.5);
  rimL.position.set(-0.6, 1.8, -4);
  root.add(rimL);
  return {
    root,
    bg: 0x141f2c,
    fog: [0x141f2c, 14, 32],
    exposure: 1.12,
    felt: ['#2f6d92', '#1f506f', '#143850'],
    rail: 0x3a2a22,
    tick(t, dt) {
      rain.forEach((m, i) => {
        const x = (m.material as THREE.MeshBasicMaterial).map!;
        x.offset.y = (x.offset.y + dt * (2.1 - i * 0.35)) % 1;
      });
      const k = t % 11 > 10.72 ? (Math.sin(t * 90) > 0 ? 0.35 : 1) : 1;
      N.halo.opacity = 0.8 * k;
      N.tube.color.setHex(0xffd9cc).multiplyScalar(0.45 + 0.55 * k);
      nl.intensity = 6.5 * (0.3 + 0.7 * k);
      ST.halo.opacity = 0.5 + Math.sin(t * 1.8) * 0.3;
      P0.rotation.z = Math.sin(t * 0.7) * 0.01;
      h0.material.opacity = 0.34;
    },
  };
}
