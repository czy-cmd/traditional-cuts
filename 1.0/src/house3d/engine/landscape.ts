import * as THREE from 'three';
import { MaterialLibrary } from './materials';

/** Deterministic pseudo-random generator for organic reproducible garden layout */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Sculpts an authentic unified Suzhou Taihu scholar limestone rock (太湖石 — 瘦、皱、漏、透)
 * using an asymmetric stratified overhanging limestone monolith with natural eroded clefts & mossy footing.
 */
function createTaihuRock(scale: number, seed: number, mats: MaterialLibrary): THREE.Group {
  const rng = makeRng(seed);
  const g = new THREE.Group();

  const sculptCrag = (
    radius: number,
    detail: number,
    sx: number,
    sy: number,
    sz: number,
    leanX: number,
    seedOff: number,
  ) => {
    const geo = new THREE.IcosahedronGeometry(radius * scale, detail);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ny = v.y / Math.max(radius * scale, 0.01); // -1..+1
      // Dramatic stratified limestone ridges & eroded hollows
      const strata = Math.sin(v.y * 12.5 + v.x * 4.5 + seedOff) * 0.16;
      const folds = Math.sin(v.x * 6.4 - v.z * 5.8 + seedOff * 1.3) * Math.cos(v.y * 4.8) * 0.26;
      const pits = Math.max(0, Math.sin(v.x * 9.2 + seedOff) * Math.sin(v.y * 8.4) * Math.cos(v.z * 9.5)) * 0.36;
      // Asymmetric scholar-stone overhang silhouette (narrow waist, dramatic leaning crest)
      const waist = 1.0 - 0.24 * Math.exp(-Math.pow((ny + 0.12) * 2.1, 2));
      const d = Math.max(0.45, 1.0 + strata + folds - pits);
      const shearX = Math.max(0, ny + 0.4) * leanX * radius * scale;
      pos.setXYZ(i, v.x * sx * d * waist + shearX, v.y * sy * d, v.z * sz * d * waist);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Unified primary dramatic leaning Taihu limestone monolith
  const mainPeak = new THREE.Mesh(sculptCrag(0.46, 3, 0.92, 1.68, 0.68, 0.36, seed + 5), mats.taihuRock);
  mainPeak.position.set(0, 0.66 * scale, 0);
  mainPeak.castShadow = true;
  mainPeak.receiveShadow = true;
  g.add(mainPeak);

  // Asymmetric fused lower flanking boulder ridge (natural garden rockery composition)
  const flank = new THREE.Mesh(sculptCrag(0.38, 3, 1.25, 0.72, 0.88, -0.18, seed + 23), mats.taihuRock);
  flank.position.set(-0.34 * scale, 0.24 * scale, 0.10 * scale);
  flank.rotation.y = rng() * 1.2;
  flank.castShadow = true;
  flank.receiveShadow = true;
  g.add(flank);

  // Grounded flat weathered limestone footing ledge
  const footing = new THREE.Mesh(sculptCrag(0.42, 2, 1.38, 0.38, 1.06, 0.05, seed + 41), mats.taihuRock);
  footing.position.set(0.14 * scale, 0.12 * scale, -0.06 * scale);
  footing.castShadow = true;
  footing.receiveShadow = true;
  g.add(footing);

  return g;
}

/**
 * Builds an organic Jiangnan bamboo grove (竹林) with gently arching segmented culms,
 * node rings, and hundreds of layered botanical bamboo leaf cluster cards swaying in the breeze.
 */
function buildBambooGrove(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'BambooGrove';
  const rng = makeRng(2026);

  // Culm root positions: lush cluster framing the West wall & behind Moon Gate
  // without blocking the South-West sightline directly into the circular Moon Gate arch!
  const culmSpots: Array<[number, number, number]> = [
    // SW bamboo grove framing the far-left corner along the west wall
    [-9.05, 8.2, 5.3], [-8.55, 7.6, 4.7], [-8.95, 6.8, 5.5], [-8.25, 6.4, 4.5],
    [-8.85, 5.5, 5.1], [-8.35, 4.8, 4.4], [-8.95, 4.1, 4.9], [-8.45, 3.5, 4.3],
    [-7.65, 8.5, 4.4], [-6.95, 8.7, 3.8],
    // Behind Moon Gate along the West wall & West corridor back (visible THROUGH the Moon Gate!)
    [-8.95, 1.8, 5.5], [-8.55, 1.1, 4.9], [-9.05, 0.3, 5.3], [-8.65, -0.6, 5.1],
    [-8.95, -1.5, 5.4], [-8.55, -2.4, 4.7], [-8.95, -3.5, 5.6], [-8.45, -4.4, 5.2],
    [-8.85, -5.6, 5.8], [-8.25, -6.5, 5.0], [-8.75, -7.6, 5.4],
    // Graceful accent cluster beside the octagonal window end of the Moon Gate wall
    [-4.15, 2.25, 4.1], [-3.85, 1.85, 3.6],
    // Subtle graceful bamboo cluster by SE courtyard corner beside gatehouse
    [8.45, 7.6, 4.5], [8.85, 8.3, 4.9], [7.95, 8.4, 4.1], [8.75, 6.9, 4.3],
  ];

  // Collect all leaf card transforms to draw efficiently via a single InstancedMesh!
  const leafMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let idx = 0; idx < culmSpots.length; idx++) {
    const [bx, bz, height] = culmSpots[idx];
    const leanX = (rng() - 0.42) * 0.95; // Slight gentle lean inward toward courtyard light
    const leanZ = (rng() - 0.5) * 0.85;
    const radius = 0.032 + rng() * 0.016;

    const p0 = new THREE.Vector3(bx, 0.0, bz);
    const p1 = new THREE.Vector3(bx + leanX * 0.22, height * 0.35, bz + leanZ * 0.22);
    const p2 = new THREE.Vector3(bx + leanX * 0.62, height * 0.72, bz + leanZ * 0.62);
    const p3 = new THREE.Vector3(bx + leanX * 1.15, height, bz + leanZ * 1.15);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);

    const culmGeo = new THREE.TubeGeometry(curve, 10, radius, 6, false);
    const culm = new THREE.Mesh(culmGeo, mats.bambooCulm);
    culm.castShadow = true;
    g.add(culm);

    // Add 7-11 layered curved botanical leaf sprays along upper 60% of each bamboo culm
    const nSprays = 7 + Math.floor(rng() * 5);
    for (let s = 0; s < nSprays; s++) {
      const t = 0.42 + (s / nSprays) * 0.56 + (rng() - 0.5) * 0.05;
      const pt = curve.getPointAt(Math.min(0.99, Math.max(0.38, t)));
      const yaw = rng() * Math.PI * 2;
      const pitch = 0.28 + rng() * 0.52;
      const sc = 0.68 + rng() * 0.58;

      dummy.position.set(
        pt.x + Math.cos(yaw) * 0.16,
        pt.y + (rng() - 0.5) * 0.12,
        pt.z + Math.sin(yaw) * 0.16,
      );
      dummy.rotation.set(pitch, yaw, (rng() - 0.5) * 0.5);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());
    }
  }

  // Gently arched leaf cluster plane (not stiff flat cardboard!)
  const leafGeo = new THREE.PlaneGeometry(0.95, 0.95, 2, 3);
  const lp = leafGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    const y = lp.getY(i);
    // Natural graceful downward arch along leaf spray length
    const droop = -0.14 * (y * y) - 0.08 * (x * x);
    lp.setZ(i, droop);
  }
  leafGeo.computeVertexNormals();

  const leafInst = new THREE.InstancedMesh(leafGeo, mats.bambooLeaf, leafMatrices.length);
  leafMatrices.forEach((m, i) => leafInst.setMatrixAt(i, m));
  leafInst.castShadow = true;
  leafInst.receiveShadow = true;
  g.add(leafInst);

  return g;
}

