import {
  THREE,
  F,
  prng,
  mat,
  glowMat,
  add,
  box,
  cyl,
  ball,
  lathe,
  rod,
  tex,
  texMat,
  halo,
  contact,
  point,
  type Room,
  type V3,
} from './kit';
const PI = Math.PI;
/** Red velvet lounge: curtains all round, tufted sofas, dome lamps, one magenta strip. */
export function lounge(): Room {
  const root = new THREE.Group(),
    r = prng(21);
  const carpet = tex(
    1024,
    1024,
    (c) => {
      c.fillStyle = '#4a1019';
      c.fillRect(0, 0, 1024, 1024);
      const S = 128;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          c.save();
          c.translate(x * S + 64, y * S + 64);
          if ((x + y) % 2) c.rotate(PI / 2);
          c.fillStyle = '#6e1a24';
          c.beginPath();
          c.moveTo(0, -60);
          c.quadraticCurveTo(18, -18, 60, 0);
          c.quadraticCurveTo(18, 18, 0, 60);
          c.quadraticCurveTo(-18, 18, -60, 0);
          c.quadraticCurveTo(-18, -18, 0, -60);
          c.fill();
          c.strokeStyle = '#c98a78';
          c.lineWidth = 2.5;
          c.globalAlpha = 0.5;
          c.stroke();
          c.globalAlpha = 1;
          c.fillStyle = '#2b0910';
          c.beginPath();
          c.arc(0, 0, 13, 0, 7);
          c.fill();
          c.fillStyle = '#b56a5c';
          c.beginPath();
          c.arc(0, 0, 5, 0, 7);
          c.fill();
          c.restore();
        }
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.16)' : 'rgba(255,190,170,.05)';
        c.fillRect(r() * 1024, r() * 1024, 2, 2);
      }
    },
    [4.5, 4.5],
  );
  const fl = new THREE.Mesh(new THREE.CircleGeometry(8.4, 64), texMat(carpet, 0.95));
  fl.rotation.x = -PI / 2;
  fl.position.y = F;
  fl.receiveShadow = true;
  root.add(fl);
  // pleated curtain: a cylinder whose radius ripples, gathered tighter near the hem
  const R = 6.1,
    W = 900,
    Hs = 10,
    cg = new THREE.CylinderGeometry(R, R, 4.6, W, Hs, true, PI * 0.42, PI * 1.16),
    cp = cg.attributes.position!;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i),
      y = cp.getY(i),
      z = cp.getZ(i),
      a = Math.atan2(x, z),
      t = (y + 2.3) / 4.6;
    const f =
      Math.sin(a * 62 + Math.sin(a * 7) * 1.6) * (0.085 + 0.07 * (1 - t)) +
      Math.sin(a * 31 + 1.3) * 0.04;
    const k = (R + f) / R;
    cp.setXYZ(i, x * k, y, z * k);
  }
  cg.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({
    color: 0x571322,
    roughness: 0.85,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xd9807c),
    sheenRoughness: 0.42,
    side: THREE.DoubleSide,
  });
  const cur = new THREE.Mesh(cg, velvet);
  cur.position.y = F + 2.3;
  root.add(cur);
  const val = new THREE.Mesh(
    new THREE.TorusGeometry(R - 0.12, 0.13, 10, 120, PI * 1.16),
    mat(0x3a0a12, 0.6),
  );
  val.rotation.set(-PI / 2, 0, PI * -0.08);
  val.position.y = 2.95;
  root.add(val);
  const strip = new THREE.Mesh(
    new THREE.TorusGeometry(R - 0.34, 0.022, 8, 160, PI * 1.16),
    glowMat(0xff4f9a, 1.5),
  );
  strip.rotation.set(-PI / 2, 0, PI * -0.08);
  strip.position.y = 2.72;
  root.add(strip);
  const ceil = new THREE.Mesh(new THREE.CircleGeometry(8, 48), mat(0x1c080c, 0.9));
  ceil.rotation.x = PI / 2;
  ceil.position.y = 3.3;
  root.add(ceil);
  // tufted sofas along the curtain
  const lea = new THREE.MeshStandardMaterial({ color: 0x6a1a22, roughness: 0.66 }),
    btn = mat(0x3e0810, 0.4),
    brass = mat(0xb98b62, 0.28, 0.85),
    dark = mat(0x1d0e0e, 0.4);
  const tuft = (w: number, h: number) => {
    const nx = Math.round(w * 26),
      ny = Math.round(h * 26),
      g = new THREE.PlaneGeometry(w, h, nx, ny),
      p = g.attributes.position!;
    const pit: [number, number][] = [],
      s = 0.24;
    for (let j = 0; j * s * 0.8 < h; j++)
      for (let i = 0; i * s < w + s; i++)
        pit.push([-w / 2 + i * s + (j % 2 ? s / 2 : 0), -h / 2 + 0.1 + j * s * 0.8]);
    for (let i = 0; i < p.count; i++) {
      let d = 9;
      for (const q of pit) d = Math.min(d, Math.hypot(p.getX(i) - q[0], p.getY(i) - q[1]));
      p.setZ(i, 0.085 * Math.min(1, d / 0.13) ** 0.7);
    }
    g.computeVertexNormals();
    return { g, pit: pit.filter((q) => Math.abs(q[0]) < w / 2 && q[1] < h / 2) };
  };
  const sofa = (w: number, at: V3, ry: number) => {
    const g = new THREE.Group();
    box(g, [w, 0.3, 0.86], lea, [0, 0.14, 0], 0, 0.09);
    for (let i = 0; i < Math.round(w / 0.75); i++) {
      const n = Math.round(w / 0.75);
      box(g, [w / n - 0.03, 0.17, 0.74], lea, [-w / 2 + (w / n) * (i + 0.5), 0.4, 0.05], 0, 0.07);
    }
    box(g, [w, 0.98, 0.17], lea, [0, 0.2, -0.42], 0, 0.08);
    const t = tuft(w - 0.1, 0.6);
    const tm = new THREE.Mesh(t.g, lea);
    tm.position.set(0, 0.88, -0.345);
    g.add(tm);
    for (const q of t.pit) ball(g, 0.013, btn, [q[0], 0.88 + q[1], -0.335]);
    for (const x of [-w / 2, w / 2]) {
      box(g, [0.2, 0.62, 0.9], lea, [x, 0.14, 0], 0, 0.09);
    }
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1])
      for (const z of [-0.34, 0.34]) cyl(g, 0.02, 0.014, 0.14, brass, [x, 0, z], 10);
    contact(root, w * 1.3, 1.6, [at[0], F + 0.014, at[2]], 0.65, [-PI / 2, 0, ry]);
    add(root, g, at, ry);
  };
  sofa(2.6, [0, F, -4.95], 0);
  sofa(2.2, [-3.75, F, -3.55], PI * 0.25);
  sofa(2.2, [3.75, F, -3.55], -PI * 0.25);
  sofa(1.9, [-5.05, F, -0.9], PI * 0.45);
  sofa(1.9, [5.05, F, -0.9], -PI * 0.45);
  // little tables, each with a pink fringed lamp
  const shades: THREE.Sprite[] = [];
  const lamp = (at: V3) => {
    const g = new THREE.Group();
    lathe(
      g,
      [
        [0, 0],
        [0.2, 0],
        [0.19, 0.03],
        [0.035, 0.07],
        [0.03, 0.55],
        [0.3, 0.57],
        [0.3, 0.6],
        [0, 0.6],
      ],
      dark,
      [0, 0, 0],
    );
    lathe(
      g,
      [
        [0, 0.6],
        [0.085, 0.6],
        [0.07, 0.63],
        [0.02, 0.66],
        [0.018, 0.86],
      ],
      brass,
      [0, 0, 0],
    );
    const sh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.17, 0.19, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff9c94).multiplyScalar(1.15),
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    sh.position.y = 0.95;
    g.add(sh);
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * PI * 2;
      rod(
        g,
        [Math.sin(a) * 0.17, 0.855, Math.cos(a) * 0.17],
        [Math.sin(a) * 0.17, 0.81, Math.cos(a) * 0.17],
        0.004,
        mat(0xd46a62, 0.6),
      );
    }
    lathe(
      g,
      [
        [0, 0],
        [0.032, 0.004],
        [0.04, 0.09],
        [0.038, 0.09],
        [0.03, 0.01],
        [0, 0.01],
      ],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.05,
        transparent: true,
        opacity: 0.35,
      }),
      [0.17, 0.6, 0.1],
      20,
    );
    cyl(g, 0.032, 0.03, 0.035, mat(0xb5461f, 0.15), [0.17, 0.61, 0.1], 18);
    add(root, g, at);
    shades.push(halo(root, 1.15, 0xff6f72, [at[0], at[1] + 0.95, at[2]], 0.5));
    contact(root, 1, 1, [at[0], F + 0.016, at[2]], 0.6);
  };
  lamp([-1.95, F, -4.75]);
  lamp([1.95, F, -4.75]);
  lamp([-4.85, F, -2.25]);
  lamp([4.85, F, -2.25]);
  // glossy domes hanging over the back of the room
  const dm = new THREE.MeshPhysicalMaterial({
    color: 0x3a1030,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
  });
  const domes: THREE.Group[] = [];
  for (const [x, y, z, s] of [
    [-2.35, 1.95, -2.9, 1],
    [2.35, 1.95, -2.9, 1],
    [0, 2.2, -3.9, 1.15],
  ] as const) {
    const g = new THREE.Group();
    g.position.set(x, 3.3, z);
    const d = 3.3 - y;
    rod(g, [0, 0, 0], [0, -d + 0.2 * s, 0], 0.01, brass);
    const pr: [number, number][] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * PI * 0.5;
      pr.push([Math.sin(a) * 0.5 * s, -d + Math.cos(a) * 0.32 * s - 0.1]);
    }
    lathe(g, pr, dm, [0, 0, 0], 56);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5 * s, 0.012, 8, 56), brass);
    rim.rotation.x = PI / 2;
    rim.position.y = -d - 0.1;
    g.add(rim);
    const di = new THREE.Mesh(new THREE.CircleGeometry(0.44 * s, 40), glowMat(0xffc39a, 1.15));
    di.rotation.x = PI / 2;
    di.position.y = -d - 0.03;
    g.add(di);
    halo(g, 1.7 * s, 0xff9a70, [0, -d - 0.12, 0], 0.42);
    root.add(g);
    domes.push(g);
  }
  const dust = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      color: 0xffb9a4,
      size: 0.013,
      map: mote(),
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
  );
  {
    const n = 160,
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = (r() - 0.5) * 7;
      a[i * 3 + 1] = r() * 2.6 - 0.4;
      a[i * 3 + 2] = (r() - 0.5) * 7 - 1;
    }
    dust.geometry.setAttribute('position', new THREE.BufferAttribute(a, 3));
  }
  root.add(dust);
  contact(root, 5.4, 3.9, [0, F + 0.018, 0], 0.72);
  root.add(new THREE.HemisphereLight(0xffc9b8, 0x3a1418, 0.6));
  const sp = new THREE.SpotLight(0xffd9b8, 13, 9.5, PI * 0.36, 0.7, 1.45);
  sp.position.set(0, 2.75, -0.1);
  sp.target.position.set(0, 0, -0.1);
  sp.castShadow = true;
  sp.shadow.mapSize.set(2048, 2048);
  sp.shadow.camera.near = 0.95;
  sp.shadow.bias = -0.0006;
  sp.shadow.normalBias = 0.02;
  sp.shadow.radius = 5;
  root.add(sp, sp.target);
  point(root, 0xffd2bf, 5, 6, [0, 0.8, 3.5], 1.45);
  point(root, 0xf0559a, 9, 9, [0, 2.4, -5], 1.3);
  point(root, 0xff9a78, 4.5, 6, [-4, 1.2, -3], 1.3);
  point(root, 0xff9a78, 4.5, 6, [4, 1.2, -3], 1.3);
  const rim = new THREE.DirectionalLight(0xff5f9e, 1.1);
  rim.position.set(0, 2, -5);
  root.add(rim);
  return {
    root,
    view: { t: [0, 0.5, -0.3] },
    bg: 0x140509,
    fog: [0x1d070d, 9, 26],
    exposure: 1.06,
    felt: ['#2f7f84', '#1f5d66', '#103841'],
    rail: 0x571019,
    tick(t) {
      domes.forEach((d, i) => {
        d.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.012;
      });
      dust.rotation.y = t * 0.012;
      dust.position.y = Math.sin(t * 0.2) * 0.1;
      shades.forEach((s, i) => {
        s.material.opacity = 0.48 + Math.sin(t * 2.1 + i * 1.7) * 0.03;
      });
    },
  };
}

/** a round soft speck: without a map, Three.js draws every point as a hard square */
function mote() {
  const k = document.createElement('canvas');
  k.width = k.height = 32;
  const g = k.getContext('2d')!,
    r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.35, '#ffffff99');
  r.addColorStop(1, '#fff0');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(k);
}
