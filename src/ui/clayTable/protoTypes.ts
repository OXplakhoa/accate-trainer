/* PROTOTYPE (branch proto/animals): throwaway code, in memory only. */
import type * as THREE from 'three';

/** Everything the tuning panel can change while playing. Modules read it live, every time. */
export interface Tune {
  /** how much one full-power hit irritates a rival: 1 = normal */
  heat: number;
  /** irritation lost per second */
  cool: number;
  /** how long a stare takes before a normal rival cracks, in ms */
  stareMs: number;
  /** how far the camera leans in while staring, 0..1 */
  lean: number;
  /** multiplies the speed of the flick */
  power: number;
  /** aim help, 0 = none, 1 = a flick roughly towards a head always hits it */
  assist: number;
  juice: number; // stretch in flight, squash and freeze on contact, swing in the hand
  /** m/s², positive */
  gravity: number;
  /** pictures a second while something moves; see pace.ts */
  fps: number;
  /** the small drawn marks above the heads */
  marks: boolean;
  /** a furious rival throws one back */
  throwBack: boolean;
}
export const TUNE: Tune = {
  heat: 1,
  cool: 0.04,
  stareMs: 1400,
  lean: 0.55,
  power: 1,
  assist: 0.6,
  juice: 1,
  gravity: 6,
  fps: 120,
  marks: true,
  throwBack: true,
};

export type Mark = 'anger' | 'sweat' | 'laugh' | 'question' | 'dots';

export interface PeanutHost {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** the element the 3D canvas fills; pointer coordinates are relative to its box */
  readonly el: HTMLElement;
  readonly tune: Tune;
  readonly reduced: boolean;
  readonly signal: AbortSignal;
  rivals(): readonly string[];
  /** centre of a head in world metres; 'hero' is the player's own eyes */
  headOf(id: string): THREE.Vector3;
  /** a peanut touched a rival's head; force 0..1; from = the rival who threw it, '' for the player */
  onHit(id: string, force: number, from: string): void;
  /** a rival tossed one at its own mouth */
  onSnack(id: string, miss: boolean): void;
  onPick(): void;
  /** a peanut from a rival reached the player */
  onHero(from: string): void;
  /** a peanut knocked on wood or felt; force 0..1, x in world metres */
  onKnock(force: number, x: number): void;
  onThrow(): void;
}
export interface Peanuts {
  /** once per frame, dt in seconds */
  step(now: number, dt: number): void;
  /** a rival throws one at the player */
  throwBack(id: string): void;
  /** true while the player has a peanut in hand */
  holding(): boolean;
  /** true while the pointer is on something that can be picked up, or holds it */
  over(): boolean;
  /** the held nut: where it is, and the head behind it; null with empty hands */
  hud(): { aim: string; at: THREE.Vector3 } | null;
  /** one rival flicks a nut at another */
  flickAt(from: string, to: string): void;
  /** a rival tosses a nut into its own mouth */
  snack(id: string): void;
  /** throw one at a rival without a gesture (panel button) */
  throwAt(id: string, power?: number): void;
  /** nuts at rest on the table top or floor */
  litter(): number;
  /** something is in the air or in your hand */
  active(): boolean;
  /** send every resting nut home to the bowl */
  tidy(): number;
  dispose(): void;
}

export interface RivalMood {
  readonly id: string;
  readonly name: string;
  /** 0..1 */
  readonly heat: number;
  /** short Vietnamese words for what it is doing now */
  readonly doing: string;
}
export interface PanelActions {
  throwAt(id: string): void;
  stareAt(id: string): void;
  calm(): void;
  /** plays the table's reaction to a shown bluff, without needing to win one */
  bluff(): void;
  /** the outburst of one animal, or of the whole table one after the other */
  rage(id: string): void;
  rageAll(): void;
  rivalThrow(): void;
  snack(): void;
  riffle(): void;
  /** everyone remembers something: see how they start the next hand */
  grudge(): void;
  war(): void;
  night(kind: string): void;
  nights: readonly (readonly [string, string])[];
}
export interface Panel {
  /** called about 5 times a second */
  draw(l: readonly RivalMood[]): void;
  dispose(): void;
}
export interface Marks {
  show(id: string, kind: Mark, ms: number): void;
  /** called every frame with the screen point above the head, in px of the layer */
  place(id: string, x: number, y: number, visible: boolean): void;
  dispose(): void;
}
