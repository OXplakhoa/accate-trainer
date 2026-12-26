import type { BufferGeometry, CanvasTexture } from 'three';

/**
 * Hooks a table can hang on the shared scene while it is on screen. The defaults leave the code-built models as they are;
 * the clay table installs its own on mount and resets them on dispose, so Drill and Tournament never see them.
 */
export interface TableSkin {
  /** The clay table: finer meshes, thrown cards and chips, stacks beside the cards. */
  readonly clay: boolean;
  /** One back shared by every card, so a theme can repaint the whole deck at once; null = the scene paints its own. */
  cardBack(): CanvasTexture | null;
  chip(code: BufferGeometry): BufferGeometry;
  shoulderX(rivalId: string, x: number): number;
  shoulderY(rivalId: string, y: number): number;
}

const plain: TableSkin = {
  clay: false,
  cardBack: () => null,
  chip: (code) => code,
  shoulderX: (_rivalId, x) => x,
  shoulderY: (_rivalId, y) => y,
};

export let skin: TableSkin = plain;
export function setSkin(next: TableSkin | null): void {
  skin = next ?? plain;
}