/**
 * Builds a gnarled, organically branching Chinese courtyard scholar tree (庭院古树 / 老梅桂树)
 * gracefully overhanging the Koi Pond with airy, natural layered botanical leaf sprays.
 */
function buildCourtyardTree(origin: THREE.Vector3, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CourtyardScholarTree';
  const rng = makeRng(8888);

  const foliageMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const addBranch = (pts: THREE.Vector3[], rStart: number, rEnd: number, segs = 10) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, segs, rStart, 7, false);
    // Taper radius organically from base to tip
    const pos = geo.attributes.position;
    const center = new THREE.Vector3();
    const v = new THREE.Vector3();
    const ringSize = 8;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPointAt(t, center);
      const scale = (rStart * (1 - t) + rEnd * t) / Math.max(rStart, 0.001);
      for (let j = 0; j < ringSize; j++) {
        const idx = i * ringSize + j;
        v.fromBufferAttribute(pos, idx);
        v.sub(center).multiplyScalar(scale).add(center);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats.treeBark);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return curve;
  };

  // Sculpted leaning gnarled trunk curving picture-perfectly out over the Koi Pond
  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.28, 0.85, 0.25),
    new THREE.Vector3(0.72, 1.75, 0.65),
    new THREE.Vector3(1.15, 2.55, 0.92),
    new THREE.Vector3(1.62, 3.15, 1.15),
  ];
  addBranch(trunkPts, 0.23, 0.075, 14);

  // Flared root buttresses gripping mossy soil
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2 + 0.4;
    addBranch(
      [
        new THREE.Vector3(Math.cos(a) * 0.08, 0.38, Math.sin(a) * 0.08),
        new THREE.Vector3(Math.cos(a) * 0.34, 0.12, Math.sin(a) * 0.34),
        new THREE.Vector3(Math.cos(a) * 0.56, -0.04, Math.sin(a) * 0.56),
      ],
      0.095,
      0.025,
      6,
    );
  }

  // Primary & secondary overhanging boughs reaching asymmetrically over pond and roof corner
  const boughs: Array<{ pts: THREE.Vector3[]; r0: number; r1: number; leaves: number }> = [
    {
      pts: [
        new THREE.Vector3(0.65, 1.65, 0.60),
        new THREE.Vector3(1.55, 2.15, 1.35),
        new THREE.Vector3(2.45, 2.38, 1.75),
        new THREE.Vector3(3.05, 2.28, 2.05),
      ],
      r0: 0.11,
      r1: 0.024,
      leaves: 26,
    },
    {
      pts: [
        new THREE.Vector3(0.78, 1.92, 0.72),
        new THREE.Vector3(0.15, 2.65, 1.35),
        new THREE.Vector3(-0.62, 3.05, 1.75),
        new THREE.Vector3(-1.12, 3.12, 2.05),
      ],
      r0: 0.095,
      r1: 0.022,
      leaves: 22,
    },
    {
      pts: [
        new THREE.Vector3(1.12, 2.48, 0.90),
        new THREE.Vector3(1.85, 3.25, 0.25),
        new THREE.Vector3(2.55, 3.68, -0.25),
      ],
      r0: 0.088,
      r1: 0.020,
      leaves: 22,
    },
    {
      pts: [
        new THREE.Vector3(1.42, 2.88, 1.05),
        new THREE.Vector3(1.10, 3.72, 0.85),
        new THREE.Vector3(0.65, 4.22, 0.55),
      ],
      r0: 0.075,
      r1: 0.018,
      leaves: 24,
    },
    {
      pts: [
        new THREE.Vector3(1.58, 3.10, 1.14),
        new THREE.Vector3(2.35, 3.55, 1.48),
        new THREE.Vector3(2.92, 3.62, 1.65),
      ],
      r0: 0.070,
      r1: 0.018,
      leaves: 22,
    },
    {
      pts: [
        new THREE.Vector3(0.45, 1.35, 0.42),
        new THREE.Vector3(-0.35, 1.92, -0.15),
        new THREE.Vector3(-0.98, 2.32, -0.45),
      ],
      r0: 0.08,
      r1: 0.020,
      leaves: 16,
    },
  ];

  for (const b of boughs) {
    const curve = addBranch(b.pts, b.r0, b.r1, 9);
    // Airy organic cloud of crossed angled botanical leaf sprays around outer 65% of branch
    for (let k = 0; k < b.leaves; k++) {
      const t = 0.35 + rng() * 0.65;
      const pt = curve.getPointAt(t);
      const rad = 0.12 + rng() * 0.58;
      const ang = rng() * Math.PI * 2;
      const sc = 0.62 + rng() * 0.56;

      dummy.position.set(
        pt.x + Math.cos(ang) * rad,
        pt.y + (rng() - 0.35) * 0.48,
        pt.z + Math.sin(ang) * rad,
      );
      dummy.rotation.set((rng() - 0.5) * 1.1, rng() * Math.PI * 2, (rng() - 0.5) * 0.9);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      foliageMatrices.push(dummy.matrix.clone());
    }
  }

  const cardGeo = new THREE.PlaneGeometry(0.88, 0.88, 2, 2);
  const cp = cardGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    cp.setZ(i, -0.12 * (cp.getX(i) ** 2 + cp.getY(i) ** 2));
  }
  cardGeo.computeVertexNormals();

  const canopyInst = new THREE.InstancedMesh(cardGeo, mats.treeLeaf, foliageMatrices.length);
  foliageMatrices.forEach((m, i) => canopyInst.setMatrixAt(i, m));
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;
  g.add(canopyInst);

  g.position.copy(origin);
  return g;
}

