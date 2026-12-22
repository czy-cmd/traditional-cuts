import * as THREE from 'three';
import { MaterialLibrary } from './materials';

export interface LanternHook {
  position: THREE.Vector3;
  scale: number;
  lightIntensity: number;
  lightDistance: number;
}

export interface EavesDripLine {
  start: THREE.Vector3;
  end: THREE.Vector3;
  groundY: number;
}

export interface ArchitectureResult {
  group: THREE.Group;
  lanternHooks: LanternHook[];
  eavesDripLines: EavesDripLine[];
  rainChainAnchors: Array<{ top: THREE.Vector3; bottomY: number }>;
}

/**
 * Generates a curved concave Jiangnan grey-tile roof slope mesh.
 * Local coordinates: X in [-width/2, +width/2] along ridge,
 * Z from 0 (ridge) to +run (eaves), Y from +rise (ridge) down to 0 (eaves) with concave swoop.
 * UVs: U along width (tile columns), V from ridge (1) down to eaves (0) for downward rivulet shader!
 */
function createCurvedRoofSlope(
  width: number,
  run: number,
  rise: number,
  sag = 0.24,
  thickness = 0.10,
): THREE.BufferGeometry {
  const segX = Math.max(8, Math.round(width * 2));
  const segZ = 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Top surface vertices
  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ; // 0 = ridge, 1 = eaves
    const z = t * run;
    // Concave Jiangnan roof profile (举折): steeper near ridge, graceful flatten toward eaves
    const curveY = rise * Math.pow(1.0 - t, 1.48) - sag * Math.sin(t * Math.PI) * 0.42;
    for (let ix = 0; ix <= segX; ix++) {
      const s = ix / segX;
      const x = (s - 0.5) * width;
      // Subtle upward corner lift (翼角微翘) near the eaves ends
      const endFactor = Math.pow(Math.abs(s - 0.5) * 2.0, 3.2);
      const lift = endFactor * Math.pow(t, 2.2) * 0.14;
      positions.push(x, curveY + lift, z);
      uvs.push((x + width * 0.5) * 0.28, (1.0 - t) * run * 0.36);
    }
  }

  const rowStride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * rowStride + ix;
      const b = a + 1;
      const c = (iz + 1) * rowStride + ix;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Bottom soffit surface so roof has clean physical thickness from below
  const baseOffset = positions.length / 3;
  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    const z = t * run;
    const curveY = rise * Math.pow(1.0 - t, 1.48) - sag * Math.sin(t * Math.PI) * 0.42 - thickness;
    for (let ix = 0; ix <= segX; ix++) {
      const s = ix / segX;
      const x = (s - 0.5) * width;
      const endFactor = Math.pow(Math.abs(s - 0.5) * 2.0, 3.2);
      const lift = endFactor * Math.pow(t, 2.2) * 0.14;
      positions.push(x, curveY + lift, z);
      uvs.push((x + width * 0.5) * 0.28, (1.0 - t) * run * 0.36);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = baseOffset + iz * rowStride + ix;
      const b = a + 1;
      const c = baseOffset + (iz + 1) * rowStride + ix;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Eaves front edge cap (connecting top eaves row to bottom eaves row)
  const topEaveStart = segZ * rowStride;
  const botEaveStart = baseOffset + segZ * rowStride;
  for (let ix = 0; ix < segX; ix++) {
    const t0 = topEaveStart + ix;
    const t1 = t0 + 1;
    const b0 = botEaveStart + ix;
    const b1 = b0 + 1;
    indices.push(t0, b0, t1);
    indices.push(t1, b0, b1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a traditional Jiangnan double-pitched curved roof with ridge beam, rafters & drip tiles */
function createGabledRoof(
  width: number,
  depth: number,
  rise: number,
  mats: MaterialLibrary,
  rafterSpacing = 0.42,
): THREE.Group {
  const roof = new THREE.Group();
  const halfRun = depth * 0.5;

  const frontGeo = createCurvedRoofSlope(width, halfRun, rise, 0.22, 0.09);
  const frontMesh = new THREE.Mesh(frontGeo, mats.roofTileWet);
  frontMesh.castShadow = true;
  frontMesh.receiveShadow = true;
  roof.add(frontMesh);

  const backMesh = new THREE.Mesh(frontGeo, mats.roofTileWet);
  backMesh.rotation.y = Math.PI;
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  roof.add(backMesh);

  // Main ridge cap (正脊) + modest Jiangnan upturned ridge finials
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.14, 0.24, 0.26),
    mats.roofRidgeClay,
  );
  ridge.position.set(0, rise + 0.08, 0);
  ridge.castShadow = true;
  roof.add(ridge);

  const ridgeTop = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.22, 0.09, 0.34),
    mats.roofRidgeClay,
  );
  ridgeTop.position.set(0, rise + 0.22, 0);
  roof.add(ridgeTop);

  // Subtle upturned end ornaments on main ridge (Jiangnan residential style)
  for (const dir of [-1, 1]) {
    const finial = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.34, 0.22),
      mats.roofRidgeClay,
    );
    finial.position.set(dir * (width * 0.5 + 0.02), rise + 0.24, 0);
    finial.rotation.z = -dir * 0.22;
    roof.add(finial);
  }

  // Exposed dark timber rafter tails (飞椽/椽子) neatly tucked strictly UNDER the overhanging eaves soffit
  // so they never poke through the concave clay tile curve above!
  const nRafters = Math.floor(width / rafterSpacing);
  const tailLen = Math.min(1.15, halfRun * 0.42);
  const rafterGeo = new THREE.BoxGeometry(0.06, 0.068, tailLen);
  const rafterInst = new THREE.InstancedMesh(rafterGeo, mats.woodExterior, (nRafters + 1) * 2);
  const dummy = new THREE.Object3D();
  const eaveSlopeAngle = Math.atan2(rise * 0.38, halfRun);
  let idx = 0;
  for (let i = 0; i <= nRafters; i++) {
    const x = -width * 0.48 + (i / nRafters) * (width * 0.96);
    for (const side of [-1, 1]) {
      dummy.position.set(x, -0.08 + tailLen * 0.14, side * (halfRun - tailLen * 0.52));
      dummy.rotation.set(side * eaveSlopeAngle, 0, 0);
      dummy.updateMatrix();
      rafterInst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  roof.add(rafterInst);

  // Eave fascia trim strip + copper rainwater gutter channel along eaves edge
  for (const side of [-1, 1]) {
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.06, 0.11, 0.07),
      mats.woodExterior,
    );
    fascia.position.set(0, -0.05, side * (halfRun - 0.06));
    roof.add(fascia);

    // Subtle dark bronze rainwater trough under eaves
    const gutter = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.08, 0.055, 0.075),
      mats.copperAged,
    );
    gutter.position.set(0, -0.11, side * (halfRun + 0.01));
    roof.add(gutter);
  }

  return roof;
}

