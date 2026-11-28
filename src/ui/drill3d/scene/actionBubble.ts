import * as THREE from 'three';
import type { PublicTableSeat } from '../../sandbox/types';

export type ActionBubbleTone = 'neutral' | 'call' | 'aggressive' | 'fold' | 'all-in';

export interface ActionBubbleSpec {
  readonly label: string;
  readonly tone: ActionBubbleTone;
}

/**
 * Formats a seat's public lastAction/status into a compact label using
 * Vietnamese UI conventions with standard English poker terms.
 */
export function formatSeatActionBubble(
  seat: Pick<PublicTableSeat, 'status' | 'lastAction'>,
): ActionBubbleSpec | null {
  if (seat.status === 'out') {
    return null;
  }
  if (seat.status === 'all-in') {
    return { label: 'All-in', tone: 'all-in' };
  }
  if (!seat.lastAction) {
    return null;
  }

  switch (seat.lastAction.type) {
    case 'check':
      return { label: 'Check', tone: 'neutral' };
    case 'fold':
      return { label: 'Fold', tone: 'fold' };
    case 'call':
      return {
        label: seat.lastAction.amount > 0 ? `Call ${seat.lastAction.amount}` : 'Call',
        tone: 'call',
      };
    case 'bet':
      return {
        label: seat.lastAction.amount > 0 ? `Bet ${seat.lastAction.amount}` : 'Bet',
        tone: 'aggressive',
      };
    case 'raise':
      return {
        label: seat.lastAction.amount > 0 ? `Raise ${seat.lastAction.amount}` : 'Raise',
        tone: 'aggressive',
      };
  }
}

const TONE_STYLES: Record<
  ActionBubbleTone,
  { readonly bg: string; readonly border: string; readonly text: string }
> = {
  neutral: { bg: 'rgba(34, 82, 74, 0.94)', border: '#d9c6a3', text: '#faf5eb' },
  call: { bg: 'rgba(42, 84, 110, 0.94)', border: '#e6c58b', text: '#faf5eb' },
  aggressive: { bg: 'rgba(158, 66, 48, 0.95)', border: '#f5cc78', text: '#fff8ee' },
  fold: { bg: 'rgba(72, 62, 56, 0.90)', border: '#b7a693', text: '#ebe0cf' },
  'all-in': { bg: 'rgba(164, 40, 52, 0.96)', border: '#f7d16b', text: '#fffaf0' },
};

function drawPillPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, height / 2, width / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const BUBBLE_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/**
 * Draws a crisp, high-contrast canvas texture for a 3D billboard action bubble.
 * Sized at 384x112 with bold typography so projected cap height stays >= 9 CSS px
 * on mobile (390x844) in the live decision camera while remaining compact on desktop.
 */
export const ACTION_BUBBLE_CANVAS = {
  width: 384,
  height: 112,
  fontSizeNormal: 64,
  fontSizeLong: 58,
} as const;

/**
 * Variable-width compact pill canvas for Hero's badge: keeps 65px bold typography
 * inside a 92px-tall canvas (trimmed vertical padding) so measured flat-cap height
 * (46 texture px in Brave) projects to >= 9 CSS px at 320x700 (9.04 CSS px) while
 * canvas width grows monotonically from ctx.measureText up to 300px, avoiding glyph
 * squeeze on long labels (up to Raise 500) and freeing vertical space to anchor
 * closer to Hero's right hand.
 */
export const HERO_ACTION_BUBBLE_CANVAS = {
  minWidth: 196,
  maxWidth: 300,
  height: 92,
  fontSize: 65,
  fontWeight: 700,
  desiredHorizontalPadding: 40,
  minHorizontalPadding: 24,
} as const;

/**
 * Tighter variable-width compact pill canvas for 5–10 seat rival badges:
 * keeps the exact same 700 65px typography (46 texture px flat-cap ascent in Brave)
 * inside a 74px-tall canvas with >= 2px transparent outer border margin and >= 4px
 * inner vertical padding around ascenders and baseline so rival badges stay ~9.2 CSS px
 * flat-cap readable at 320x700 without clipping borders or text.
 */
export const RIVAL_COMPACT_BUBBLE_CANVAS = {
  minWidth: 132,
  maxWidth: 272,
  height: 74,
  fontSize: 65,
  fontWeight: 700,
  desiredHorizontalPadding: 30,
  minHorizontalPadding: 22,
} as const;

export interface HeroActionBubbleLayout {
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly fontSize: number;
  readonly textMaxWidth: number;
  readonly measuredTextWidth: number;
  readonly horizontalScale: number;
}

function computeCompactCanvasLayout(
  measuredTextWidth: number,
  spec: typeof HERO_ACTION_BUBBLE_CANVAS | typeof RIVAL_COMPACT_BUBBLE_CANVAS,
): HeroActionBubbleLayout {
  const safeMeasured =
    Number.isFinite(measuredTextWidth) && measuredTextWidth > 0 ? measuredTextWidth : 0;
  const desiredWidth =
    Math.ceil((safeMeasured + spec.desiredHorizontalPadding) / 2) * 2;
  const canvasWidth = Math.min(
    spec.maxWidth,
    Math.max(spec.minWidth, desiredWidth),
  );
  const textMaxWidth = canvasWidth - spec.minHorizontalPadding;
  const horizontalScale = safeMeasured > textMaxWidth ? textMaxWidth / safeMeasured : 1;
  return {
    canvasWidth,
    canvasHeight: spec.height,
    fontSize: spec.fontSize,
    textMaxWidth,
    measuredTextWidth: safeMeasured,
    horizontalScale,
  };
}