/** Classic Jiangnan "雨打芭蕉" broad rain-glistening banana / plantain clump */
function createBajiaoClump(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const rng = makeRng(4567);

  // Curved broad folded Bajiao leaf geometry
  const createLeafGeo = (len: number, wid: number) => {
    const geo = new THREE.PlaneGeometry(wid, len, 4, 8);
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.min(1, Math.max(0, y / len)); // Clamp safely so Math.pow never returns NaN!
      const widthScale = Math.sin(Math.pow(t, 0.65) * Math.PI) * (0.25 + 0.75 * Math.sin(t * Math.PI));
      const nx = x * Math.max(0.08, widthScale);
      // Graceful arching outward bend + gentle V-fold along midrib
      const archZ = Math.pow(t, 1.85) * len * 0.55;
      const vFold = Math.abs(nx) * 0.22;
      const archY = y * (1.0 - 0.22 * t * t);
      pos.setXYZ(i, nx, archY, archZ + vFold);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Basal pseudostem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.72, 8), mats.bambooCulm);
  stem.position.y = 0.36;
  g.add(stem);

  const leafCount = 9;
  for (let i = 0; i < leafCount; i++) {
    const ang = (i / leafCount) * Math.PI * 2 + rng() * 0.4;
    const len = 1.15 + rng() * 0.55;
    const wid = 0.34 + rng() * 0.14;
    const leaf = new THREE.Mesh(createLeafGeo(len, wid), mats.bajiaoLeaf);
    leaf.position.y = 0.42 + rng() * 0.28;
    leaf.rotation.y = ang;
    leaf.rotation.x = 0.22 + rng() * 0.45;
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    g.add(leaf);
  }
  return g;
}