/** Wooden column resting on a carved dark bluestone drum plinth (柱础) */
function createTimberColumn(height: number, radius: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  // Carved octagonal/circular stone base (柱础)
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.48, radius * 1.72, 0.16, 12),
    mats.bluestoneDryRim,
  );
  base.position.y = 0.08;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.25, radius * 1.42, 0.07, 12),
    mats.bluestoneDryRim,
  );
  collar.position.y = 0.19;
  g.add(collar);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.94, radius, height - 0.20, 12),
    mats.woodExterior,
  );
  shaft.position.y = 0.20 + (height - 0.20) * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  return g;
}

/** Traditional Chinese carved wooden lattice window/door leaf (隔扇 / 格栅窗) */
function createLatticePanel(
  width: number,
  height: number,
  mats: MaterialLibrary,
  paneType: 'glass' | 'ricepaper' | 'open',
  hasDado = true,
): THREE.Group {
  const g = new THREE.Group();
  const frameT = 0.055;
  const depth = 0.055;

  // Outer stiles & rails
  const leftStile = new THREE.Mesh(new THREE.BoxGeometry(frameT, height, depth), mats.woodExterior);
  leftStile.position.set(-width * 0.5 + frameT * 0.5, height * 0.5, 0);
  g.add(leftStile);

  const rightStile = new THREE.Mesh(new THREE.BoxGeometry(frameT, height, depth), mats.woodExterior);
  rightStile.position.set(width * 0.5 - frameT * 0.5, height * 0.5, 0);
  g.add(rightStile);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, frameT, depth), mats.woodExterior);
  topRail.position.set(0, height - frameT * 0.5, 0);
  g.add(topRail);

  const botRail = new THREE.Mesh(new THREE.BoxGeometry(width, frameT, depth), mats.woodExterior);
  botRail.position.set(0, frameT * 0.5, 0);
  g.add(botRail);

  let latticeStartY = frameT;
  if (hasDado) {
    const dadoH = height * 0.27;
    const dadoPanel = new THREE.Mesh(
      new THREE.BoxGeometry(width - frameT * 1.8, dadoH, depth * 0.55),
      mats.woodExterior,
    );
    dadoPanel.position.set(0, frameT + dadoH * 0.5, 0);
    dadoPanel.castShadow = true;
    g.add(dadoPanel);

    const midRail = new THREE.Mesh(new THREE.BoxGeometry(width, frameT * 0.9, depth), mats.woodExterior);
    midRail.position.set(0, frameT + dadoH, 0);
    g.add(midRail);
    latticeStartY = frameT + dadoH + frameT * 0.45;
  }

  const innerW = width - frameT * 2;
  const innerH = height - frameT - latticeStartY;
  const innerCenterY = latticeStartY + innerH * 0.5;

  // Traditional refined Chinese geometric muntin lattice (步步锦 / 格栅)
  const barT = 0.022;
  const vCols = Math.max(2, Math.round(innerW / 0.22));
  const hRows = Math.max(3, Math.round(innerH / 0.28));

  for (let i = 1; i < vCols; i++) {
    const vx = -innerW * 0.5 + (i / vCols) * innerW;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(barT, innerH, depth * 0.48), mats.woodExterior);
    bar.position.set(vx, innerCenterY, 0);
    g.add(bar);
  }
  for (let j = 1; j < hRows; j++) {
    const hy = latticeStartY + (j / hRows) * innerH;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(innerW, barT, depth * 0.48), mats.woodExterior);
    bar.position.set(0, hy, 0);
    g.add(bar);
  }

  // Subtle decorative inner rectangle frame (classic Suzhou residential motif)
  const insetW = innerW * 0.72;
  const insetH = innerH * 0.76;
  const topIn = new THREE.Mesh(new THREE.BoxGeometry(insetW, barT * 1.1, depth * 0.5), mats.woodExterior);
  topIn.position.set(0, innerCenterY + insetH * 0.5, 0);
  g.add(topIn);
  const botIn = topIn.clone();
  botIn.position.set(0, innerCenterY - insetH * 0.5, 0);
  g.add(botIn);

  if (paneType === 'glass') {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), mats.rainWindowGlass);
    glass.position.set(0, innerCenterY, 0.008);
    g.add(glass);
  } else if (paneType === 'ricepaper') {
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), mats.ricePaperLit);
    paper.position.set(0, innerCenterY, -0.006);
    g.add(paper);
  }

  return g;
}

/** Stepped Jiangnan Horse-Head Gable Wall (马头墙) with dark grey coping tiles
 *  @param frontVerandaDoorway When true, opens a timber-linteled veranda pass-through on the front-most tier
 *    so covered corridors connect seamlessly in first-person walkthrough while keeping the full stepped skyline. */
function createMatouqiangGable(
  depth: number,
  baseHeight: number,
  peakHeight: number,
  thickness: number,
  mats: MaterialLibrary,
  frontVerandaDoorway = false,
): THREE.Group {
  const g = new THREE.Group();

  // Stepped whitewashed silhouette in YZ plane, extruded along X
  const halfD = depth * 0.5;
  const tiers = [
    { z0: -halfD, z1: -halfD * 0.58, h: baseHeight + (peakHeight - baseHeight) * 0.36 },
    { z0: -halfD * 0.58, z1: -halfD * 0.24, h: baseHeight + (peakHeight - baseHeight) * 0.72 },
    { z0: -halfD * 0.24, z1: halfD * 0.24, h: peakHeight + 0.38 },
    { z0: halfD * 0.24, z1: halfD * 0.58, h: baseHeight + (peakHeight - baseHeight) * 0.72 },
    { z0: halfD * 0.58, z1: halfD, h: baseHeight + (peakHeight - baseHeight) * 0.36 },
  ];

  for (let ti = 0; ti < tiers.length; ti++) {
    const tier = tiers[ti];
    const segD = tier.z1 - tier.z0;
    const cz = (tier.z0 + tier.z1) * 0.5;
    if (frontVerandaDoorway && ti === tiers.length - 1) {
      // Open veranda pass-through doorway (y = 0..2.74 open; whitewashed Ma-tou-qiang parapet spans cleanly above!)
      const lintelY = 2.74;
      const upperH = Math.max(0.25, tier.h - lintelY);
      const upperWall = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, upperH, segD + 0.02),
        mats.plasterWall,
      );
      upperWall.position.set(0, lintelY + upperH * 0.5, cz);
      upperWall.castShadow = true;
      upperWall.receiveShadow = true;
      g.add(upperWall);

      // Refined dark timber lintel & jamb framing the veranda corridor passage
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(thickness + 0.04, 0.14, segD + 0.04),
        mats.woodExterior,
      );
      lintel.position.set(0, lintelY - 0.04, cz);
      g.add(lintel);

      const frontPier = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, lintelY, 0.14),
        mats.woodExterior,
      );
      frontPier.position.set(0, lintelY * 0.5, tier.z1 - 0.07);
      g.add(frontPier);
    } else {
      const wallSeg = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, tier.h, segD + 0.02),
        mats.plasterWall,
      );
      wallSeg.position.set(0, tier.h * 0.5, cz);
      wallSeg.castShadow = true;
      wallSeg.receiveShadow = true;
      g.add(wallSeg);
    }

    // Overhanging dark grey clay coping tiles on top of each step (马头墙压檐瓦)
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(thickness + 0.28, 0.10, segD + 0.22),
      mats.roofRidgeClay,
    );
    cap.position.set(0, tier.h + 0.05, cz);
    cap.castShadow = true;
    g.add(cap);

    const capRidge = new THREE.Mesh(
      new THREE.BoxGeometry(thickness + 0.14, 0.08, segD + 0.12),
      mats.roofRidgeClay,
    );
    capRidge.position.set(0, tier.h + 0.13, cz);
    g.add(capRidge);
  }

  // Dark bluestone masonry plinth footer along solid wall base
  const footerLen = frontVerandaDoorway ? depth * 0.79 : depth + 0.06;
  const footerZ = frontVerandaDoorway ? -halfD + footerLen * 0.5 : 0;
  const footer = new THREE.Mesh(
    new THREE.BoxGeometry(thickness + 0.08, 0.44, footerLen),
    mats.brickGrey,
  );
  footer.position.set(0, 0.22, footerZ);
  footer.receiveShadow = true;
  g.add(footer);

  return g;
}

