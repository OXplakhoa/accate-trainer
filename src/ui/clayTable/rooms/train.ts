import {
  THREE,
  F,
  prng,
  mat,
  add,
  box,
  cyl,
  lathe,
  rod,
  tube,
  tex,
  texMat,
  plane,
  halo,
  contact,
  point,
  wallWithHole,
  type Room,
  type V3,
} from './kit';
const PI = Math.PI;
/** Night train: a panelled carriage, city lights running past three wide windows. */
export function train(): Room {
  const root = new THREE.Group(),
    r = prng(33),
    BZ = -3.15,
    HALF = 5.7;
  const wood = tex(1024, 512, (c) => {
    c.fillStyle = '#6b2f1f';
    c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 240; i++) {
      c.strokeStyle =
        r() > 0.4 ? `rgba(30,6,2,${0.05 + r() * 0.16})` : `rgba(255,170,120,${r() * 0.09})`;
      c.lineWidth = 1 + r() * 3;
      const y = r() * 512;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(300, y + r() * 34 - 17, 700, y + r() * 34 - 17, 1024, y + r() * 10 - 5);
      c.stroke();
    }
  });
  const pan = new THREE.MeshPhysicalMaterial({
      map: wood,
      roughness: 0.32,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    }),
    dk = mat(0x34150f, 0.4),
    brass = mat(0xc09468, 0.22, 0.9),
    cream = mat(0xd9c9b4, 0.8);
  const W = [-3.7, 0, 3.7],
    ww = 1.52,
    y0 = 0.02,
    y1 = 1.62;
  // wall is laid as strips so every window is a true opening onto the moving world
  box(root, [HALF * 2, y0 - F, 0.12], pan, [0, F, BZ], 0, 0.004);
  box(root, [HALF * 2, 0.62, 0.12], cream, [0, y1, BZ], 0, 0.004);
  const edges = [-HALF, ...W.flatMap((x) => [x - ww, x + ww]), HALF];
  for (let i = 0; i < edges.length; i += 2)
    box(
      root,
      [edges[i + 1]! - edges[i]!, y1 - y0, 0.12],
      pan,
      [(edges[i]! + edges[i + 1]!) / 2, y0, BZ],
      0,
      0.004,
    );
  for (const x of W) {
    for (const y of [y0, y1])
      box(root, [ww * 2 + 0.12, 0.05, 0.17], brass, [x, y - 0.025, BZ + 0.02], 0, 0.012);
    for (const s of [-1, 1])
      box(root, [0.05, y1 - y0, 0.17], brass, [x + s * ww, y0, BZ + 0.02], 0, 0.012);
    box(root, [ww * 2, 0.03, 0.05], brass, [x, 1.22, BZ + 0.02], 0, 0.008);
    const gl = plane(
      root,
      ww * 2,
      y1 - y0,
      new THREE.MeshPhysicalMaterial({
        color: 0x1a2026,
        roughness: 0.03,
        transparent: true,
        opacity: 0.16,
        clearcoat: 1,
      }),
      [x, (y0 + y1) / 2, BZ + 0.03],
    );
    gl.receiveShadow = false;
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.44, 1.74, 48, 12),
        p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const v = (p.getY(i) + 0.87) / 1.74,
          pinch = 1 - Math.exp(-(((v - 0.3) / 0.16) ** 2)) * 0.5;
        p.setX(i, p.getX(i) * pinch + s * 0.22 * (1 - pinch));
        p.setZ(i, Math.sin(((p.getX(i) + 0.22) / 0.44) * 38) * 0.03);
      }
      g.computeVertexNormals();
      const cu = new THREE.Mesh(
        g,
        new THREE.MeshPhysicalMaterial({
          color: 0x8c2f38,
          roughness: 0.8,
          sheen: 1,
          sheenColor: new THREE.Color(0xff9a90),
          sheenRoughness: 0.5,
          side: THREE.DoubleSide,
        }),
      );
      cu.position.set(x + s * (ww - 0.18), 0.82, BZ + 0.14);
      root.add(cu);
    }
    rod(root, [x - ww - 0.05, 1.7, BZ + 0.14], [x + ww + 0.05, 1.7, BZ + 0.14], 0.014, brass);
    for (const s of [-0.7, 0.7]) {
      const cy = (F + y0) / 2,
        X = x + s,
        z = BZ + 0.07,
        w = 0.56,
        h = (y0 - F) * 0.32;
      for (const k of [-1, 1]) {
        rod(root, [X - w, cy + k * h, z], [X + w, cy + k * h, z], 0.009, brass);
        rod(root, [X + k * w, cy - h, z], [X + k * w, cy + h, z], 0.009, brass);
      }
    }
  }
  // luggage rack with cases
  for (const z of [0.18, 0.34, 0.5])
    rod(root, [-HALF, 1.98, BZ + z], [HALF, 1.98, BZ + z], 0.012, brass);
  for (let x = -5.2; x <= 5.2; x += 1.3) {
    rod(root, [x, 1.98, BZ + 0.06], [x, 1.98, BZ + 0.52], 0.012, brass);
    rod(root, [x, 1.98, BZ + 0.5], [x, 2.12, BZ + 0.52], 0.01, brass);
  }
  for (const [x, w, h, c] of [
    [-4.5, 0.8, 0.26, 0x6a3a22],
    [-2.2, 0.62, 0.3, 0x35514f],
    [-1.45, 0.5, 0.22, 0xa7643c],
    [1.7, 0.9, 0.24, 0x7b2a2c],
    [4.4, 0.7, 0.3, 0x4a3b55],
  ] as const) {
    const g = new THREE.Group();
    box(g, [w, h, 0.36], mat(c, 0.5), [0, 0, 0], 0, 0.03);
    for (const s of [-0.28, 0.28])
      box(g, [0.04, h + 0.012, 0.372], mat(0x2a1710, 0.5), [s * w, -0.004, 0], 0, 0.006);
    box(g, [0.16, 0.03, 0.02], brass, [0, h * 0.62, 0.185]);
    add(root, g, [x, 1.995, BZ + 0.3]);
  }
  // arched ceiling with cream panels and a lamp line
  const ar = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, HALF * 2, 48, 1, true, PI * 0.284, PI * 0.432),
    new THREE.MeshStandardMaterial({ color: 0xc9b69e, roughness: 0.85, side: THREE.DoubleSide }),
  );
  ar.rotation.z = PI / 2;
  ar.position.set(0, -3.1, 1.3);
  root.add(ar);
  ar.visible = true;
  const cz = tex(
    1024,
    1024,
    (c) => {
      c.fillStyle = '#3b1a20';
      c.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          c.save();
          c.translate(x * 64 + 32, y * 64 + 32);
          c.rotate(PI / 4);
          c.fillStyle = (x + y) % 2 ? '#5a2730' : '#4a2029';
          c.fillRect(-21, -21, 42, 42);
          c.strokeStyle = 'rgba(214,160,130,.35)';
          c.strokeRect(-14, -14, 28, 28);
          c.restore();
        }
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = 'rgba(0,0,0,.14)';
        c.fillRect(r() * 1024, r() * 1024, 2, 2);
      }
    },
    [3, 2.4],
  );
  plane(root, HALF * 2, 9.4, texMat(cz, 0.95), [0, F, 1.5], [-PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    plane(root, 9, 4.2, pan, [s * HALF, F + 2.1, 1.3], [0, (-s * PI) / 2, 0]);
    const d = new THREE.Group();
    box(d, [1, 2.05, 0.06], dk, [0, 0, 0], 0, 0.02);
    box(
      d,
      [0.62, 0.8, 0.02],
      new THREE.MeshBasicMaterial({ color: 0xd98a52 }),
      [0, 1.02, 0.03],
      0,
      0.02,
    );
    cyl(d, 0.02, 0.02, 0.16, brass, [0.38, 0.95, 0.06]);
    add(root, d, [s * (HALF - 0.05), F, -1.6], (-s * PI) / 2);
  }
  // wall lamps, tulip glass; they swing together with the carriage
  const sw: THREE.Object3D[] = [];
  for (const x of [-1.86, 1.86]) {
    const g = new THREE.Group();
    g.position.set(x, 1.5, BZ + 0.1);
    tube(
      g,
      [
        [0, 0, 0],
        [0, 0.07, 0.12],
        [0, 0.02, 0.2],
      ],
      0.012,
      brass,
      16,
    );
    const b = new THREE.Group();
    b.position.set(0, 0.02, 0.2);
    lathe(
      b,
      [
        [0.02, 0],
        [0.05, -0.03],
        [0.075, -0.12],
        [0.1, -0.17],
      ],
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffcfa0).multiplyScalar(1.1),
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      [0, 0, 0],
      28,
    );
    halo(b, 1, 0xffa868, [0, -0.1, 0], 0.55);
    g.add(b);
    root.add(g);
    sw.push(b);
    point(root, 0xffb27a, 6, 5, [x, 1.4, BZ + 0.6], 1.4);
  }
  // the world outside: sky, two skylines, near poles, long streaks. All scroll left at their own speed.
  const sky = tex(8, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0b0e18');
    g.addColorStop(0.62, '#23202f');
    g.addColorStop(0.8, '#5d3340');
    g.addColorStop(1, '#1a1118');
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 256);
  });
  const SM = (map: THREE.Texture, add_ = false) =>
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      fog: false,
      depthWrite: false,
      blending: add_ ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  plane(root, 30, 9, new THREE.MeshBasicMaterial({ map: sky, fog: false }), [0, 1.4, BZ - 7]);
  const city = (seed: number, hue: string, lo: number, hi: number, dens: number) => {
    const q = prng(seed);
    return tex(
      2048,
      512,
      (c) => {
        let x = 0;
        while (x < 2048) {
          const w = 40 + q() * 100,
            h = lo + q() * hi;
          c.fillStyle = hue;
          c.fillRect(x, 512 - h, w, h);
          for (let yy = 512 - h + 10; yy < 500; yy += 15)
            for (let xx = x + 6; xx < Math.min(2044, x + w - 8); xx += 13)
              if (q() < dens) {
                c.fillStyle = ['#ffcf94', '#ffb06a', '#f4e6d2', '#ff8f7a'][Math.floor(q() * 4)]!;
                c.globalAlpha = 0.35 + q() * 0.6;
                c.fillRect(xx, yy, 6, 7);
                c.globalAlpha = 1;
              }
          x += w + q() * 16;
        }
      },
      [2, 1],
    );
  };
  const lay: { t: THREE.Texture; v: number }[] = [];
  const L = (
    t: THREE.Texture,
    w: number,
    h: number,
    y: number,
    z: number,
    v: number,
    a = false,
  ) => {
    plane(root, w, h, SM(t, a), [0, y, z]);
    lay.push({ t, v });
  };
  L(city(4, '#171522', 90, 230, 0.2), 28, 3.6, 0.9, BZ - 6, 0.012);
  L(city(9, '#0c0b13', 60, 200, 0.26), 24, 3.1, 0.35, BZ - 4, 0.03);
  const bush = tex(
    2048,
    256,
    (c) => {
      const q = prng(2);
      c.fillStyle = '#06060a';
      for (let i = 0; i < 260; i++) {
        c.beginPath();
        c.arc(q() * 2048, 256, 16 + q() * 72, 0, 7);
        c.fill();
      }
    },
    [2, 1],
  );
  L(bush, 20, 1.3, -0.2, BZ - 2.2, 0.16);
  const st = tex(
    2048,
    256,
    (c) => {
      const q = prng(6);
      for (let i = 0; i < 26; i++) {
        const x = q() * 1800,
          y = 30 + q() * 180,
          l = 60 + q() * 180,
          g = c.createLinearGradient(x, 0, x + l, 0),
          col = ['255,196,130', '255,120,96', '235,240,255'][Math.floor(q() * 3)];
        g.addColorStop(0, `rgba(${col},0)`);
        g.addColorStop(0.5, `rgba(${col},.85)`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.fillRect(x, y, l, 3 + q() * 4);
      }
    },
    [1.5, 1],
  );
  L(st, 16, 1.9, 0.75, BZ - 1.1, 0.6, true);
  const pole = tex(
    1024,
    256,
    (c) => {
      c.fillStyle = 'rgba(4,4,7,.85)';
      c.fillRect(300, 0, 26, 256);
    },
    [1, 1],
  );
  L(pole, 18, 3, 0.8, BZ - 0.8, 0.95);
  contact(root, 5.4, 3.9, [0, F + 0.016, 0], 0.72);
  root.add(new THREE.HemisphereLight(0xffd6b4, 0x3a1a1c, 0.62));
  const sp = new THREE.SpotLight(0xffdfb8, 12.5, 9.5, PI * 0.37, 0.8, 1.45);
  sp.position.set(0, 2.7, -0.1);
  sp.target.position.set(0, 0, -0.1);
  sp.castShadow = true;
  sp.shadow.mapSize.set(2048, 2048);
  sp.shadow.camera.near = 0.95;
  sp.shadow.bias = -0.0006;
  sp.shadow.normalBias = 0.02;
  sp.shadow.radius = 5;
  root.add(sp, sp.target);
  point(root, 0xffdcc0, 5, 6, [0, 0.8, 3.5], 1.45);
  const pass = point(root, 0xffb27a, 0, 7, [0, 0.9, BZ - 0.4], 1.1);
  const rim = new THREE.DirectionalLight(0x8f9ad0, 0.8);
  rim.position.set(0, 2, -5);
  root.add(rim);
  void wallWithHole;
  void ({} as V3);
  return {
    root,
    view: { t: [0, 0.42, -0.3] },
    bg: 0x0d0a10,
    fog: [0x170e12, 12, 30],
    exposure: 1.06,
    felt: ['#35566f', '#223c52', '#122233'],
    rail: 0x3f1a12,
    tick(t, dt) {
      for (const l of lay) l.t.offset.x = (l.t.offset.x + dt * l.v) % 1;
      const s = Math.sin(t * 1.9) * 0.05 + Math.sin(t * 5.3) * 0.014;
      for (const b of sw) b.rotation.z = s;
      const k = (t * 0.42) % 1;
      pass.position.x = 7 - k * 14;
      pass.intensity = Math.sin(k * PI) ** 4 * 15;
    },
    cam(c) {
      ar.visible = c.position.y < 2.7;
    },
  };
}
