import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import { createPondHolePathXY, createPondShapeXY, getPondCurve, POND_BED_Y } from './pondShape';

export const DIORAMA_HALF = 10.0; // 20m x 20m crisp square architectural diorama

/**
 * Builds the museum-grade square miniature diorama base with a genuinely carved-out
 * Koi Pond cavity, wet bluestone courtyard paving, natural stone pond curbing, and stepping stones.
 */
export function buildDioramaBase(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'DioramaBase';

  const half = DIORAMA_HALF;

  // 1. Hollowed Square Architectural Plinth Core (y = -0.82 to -0.02) WITH pond cutout!
  // This ensures the pond basin is truly recessed below courtyard grade so water & koi are fully visible.
  const plinthShape = new THREE.Shape();
  plinthShape.moveTo(-half, -half);
  plinthShape.lineTo(half, -half);
  plinthShape.lineTo(half, half);
  plinthShape.lineTo(-half, half);
  plinthShape.closePath();
  plinthShape.holes.push(createPondHolePathXY(1.0, 64));

  const upperPlinthH = 0.80;
  const plinthCoreGeo = new THREE.ExtrudeGeometry(plinthShape, {
    depth: upperPlinthH,
    bevelEnabled: false,
    curveSegments: 1,
  });
  plinthCoreGeo.rotateX(-Math.PI / 2);
  // Assign clean world-scale side UVs so dark masonry wraps cleanly around diorama base edges
  const pPos = plinthCoreGeo.attributes.position;
  const pUv = new Float32Array(pPos.count * 2);
  for (let i = 0; i < pPos.count; i++) {
    const x = pPos.getX(i);
    const y = pPos.getY(i);
    const z = pPos.getZ(i);
    pUv[i * 2] = (x + z) * 0.14;
    pUv[i * 2 + 1] = y * 0.5;
  }
  plinthCoreGeo.setAttribute('uv', new THREE.BufferAttribute(pUv, 2));

  const plinthCore = new THREE.Mesh(plinthCoreGeo, mats.plinthDarkStone);
  plinthCore.position.y = -0.82;
  plinthCore.receiveShadow = true;
  plinthCore.castShadow = true;
  group.add(plinthCore);

  // Solid lower foundation stratum beneath the pond bed (y = -1.14 to -0.80)
  const lowerPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(half * 2, 0.34, half * 2),
    mats.plinthDarkStone,
  );
  lowerPlinth.position.set(0, -0.97, 0);
  lowerPlinth.receiveShadow = true;
  group.add(lowerPlinth);

  // Recessed smoked-bronze presentation skirt base (museum architectural model plinth trim)
  const baseSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(half * 2 + 0.16, 0.24, half * 2 + 0.16),
    mats.plinthBronzeTrim,
  );
  baseSkirt.position.set(0, -1.25, 0);
  baseSkirt.receiveShadow = true;
  group.add(baseSkirt);

  // Fine perimeter bevelled bluestone edging frame around top edge of square base
  const rimThick = 0.22;
  const rimH = 0.14;
  const rimConfigs: Array<[number, number, number, number]> = [
    [0, -half + rimThick * 0.5, half * 2 + 0.04, rimThick],
    [0, half - rimThick * 0.5, half * 2 + 0.04, rimThick],
    [-half + rimThick * 0.5, 0, rimThick, half * 2 - rimThick * 2],
    [half - rimThick * 0.5, 0, rimThick, half * 2 - rimThick * 2],
  ];
  for (const [rx, rz, rw, rd] of rimConfigs) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(rw, rimH, rd), mats.bluestoneDryRim);
    rim.position.set(rx, -0.03, rz);
    rim.receiveShadow = true;
    rim.castShadow = true;
    group.add(rim);
  }

  // 2. Main Wet Bluestone Courtyard Ground Plane with Carved Organic Koi Pond Cutout
  const groundShape = new THREE.Shape();
  const gh = half - 0.18;
  groundShape.moveTo(-gh, -gh);
  groundShape.lineTo(gh, -gh);
  groundShape.lineTo(gh, gh);
  groundShape.lineTo(-gh, gh);
  groundShape.closePath();
  groundShape.holes.push(createPondHolePathXY(1.0, 64));

  const groundGeo = new THREE.ShapeGeometry(groundShape, 1);
  const posAttr = groundGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    uvArr[i * 2] = (x + gh) / (gh * 2);
    uvArr[i * 2 + 1] = (y + gh) / (gh * 2);
  }
  groundGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const groundMesh = new THREE.Mesh(groundGeo, mats.bluestoneWet);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = 0.006;
  groundMesh.receiveShadow = true;
  groundMesh.name = 'CourtyardBluestoneFloor';
  group.add(groundMesh);

  // 3. Recessed Pond Basin Floor & Submerged River Pebbles (visible beneath translucent water!)
  const pondFloorGeo = new THREE.ShapeGeometry(createPondShapeXY(1.04, 64));
  const pondFloor = new THREE.Mesh(pondFloorGeo, mats.pondBedDark);
  pondFloor.rotation.x = -Math.PI / 2;
  pondFloor.position.y = POND_BED_Y;
  pondFloor.receiveShadow = true;
  group.add(pondFloor);

  // Submerged smooth dark river pebbles & flat slate rocks on the pond bed
  const pebbleGeo = new THREE.DodecahedronGeometry(0.18, 1);
  const pebbleInst = new THREE.InstancedMesh(pebbleGeo, mats.taihuRock, 44);
  const dummy = new THREE.Object3D();
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 44; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 2.25;
    const px = -0.85 + Math.cos(ang) * rad * 1.15;
    const pz = 1.35 + Math.sin(ang) * rad * 1.05;
    dummy.position.set(px, POND_BED_Y + 0.06, pz);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(0.65 + rand() * 1.25, 0.25 + rand() * 0.30, 0.65 + rand() * 1.15);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(i, dummy.matrix);
  }
  pebbleInst.receiveShadow = true;
  group.add(pebbleInst);

  // 4. Natural Weathered Flat River-Ledge Coping Stones around the Koi Pond Margin
  const pondCurve = getPondCurve();
  const copingCount = 46;
  const copingGeo = new THREE.DodecahedronGeometry(0.28, 1);
  // Flatten & rough up stone geometry so coping stones look like natural flat mossy granite ledges
  const cPos = copingGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const z = cPos.getZ(i);
    const rough = 0.86 + 0.28 * Math.sin(x * 13.0 + z * 9.0) * Math.cos(y * 11.0);
    cPos.setXYZ(i, x * rough, y * 0.42 * rough, z * rough);
  }
  copingGeo.computeVertexNormals();

  const copingInst = new THREE.InstancedMesh(copingGeo, mats.taihuRock, copingCount);
  for (let i = 0; i < copingCount; i++) {
    const t = i / copingCount;
    const pt = pondCurve.getPointAt(t);
    const tangent = pondCurve.getTangentAt(t);
    const outward = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const jitter = (rand() - 0.5) * 0.14;
    dummy.position.set(
      pt.x + outward.x * (0.14 + jitter),
      0.015 + (rand() - 0.5) * 0.04,
      pt.z + outward.z * (0.14 + jitter),
    );
    dummy.rotation.set((rand() - 0.5) * 0.14, Math.atan2(tangent.x, tangent.z) + (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.14);
    dummy.scale.set(0.95 + rand() * 0.9, 0.72 + rand() * 0.65, 1.1 + rand() * 0.9);
    dummy.updateMatrix();
    copingInst.setMatrixAt(i, dummy.matrix);
  }
  copingInst.castShadow = true;
  copingInst.receiveShadow = true;
  group.add(copingInst);

  // 5. Flat Bluestone Stepping Stones (汀步) gracefully crossing the south-east arc of the pond
  const steppingStones: Array<[number, number, number, number, number]> = [
    [-3.35, 3.45, 0.72, 0.52, 0.22],
    [-2.42, 3.02, 0.78, 0.56, -0.15],
    [-1.42, 2.75, 0.82, 0.58, 0.08],
    [-0.38, 2.52, 0.76, 0.54, -0.18],
    [0.62, 2.38, 0.80, 0.56, 0.14],
    [1.62, 2.28, 0.74, 0.54, -0.06],
    [2.58, 2.35, 0.84, 0.60, 0.04],
  ];
  for (const [sx, sz, sw, sd, rot] of steppingStones) {
    const pier = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.min(sw, sd) * 0.34, Math.min(sw, sd) * 0.42, 0.74, 8),
      mats.taihuRock,
    );
    pier.position.set(sx, -0.41, sz);
    group.add(pier);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(sw, 0.11, sd),
      mats.bluestoneDryRim,
    );
    slab.position.set(sx, -0.015, sz);
    slab.rotation.y = rot;
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
  }

  // 6. Raised Courtyard Bluestone Flagstone Walkway
  const pathSlabs: Array<[number, number, number, number]> = [
    [5.35, 7.65, 1.15, 0.78],
    [4.65, 6.72, 1.05, 0.76],
    [3.82, 5.82, 1.02, 0.78],
    [3.05, 4.92, 1.08, 0.74],
    [2.75, 3.85, 1.12, 0.82],
    [1.25, 5.45, 1.05, 0.74],
    [-0.15, 5.62, 1.10, 0.72],
    [-1.58, 5.48, 1.02, 0.74],
    [-2.95, 5.15, 1.06, 0.72],
    [-4.35, 4.78, 1.02, 0.74],
    [-5.65, 4.25, 1.04, 0.76],
    [-6.65, 3.55, 1.10, 0.78],
    [-6.85, 2.05, 1.05, 0.72],
    [-6.95, 0.95, 0.96, 0.68],
  ];
  for (const [px, pz, pw, pd] of pathSlabs) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.04, pd), mats.bluestoneDryRim);
    slab.position.set(px, 0.022, pz);
    slab.rotation.y = (rand() - 0.5) * 0.06;
    slab.receiveShadow = true;
    slab.castShadow = true;
    group.add(slab);
  }

  // 7. Subtle Damp Moss & Soil Planting Beds along bamboo grove & NW scholar tree corner
  const soilBed1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 5.8), mats.mossVelvet);
  soilBed1.position.set(-8.3, 0.03, 6.3);
  soilBed1.receiveShadow = true;
  group.add(soilBed1);

  const soilBed2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 5.2), mats.mossVelvet);
  soilBed2.position.set(-8.6, 0.025, -0.4);
  soilBed2.receiveShadow = true;
  group.add(soilBed2);

  const soilBed3 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.72, 0.11, 14), mats.mossVelvet);
  soilBed3.position.set(-4.35, 0.04, -1.65);
  soilBed3.receiveShadow = true;
  group.add(soilBed3);

  return group;
}
