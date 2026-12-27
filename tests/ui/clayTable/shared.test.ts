import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

/* Three.js draws its object ids from Math.random, already while it loads */
vi.hoisted(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));

/* one model is enough: every .glb goes through the same loader */
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', async () => {
  const T = await import('three');
  return {
    GLTFLoader: class {
      loadAsync() {
        const scene = new T.Group();
        const part = new T.Mesh(new T.BoxGeometry(0.1, 0.02, 0.1));
        part.name = 'Chip';
        scene.add(part);
        return Promise.resolve({ scene, asset: {} });
      }
    },
  };
});

/** a 2D context that accepts every call: only the texture objects matter here */
const pen: unknown = new Proxy(() => pen, {
  get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : pen),
  set: () => true,
});

beforeAll(() => {
  const canvas = () => ({ width: 1, height: 1, getContext: () => pen });
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal(
    'Path2D',
    class {
      addPath() {}
    },
  );
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('leaving a 3D table', () => {
  it('lets go of everything the next table will use again', async () => {
    const clay = await import('../../../src/ui/clayTable/clay');
    const kit = await import('../../../src/ui/clayTable/rooms/kit');
    const { cardBack } = await import('../../../src/ui/clayTable/backs');
    const { flatCard } = await import('../../../src/ui/drill3d/scene/flights');
    const { releaseShared } = await import('../../../src/ui/drill3d/scene/palette');
    await clay.loadClay();

    const room = new THREE.Group();
    const halo = kit.halo(room, 1, 0xffffff, [0, 0, 0]);
    const shadow = kit.contact(room, 1, 1, [0, 0, 0]);
    const part = clay.clayGroup('chip', ['Chip']).children[0] as THREE.Mesh;
    const shared = {
      model: part.geometry,
      handSkin: part.material as THREE.Material,
      chip: clay.chipGeo(new THREE.BufferGeometry()),
      roomMaterial: kit.mat(0x123456),
      glow: halo.material.map!,
      floorShadow: (shadow.material as THREE.MeshBasicMaterial).map!,
      cardBack: cardBack(),
      card: flatCard(0.2, 0.01, 0.3),
      cardFaceDown: flatCard(0.2, 0.01, 0.3, true),
      sprite: halo.geometry,
    };

    // A renderer hangs a 'dispose' listener on each thing it uploads, and that listener keeps the whole renderer alive.
    const held = new Set(Object.keys(shared));
    for (const [name, thing] of Object.entries(shared))
      (thing as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () =>
        held.delete(name),
      );
    releaseShared();
    expect([...held]).toEqual([]);

    // still the same objects with their data, so the next table only uploads them again
    expect(clay.clayGroup('chip', ['Chip']).children[0]).toHaveProperty('geometry', shared.model);
    expect(kit.mat(0x123456)).toBe(shared.roomMaterial);
    expect(shared.card.attributes.position!.count).toBeGreaterThan(0);
  });
});
