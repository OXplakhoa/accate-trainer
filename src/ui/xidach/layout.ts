import type { RivalId } from '../../engine';
import { computeSeatLayouts, type SeatLayout, type SeatLayoutMap } from '../drill3d/scene/seatLayout';
import { HERO_SEAT_ID } from './types';

export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];

export interface CardSlotTransform {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotX: number;
  readonly rotY: number;
  readonly rotZ: number;
  readonly scale: number;
}

export interface XidachSeatGeometry {
  readonly seatId: string;
  readonly isHero: boolean;
  readonly angle: number;
  readonly characterPos: Vec3;
  readonly characterRotY: number;
  readonly chairPos: Vec3;
  readonly chairRotY: number;
  readonly cardOrigin: Vec3;
  readonly cardRotY: number;
  readonly stackPos: Vec2;
  readonly stackScale: number;
  readonly betPos: Vec2;
  readonly betScale: number;
  readonly dealerMarkerPos: Vec2;
  readonly ringPos: Vec2;
  readonly ringScale: Vec2;
}

/** Central deck resting spot on the felt (no board, no central pot). */
export const XIDACH_DECK_POS: Vec3 = [0, 0.02, -0.06];
export const HERO_CARD_CENTER: Vec3 = [0, 0.036, 0.78];
export const HERO_STACK_POS: Vec2 = [-0.94, 0.76];
export const HERO_BET_POS: Vec2 = [0.48, 0.48];
export const HERO_DEALER_MARKER_POS: Vec2 = [-0.56, 0.64];

/** Base card dimensions matching flatCard(0.31, 0.005, 0.43). */
export const BASE_CARD_WIDTH = 0.31;
export const BASE_CARD_HEIGHT = 0.43;

/**
 * Computes Xì dách table geometry for Hero + 1..9 rivals by reusing the clay poker
 * chair/character positions and placing stacks, 2-5 card fans, bets, and dealer markers
 * on three clean concentric rings around the oval felt.
 */
export function computeXidachSeatGeometries(
  rivalIds: readonly RivalId[],
): Readonly<Record<string, XidachSeatGeometry>> {
  const pokerLayouts: SeatLayoutMap = computeSeatLayouts(rivalIds);
  const seatCount = rivalIds.length + 1;
  const compact = seatCount >= 7;

  const stackScale = seatCount <= 6 ? 0.54 : seatCount <= 8 ? 0.48 : 0.44;
  const betScale = seatCount <= 6 ? 0.58 : seatCount <= 8 ? 0.52 : 0.48;
  const cardRx = compact ? 1.58 : 1.54;
  const cardRz = compact ? 0.95 : 0.92;
  const betRx = compact ? 1.06 : 1.1;
  const betRz = compact ? 0.6 : 0.63;
  const stackRx = 1.84;
  const stackRz = 1.12;
  const markerRx = 1.28;
  const markerRz = 0.75;

  const out: Record<string, XidachSeatGeometry> = {
    [HERO_SEAT_ID]: {
      seatId: HERO_SEAT_ID,
      isHero: true,
      angle: Math.PI,
      characterPos: pokerLayouts.hero.characterPos,
      characterRotY: pokerLayouts.hero.characterRotY,
      chairPos: pokerLayouts.hero.chairPos,
      chairRotY: pokerLayouts.hero.chairRotY,
      cardOrigin: HERO_CARD_CENTER,
      cardRotY: 0,
      stackPos: HERO_STACK_POS,
      stackScale: 0.74,
      betPos: HERO_BET_POS,
      betScale: 0.84,
      dealerMarkerPos: HERO_DEALER_MARKER_POS,
      ringPos: [HERO_CARD_CENTER[0], HERO_CARD_CENTER[2]],
      ringScale: [0.68, 0.36],
    },
  };

  for (const rivalId of rivalIds) {
    const base: SeatLayout | undefined = pokerLayouts[rivalId];
    if (!base) continue;
    const phi = base.angle;
    const s = Math.sin(phi);
    const c = Math.cos(phi);

    // Stack sits slightly offset along the outer felt rim so it stays clear of wide 5-card fans.
    const stackPhi = phi + (s < -0.1 ? -0.11 : 0.11);
    const stackPos: Vec2 = [stackRx * Math.sin(stackPhi), -stackRz * Math.cos(stackPhi)];

    const cardOrigin: Vec3 = [cardRx * s, 0.014, -cardRz * c];
    const betPos: Vec2 = [betRx * s, -betRz * c];

    // Dealer marker sits slightly to one side of the inner ring so it never overlaps the bet or cards.
    const markerPhi = phi + (s < 0 ? 0.18 : -0.18);
    const dealerMarkerPos: Vec2 = [
      markerRx * Math.sin(markerPhi),
      -markerRz * Math.cos(markerPhi),
    ];

    const ringScale: Vec2 = compact ? [0.34, 0.25] : [0.4, 0.29];

    out[rivalId] = {
      seatId: rivalId,
      isHero: false,
      angle: phi,
      characterPos: base.characterPos,
      characterRotY: base.characterRotY,
      chairPos: base.chairPos,
      chairRotY: base.chairRotY,
      cardOrigin,
      cardRotY: base.cardRotY,
      stackPos,
      stackScale,
      betPos,
      betScale,
      dealerMarkerPos,
      ringPos: [cardOrigin[0], cardOrigin[2]],
      ringScale,
    };
  }

  return out;
}

