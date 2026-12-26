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

/** cement encaustic tile, the pattern found in old Saigon houses */
function cementTile(): THREE.CanvasTexture {
  return tex(
    512,
    512,
    (c) => {
      c.fillStyle = '#d9c7a4';
      c.fillRect(0, 0, 512, 512);
      const petal = (cx: number, cy: number, a: number, len: number, w: number, col: string) => {
        c.save();
        c.translate(cx, cy);
        c.rotate(a);
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(w, -len * 0.5, 0, -len);
        c.quadraticCurveTo(-w, -len * 0.5, 0, 0);
        c.fill();
        c.restore();
      };
      for (const [cx, cy] of [
        [128, 128],
        [384, 128],
        [128, 384],
        [384, 384],
      ] as const) {
        c.fillStyle = '#2f5a5c';
        c.beginPath();
        c.arc(cx, cy, 104, 0, 7);
        c.fill();
        c.fillStyle = '#d9c7a4';
        c.beginPath();
        c.arc(cx, cy, 92, 0, 7);
        c.fill();
        for (let i = 0; i < 8; i++)
          petal(cx, cy, (i * Math.PI) / 4, 84, i % 2 ? 20 : 30, i % 2 ? '#2f5a5c' : '#a2452f');
        c.fillStyle = '#e8d9b8';
        c.beginPath();
        c.arc(cx, cy, 14, 0, 7);
        c.fill();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          petal(cx + Math.cos(a) * 178, cy + Math.sin(a) * 178, a - Math.PI / 2, 66, 26, '#a2452f');
        }
      }
      c.strokeStyle = 'rgba(60,40,26,.55)';
      c.lineWidth = 3;
      for (const k of [0, 256, 512]) {
        c.beginPath();
        c.moveTo(k, 0);
        c.lineTo(k, 512);
        c.moveTo(0, k);
        c.lineTo(512, k);
        c.stroke();
      }
      c.fillStyle = 'rgba(74,58,50,.38)';
      c.fillRect(0, 0, 512, 512);
      const r = prng(9);
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(40,24,14,.06)' : 'rgba(255,244,220,.06)';
        c.fillRect(r() * 512, r() * 512, 2, 2);
      }
    },
    [9, 8],
  );
}
/** the street at night, seen through the window grille */
function nightStreet(): THREE.CanvasTexture {
  return tex(1536, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#0d1c3f');
    g.addColorStop(0.45, '#1f3f74');
    g.addColorStop(0.72, '#4a6a92');
    g.addColorStop(1, '#6b7f95');
    c.fillStyle = g;
    c.fillRect(0, 0, 1536, 1024);
    const r = prng(21);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(235,242,255,${0.25 + r() * 0.6})`;
      c.beginPath();
      c.arc(r() * 1536, r() * 420, 0.8 + r() * 1.8, 0, 7);
      c.fill();
    }
    const m = c.createRadialGradient(520, 330, 20, 520, 330, 270);
    m.addColorStop(0, 'rgba(255,246,218,.75)');
    m.addColorStop(0.2, 'rgba(210,222,240,.28)');
    m.addColorStop(1, 'rgba(180,205,240,0)');
    c.fillStyle = m;
    c.fillRect(210, 20, 640, 620);
    c.fillStyle = '#fff3d2';
    c.beginPath();
    c.arc(520, 330, 54, 0, 7);
    c.fill();
    c.fillStyle = 'rgba(214,196,158,.5)';
    for (const [x, y, q] of [
      [502, 316, 11],
      [536, 342, 14],
      [528, 306, 7],
      [496, 348, 7],
    ] as const) {
      c.beginPath();
      c.arc(x, y, q, 0, 7);
      c.fill();
    }
    // far blocks
    for (let i = 0; i < 26; i++) {
      const x = i * 62 - 20,
        h = 150 + r() * 260;
      c.fillStyle = '#26416a';
      c.fillRect(x, 800 - h, 58, 500);
      for (let y = 814 - h; y < 800; y += 20)
        for (let k = 8; k < 50; k += 15)
          if (r() > 0.62) {
            c.fillStyle = r() > 0.3 ? 'rgba(255,205,130,.75)' : 'rgba(190,220,255,.6)';
            c.fillRect(x + k, y, 7, 9);
          }
    }
    // tube houses across the street
    let x = -30;
    const cols = ['#1b2c4a', '#20304a', '#17263f', '#243450'];
    while (x < 1536) {
      const w = 130 + r() * 90,
        h = 260 + r() * 190,
        top = 1024 - h;
      c.fillStyle = cols[Math.floor(r() * 4)]!;
      c.fillRect(x, top, w - 6, h);
      c.fillStyle = '#101c33';
      c.fillRect(x - 6, top - 12, w + 6, 14);
      for (let fl = 0; fl < 4; fl++) {
        const y = top + 34 + fl * 98;
        const lit = r() > 0.42;
        const ww = w * 0.6;
        c.fillStyle = lit ? '#ffc877' : '#0f1b31';
        c.fillRect(x + w * 0.17, y, ww, 52);
        if (lit) {
          c.fillStyle = 'rgba(120,60,24,.5)';
          c.fillRect(x + w * 0.17, y, ww * 0.24, 52);
        }
        c.strokeStyle = '#101c33';
        c.lineWidth = 4;
        c.strokeRect(x + w * 0.17, y, ww, 52);
        c.beginPath();
        c.moveTo(x + w * 0.17 + ww / 2, y);
        c.lineTo(x + w * 0.17 + ww / 2, y + 52);
        c.stroke();
        c.fillRect(x + 4, y + 66, w - 14, 3);
        c.lineWidth = 2;
        for (let q = 8; q < w - 14; q += 9) {
          c.beginPath();
          c.moveTo(x + q, y + 52);
          c.lineTo(x + q, y + 68);
          c.stroke();
        }
      }
      x += w;
    }
    // power lines, because it is Saigon
    c.strokeStyle = 'rgba(8,14,28,.9)';
    c.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.moveTo(0, 430 + i * 15);
      c.quadraticCurveTo(620, 540 + i * 20, 1536, 400 + i * 13);
      c.stroke();
    }
  });
}
function photo(seed: number): THREE.CanvasTexture {
  return tex(256, 320, (c) => {
    const r = prng(seed);
    const pal = [
      ['#c9b28a', '#5c4630'],
      ['#a9b7ae', '#33463f'],
      ['#d6b48e', '#6d3b2a'],
      ['#b9c3cc', '#3a4654'],
    ][seed % 4]!;
    c.fillStyle = '#efe6d2';
    c.fillRect(0, 0, 256, 320);
    const g = c.createLinearGradient(0, 26, 0, 294);
    g.addColorStop(0, pal[0]!);
    g.addColorStop(1, '#8d7a5e');
    c.fillStyle = g;
    c.fillRect(24, 26, 208, 268);
    const person = (x: number, s: number) => {
      c.fillStyle = pal[1]!;
      c.beginPath();
      c.ellipse(x, 300, 46 * s, 96 * s, 0, Math.PI, 0);
      c.fill();
      c.fillStyle = '#e6c7a2';
      c.beginPath();
      c.arc(x, 192 - (s - 1) * 60, 27 * s, 0, 7);
      c.fill();
      c.fillStyle = '#2b2019';
      c.beginPath();
      c.arc(x, 182 - (s - 1) * 60, 28 * s, Math.PI, 0);
      c.fill();
    };
    if (seed % 2) {
      person(90, 1.08);
      person(164, 1);
      if (seed % 3) person(128, 0.68);
    } else person(128, 1.3 + r() * 0.1);
  });
}
function frame(
  p: THREE.Object3D,
  w: number,
  h: number,
  at: V3,
  t: THREE.Texture,
  wood: THREE.Material,
  rz = 0,
) {
  const g = new THREE.Group();
  const b = 0.045;
  box(g, [w + b * 2, b, 0.05], wood, [0, h / 2, 0]);
  box(g, [w + b * 2, b, 0.05], wood, [0, -h / 2 - b, 0]);
  box(g, [b, h, 0.05], wood, [-w / 2 - b / 2, -h / 2, 0]);
  box(g, [b, h, 0.05], wood, [w / 2 + b / 2, -h / 2, 0]);
  plane(g, w, h, texMat(t, 0.5), [0, 0, 0.006]);
  contact(g, w + 0.42, h + 0.42, [0.03, -0.07, -0.026], 0.42, [0, 0, 0]);
  g.position.set(...at);
  g.rotation.z = rz;
  p.add(g);
  return g;
}
/** pleated cloth: a sheet whose depth follows a sine, wider at the hem */
function curtain(p: THREE.Object3D, w: number, h: number, at: V3, color: number, seed: number) {
  const g = new THREE.PlaneGeometry(w, h, 90, 18);
  const a = g.attributes.position!;
  const r = prng(seed);
  const ph = r() * 6;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i);
    const t = 0.5 - y / h;
    const k = (x / w + 0.5) * Math.PI * 2 * 6.5 + ph + Math.sin(t * 2.2) * 0.5;
    a.setXYZ(
      i,
      x * (0.84 + 0.18 * t),
      y,
      Math.sin(k) * (0.04 + 0.025 * t) + Math.sin(k * 0.5) * 0.02,
    );
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide }),
  );
  m.position.set(...at);
  m.receiveShadow = true;
  p.add(m);
  return m;
}

export function living(): Room {
  const root = new THREE.Group();
  const B = -4.4;
  const wood = mat(0x5b3322, 0.55),
    woodDk = mat(0x3a1f16, 0.6),
    woodLt = mat(0x8a5532, 0.6),
    brass = mat(0xc89a52, 0.34, 0.7),
    cream = mat(0xeadfc8, 0.8),
    black = mat(0x1d1a19, 0.5);

  // shell
  plane(root, 18, 16, texMat(cementTile(), 0.5), [0, F, 0], [-Math.PI / 2, 0, 0]);
  const wallTex = plaster('#4a6c86', '#223c55', '#7f9db0', 4);
  const wallM = texMat(wallTex, 0.93);
  const W: [number, number, number, number] = [-1.42, 0.42, 1.42, 2.5];
  wallWithHole(root, [-6, 6], [F, 3.4], W, wallM, B);
  for (const s of [-1, 1])
    plane(root, 12, 4.22, wallM, [s * 5.6, F + 2.11, 1.6], [0, (-s * Math.PI) / 2, 0]);
  plane(root, 12, 12, mat(0xd8ccb2, 0.95), [0, 3.4, 1.6], [Math.PI / 2, 0, 0]);
  // wainscot in real panels, chair rail, skirting, cornice
  box(root, [11.2, 1.12, 0.05], wood, [0, F, B + 0.02]);
  for (let i = 0; i < 12; i++) {
    const x = -5.13 + i * 0.933;
    box(root, [0.78, 0.74, 0.03], mat(0x6d3f29, 0.55), [x, F + 0.22, B + 0.055], 0, 0.012);
    box(root, [0.64, 0.6, 0.02], wood, [x, F + 0.29, B + 0.075], 0, 0.01);
  }
  box(root, [11.2, 0.07, 0.12], woodLt, [0, F + 1.12, B + 0.05]);
  box(root, [11.2, 0.15, 0.09], woodDk, [0, F, B + 0.05]);
  box(root, [11.2, 0.24, 0.1], cream, [0, 3.22, B + 0.05]);
  {
    const cm = mat(0xa89a86, 0.95);
    cm.emissive.setHex(0x2a2622);
    plane(root, 12, 12, cm, [0, 3.39, 1.6], [Math.PI / 2, 0, 0]);
  }
  for (const s of [-1, 1]) {
    box(root, [0.05, 1.12, 11], wood, [s * 5.58, F, 1.1]);
    box(root, [0.12, 0.07, 11], woodLt, [s * 5.55, F + 1.12, 1.1]);
    contact(root, 1.4, 11, [s * 5.1, F + 0.01, 1], 0.5);
  }
  contact(root, 12.4, 1.5, [0, F + 0.01, B + 0.45], 0.62);
  contact(root, 13, 2.3, [0, 3.15, B + 0.012], 0.35, [0, 0, 0]);

  // window: real depth between grille, sill and the street outside
  const view = plane(
    root,
    6.4,
    4.27,
    new THREE.MeshBasicMaterial({
      map: nightStreet(),
      toneMapped: false,
      fog: false,
      color: 0xd8e2f2,
    }),
    [0.1, 1.42, B - 1.5],
  );
  view.receiveShadow = false;
  const [x0, y0, x1, y1] = W,
    cw = x1 - x0,
    ch = y1 - y0;
  for (const x of [x0, x1]) box(root, [0.1, ch + 0.2, 0.24], cream, [x, y0 - 0.1, B]);
  box(root, [cw + 0.2, 0.1, 0.24], cream, [0, y1, B]);
  box(root, [cw + 0.36, 0.07, 0.36], cream, [0, y0 - 0.07, B + 0.05]);
  box(root, [0.07, ch, 0.1], cream, [0, y0, B - 0.03]);
  const iron = mat(0x23333a, 0.5, 0.4);
  for (let i = 1; i < 14; i++) {
    if (i === 7) continue;
    rod(root, [x0 + (cw * i) / 14, y0, B - 0.07], [x0 + (cw * i) / 14, y1, B - 0.07], 0.0085, iron);
  }
  for (const y of [y0 + 0.42, y1 - 0.42])
    rod(root, [x0, y, B - 0.07], [x1, y, B - 0.07], 0.011, iron);
  for (const cx of [x0 + cw / 4, x1 - cw / 4])
    for (const [rx, ry] of [
      [0.33, 0.33],
      [0.2, 0.2],
    ] as const) {
      const pts: V3[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * rx, (y0 + y1) / 2 + Math.sin(a) * ry, B - 0.065]);
      }
      tube(root, pts, 0.011, iron, 60, true);
    }
  // open shutters folded back inside would hide the wall, so cloth it is
  rod(root, [-2.15, 2.66, B + 0.17], [2.15, 2.66, B + 0.17], 0.022, brass);
  for (const s of [-1, 1]) ball(root, 0.05, brass, [s * 2.18, 2.66, B + 0.17]);
  curtain(root, 0.72, 2.62, [-1.68, 1.34, B + 0.17], 0xc25e36, 2);
  curtain(root, 0.72, 2.62, [1.68, 1.34, B + 0.17], 0xc25e36, 7);
  for (const s of [-1, 1])
    box(root, [0.62, 0.06, 0.2], mat(0xe3a45d, 0.8), [s * 1.7, 0.98, B + 0.17]);
  // sill life: a radio and a small herb pot
  const radio = new THREE.Group();
  box(radio, [0.42, 0.24, 0.12], mat(0xb8432f, 0.45), [0, 0, 0], 0, 0.03);
  box(radio, [0.2, 0.15, 0.01], mat(0x2a2422, 0.8), [-0.08, 0.045, 0.062]);
  for (const y of [0.15, 0.09])
    cyl(radio, 0.022, 0.022, 0.02, cream, [0.13, y, 0.06]).rotation.x = Math.PI / 2;
  rod(radio, [0.17, 0.24, 0], [0.33, 0.58, 0], 0.005, brass);
  add(root, radio, [-0.72, y0, B + 0.1], 0.16);
  plant(root, [0.82, y0, B + 0.1], {
    pot: 0xe6d8bd,
    leaf: [0x5f9a55, 0x7db563, 0x47824a],
    n: 16,
    len: 0.27,
    wid: 0.075,
    bend: 1,
    potR: 0.085,
    potH: 0.13,
    seed: 3,
    spread: 0.8,
  });

  // left: family shelf with an old television
  const sh = new THREE.Group();
  const SW = 1.95,
    SD = 0.44;
  for (const x of [-SW / 2, SW / 2]) box(sh, [0.055, 2.62, SD], wood, [x, 0, 0]);
  box(sh, [SW, 2.62, 0.02], woodDk, [0, 0, -SD / 2 + 0.01]);
  const lv = [0.06, 0.78, 1.62, 2.12, 2.62];
  for (const y of lv) box(sh, [SW + 0.05, 0.05, SD + 0.02], woodLt, [0, y, 0]);
  for (const x of [-0.49, 0.49]) {
    box(sh, [0.92, 0.64, 0.035], woodLt, [x, 0.12, SD / 2]);
    ball(sh, 0.024, brass, [x * 0.2, 0.46, SD / 2 + 0.03]);
  }
  // TV
  const tv = new THREE.Group();
  box(tv, [0.98, 0.72, 0.36], mat(0x7a4a2c, 0.45), [0, 0.04, 0], 0, 0.05);
  box(tv, [0.72, 0.6, 0.03], black, [-0.1, 0.1, 0.18], 0, 0.03);
  const scr = tex(256, 208, () => {});
  const sc = (scr.image as HTMLCanvasElement).getContext('2d')!;
  const drawTv = (t: number) => {
    sc.fillStyle = '#2f7a4b';
    sc.fillRect(0, 0, 256, 208);
    for (let i = 0; i < 8; i += 2) {
      sc.fillStyle = '#37895600';
      sc.fillStyle = '#378956';
      sc.fillRect(((((i * 40 - t * 14) % 320) + 320) % 320) - 40, 40, 40, 168);
    }
    sc.fillStyle = '#8fb0c9';
    sc.fillRect(0, 0, 256, 40);
    sc.fillStyle = '#5a7892';
    for (let i = 0; i < 60; i++) sc.fillRect((i * 37) % 256, 6 + ((i * 11) % 30), 4, 4);
    sc.strokeStyle = 'rgba(255,255,255,.8)';
    sc.lineWidth = 3;
    const cx = 128 - Math.sin(t * 0.3) * 60;
    sc.beginPath();
    sc.ellipse(cx, 130, 46, 26, 0, 0, 7);
    sc.moveTo(cx, 40);
    sc.lineTo(cx, 208);
    sc.stroke();
    for (let i = 0; i < 9; i++) {
      const x = (((i * 53 + Math.sin(t * 0.9 + i) * 26 + t * (i % 2 ? 5 : -4)) % 256) + 256) % 256,
        y = 66 + ((i * 41) % 118) + Math.cos(t + i * 2) * 7;
      sc.fillStyle = i % 2 ? '#e2402f' : '#f7f4ea';
      sc.fillRect(x, y, 7, 11);
      sc.fillStyle = '#3a2a22';
      sc.fillRect(x + 1, y + 11, 5, 6);
    }
    sc.fillStyle = '#fff';
    sc.beginPath();
    sc.arc(128 + Math.sin(t * 1.3) * 90, 120 + Math.cos(t * 1.7) * 40, 3.5, 0, 7);
    sc.fill();
    scr.needsUpdate = true;
  };
  drawTv(2);
  const sg = new THREE.PlaneGeometry(0.62, 0.5, 14, 14),
    sa = sg.attributes.position!;
  for (let i = 0; i < sa.count; i++) {
    const x = sa.getX(i) / 0.31,
      y = sa.getY(i) / 0.25;
    sa.setZ(i, 0.035 * (1 - 0.5 * (x * x + y * y)));
  }
  sg.computeVertexNormals();
  const screen = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: scr, toneMapped: false }));
  screen.position.set(-0.1, 0.4, 0.2);
  tv.add(screen);
  for (const y of [0.56, 0.42]) {
    const k = cyl(tv, 0.045, 0.045, 0.03, brass, [0.37, y, 0.19]);
    k.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 5; i++) box(tv, [0.12, 0.012, 0.01], black, [0.37, 0.14 + i * 0.035, 0.182]);
  add(sh, tv, [0.02, 0.8, 0.02]);
  rod(sh, [0.02, 1.6, 0.05], [-0.02, 1.6, 0.05], 0.01, black);
  // books + objects on the upper shelves
  const r = prng(12);
  const bk = [0xb5472f, 0xe0b15a, 0x2f5f6b, 0xe9dcc0, 0x7d2f35, 0x3f6f57, 0xd57a3e, 0x46506e];
  let bx = -0.88;
  while (bx < -0.12) {
    const w = 0.035 + r() * 0.035,
      h = 0.24 + r() * 0.13;
    const b = box(
      sh,
      [w, h, 0.24],
      mat(bk[Math.floor(r() * bk.length)]!, 0.75),
      [bx + w / 2, 1.67, 0.04],
      0,
      0.006,
    );
    if (r() > 0.88) b.rotation.z = -0.12;
    bx += w + 0.004;
  }
  lathe(
    sh,
    [
      [0, 0],
      [0.07, 0],
      [0.12, 0.08],
      [0.125, 0.16],
      [0.06, 0.27],
      [0.05, 0.33],
      [0.075, 0.36],
      [0.06, 0.36],
      [0.04, 0.33],
      [0, 0.32],
    ],
    mat(0xdfe7e4, 0.28),
    [0.16, 1.67, 0.04],
  );
  const blue = mat(0x2b5f95, 0.35);
  for (const y of [0.1, 0.19]) {
    const t = add(
      sh,
      new THREE.Mesh(new THREE.TorusGeometry(y < 0.15 ? 0.122 : 0.118, 0.006, 6, 32), blue),
      [0.16, 1.67 + y, 0.04],
    );
    t.rotation.x = Math.PI / 2;
  }
  // thermos, the floral kind every family owned
  const th = new THREE.Group();
  cyl(
    th,
    0.085,
    0.09,
    0.28,
    texMat(
      tex(256, 128, (c) => {
        c.fillStyle = '#c33a2c';
        c.fillRect(0, 0, 256, 128);
        for (const x of [40, 130, 215]) {
          for (let i = 0; i < 6; i++) {
            const a = i * 1.047;
            c.fillStyle = '#ffe1cc';
            c.beginPath();
            c.arc(x + Math.cos(a) * 13, 62 + Math.sin(a) * 13, 10, 0, 7);
            c.fill();
          }
          c.fillStyle = '#f0b03f';
          c.beginPath();
          c.arc(x, 62, 8, 0, 7);
          c.fill();
        }
      }),
      0.35,
    ),
    [0, 0, 0],
  );
  cyl(th, 0.055, 0.085, 0.05, brass, [0, 0.28, 0]);
  cyl(th, 0.05, 0.055, 0.06, mat(0xc33a2c, 0.35), [0, 0.33, 0]);
  add(sh, th, [0.45, 1.67, 0.05]);
  const f1 = frame(sh, 0.2, 0.25, [0.76, 1.85, 0.04], photo(1), brass);
  f1.rotation.x = -0.1;
  for (let i = 0; i < 4; i++)
    box(
      sh,
      [0.46 - i * 0.02, 0.055, 0.3],
      mat(bk[(i * 3 + 1) % 8]!, 0.75),
      [-0.62 + i * 0.012, 2.17 + i * 0.056, 0.02],
      i % 2 ? 0.06 : -0.05,
      0.006,
    );
  ball(sh, 0.13, mat(0x2f6f8f, 0.4), [0.02, 2.37, 0.02]);
  const ring = add(
    sh,
    new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.009, 8, 40, 4.4), brass),
    [0.02, 2.37, 0.02],
  );
  ring.rotation.z = 2.2;
  cyl(sh, 0.05, 0.08, 0.06, brass, [0.02, 2.17, 0.02]);
  box(sh, [0.5, 0.26, 0.28], mat(0xb98a55, 0.85), [0.62, 2.17, 0.02], 0, 0.02);
  plant(sh, [-0.68, 2.67, 0], {
    pot: 0xe6d8bd,
    leaf: [0x4d8a50, 0x6fae5d],
    n: 22,
    len: 0.44,
    wid: 0.09,
    bend: 2.5,
    potR: 0.13,
    potH: 0.18,
    seed: 8,
    spread: 1.15,
  });
  add(root, sh, [-3.5, F, B + 0.3], 0.1);
  contact(root, 2.9, 1.5, [-3.45, F + 0.014, B + 0.55], 0.75);
  contact(root, 2.6, 3.2, [-3.42, F + 1.35, B + 0.078], 0.4, [0, 0, 0]);
  const tvLight = point(root, 0x9fd0e8, 1.6, 3, [-3.2, 0.45, -3.2], 1.6);

  // standing fan, oscillating
  const fan = new THREE.Group();
  const fg = mat(0x7fb0ae, 0.4, 0.15);
  cyl(fan, 0.2, 0.24, 0.06, fg, [0, 0, 0]);
  cyl(fan, 0.022, 0.026, 1.52, mat(0xd8d8d0, 0.3, 0.6), [0, 0.05, 0]);
  box(fan, [0.12, 0.16, 0.1], fg, [0, 0.98, 0.02], 0, 0.02);
  const head = new THREE.Group();
  head.position.y = 1.66;
  fan.add(head);
  const motor = add(
    head,
    new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.14, 6, 18), fg),
    [0, 0, -0.1],
  );
  motor.rotation.x = Math.PI / 2;
  const cage = mat(0xe8e6dc, 0.35, 0.5);
  for (const [R, z] of [
    [0.36, 0.11],
    [0.36, 0.06],
    [0.22, 0.165],
    [0.09, 0.19],
  ] as const)
    add(head, new THREE.Mesh(new THREE.TorusGeometry(R, 0.0075, 6, 48), cage), [0, 0, z]);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    tube(
      head,
      [
        [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.19],
        [Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.165],
        [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.085],
        [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0],
      ],
      0.0035,
      cage,
      10,
    );
  }
  const blades = new THREE.Group();
  blades.position.z = 0.09;
  head.add(blades);
  const bladeM = new THREE.MeshStandardMaterial({
    color: 0x9fd2cf,
    roughness: 0.3,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Shape();
    s.moveTo(0.02, 0.03);
    s.bezierCurveTo(0.12, 0.2, 0.3, 0.17, 0.31, 0.02);
    s.bezierCurveTo(0.29, -0.09, 0.12, -0.06, 0.02, -0.03);
    const b = new THREE.Mesh(new THREE.ShapeGeometry(s, 10), bladeM);
    b.rotation.set(0.3, 0, (i * Math.PI * 2) / 3);
    blades.add(b);
  }
  ball(blades, 0.05, brass, [0, 0, 0.03]);
  add(root, fan, [2.78, F, B + 0.8]);
  contact(root, 0.95, 0.95, [2.45, F + 0.014, B + 0.75], 0.65);

  // right: gallery of family photos, day calendar, armchair, floor lamp
  const g1 = mat(0x3f2418, 0.45);
  frame(root, 0.44, 0.55, [2.84, 1.86, B + 0.035], photo(3), g1);
  frame(root, 0.34, 0.42, [3.36, 1.9, B + 0.035], photo(2), brass, 0.015);
  frame(root, 0.34, 0.42, [3.36, 1.36, B + 0.035], photo(5), g1, -0.02);
  frame(root, 0.54, 0.42, [3.98, 1.9, B + 0.035], photo(7), g1);
  const cal = tex(256, 384, (c) => {
    c.fillStyle = '#b32d23';
    c.fillRect(0, 0, 256, 384);
    c.fillStyle = '#f0c25a';
    c.beginPath();
    c.arc(128, 66, 38, 0, 7);
    c.fill();
    c.fillStyle = '#b32d23';
    c.beginPath();
    c.arc(128, 66, 24, 0, 7);
    c.fill();
    c.fillStyle = '#fbf6e9';
    c.fillRect(28, 130, 200, 230);
    c.fillStyle = '#b32d23';
    c.font = '700 132px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('23', 128, 280);
    c.fillStyle = '#5b4a40';
    c.fillRect(64, 312, 128, 9);
    c.fillRect(84, 331, 88, 7);
  });
  plane(root, 0.36, 0.54, texMat(cal, 0.8), [3.98, 1.2, B + 0.03]);
  box(root, [0.2, 0.3, 0.035], cream, [3.98, 1.0, B + 0.03], 0, 0.004);
  plane(
    root,
    0.27,
    0.31,
    texMat(
      tex(200, 230, (c) => {
        c.drawImage(cal.image as HTMLCanvasElement, 28, 130, 200, 230, 0, 0, 200, 230);
      }),
      0.8,
    ),
    [3.98, 1.16, B + 0.068],
  );
  const arm = new THREE.Group();
  const vel = mat(0xc77f35, 0.95),
    velD = mat(0xa96628, 0.95);
  box(arm, [0.96, 0.24, 0.86], velD, [0, 0.16, 0], 0, 0.06);
  box(arm, [0.7, 0.18, 0.7], vel, [0, 0.38, 0.05], 0, 0.08);
  const bk1 = box(arm, [0.9, 0.86, 0.22], vel, [0, 0.36, -0.36], 0, 0.1);
  bk1.rotation.x = -0.16;
  for (const s of [-1, 1]) {
    box(arm, [0.18, 0.48, 0.84], vel, [s * 0.44, 0.18, 0.02], 0, 0.08);
    for (const z of [-0.33, 0.33]) cyl(arm, 0.028, 0.018, 0.17, woodDk, [s * 0.4, 0, z]);
  }
  const cu = box(arm, [0.4, 0.38, 0.14], mat(0x2f6266, 0.95), [-0.08, 0.54, -0.17], 0.2, 0.06);
  cu.rotation.x = -0.3;
  add(root, arm, [4.18, F, B + 1.02], -0.52);
  contact(root, 1.75, 1.6, [4.18, F + 0.014, B + 1.05], 0.75);
  const fl = new THREE.Group();
  cyl(fl, 0.17, 0.19, 0.035, brass, [0, 0, 0]);
  cyl(fl, 0.014, 0.014, 1.92, brass, [0, 0.03, 0]);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.31, 0.38, 36, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffcf8a, side: THREE.DoubleSide, toneMapped: false }),
  );
  shade.position.y = 2.0;
  fl.add(shade);
  for (const [R, y] of [
    [0.19, 2.19],
    [0.31, 1.81],
  ] as const) {
    const t = add(fl, new THREE.Mesh(new THREE.TorusGeometry(R, 0.009, 6, 40), brass), [0, y, 0]);
    t.rotation.x = Math.PI / 2;
  }
  add(root, fl, [4.86, F, B + 0.48]);
  halo(root, 2.3, 0xffb35c, [4.86, F + 2, B + 0.5], 0.5);
  point(root, 0xffb765, 7, 4.6, [4.75, F + 1.95, B + 0.75], 1.7);
  plant(root, [-5.02, F, B + 0.72], {
    pot: 0xb4573a,
    leaf: [0x2f6b4a, 0x3f8455, 0x245a41],
    n: 26,
    len: 1.5,
    wid: 0.26,
    bend: 1.5,
    potR: 0.27,
    potH: 0.46,
    seed: 6,
    spread: 0.55,
  });
  // right wall: wooden wall clock; left wall: long landscape
  const clk = new THREE.Group();
  box(clk, [0.42, 0.95, 0.14], woodDk, [0, 0, 0], 0, 0.03);
  const face = plane(
    clk,
    0.32,
    0.32,
    texMat(
      tex(256, 256, (c) => {
        c.fillStyle = '#f2e8d0';
        c.beginPath();
        c.arc(128, 128, 126, 0, 7);
        c.fill();
        c.strokeStyle = '#2b1a12';
        c.lineWidth = 7;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          c.beginPath();
          c.moveTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
          c.lineTo(128 + Math.cos(a) * 113, 128 + Math.sin(a) * 113);
          c.stroke();
        }
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(128, 128);
        c.lineTo(94, 74);
        c.stroke();
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(128, 128);
        c.lineTo(182, 74);
        c.stroke();
      }),
      0.5,
    ),
    [0, 0.7, 0.075],
  );
  (face.material as THREE.MeshStandardMaterial).transparent = true;
  const pend = new THREE.Group();
  pend.position.set(0, 0.48, 0.078);
  rod(pend, [0, 0, 0], [0, -0.27, 0], 0.006, brass);
  const disc = cyl(pend, 0.055, 0.055, 0.012, brass, [0, -0.29, 0]);
  disc.rotation.x = Math.PI / 2;
  clk.add(pend);
  add(root, clk, [5.5, 1.2, -2.5], -Math.PI / 2);
  frame(
    root,
    1.5,
    0.72,
    [-5.54, 1.55, -2.1],
    tex(640, 300, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 300);
      g.addColorStop(0, '#e9c9a0');
      g.addColorStop(1, '#c98d5e');
      c.fillStyle = g;
      c.fillRect(0, 0, 640, 300);
      for (const [y, col, k] of [
        [150, '#9a9a86', 3],
        [190, '#5f7d72', 5],
        [235, '#2f5650', 7],
      ] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, 300);
        for (let x = 0; x <= 640; x += 8)
          c.lineTo(x, y - Math.abs(Math.sin(x * 0.006 * k + k)) * 62);
        c.lineTo(640, 300);
        c.fill();
      }
      c.fillStyle = '#d8452f';
      c.beginPath();
      c.arc(470, 80, 26, 0, 7);
      c.fill();
    }),
    g1,
  ).rotation.y = Math.PI / 2;

  // pendant over the table: rattan shade, warm inside
  const pl = new THREE.Group();
  rod(pl, [0, 0.36, 0], [0, 2.4, 0], 0.009, black);
  cyl(pl, 0.045, 0.07, 0.07, brass, [0, 0.33, 0]);
  const prof = (t: number): [number, number] => [
    0.07 + 0.42 * Math.sin((t * Math.PI) / 2) ** 0.8,
    0.36 - 0.36 * t ** 1.5,
  ];
  const rattan = tex(
    512,
    128,
    (c) => {
      c.fillStyle = '#d99a4e';
      c.fillRect(0, 0, 512, 128);
      for (let y = 0; y < 128; y += 8)
        for (let x = 0; x < 512; x += 16) {
          c.fillStyle = (x / 16 + y / 8) % 2 ? '#f0ba6c' : '#a9682d';
          c.fillRect(x, y, 15, 6.5);
        }
    },
    [3, 1],
  );
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 18; i++) pts.push(new THREE.Vector2(...prof(i / 18)));
  const sm = new THREE.MeshStandardMaterial({
    map: rattan,
    emissive: 0xffa84a,
    emissiveMap: rattan,
    emissiveIntensity: 0.85,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  pl.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), sm));
  const rim = add(
    pl,
    new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.014, 8, 56), woodLt),
    [0, 0, 0],
  );
  rim.rotation.x = Math.PI / 2;
  ball(pl, 0.075, glowMat(0xffe7b8, 1.3), [0, 0.1, 0]);
  add(root, pl, [0, 1.62, -0.35]);
  const h1 = halo(root, 2.2, 0xffb45e, [0, 1.68, -0.35], 0.42);

  // rug
  const rug = tex(1024, 720, (c) => {
    c.translate(512, 360);
    const el = (a: number, b: number, col: string) => {
      c.fillStyle = col;
      c.beginPath();
      c.ellipse(0, 0, a, b, 0, 0, 7);
      c.fill();
    };
    el(512, 360, '#5a2a22');
    el(498, 347, '#b98f62');
    el(490, 340, '#6e2f26');
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      c.save();
      c.translate(Math.cos(a) * 466, Math.sin(a) * 318);
      c.rotate(a);
      c.fillStyle = '#b98f62';
      c.beginPath();
      c.moveTo(0, -6);
      c.lineTo(9, 0);
      c.lineTo(0, 6);
      c.lineTo(-9, 0);
      c.fill();
      c.restore();
    }
    el(442, 296, '#b98f62');
    el(436, 290, '#2c4254');
    el(400, 258, '#6e2f26');
    const q = prng(4);
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = q() > 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,230,190,.05)';
      c.fillRect(q() * 1024 - 512, q() * 720 - 360, 3, 1.5);
    }
  });
  const rm = plane(
    root,
    6.7,
    4.75,
    new THREE.MeshStandardMaterial({ map: rug, roughness: 1, transparent: true, alphaTest: 0.5 }),
    [0, F + 0.012, 0],
    [-Math.PI / 2, 0, 0],
  );
  rm.renderOrder = 0;
  contact(root, 5.4, 3.9, [0, F + 0.02, 0], 0.62);

  // light: one shadow caster, the rest only colour the air
  root.add(new THREE.HemisphereLight(0xffdcb0, 0x5a4a44, 0.42));
  const spot = new THREE.SpotLight(0xffe0ae, 13, 9.5, Math.PI * 0.37, 0.8, 1.45);
  spot.position.set(0, 2.75, -0.2);
  spot.target.position.set(0, 0, -0.12);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.95;
  spot.shadow.camera.far = 7.5;
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.022;
  root.add(spot, spot.target);
  point(root, 0xffe2bb, 6.2, 6, [0, 0.7, 3.5], 1.45);
  point(root, 0xffc58a, 2.4, 3.2, [3.5, 0.95, -2.3], 1.5);
  point(root, 0x7fa8ff, 4.4, 4.6, [0, 1.35, B + 0.9], 1.4);
  point(root, 0xffc98a, 2.6, 5, [-2.6, 2.1, -2.9], 1.5);
  const rimL = new THREE.DirectionalLight(0x8fb4ff, 0.55);
  rimL.position.set(0.4, 2.2, -4);
  root.add(rimL);

  let lastTv = 0;
  return {
    root,
    bg: 0x1d2c3a,
    fog: [0x1d2c3a, 14, 30],
    exposure: 1.1,
    felt: ['#a83040', '#8a2433', '#651a27'],
    rail: 0x4a2418,
    tick(t, dt) {
      blades.rotation.z -= dt * 15;
      head.rotation.y = Math.sin(t * 0.55) * 0.75;
      pend.rotation.z = Math.sin(t * Math.PI) * 0.16;
      pl.rotation.z = Math.sin(t * 0.8) * 0.008;
      tvLight.intensity = 1.5 + Math.sin(t * 7.3) * 0.12 + Math.sin(t * 2.1) * 0.22;
      h1.material.opacity = 0.41 + Math.sin(t * 1.7) * 0.012;
      if (t - lastTv > 0.08) {
        lastTv = t;
        drawTv(t + 2);
      }
    },
  };
}