/** Graceful damp garden fern clump (蕨类) tucked along mossy stones and wall edges */
function createFernClump(scale: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const fronds = 8;
  for (let i = 0; i < fronds; i++) {
    const ang = (i / fronds) * Math.PI * 2 + (i % 2) * 0.2;
    const frond = new THREE.Mesh(new THREE.PlaneGeometry(0.24 * scale, 0.56 * scale), mats.bambooLeaf);
    frond.position.set(Math.cos(ang) * 0.18 * scale, 0.16 * scale, Math.sin(ang) * 0.18 * scale);
    frond.rotation.y = ang + Math.PI * 0.5;
    frond.rotation.x = 0.85;
    g.add(frond);
  }
  return g;
}

/** Carved stone water vat / lotus planter (古石钵 / 荷花缸) for authentic courtyard life */
function createStonePlanter(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.36, 0.22),
    new THREE.Vector2(0.38, 0.42),
    new THREE.Vector2(0.32, 0.48),
    new THREE.Vector2(0.28, 0.44),
  ];
  const vat = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mats.taihuRock);
  vat.castShadow = true;
  vat.receiveShadow = true;
  g.add(vat);

  // Dark glistening water surface + tiny floating green lotus pads inside stone vat
  const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.29, 14), mats.pondBedDark);
  waterDisc.rotation.x = -Math.PI / 2;
  waterDisc.position.y = 0.41;
  g.add(waterDisc);

  for (const [lx, lz, r] of [[-0.08, 0.05, 0.09], [0.10, -0.04, 0.075], [0.02, 0.12, 0.06]]) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(r, 12), mats.bajiaoLeaf);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(lx, 0.42, lz);
    g.add(pad);
  }
  return g;
}