/**
 * Computes local transforms for 1..5 cards in a seat's fan.
 *
 * Cards cascade left-to-right with ascending Y (`+0.004` per card) so card `i+1` overlaps
 * only the right portion of card `i`, leaving every card's top-left jumbo rank + suit pip
 * unobstructed and legible for both hero and face-up rivals.
 */
export function computeCardFan(params: {
  readonly count: number;
  readonly isHero: boolean;
  readonly faceUp: boolean;
  readonly seatCount: number;
}): readonly CardSlotTransform[] {
  const count = Math.max(0, Math.min(5, Math.floor(params.count)));
  if (count === 0) return [];

  if (params.isHero) {
    // Hero cards: large, gently angled toward camera when face-up, guaranteed >= 42% corner exposure.
    const scale = count <= 3 ? 0.86 : count === 4 ? 0.8 : 0.75;
    const cardW = BASE_CARD_WIDTH * scale;
    const dx = cardW * (params.faceUp ? 0.5 : 0.36);
    const mid = (count - 1) / 2;
    const slots: CardSlotTransform[] = [];
    for (let i = 0; i < count; i += 1) {
      const offset = i - mid;
      slots.push({
        x: offset * dx,
        y: 0.012 + i * 0.005,
        z: Math.abs(offset) * 0.008,
        rotX: params.faceUp ? 0.16 : 0,
        rotY: -offset * 0.035,
        rotZ: params.faceUp ? 0 : Math.PI,
        scale,
      });
    }
    return slots;
  }

  // Rival cards: scale gracefully by table size while preserving >= 38% exposed corner when face-up.
  const scale = params.seatCount <= 6 ? 0.62 : params.seatCount <= 8 ? 0.55 : 0.5;
  const cardW = BASE_CARD_WIDTH * scale;
  const dx = cardW * (params.faceUp ? 0.42 : 0.24);
  const dz = params.faceUp ? 0.008 : 0.004;
  const mid = (count - 1) / 2;
  const slots: CardSlotTransform[] = [];

  for (let i = 0; i < count; i += 1) {
    const offset = i - mid;
    slots.push({
      x: offset * dx,
      y: 0.012 + i * 0.0045,
      z: i * dz,
      rotX: params.faceUp ? 0.14 : 0,
      rotY: params.faceUp ? -offset * 0.025 : 0,
      rotZ: params.faceUp ? 0 : Math.PI,
      scale,
    });
  }

  return slots;
}

/**
 * Computes the total horizontal span (in metres) occupied by a fan of `count` cards.
 */
export function fanWidthMetres(slots: readonly CardSlotTransform[]): number {
  if (slots.length === 0) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const s of slots) {
    const half = (BASE_CARD_WIDTH * s.scale) / 2;
    minX = Math.min(minX, s.x - half);
    maxX = Math.max(maxX, s.x + half);
  }
  return maxX - minX;
}