/** Classic Jiangnan curved wooden veranda bench railing (美人靠 / 鹅颈椅) */
function createMeirenkaoBench(length: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  // Horizontal wooden bench seat plank
  const seat = new THREE.Mesh(new THREE.BoxGeometry(length, 0.06, 0.42), mats.woodExterior);
  seat.position.set(0, 0.44, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);

  // Subtle oat linen bench cushion resting along center of seat
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(length * 0.58, 0.045, 0.34), mats.cushionOat);
  cushion.position.set(0, 0.49, -0.02);
  g.add(cushion);

  // Under-seat vertical lattice apron balusters
  const nBal = Math.max(4, Math.floor(length / 0.22));
  for (let i = 0; i <= nBal; i++) {
    const x = -length * 0.48 + (i / nBal) * length * 0.96;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.04), mats.woodExterior);
    leg.position.set(x, 0.21, 0.15);
    g.add(leg);

    // Outward-leaning curved backrest spindles (美人靠斜背)
    const backSpindle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.52, 0.036), mats.woodExterior);
    backSpindle.position.set(x, 0.67, 0.26);
    backSpindle.rotation.x = 0.28;
    g.add(backSpindle);
  }

  // Top curved leaning armrest rail
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.065, 0.085), mats.woodExterior);
  topRail.position.set(0, 0.92, 0.33);
  topRail.castShadow = true;
  g.add(topRail);

  const midRail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.04, 0.04), mats.woodExterior);
  midRail.position.set(0, 0.68, 0.26);
  g.add(midRail);

  return g;
}

/**
 * Builds the entire traditional Jiangnan residential courtyard architecture:
 * - North Main Hall (正房 — Living & Study, wide open bays & lattice windows facing South)
 * - East Wing Tea Salon (东厢房 — Tea Room & Antique Curio Hall facing West)
 * - West Garden Veranda Corridor (西回廊 + 美人靠)
 * - Whitewashed Garden Wall with Circular Moon Gate (月洞门) & Leakage Windows (花窗)
 * - South Low Perimeter Wall & Modest Traditional Gatehouse (小门楼)
 */
