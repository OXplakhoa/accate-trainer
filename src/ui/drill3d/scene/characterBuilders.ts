import * as THREE from './smoothGeometry';
import { createMatteMaterial, SCENE_COLORS } from './palette';

export function createTaperedSleeveGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  radialSegments: number,
  startRx: number,
  startRy: number,
  endRx: number,
  endRy: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const normalUp = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i += 1) {
    const u = i / tubularSegments;
    const smooth = u * u * (3 - 2 * u);
    const rx = startRx + (endRx - startRx) * smooth;
    const ry = startRy + (endRy - startRy) * smooth;

    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    right.crossVectors(tangent, worldUp).normalize();
    normalUp.crossVectors(right, tangent).normalize();

    for (let j = 0; j <= radialSegments; j += 1) {
      const v = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(v);
      const sin = Math.sin(v);

      const vx = pos.x + right.x * (cos * rx) + normalUp.x * (sin * ry);
      const vy = pos.y + right.y * (cos * rx) + normalUp.y * (sin * ry);
      const vz = pos.z + right.z * (cos * rx) + normalUp.z * (sin * ry);
      positions.push(vx, vy, vz);

      const nx = right.x * (cos / rx) + normalUp.x * (sin / ry);
      const ny = right.y * (cos / rx) + normalUp.y * (sin / ry);
      const nz = right.z * (cos / rx) + normalUp.z * (sin / ry);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / nLen, ny / nLen, nz / nLen);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export function buildHeroPresence(): THREE.Group {
  const hero = new THREE.Group();
  hero.name = 'HeroPresence';

  const sleeveMat = createMatteMaterial(SCENE_COLORS.heroSleeve, { roughness: 0.88 });
  const cuffMat = createMatteMaterial(SCENE_COLORS.heroCuff, { roughness: 0.86 });
  const skinMat = createMatteMaterial(SCENE_COLORS.heroSkin, { roughness: 0.82 });

  const heroSleeveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.24, -0.62),
    new THREE.Vector3(0, -0.05, -0.44),
    new THREE.Vector3(0, 0.004, -0.28),
    new THREE.Vector3(0, 0.004, -0.14),
    new THREE.Vector3(0, 0.0, -0.026),
  ]);
  const sleeveGeo = createTaperedSleeveGeometry(
    heroSleeveCurve,
    22,
    18,
    0.066,
    0.046,
    0.0524,
    0.0276,
  );

  const cuffProfile = [
    new THREE.Vector2(0.0, -0.028),
    new THREE.Vector2(0.046, -0.028),
    new THREE.Vector2(0.047, -0.016),
    new THREE.Vector2(0.042, 0.01),
    new THREE.Vector2(0.037, 0.014),
    new THREE.Vector2(0.0, 0.014),
  ];
  const cuffGeo = new THREE.LatheGeometry(cuffProfile, 18);
  cuffGeo.rotateX(Math.PI / 2);

  const wristGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.038, 16);
  wristGeo.rotateX(Math.PI / 2);

  const palmGeo = new THREE.SphereGeometry(0.056, 16, 14);
  const fingerLengths: readonly number[] = [0.044, 0.051, 0.048, 0.039];
  const fingerGeos = fingerLengths.map((len) => {
    const geo = new THREE.CapsuleGeometry(0.012, len, 6, 8);
    geo.rotateX(Math.PI / 2 + 0.08);
    return geo;
  });
  const thumbGeo = new THREE.CapsuleGeometry(0.013, 0.038, 6, 8);
  thumbGeo.rotateX(Math.PI / 2 + 0.06);

  for (const sx of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.name = sx < 0 ? 'HeroArmLeft' : 'HeroArmRight';
    armGroup.position.set(sx * 0.54, 0.122, 1.3);
    armGroup.rotation.y = Math.PI - sx * 0.26;

    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.name = 'HeroSleeve';
    sleeve.position.set(0, 0.038, 0);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;
    armGroup.add(sleeve);

    const cuff = new THREE.Mesh(cuffGeo, cuffMat);
    cuff.name = 'HeroCuff';
    cuff.scale.set(1.14, 0.6, 1.0);
    cuff.position.set(0, 0.038, 0);
    cuff.castShadow = true;
    armGroup.add(cuff);

    const wrist = new THREE.Mesh(wristGeo, skinMat);
    wrist.name = 'HeroWrist';
    wrist.scale.set(1.1, 0.58, 1.0);
    wrist.position.set(0, 0.033, 0.024);
    wrist.castShadow = true;
    armGroup.add(wrist);

    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.name = 'HeroPalm';
    palm.scale.set(1.08, 0.46, 1.15);
    palm.position.set(0, 0.028, 0.068);
    palm.castShadow = true;
    palm.receiveShadow = true;
    armGroup.add(palm);

    for (let i = 0; i < 4; i += 1) {
      const lateral = (-1.5 + i) * sx;
      const len = fingerLengths[i] ?? 0.044;
      const finger = new THREE.Mesh(fingerGeos[i], skinMat);
      finger.name = `HeroFinger${i}`;
      finger.position.set(lateral * 0.024, 0.019, 0.118 + (len - 0.044) * 0.45);
      finger.rotation.y = lateral * 0.055;
      finger.castShadow = false;
      armGroup.add(finger);
    }

    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.name = 'HeroThumb';
    thumb.position.set(-sx * 0.056, 0.02, 0.07);
    thumb.rotation.y = -sx * 0.48;
    thumb.castShadow = false;
    armGroup.add(thumb);

    hero.add(armGroup);
  }

  return hero;
}