/**
 * Populates the Jiangnan courtyard garden landscape:
 * - Sculpted perforated Taihu scholar rocks (太湖石)
 * - Lush natural bamboo grove (竹林)
 * - Gnarled courtyard scholar tree overhanging the pond
 * - Rain-glistening Bajiao broad leaves (芭蕉), ferns, mossy boulders & stone lotus planters
 */
export function buildCourtyardLandscape(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CourtyardLandscape';

  // 1. Hero Sculpted Taihu Scholar Rocks (太湖石假山峰石)
  const rockSpecs: Array<[number, number, number, number, number]> = [
    [-3.75, -0.95, 1.38, 101, 0.4],  // Hero tall perforated Taihu rock framing NW pond shore!
    [-4.35, 0.45, 0.92, 202, 1.8],   // Companion rock beside West Corridor edge
    [1.95, -1.15, 1.15, 303, -0.9],  // Taihu rock group bridging North Hall & East Wing pond corner
    [2.52, -0.45, 0.72, 404, 2.3],   // Low mossy partner stone
    [-5.05, 3.65, 1.05, 505, 0.7],   // Scholar rock welcoming guests beside Moon Gate
    [1.65, 4.15, 0.85, 606, -1.4],   // Southern pond edge stone accent
    [-7.95, 4.95, 0.95, 707, 1.1],   // Bamboo garden rockery stone
  ];
  for (const [rx, rz, sc, seed, rotY] of rockSpecs) {
    const rock = createTaihuRock(sc, seed, mats);
    rock.position.set(rx, -0.02, rz);
    rock.rotation.y = rotY;
    group.add(rock);
  }

  // 2. Bamboo Grove (竹林)
  group.add(buildBambooGrove(mats));

  // 3. Gnarled Courtyard Scholar Tree overhanging the Koi Pond & Moon Gate vista
  group.add(buildCourtyardTree(new THREE.Vector3(-4.25, 0.02, -1.75), mats));

  // 4. Rain-Glistening Bajiao Clumps ("雨打芭蕉") right outside study window & east garden corner
  const bajiao1 = createBajiaoClump(mats);
  bajiao1.position.set(-5.05, 0.02, -2.35);
  group.add(bajiao1);

  const bajiao2 = createBajiaoClump(mats);
  bajiao2.position.set(7.85, 0.02, 7.15);
  bajiao2.scale.setScalar(0.86);
  group.add(bajiao2);

  // 5. Lush Ferns tucked around mossy rocks, Moon Gate base, and shady veranda corners
  const fernSpots: Array<[number, number, number]> = [
    [-4.65, 3.15, 1.15],
    [-5.45, 3.25, 0.95],
    [-8.35, 3.35, 1.10],
    [-3.65, -1.85, 1.05],
    [2.35, -1.65, 1.10],
    [2.85, -0.95, 0.85],
    [1.25, 4.45, 0.95],
    [-2.45, 4.45, 1.00],
    [-6.15, 6.25, 1.20],
    [7.25, 6.85, 1.05],
  ];
  for (const [fx, fz, sc] of fernSpots) {
    const fern = createFernClump(sc, mats);
    fern.position.set(fx, 0.02, fz);
    group.add(fern);
  }

  // 6. Traditional Carved Stone Lotus Water Vats beside veranda steps
  const vat1 = createStonePlanter(mats);
  vat1.position.set(0.05, 0.01, -2.65);
  group.add(vat1);

  const vat2 = createStonePlanter(mats);
  vat2.position.set(3.25, 0.01, 4.55);
  vat2.scale.setScalar(0.92);
  group.add(vat2);

  return group;
}