/**
 * Pure monotonic sizing rule for Hero's variable-width pill based on measured text width
 * (never label.length). Width grows smoothly between minWidth and maxWidth as measured
 * width increases, keeping horizontalScale === 1 until maxWidth - minHorizontalPadding.
 */
export function computeHeroActionBubbleLayout(
  measuredTextWidth: number,
): HeroActionBubbleLayout {
  return computeCompactCanvasLayout(measuredTextWidth, HERO_ACTION_BUBBLE_CANVAS);
}

/**
 * Pure monotonic sizing rule for 5–10 seat compact rival pills based on measured text width.
 */
export function computeRivalCompactBubbleLayout(
  measuredTextWidth: number,
): HeroActionBubbleLayout {
  return computeCompactCanvasLayout(measuredTextWidth, RIVAL_COMPACT_BUBBLE_CANVAS);
}

export interface ActionBubbleTextureOptions {
  readonly compact?: boolean;
  readonly compactVariant?: 'hero' | 'rival';
}

interface CompactDrawSpec {
  readonly shadowX: number;
  readonly shadowY: number;
  readonly shadowInsetW: number;
  readonly bodyX: number;
  readonly bodyY: number;
  readonly bodyInsetW: number;
  readonly pillHeight: number;
  readonly pillRadius: number;
  readonly lineWidth: number;
  readonly textY: number;
}

export const COMPACT_DRAW_SPECS: Readonly<Record<'hero' | 'rival', CompactDrawSpec>> = {
  // Exact Hero badge2 pill geometry (unchanged)
  hero: {
    shadowX: 6,
    shadowY: 8,
    shadowInsetW: 12,
    bodyX: 4,
    bodyY: 4,
    bodyInsetW: 8,
    pillHeight: 76,
    pillRadius: 38,
    lineWidth: 5,
    textY: 43,
  },
  // Tighter 5–10 seat rival compact pill geometry (2px transparent outer margin, >= 4px inner vertical padding)
  rival: {
    shadowX: 6,
    shadowY: 6,
    shadowInsetW: 12,
    bodyX: 4,
    bodyY: 4,
    bodyInsetW: 8,
    pillHeight: 62,
    pillRadius: 31,
    lineWidth: 4,
    textY: 41,
  },
};

function createCompactActionBubbleTexture(
  spec: ActionBubbleSpec,
  variant: 'hero' | 'rival',
): THREE.CanvasTexture {
  const dims = variant === 'rival' ? RIVAL_COMPACT_BUBBLE_CANVAS : HERO_ACTION_BUBBLE_CANVAS;
  const draw = COMPACT_DRAW_SPECS[variant];
  const canvas = document.createElement('canvas');
  canvas.width = dims.maxWidth;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  const font = `${dims.fontWeight} ${dims.fontSize}px ${BUBBLE_FONT_FAMILY}`;

  let layout = computeCompactCanvasLayout(dims.maxWidth, dims);
  if (ctx) {
    ctx.font = font;
    layout = computeCompactCanvasLayout(ctx.measureText(spec.label).width, dims);

    canvas.width = layout.canvasWidth;
    canvas.height = layout.canvasHeight;

    const style = TONE_STYLES[spec.tone];
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle grounded shadow
    ctx.save();
    ctx.fillStyle = 'rgba(22, 16, 12, 0.30)';
    drawPillPath(
      ctx,
      draw.shadowX,
      draw.shadowY,
      layout.canvasWidth - draw.shadowInsetW,
      draw.pillHeight,
      draw.pillRadius,
    );
    ctx.fill();
    ctx.restore();

    // Main pill body
    drawPillPath(
      ctx,
      draw.bodyX,
      draw.bodyY,
      layout.canvasWidth - draw.bodyInsetW,
      draw.pillHeight,
      draw.pillRadius,
    );
    ctx.fillStyle = style.bg;
    ctx.fill();

    ctx.lineWidth = draw.lineWidth;
    ctx.strokeStyle = style.border;
    ctx.stroke();

    // Bold, high-contrast label sized monotonically from measureText
    ctx.fillStyle = style.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font;
    ctx.fillText(spec.label, layout.canvasWidth / 2, draw.textY, layout.textMaxWidth);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.bubbleLayout = layout;
  texture.needsUpdate = true;
  return texture;
}

export function createActionBubbleTexture(
  spec: ActionBubbleSpec,
  options: ActionBubbleTextureOptions = {},
): THREE.CanvasTexture {
  if (options.compact) {
    return createCompactActionBubbleTexture(spec, options.compactVariant ?? 'hero');
  }

  const dims = ACTION_BUBBLE_CANVAS;
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const style = TONE_STYLES[spec.tone];
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle grounded shadow
    ctx.save();
    ctx.fillStyle = 'rgba(22, 16, 12, 0.30)';
    drawPillPath(ctx, 10, 12, dims.width - 20, 92, 46);
    ctx.fill();
    ctx.restore();

    // Main pill body
    drawPillPath(ctx, 8, 6, dims.width - 16, 92, 46);
    ctx.fillStyle = style.bg;
    ctx.fill();

    ctx.lineWidth = 6;
    ctx.strokeStyle = style.border;
    ctx.stroke();

    // Bold, high-contrast label readable independent of background color
    ctx.fillStyle = style.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = spec.label.length > 9 ? dims.fontSizeLong : dims.fontSizeNormal;
    ctx.font = `800 ${fontSize}px ${BUBBLE_FONT_FAMILY}`;
    ctx.fillText(spec.label, dims.width / 2, 54, dims.width - 48);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