export function buildCourtyardArchitecture(mats: MaterialLibrary): ArchitectureResult {
  const group = new THREE.Group();
  group.name = 'CourtyardArchitecture';

  const lanternHooks: LanternHook[] = [];
  const eavesDripLines: EavesDripLine[] = [];
  const rainChainAnchors: Array<{ top: THREE.Vector3; bottomY: number }> = [];

  // =========================================================================
  // 1. NORTH MAIN HALL (正房 — Main Living Room & Scholar's Study)
  // Footprint: X in [-6.8, +8.4] (width 15.2m), Z in [-9.2, -3.1]
  // Interior room: X in [-6.4, +8.0], Z in [-8.9, -4.45]
  // Front covered veranda: Z in [-4.45, -3.15]
  // Floor elevation: y = 0.36
  // =========================================================================
  const northHall = new THREE.Group();
  northHall.name = 'NorthMainHall';
  const floorY = 0.36;

  // Raised Bluestone Masonry Plinth Foundation
  const northPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(15.4, floorY, 6.25),
    mats.brickGrey,
  );
  northPlinth.position.set(0.8, floorY * 0.5, -6.12);
  northPlinth.receiveShadow = true;
  northPlinth.castShadow = true;
  northHall.add(northPlinth);

  // Interior warm timber flooring
  const northIntFloor = new THREE.Mesh(
    new THREE.BoxGeometry(14.5, 0.04, 4.55),
    mats.floorInterior,
  );
  northIntFloor.position.set(0.8, floorY + 0.02, -6.72);
  northIntFloor.receiveShadow = true;
  northHall.add(northIntFloor);

  // Exterior rain-damp wooden veranda deck
  const northVeranda = new THREE.Mesh(
    new THREE.BoxGeometry(15.2, 0.05, 1.45),
    mats.woodVerandaFloor,
  );
  northVeranda.position.set(0.8, floorY + 0.025, -3.72);
  northVeranda.receiveShadow = true;
  northHall.add(northVeranda);

  // Two-tier carved bluestone front entry steps (石阶) centered on main hall bays
  for (const stepX of [-2.4, 2.2]) {
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 0.44), mats.bluestoneDryRim);
    step1.position.set(stepX, 0.07, -2.72);
    step1.castShadow = true;
    step1.receiveShadow = true;
    northHall.add(step1);

    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.24, 0.34), mats.bluestoneDryRim);
    step2.position.set(stepX, 0.12, -3.02);
    step2.castShadow = true;
    step2.receiveShadow = true;
    northHall.add(step2);
  }

  // North back wall (whitewashed exterior + warm interior plaster lining)
  const wallH = 3.25;
  const backWallExt = new THREE.Mesh(new THREE.BoxGeometry(15.0, wallH, 0.28), mats.plasterWall);
  backWallExt.position.set(0.8, floorY + wallH * 0.5, -9.05);
  backWallExt.castShadow = true;
  backWallExt.receiveShadow = true;
  northHall.add(backWallExt);

  const backWallInt = new THREE.Mesh(new THREE.BoxGeometry(14.4, wallH - 0.1, 0.06), mats.plasterInterior);
  backWallInt.position.set(0.8, floorY + wallH * 0.5, -8.88);
  backWallInt.receiveShadow = true;
  northHall.add(backWallInt);

  // Interior wooden wainscot dado & ceiling crossbeams inside North Hall
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.72, 0.08), mats.woodInterior);
  wainscot.position.set(0.8, floorY + 0.36, -8.84);
  northHall.add(wainscot);

  // Subtle interior wooden partition pillar separating Study (West half) and Living Hall (East half)
  const midPartition = new THREE.Mesh(new THREE.BoxGeometry(0.18, wallH - 0.1, 1.35), mats.woodInterior);
  midPartition.position.set(0.35, floorY + wallH * 0.5, -8.15);
  northHall.add(midPartition);

  // Exposed dark timber ceiling rafters/tie-beams inside North Hall
  for (const bx of [-5.2, -2.4, 0.35, 3.1, 5.8]) {
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 4.65), mats.woodExterior);
    tieBeam.position.set(bx, floorY + wallH - 0.18, -6.65);
    northHall.add(tieBeam);
  }

  // Warm interior timber ceiling deck so upward camera angles stay rich & enclosed
  const northCeiling = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.08, 4.7), mats.woodInterior);
  northCeiling.position.set(0.8, floorY + wallH + 0.02, -6.65);
  northHall.add(northCeiling);

  // West & East Stepped Ma-tou-qiang Gable Walls (马头墙)
  // West gable opens a framed veranda pass-through connecting seamlessly to the West Covered Corridor!
  const westGable = createMatouqiangGable(6.2, floorY + wallH + 0.15, floorY + wallH + 2.35, 0.34, mats, true);
  westGable.position.set(-6.75, 0, -6.12);
  northHall.add(westGable);

  const eastGable = createMatouqiangGable(6.2, floorY + wallH + 0.15, floorY + wallH + 2.35, 0.34, mats);
  eastGable.position.set(8.35, 0, -6.12);
  northHall.add(eastGable);

  // Cozy warm interior plaster linings on West & East indoor side walls of North Main Hall
  const northWestInt = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH - 0.1, 4.55), mats.plasterInterior);
  northWestInt.position.set(-6.54, floorY + wallH * 0.5, -6.72);
  northWestInt.receiveShadow = true;
  northHall.add(northWestInt);

  const northEastInt = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH - 0.1, 4.55), mats.plasterInterior);
  northEastInt.position.set(8.14, floorY + wallH * 0.5, -6.72);
  northEastInt.receiveShadow = true;
  northHall.add(northEastInt);

  // Front Veranda Colonnade (6 dark timber columns along z = -3.15)
  const verandaColXs = [-6.45, -3.75, -1.05, 1.65, 4.35, 7.95];
  for (const cx of verandaColXs) {
    const col = createTimberColumn(wallH - 0.26, 0.115, mats);
    col.position.set(cx, floorY, -3.16);
    northHall.add(col);
  }
  // Veranda front eave lintel beam (额枋) & carved brackets (雀替)
  const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(14.9, 0.22, 0.18), mats.woodExterior);
  frontBeam.position.set(0.8, floorY + wallH - 0.30, -3.16);
  frontBeam.castShadow = true;
  northHall.add(frontBeam);

  // Subtle decorative horizontal upper veranda railing lattice (挂落 — traditional Jiangnan openwork frieze!)
  const friezeRail = new THREE.Mesh(new THREE.BoxGeometry(14.7, 0.06, 0.06), mats.woodExterior);
  friezeRail.position.set(0.8, floorY + wallH - 0.62, -3.16);
  northHall.add(friezeRail);
  for (let fx = -6.2; fx <= 7.8; fx += 0.35) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.035), mats.woodExterior);
    strut.position.set(fx, floorY + wallH - 0.49, -3.16);
    northHall.add(strut);
  }

  // South Facade of North Main Hall (z = -4.44):
  // Wide open/ajar folding lattice doors in study & living bays + raindrop glass lattice windows!
  const facadeZ = -4.44;
  // Facade framing posts
  for (const fx of [-6.45, -3.75, -1.05, 1.65, 4.35, 7.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH, 0.16), mats.woodExterior);
    post.position.set(fx, floorY + wallH * 0.5, facadeZ);
    northHall.add(post);
  }
  // Upper glowing rice-paper transom panels (亮子) running above doors & windows
  const transomY = floorY + 2.58;
  const transomH = 0.60;
  const baySpans: Array<[number, number, 'window_glass' | 'open_doors' | 'window_paper']> = [
    [-6.37, -3.83, 'window_glass'], // Bay 1: West Study large window
    [-3.67, -1.13, 'open_doors'],   // Bay 2: Study wide open folding lattice doors
    [-0.97, 1.57, 'window_glass'],  // Bay 3: Center window overlooking desk/screen
    [1.73, 4.27, 'open_doors'],     // Bay 4: Living Hall wide open folding lattice doors
    [4.43, 7.87, 'window_paper'],   // Bay 5: Warm glowing rice-paper lattice bay (joins East Wing corner)
  ];

  for (const [x0, x1, mode] of baySpans) {
    const bw = x1 - x0;
    const cx = (x0 + x1) * 0.5;

    // Upper glowing rice-paper transom
    const transom = createLatticePanel(bw, transomH, mats, 'ricepaper', false);
    transom.position.set(cx, transomY, facadeZ);
    northHall.add(transom);

    if (mode === 'open_doors') {
      // Wide-open double folding wooden lattice doors swung outward/inward so interior is clearly seen!
      const leafW = bw * 0.25;
      const doorH = 2.55;
      const leftLeaf = createLatticePanel(leafW, doorH, mats, 'glass', true);
      leftLeaf.position.set(x0 + leafW * 0.5, floorY, facadeZ + 0.04);
      // Swing outward gently like a lived-in warm evening
      const leftPivot = new THREE.Group();
      leftPivot.position.set(x0 + 0.02, floorY, facadeZ);
      leftLeaf.position.set(leafW * 0.5, 0, 0);
      leftPivot.add(leftLeaf);
      leftPivot.rotation.y = -1.78;
      northHall.add(leftPivot);

      const rightPivot = new THREE.Group();
      rightPivot.position.set(x1 - 0.02, floorY, facadeZ);
      const rightLeaf = createLatticePanel(leafW, doorH, mats, 'glass', true);
      rightLeaf.position.set(-leafW * 0.5, 0, 0);
      rightPivot.add(rightLeaf);
      rightPivot.rotation.y = 1.72;
      northHall.add(rightPivot);
    } else if (mode === 'window_glass') {
      // Low wainscot wall sill + tall clear raindrop-sliding lattice windows so interior is visible!
      const sillH = 0.62;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(bw, sillH, 0.14), mats.woodExterior);
      sill.position.set(cx, floorY + sillH * 0.5, facadeZ);
      northHall.add(sill);

      const paneW = bw * 0.5;
      for (const side of [-0.5, 0.5]) {
        const win = createLatticePanel(paneW, 2.55 - sillH, mats, 'glass', false);
        win.position.set(cx + side * paneW, floorY + sillH, facadeZ);
        northHall.add(win);
      }
    } else {
      const sillH = 0.62;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(bw, sillH, 0.14), mats.woodExterior);
      sill.position.set(cx, floorY + sillH * 0.5, facadeZ);
      northHall.add(sill);

      const paneW = bw / 3;
      for (let k = -1; k <= 1; k++) {
        const win = createLatticePanel(paneW, 2.55 - sillH, mats, k === 0 ? 'glass' : 'ricepaper', false);
        win.position.set(cx + k * paneW, floorY + sillH, facadeZ);
        northHall.add(win);
      }
    }
  }

  // North Main Hall Sweeping Curved Grey Clay Roof (with deep dripping eaves!)
  const northRoof = createGabledRoof(15.65, 7.65, 2.25, mats, 0.44);
  northRoof.position.set(0.8, floorY + wallH - 0.18, -6.12);
  northHall.add(northRoof);
  group.add(northHall);

  // Register North Hall front eaves drip line & lantern hooks
  eavesDripLines.push({
    start: new THREE.Vector3(-6.8, floorY + wallH - 0.24, -2.32),
    end: new THREE.Vector3(3.6, floorY + wallH - 0.24, -2.32),
    groundY: 0.02,
  });
  lanternHooks.push(
    { position: new THREE.Vector3(-3.75, floorY + wallH - 0.48, -3.16), scale: 1.0, lightIntensity: 3.4, lightDistance: 8.5 },
    { position: new THREE.Vector3(1.65, floorY + wallH - 0.48, -3.16), scale: 1.0, lightIntensity: 3.4, lightDistance: 8.5 },
  );
  rainChainAnchors.push(
    { top: new THREE.Vector3(-6.65, floorY + wallH - 0.25, -2.35), bottomY: 0.02 },
    { top: new THREE.Vector3(3.45, floorY + wallH - 0.25, -2.35), bottomY: 0.02 },
  );

  // =========================================================================
  // 2. EAST WING TEA SALON (东厢房 — Tea Room & Antique Curio Hall)
  // Footprint: X in [3.7, 9.2], Z in [-2.8, +6.2]
  // Interior room: X in [4.95, 8.9], Z in [-2.6, +5.9]
  // West covered veranda facing koi pond: X in [3.75, 4.95], Z in [-2.8, +6.2]
  // =========================================================================
  const eastWing = new THREE.Group();
  eastWing.name = 'EastWingTeaSalon';

  const eastPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.55, floorY, 9.15), mats.brickGrey);
  eastPlinth.position.set(6.48, floorY * 0.5, 1.72);
  eastPlinth.receiveShadow = true;
  eastPlinth.castShadow = true;
  eastWing.add(eastPlinth);

  const eastIntFloor = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.04, 8.6), mats.floorInterior);
  eastIntFloor.position.set(6.95, floorY + 0.02, 1.72);
  eastIntFloor.receiveShadow = true;
  eastWing.add(eastIntFloor);

  const eastVeranda = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.05, 9.0), mats.woodVerandaFloor);
  eastVeranda.position.set(4.36, floorY + 0.025, 1.72);
  eastVeranda.receiveShadow = true;
  eastWing.add(eastVeranda);

  // Stone veranda steps facing West toward pond stepping stones (汀步)
  const eastStep1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 1.85), mats.bluestoneDryRim);
  eastStep1.position.set(3.42, 0.07, 2.38);
  eastStep1.castShadow = true;
  eastStep1.receiveShadow = true;
  eastWing.add(eastStep1);

  const eastStep2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 1.65), mats.bluestoneDryRim);
  eastStep2.position.set(3.68, 0.12, 2.38);
  eastStep2.castShadow = true;
  eastStep2.receiveShadow = true;
  eastWing.add(eastStep2);

  const eastWallH = 2.95;
  // East exterior plaster back wall
  const eastBackExt = new THREE.Mesh(new THREE.BoxGeometry(0.28, eastWallH, 8.9), mats.plasterWall);
  eastBackExt.position.set(9.08, floorY + eastWallH * 0.5, 1.72);
  eastBackExt.castShadow = true;
  eastBackExt.receiveShadow = true;
  eastWing.add(eastBackExt);

  const eastBackInt = new THREE.Mesh(new THREE.BoxGeometry(0.06, eastWallH - 0.1, 8.5), mats.plasterInterior);
  eastBackInt.position.set(8.92, floorY + eastWallH * 0.5, 1.72);
  eastBackInt.receiveShadow = true;
  eastWing.add(eastBackInt);

  const eastCeiling = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.08, 8.6), mats.woodInterior);
  eastCeiling.position.set(6.95, floorY + eastWallH + 0.02, 1.72);
  eastWing.add(eastCeiling);

  // North enclosing wall of East Wing Tea Salon (seals interior cleanly with zero sky gap in first-person view!)
  const eastNorthWallExt = new THREE.Mesh(new THREE.BoxGeometry(4.18, eastWallH, 0.24), mats.plasterWall);
  eastNorthWallExt.position.set(7.02, floorY + eastWallH * 0.5, -2.62);
  eastNorthWallExt.castShadow = true;
  eastNorthWallExt.receiveShadow = true;
  eastWing.add(eastNorthWallExt);

  const eastNorthWallInt = new THREE.Mesh(new THREE.BoxGeometry(4.02, eastWallH - 0.1, 0.06), mats.plasterInterior);
  eastNorthWallInt.position.set(6.95, floorY + eastWallH * 0.5, -2.48);
  eastNorthWallInt.receiveShadow = true;
  eastWing.add(eastNorthWallInt);

  // South stepped Ma-tou-qiang Gable Wall closing East Wing + warm interior plaster lining
  const southEastGable = createMatouqiangGable(5.6, floorY + eastWallH + 0.12, floorY + eastWallH + 1.98, 0.32, mats);
  southEastGable.rotation.y = Math.PI / 2;
  southEastGable.position.set(6.45, 0, 6.25);
  eastWing.add(southEastGable);

  const eastSouthInt = new THREE.Mesh(new THREE.BoxGeometry(4.02, eastWallH - 0.1, 0.06), mats.plasterInterior);
  eastSouthInt.position.set(6.95, floorY + eastWallH * 0.5, 6.06);
  eastSouthInt.receiveShadow = true;
  eastWing.add(eastSouthInt);

  // Veranda West Colonnade (along x = 3.82)
  const eastColZs = [-2.45, 0.25, 3.25, 5.95];
  for (const cz of eastColZs) {
    const col = createTimberColumn(eastWallH - 0.22, 0.105, mats);
    col.position.set(3.82, floorY, cz);
    eastWing.add(col);
  }
  const eastBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 8.8), mats.woodExterior);
  eastBeam.position.set(3.82, floorY + eastWallH - 0.26, 1.72);
  eastBeam.castShadow = true;
  eastWing.add(eastBeam);

  // Mei-ren-kao curved bench railing on North segment of East veranda overlooking pond!
  const eastBench = createMeirenkaoBench(2.45, mats);
  eastBench.rotation.y = -Math.PI / 2;
  eastBench.position.set(3.86, floorY, -1.10);
  eastWing.add(eastBench);

  // West-facing facade of East Wing (x = 4.98): wide open lattice doors + raindrop glass windows!
  const eastFacadeX = 4.98;
  for (const fz of [-2.45, 0.25, 3.25, 5.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, eastWallH, 0.14), mats.woodExterior);
    post.position.set(eastFacadeX, floorY + eastWallH * 0.5, fz);
    eastWing.add(post);
  }

  const eastBays: Array<[number, number, 'open_doors' | 'window_glass']> = [
    [-2.37, 0.17, 'window_glass'], // North bay: Antique curio shelf & cabinet clearly seen!
    [0.33, 3.17, 'open_doors'],    // Center bay: Wide-open doors revealing Tea Table, Tea Set & Screen!
    [3.33, 5.87, 'window_glass'],  // South bay: Glowing rice-paper lamp & cushions!
  ];
  for (const [z0, z1, mode] of eastBays) {
    const bw = z1 - z0;
    const cz = (z0 + z1) * 0.5;
    const transom = createLatticePanel(bw, 0.52, mats, 'ricepaper', false);
    transom.rotation.y = -Math.PI / 2;
    transom.position.set(eastFacadeX, floorY + 2.38, cz);
    eastWing.add(transom);

    if (mode === 'open_doors') {
      const leafW = bw * 0.24;
      const doorH = 2.36;
      const p1 = new THREE.Group();
      p1.position.set(eastFacadeX, floorY, z0 + 0.02);
      const l1 = createLatticePanel(leafW, doorH, mats, 'glass', true);
      l1.rotation.y = -Math.PI / 2;
      l1.position.set(0, 0, leafW * 0.5);
      p1.add(l1);
      p1.rotation.y = 1.75;
      eastWing.add(p1);

      const p2 = new THREE.Group();
      p2.position.set(eastFacadeX, floorY, z1 - 0.02);
      const l2 = createLatticePanel(leafW, doorH, mats, 'glass', true);
      l2.rotation.y = -Math.PI / 2;
      l2.position.set(0, 0, -leafW * 0.5);
      p2.add(l2);
      p2.rotation.y = -1.75;
      eastWing.add(p2);
    } else {
      const sillH = 0.56;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.14, sillH, bw), mats.woodExterior);
      sill.position.set(eastFacadeX, floorY + sillH * 0.5, cz);
      eastWing.add(sill);

      const paneW = bw * 0.5;
      for (const side of [-0.5, 0.5]) {
        const win = createLatticePanel(paneW, 2.36 - sillH, mats, 'glass', false);
        win.rotation.y = -Math.PI / 2;
        win.position.set(eastFacadeX, floorY + sillH, cz + side * paneW);
        eastWing.add(win);
      }
    }
  }

  // East Wing Curved Grey Clay Pitched Roof (rotated 90 deg so ridge runs North-South!)
  const eastRoof = createGabledRoof(9.35, 6.75, 1.88, mats, 0.44);
  eastRoof.rotation.y = Math.PI / 2;
  eastRoof.position.set(6.48, floorY + eastWallH - 0.16, 1.72);
  eastWing.add(eastRoof);
  group.add(eastWing);

  eavesDripLines.push({
    start: new THREE.Vector3(3.12, floorY + eastWallH - 0.22, -2.5),
    end: new THREE.Vector3(3.12, floorY + eastWallH - 0.22, 6.1),
    groundY: 0.02,
  });
  lanternHooks.push(
    { position: new THREE.Vector3(3.82, floorY + eastWallH - 0.46, 0.25), scale: 0.95, lightIntensity: 3.1, lightDistance: 8.0 },
    { position: new THREE.Vector3(3.82, floorY + eastWallH - 0.46, 3.25), scale: 0.95, lightIntensity: 3.1, lightDistance: 8.0 },
  );
  rainChainAnchors.push(
    { top: new THREE.Vector3(3.15, floorY + eastWallH - 0.22, 6.0), bottomY: 0.02 },
  );

  // =========================================================================
  // 3. WEST COVERED GARDEN CORRIDOR (西回廊 + 美人靠)
  // Connects North Main Hall West veranda down to the Moon Gate garden wall!
  // X in [-8.3, -6.1], Z in [-3.1, +2.45]
  // =========================================================================
  const westCorridor = new THREE.Group();
  westCorridor.name = 'WestCorridor';
  const corFloorY = 0.28;

  const corPlinth = new THREE.Mesh(new THREE.BoxGeometry(2.25, corFloorY, 6.95), mats.brickGrey);
  corPlinth.position.set(-7.22, corFloorY * 0.5, -0.92);
  corPlinth.receiveShadow = true;
  westCorridor.add(corPlinth);

  const corDeck = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.05, 6.85), mats.woodVerandaFloor);
  corDeck.position.set(-7.22, corFloorY + 0.025, -0.92);
  corDeck.receiveShadow = true;
  westCorridor.add(corDeck);

  // Corridor columns along East (pond side) & West (bamboo garden side)
  const corWallH = 2.68;
  for (const cz of [-2.85, -0.45, 2.25]) {
    const cEast = createTimberColumn(corWallH - 0.16, 0.095, mats);
    cEast.position.set(-6.22, corFloorY, cz);
    westCorridor.add(cEast);

    const cWest = createTimberColumn(corWallH - 0.16, 0.095, mats);
    cWest.position.set(-8.18, corFloorY, cz);
    westCorridor.add(cWest);

    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.14), mats.woodExterior);
    crossBeam.position.set(-7.20, corFloorY + corWallH - 0.18, cz);
    westCorridor.add(crossBeam);
  }
  for (const cx of [-6.22, -8.18]) {
    const longBeam = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 5.65), mats.woodExterior);
    longBeam.position.set(cx, corFloorY + corWallH - 0.22, -0.32);
    westCorridor.add(longBeam);
  }

  // Curved Mei-ren-kao wooden bench along pond-facing edge of West Corridor!
  const westBench1 = createMeirenkaoBench(2.15, mats);
  westBench1.rotation.y = Math.PI / 2;
  westBench1.position.set(-6.26, corFloorY, -1.65);
  westCorridor.add(westBench1);

  const westBench2 = createMeirenkaoBench(2.35, mats);
  westBench2.rotation.y = Math.PI / 2;
  westBench2.position.set(-6.26, corFloorY, 0.90);
  westCorridor.add(westBench2);

  // Curved grey-tile corridor pitched roof
  const corRoof = createGabledRoof(5.95, 3.35, 1.02, mats, 0.42);
  corRoof.rotation.y = Math.PI / 2;
  corRoof.position.set(-7.20, corFloorY + corWallH - 0.12, -0.32);
  westCorridor.add(corRoof);
  group.add(westCorridor);

  eavesDripLines.push({
    start: new THREE.Vector3(-5.55, corFloorY + corWallH - 0.16, -2.9),
    end: new THREE.Vector3(-5.55, corFloorY + corWallH - 0.16, 2.3),
    groundY: 0.02,
  });
  lanternHooks.push(
    { position: new THREE.Vector3(-6.22, corFloorY + corWallH - 0.40, -0.45), scale: 0.88, lightIntensity: 2.8, lightDistance: 7.5 },
  );

  // =========================================================================
  // 4. WHITEWASHED JIANGNAN GARDEN WALL WITH CIRCULAR MOON GATE (月洞门) & LEAKAGE WINDOWS (花窗)
  // Runs East-West along z = 2.62 from x = -9.45 to x = -4.25
  // Circular Moon Gate centered at x = -6.78, y = 1.32, radius = 1.06m
  // So South-West camera looks straight THROUGH the circular arch into the West Corridor & Bamboo!
  // =========================================================================
  const moonWallGroup = new THREE.Group();
  moonWallGroup.name = 'MoonGateWall';

  const mwWidth = 5.3; // x from -9.45 to -4.15 (local x in [-2.65, +2.65], centered at x = -6.80)
  const mwHeight = 2.88;
  const mwThick = 0.28;
  const moonR = 1.04;
  const moonCenterY = 1.24;

  const wallShape = new THREE.Shape();
  wallShape.moveTo(-mwWidth * 0.5, 0);
  wallShape.lineTo(mwWidth * 0.5, 0);
  wallShape.lineTo(mwWidth * 0.5, mwHeight);
  wallShape.lineTo(-mwWidth * 0.5, mwHeight);
  wallShape.closePath();

  // Circular Moon Gate cutout (月洞门) using clean discrete CW polygon (no duplicate arc endpoints / zero NaN!)
  const moonHole = new THREE.Path();
  const moonSegs = 40;
  for (let i = 0; i < moonSegs; i++) {
    const a = -(i / moonSegs) * Math.PI * 2;
    const px = Math.cos(a) * moonR;
    const py = moonCenterY + Math.sin(a) * moonR;
    if (i === 0) moonHole.moveTo(px, py);
    else moonHole.lineTo(px, py);
  }
  moonHole.closePath();
  wallShape.holes.push(moonHole);

  // Classic Octagonal Leakage Window (八角漏窗) on the right side of the Moon Gate (CW winding)
  const winCx = 1.82;
  const winCy = 1.56;
  const winR = 0.46;
  const octHole = new THREE.Path();
  for (let i = 0; i < 8; i++) {
    const a = -(i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = winCx + Math.cos(a) * winR;
    const py = winCy + Math.sin(a) * winR;
    if (i === 0) octHole.moveTo(px, py);
    else octHole.lineTo(px, py);
  }
  octHole.closePath();
  wallShape.holes.push(octHole);

  // Side thickness extrusion (inner circular arch tunnel, octagonal tunnel, and outer wall edges)
  const moonWallSideGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: mwThick,
    bevelEnabled: false,
    curveSegments: 1,
  });
  moonWallSideGeo.translate(0, 0, -mwThick * 0.5);
  const assignWallUvs = (geo: THREE.BufferGeometry) => {
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + mwWidth * 0.5) / mwWidth;
      uv[i * 2 + 1] = pos.getY(i) / mwHeight;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  };
  assignWallUvs(moonWallSideGeo);

  const moonWallSideMesh = new THREE.Mesh(moonWallSideGeo, mats.plasterWall);
  moonWallSideMesh.castShadow = true;
  moonWallSideMesh.receiveShadow = true;
  moonWallGroup.add(moonWallSideMesh);

  // Guaranteed solid Front (+Z) & Back (-Z) whitewashed plaster wall faces with circular Moon Gate & octagonal cutouts!
  const frontFaceGeo = new THREE.ShapeGeometry(wallShape, 1);
  assignWallUvs(frontFaceGeo);
  const frontFace = new THREE.Mesh(frontFaceGeo, mats.plasterWall);
  frontFace.position.z = mwThick * 0.5;
  frontFace.castShadow = true;
  frontFace.receiveShadow = true;
  moonWallGroup.add(frontFace);

  const backFaceGeo = new THREE.ShapeGeometry(wallShape, 1);
  // Reverse triangle winding so back cap faces cleanly toward -Z with correct normals
  const bIdx = backFaceGeo.getIndex();
  if (bIdx) {
    const arr = bIdx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    bIdx.needsUpdate = true;
  }
  backFaceGeo.computeVertexNormals();
  assignWallUvs(backFaceGeo);
  const backFace = new THREE.Mesh(backFaceGeo, mats.plasterWall);
  backFace.position.z = -mwThick * 0.5;
  backFace.castShadow = true;
  backFace.receiveShadow = true;
  moonWallGroup.add(backFace);

  // Dark grey brick masonry footing flanking Moon Gate base
  const mwFootL = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.28, mwThick + 0.05), mats.brickGrey);
  mwFootL.position.set(-1.84, 0.14, 0);
  moonWallGroup.add(mwFootL);
  const mwFootR = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.28, mwThick + 0.05), mats.brickGrey);
  mwFootR.position.set(1.84, 0.14, 0);
  moonWallGroup.add(mwFootR);

  // Dressed grey-brick circular arch molding framing the Moon Gate opening
  const moonRing = new THREE.Mesh(
    new THREE.TorusGeometry(moonR + 0.03, 0.075, 10, 40),
    mats.brickGrey,
  );
  moonRing.position.set(0, moonCenterY, 0);
  moonRing.scale.set(1, 1, 2.3);
  moonWallGroup.add(moonRing);

  // Carved geometric stone/wood lattice inside the octagonal leakage window (冰裂纹花窗)
  const octRim = new THREE.Mesh(new THREE.TorusGeometry(winR, 0.04, 8, 8), mats.brickGrey);
  octRim.position.set(winCx, winCy, 0);
  octRim.rotation.z = Math.PI / 8;
  octRim.scale.set(1, 1, 2.5);
  moonWallGroup.add(octRim);

  for (let k = 0; k < 4; k++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(winR * 1.9, 0.035, 0.08), mats.brickGrey);
    spoke.position.set(winCx, winCy, 0);
    spoke.rotation.z = (k * Math.PI) / 4;
    moonWallGroup.add(spoke);
  }
  const innerDia = new THREE.Mesh(new THREE.TorusGeometry(winR * 0.45, 0.028, 6, 4), mats.brickGrey);
  innerDia.position.set(winCx, winCy, 0);
  moonWallGroup.add(innerDia);

  // Traditional overhanging double-slope grey tile wall coping cap (墙顶黛瓦压檐)
  const moonWallCap = createGabledRoof(mwWidth + 0.36, 0.78, 0.30, mats, 0.5);
  moonWallCap.position.set(0, mwHeight - 0.04, 0);
  moonWallGroup.add(moonWallCap);

  // Stone threshold sill under Moon Gate
  const moonSill = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.48), mats.bluestoneDryRim);
  moonSill.position.set(0, 0.06, 0);
  moonSill.receiveShadow = true;
  moonWallGroup.add(moonSill);

  moonWallGroup.position.set(-6.80, 0, 2.65);
  group.add(moonWallGroup);

  // Warm lantern hanging right inside the Moon Gate arch so it backlights the opening & bamboo!
  lanternHooks.push({
    position: new THREE.Vector3(-6.80, 2.38, 2.38),
    scale: 0.85,
    lightIntensity: 2.9,
    lightDistance: 7.2,
  });

  // =========================================================================
  // 5. PERIMETER ENCLOSURE WALLS & SOUTH-EAST MODEST COURTYARD GATEHOUSE (院墙与小门楼)
  // Low stepped walls along South & SW keep the isometric camera sightline completely open!
  // =========================================================================
  const buildCappedWall = (
    x: number,
    z: number,
    length: number,
    height: number,
    rotY: number,
  ) => {
    const wg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(length, height, 0.24), mats.plasterWall);
    body.position.y = height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    wg.add(body);

    const footer = new THREE.Mesh(new THREE.BoxGeometry(length + 0.02, 0.24, 0.28), mats.brickGrey);
    footer.position.y = 0.12;
    wg.add(footer);

    // Mini double-pitched grey tile coping on perimeter wall
    const capL = new THREE.Mesh(new THREE.BoxGeometry(length + 0.14, 0.07, 0.24), mats.roofRidgeClay);
    capL.position.set(0, height + 0.04, -0.09);
    capL.rotation.x = -0.35;
    wg.add(capL);

    const capR = new THREE.Mesh(new THREE.BoxGeometry(length + 0.14, 0.07, 0.24), mats.roofRidgeClay);
    capR.position.set(0, height + 0.04, 0.09);
    capR.rotation.x = 0.35;
    wg.add(capR);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(length + 0.16, 0.07, 0.11), mats.roofRidgeClay);
    ridge.position.set(0, height + 0.10, 0);
    wg.add(ridge);

    wg.position.set(x, 0, z);
    wg.rotation.y = rotY;
    group.add(wg);
  };

  // West boundary wall behind bamboo grove (medium-tall on north, stepping down low on south)
  buildCappedWall(-9.48, -1.6, 8.6, 2.45, Math.PI / 2);
  buildCappedWall(-9.48, 6.05, 6.7, 0.92, Math.PI / 2);

  // South low perimeter wall (kept low at 0.88m so the entire courtyard & pond remain wide open!)
  buildCappedWall(-2.75, 9.48, 13.5, 0.88, 0);
  // East-south wall connecting Gatehouse to East Wing gable
  buildCappedWall(8.0, 9.48, 3.0, 1.35, 0);
  buildCappedWall(9.48, 7.85, 3.25, 1.85, Math.PI / 2);

  // Modest Jiangnan Private Residence Gatehouse (小门楼 / 院门) at (x = 5.35, z = 9.25)
  const gate = new THREE.Group();
  gate.name = 'SouthEastGatehouse';
  const gateW = 2.45;
  const gateH = 2.65;

  // Flanking grey-brick gate piers
  for (const dir of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, gateH, 0.48), mats.brickGrey);
    pier.position.set(dir * (gateW * 0.5 - 0.18), gateH * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    gate.add(pier);
  }
  // Wooden lintel header
  const gateLintel = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.1, 0.24, 0.44), mats.woodExterior);
  gateLintel.position.set(0, gateH - 0.12, 0);
  gate.add(gateLintel);

  // Slightly ajar traditional dark timber double courtyard doors with brass ring knockers
  const doorW = (gateW - 0.84) * 0.5;
  const doorH = gateH - 0.30;
  for (const [dir, swing] of [[-1, 0.42], [1, -0.22]] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(dir * (gateW * 0.5 - 0.40), 0.08, -0.05);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.08), mats.woodExterior);
    leaf.position.set(-dir * doorW * 0.5, doorH * 0.5, 0);
    leaf.castShadow = true;
    pivot.add(leaf);

    // Aged brass circular knocker plate & ring (门环)
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), mats.brassAged);
    plate.rotation.x = Math.PI / 2;
    plate.position.set(-dir * (doorW - 0.16), doorH * 0.52, -0.05);
    pivot.add(plate);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 8, 16), mats.brassAged);
    ring.position.set(-dir * (doorW - 0.16), doorH * 0.48, -0.065);
    pivot.add(ring);

    pivot.rotation.y = swing;
    gate.add(pivot);
  }

  // Bluestone gate threshold & entry step
  const gateThreshold = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.2, 0.12, 0.72), mats.bluestoneDryRim);
  gateThreshold.position.set(0, 0.06, 0);
  gateThreshold.receiveShadow = true;
  gate.add(gateThreshold);

  // Curved grey-tile canopy roof over Gatehouse
  const gateRoof = createGabledRoof(gateW + 0.95, 1.85, 0.72, mats, 0.36);
  gateRoof.position.set(0, gateH - 0.02, 0);
  gate.add(gateRoof);

  gate.position.set(5.35, 0, 9.20);
  group.add(gate);

  lanternHooks.push({
    position: new THREE.Vector3(4.35, gateH - 0.18, 8.72),
    scale: 0.85,
    lightIntensity: 2.5,
    lightDistance: 6.5,
  });
  eavesDripLines.push({
    start: new THREE.Vector3(3.8, gateH - 0.06, 8.32),
    end: new THREE.Vector3(6.9, gateH - 0.06, 8.32),
    groundY: 0.02,
  });

  // =========================================================================
  // 6. COPPER RAIN CHAINS (铜落水链) & STONE CATCH BASINS AT ROOF CORNERS
  // =========================================================================
  for (const rc of rainChainAnchors) {
    const chainGroup = new THREE.Group();
    const len = rc.top.y - rc.bottomY - 0.25;
    const links = Math.floor(len / 0.22);
    for (let i = 0; i < links; i++) {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.025, 0.11, 8, 1, true),
        mats.copperAged,
      );
      cup.position.set(rc.top.x, rc.top.y - 0.14 - i * 0.22, rc.top.z);
      chainGroup.add(cup);
    }
    // Carved dark stone rain-catch basin on ground
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.22, 0.22, 12),
      mats.bluestoneDryRim,
    );
    basin.position.set(rc.top.x, 0.11, rc.top.z);
    basin.castShadow = true;
    basin.receiveShadow = true;
    chainGroup.add(basin);
    group.add(chainGroup);
  }

  return { group, lanternHooks, eavesDripLines, rainChainAnchors };
}
