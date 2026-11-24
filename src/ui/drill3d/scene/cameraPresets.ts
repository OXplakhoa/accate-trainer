import type { ScenePhase } from '../contract';

export interface CameraPreset {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly baseFov: number;
  readonly minHFov: number;
}

/**
 * Three distinct camera angles per spec:
 * - arrival: horizontal / eye-level establishing shot across the cream room & oval table with unoccluded pot
 * - decision: fixed elevated diagonal angle with legible board, pot, call, Hero cards & all rival faces
 * - review: shifted reaction diagonal focusing on the rivals' expressions & synced table highlights
 */
export const CAMERA_PRESETS: Record<ScenePhase, CameraPreset> = {
  arrival: {
    position: [0.0, 1.44, 4.24],
    target: [0.0, 0.3, -0.3],
    baseFov: 38,
    minHFov: 56,
  },
  decision: {
    position: [-0.88, 2.22, 3.48],
    target: [-0.14, 0.12, -0.18],
    baseFov: 38,
    minHFov: 58,
  },
  review: {
    position: [0.96, 1.66, 3.38],
    target: [0.18, 0.26, -0.34],
    baseFov: 37,
    minHFov: 58,
  },
};

/**
 * Pure, Three.js-free camera preset interpolation for 4–10 player tables.
 * Keeps the three existing camera angles and reproduces `CAMERA_PRESETS` identically at <= 4 seats,
 * pulling back and widening FOV smoothly as seats grow toward 10.
 */
export function computeCameraPreset(phase: ScenePhase, seatCount: number): CameraPreset {
  const base = CAMERA_PRESETS[phase];
  if (seatCount <= 4) {
    return base;
  }
  const t = Math.min(1, Math.max(0, (seatCount - 4) / 6));
  // Concave framing curve tracks sin(maxAngle) so flank heads at 5–7 seats never clip
  const u = Math.pow(t, 0.52);
  const pullback = 1 + 0.27 * u;
  const dx = base.position[0] - base.target[0];
  const dy = base.position[1] - base.target[1];
  const dz = base.position[2] - base.target[2];
  const targetX = base.target[0] * (1 - 0.85 * u);
  const targetY = base.target[1] + 0.06 * u;
  const targetZ = base.target[2] - 0.05 * u;
  return {
    position: [
      targetX + dx * pullback * (phase === 'decision' ? 1 - 0.38 * u : 1),
      targetY + dy * (1 + 0.25 * u),
      targetZ + dz * pullback,
    ],
    target: [targetX, targetY, targetZ],
    baseFov: base.baseFov + 5.2 * u,
    minHFov: base.minHFov + 16.0 * u,
  };
}
