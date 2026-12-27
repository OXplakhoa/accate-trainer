import { CanvasTexture, SRGBColorSpace } from 'three';
import { share } from '../drill3d/scene/palette';
type X = CanvasRenderingContext2D;
const W = 512,
  H = 720,
  PI = Math.PI;
const grid = (sx: number, sy: number, f: (cx: number, cy: number, odd: boolean) => void) => {
  let r = 0;
  for (let y = 0; y <= H + sy; y += sy, r++)
    for (let c = -sx; c <= W + sx; c += sx) f(c + (r % 2 ? sx / 2 : 0), y, r % 2 === 1);
};
const path = (x: X, p: string, cx: number, cy: number, s = 1, rot = 0) => {
  x.save();
  x.translate(cx, cy);
  x.rotate(rot);
  x.scale(s, s);
  const q = new Path2D(p);
  x.fill(q);
  x.restore();
};
/** one drawing per theme: [field, line, light, pattern] */
const BACKS: Record<string, [string, string, string, (x: X, line: string, light: string) => void]> =
  {
    lounge: [
      '#7c1226',
      '#a83a4a',
      '#f3cfc6',
      (x, l) => {
        x.fillStyle = l;
        grid(64, 48, (a, b) => path(x, 'M0 17C-24 0-13-18 0-7C13-18 24 0 0 17Z', a, b, 0.86));
      },
    ],
    cellar: [
      '#22392c',
      '#4c6b52',
      '#e6dcc0',
      (x, l, h) => {
        x.strokeStyle = l;
        x.lineWidth = 5;
        for (let i = -H; i < W + H; i += 64) {
          x.beginPath();
          x.moveTo(i, 0);
          x.lineTo(i + H, H);
          x.moveTo(i + H, 0);
          x.lineTo(i, H);
          x.stroke();
        }
        x.fillStyle = h;
        x.globalAlpha = 0.5;
        grid(64, 32, (a, b) => {
          x.beginPath();
          x.arc(a, b, 4, 0, 7);
          x.fill();
        });
        x.globalAlpha = 1;
      },
    ],
    train: [
      '#1f4a4c',
      '#5c9088',
      '#f0dcb4',
      (x, l) => {
        x.strokeStyle = l;
        x.lineWidth = 4;
        for (let r = 13; r >= 0; r--)
          for (let c = -1; c < 6; c++) {
            const a = c * 104 + (r % 2 ? 52 : 0),
              b = r * 58;
            x.fillStyle = '#1f4a4c';
            for (const q of [52, 37, 22, 8]) {
              x.beginPath();
              x.arc(a, b, q, PI, 0);
              x.fill();
              x.stroke();
            }
          }
      },
    ],
    cafe: [
      '#6b3a22',
      '#a06a42',
      '#f4e2c4',
      (x, l) => {
        x.fillStyle = l;
        grid(80, 56, (a, b, o) => {
          x.save();
          x.translate(a, b);
          x.rotate(o ? 0.6 : -0.6);
          x.beginPath();
          x.ellipse(0, 0, 15, 22, 0, 0, 7);
          x.fill();
          x.strokeStyle = '#6b3a22';
          x.lineWidth = 4;
          x.beginPath();
          x.moveTo(0, -20);
          x.quadraticCurveTo(8, 0, 0, 20);
          x.stroke();
          x.restore();
        });
      },
    ],
    mua: [
      '#34465e',
      '#7189a3',
      '#e4ebf0',
      (x, l) => {
        x.fillStyle = l;
        grid(60, 44, (a, b) =>
          path(x, 'M0-19C9-4 12 2 12 8A12 12 0 01-12 8C-12 2-9-4 0-19Z', a, b, 0.82, 0.22),
        );
      },
    ],
    living: [
      '#a2452f',
      '#d58a62',
      '#f3e2c0',
      (x, l, h) => {
        grid(128, 64, (a, b) => {
          for (let i = 0; i < 8; i++) {
            x.fillStyle = i % 2 ? h : l;
            path(x, 'M0 0Q13-24 0-48Q-13-24 0 0Z', a, b, 1, (i * PI) / 4);
          }
        });
      },
    ],
    rooftop: [
      '#b4512f',
      '#e08c58',
      '#fbe6c8',
      (x, l) => {
        x.strokeStyle = l;
        x.lineWidth = 7;
        x.lineCap = 'round';
        for (let y = -10; y < H + 40; y += 38) {
          x.beginPath();
          for (let a = -20; a <= W + 20; a += 8) {
            const b = y + Math.sin(a / 34 + (y / 38) * 0.9) * 11;
            if (a < 0) x.moveTo(a, b);
            else x.lineTo(a, b);
          }
          x.stroke();
        }
      },
    ],
    viahe: [
      '#17605a',
      '#3f918a',
      '#f6e9cf',
      (x, l) => {
        x.fillStyle = l;
        for (let a = 0; a < W; a += 68) x.fillRect(a, 0, 34, H);
        x.fillStyle = '#e2674a';
        for (let b = 60; b < H; b += 120) x.fillRect(0, b, W, 12);
      },
    ],
  };
const cache = new Map<string, HTMLCanvasElement>();
export function drawBack(id: string): HTMLCanvasElement {
  const old = cache.get(id);
  if (old) return old;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d')!,
    [field, line, light, pat] = BACKS[id] ?? BACKS.lounge!;
  const rr = (m: number, r: number) => {
    x.beginPath();
    x.roundRect(m, m, W - 2 * m, H - 2 * m, r);
  };
  x.fillStyle = '#f7f1e6';
  rr(10, 44);
  x.fill();
  x.save();
  rr(40, 24);
  x.clip();
  x.fillStyle = field;
  x.fillRect(0, 0, W, H);
  pat(x, line, light);
  x.restore();
  x.strokeStyle = light;
  x.lineWidth = 5;
  rr(54, 16);
  x.stroke();
  x.fillStyle = field;
  x.beginPath();
  x.ellipse(W / 2, H / 2, 82, 104, 0, 0, 7);
  x.fill();
  x.stroke();
  x.fillStyle = light;
  path(
    x,
    'M0-54C10-30 48-12 48 18C48 40 20 46 8 28C9 44 14 52 22 58L-22 58C-14 52-9 44-8 28C-20 46-48 40-48 18C-48-12-10-30 0-54Z',
    W / 2,
    H / 2,
    0.86,
  );
  cache.set(id, cv);
  return cv;
}
/** The table's one shared back texture: repainting it turns every card at once. */
let shared: CanvasTexture | null = null;
export function cardBack(): CanvasTexture {
  if (!shared) {
    shared = share(new CanvasTexture(drawBack('lounge')));
    shared.colorSpace = SRGBColorSpace;
    shared.anisotropy = 8;
  }
  return shared;
}
export function setBack(id: string) {
  const t = cardBack();
  t.dispose();
  t.image = drawBack(id);
  t.needsUpdate = true;
}
