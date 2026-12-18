import * as THREE from 'three';
import { MaterialLibrary } from './materials';

export interface InteriorLightSpec {
  position: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  flickerAmp: number;
}

export interface InteriorResult {
  group: THREE.Group;
  lights: InteriorLightSpec[];
}

/** Smooth porcelain vase created via LatheGeometry */
function createPorcelainVase(
  height: number,
  radius: number,
  mat: THREE.Material,
  withBranch = false,
  branchMat?: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(radius * 0.62, 0),
    new THREE.Vector2(radius * 0.68, height * 0.08),
    new THREE.Vector2(radius * 1.0, height * 0.42),
    new THREE.Vector2(radius * 0.92, height * 0.64),
    new THREE.Vector2(radius * 0.42, height * 0.80),
    new THREE.Vector2(radius * 0.46, height * 0.95),
    new THREE.Vector2(radius * 0.56, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  g.add(mesh);

  if (withBranch && branchMat) {
    // Graceful slender dark plum twig emerging from vase neck
    const curve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, height * 0.85, 0),
      new THREE.Vector3(0.05, height * 1.35, 0.02),
      new THREE.Vector3(0.16, height * 1.72, -0.04),
    ]);
    const b1 = new THREE.Mesh(new THREE.TubeGeometry(curve1, 8, 0.009, 5, false), branchMat);
    g.add(b1);

    const curve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.03, height * 1.15, 0.01),
      new THREE.Vector3(-0.08, height * 1.52, 0.05),
      new THREE.Vector3(-0.14, height * 1.85, 0.02),
    ]);
    const b2 = new THREE.Mesh(new THREE.TubeGeometry(curve2, 8, 0.007, 5, false), branchMat);
    g.add(b2);
  }
  return g;
}

/** Ming-style wooden yoke-back chair (官帽椅) with soft linen seat cushion */
function createMingChair(mats: MaterialLibrary, cushionMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const seatW = 0.52;
  const seatD = 0.46;
  const seatY = 0.46;

  // Seat frame
  const seat = new THREE.Mesh(new THREE.BoxGeometry(seatW, 0.045, seatD), mats.woodDarkFurniture);
  seat.position.y = seatY;
  seat.castShadow = true;
  g.add(seat);

  // Soft linen seat cushion (坐垫)
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(seatW - 0.06, 0.042, seatD - 0.06), cushionMat);
  cushion.position.y = seatY + 0.042;
  g.add(cushion);

  // Four slender tapered legs + stretchers
  for (const lx of [-1, 1]) {
    for (const lz of [-1, 1]) {
      const isBack = lz < 0;
      const legH = isBack ? 1.02 : seatY;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, legH, 8), mats.woodDarkFurniture);
      leg.position.set(lx * (seatW * 0.44), legH * 0.5, lz * (seatD * 0.44));
      leg.castShadow = true;
      g.add(leg);
    }
  }
  // Footrest stretcher rails
  const fRail = new THREE.Mesh(new THREE.BoxGeometry(seatW * 0.88, 0.025, 0.025), mats.woodDarkFurniture);
  fRail.position.set(0, 0.14, seatD * 0.44);
  g.add(fRail);
  for (const lx of [-1, 1]) {
    const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, seatD * 0.88), mats.woodDarkFurniture);
    sRail.position.set(lx * seatW * 0.44, 0.17, 0);
    g.add(sRail);
  }

  // Classic Ming yoke top rail (搭脑) & curved central back splat
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(seatW + 0.08, 0.045, 0.042), mats.woodDarkFurniture);
  topRail.position.set(0, 1.02, -seatD * 0.44);
  g.add(topRail);

  const splat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 0.024), mats.woodInterior);
  splat.position.set(0, 0.74, -seatD * 0.43);
  g.add(splat);

  // Armrests
  for (const lx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, seatD * 0.86), mats.woodDarkFurniture);
    arm.position.set(lx * seatW * 0.44, 0.70, 0);
    g.add(arm);
    const armPost = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.24, 6), mats.woodDarkFurniture);
    armPost.position.set(lx * seatW * 0.44, 0.58, seatD * 0.40);
    g.add(armPost);
  }

  return g;
}

/** Glowing warm wood-framed rice-paper lamp (宣纸台灯 / 落地灯) */
function createPaperLamp(
  width: number,
  height: number,
  standH: number,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(width * 1.12, 0.04, width * 1.12), mats.woodDarkFurniture);
  base.position.y = 0.02;
  g.add(base);

  if (standH > 0.05) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, standH, 8), mats.woodDarkFurniture);
    pole.position.y = 0.04 + standH * 0.5;
    g.add(pole);
  }

  const shadeY = 0.04 + standH + height * 0.5;
  const shade = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), mats.ricePaperLit);
  shade.position.y = shadeY;
  g.add(shade);

  // Delicate dark wooden corner posts framing the glowing rice-paper shade
  const hw = width * 0.5 + 0.006;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.016, height + 0.02, 0.016), mats.woodDarkFurniture);
      post.position.set(sx * hw, shadeY, sz * hw);
      g.add(post);
    }
  }
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.022, width + 0.04), mats.woodDarkFurniture);
  topCap.position.y = shadeY + height * 0.5 + 0.01;
  g.add(topCap);

  return g;
}

/** Wooden ceiling pendant lantern (室内木框纸灯) */
function createCeilingPendant(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6), mats.woodDarkFurniture);
  rod.position.y = -0.21;
  g.add(rod);

  const shade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), mats.ricePaperLit);
  shade.position.y = -0.58;
  g.add(shade);

  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.035, 0.38), mats.woodDarkFurniture);
  frameTop.position.y = -0.40;
  g.add(frameTop);
  const frameBot = frameTop.clone();
  frameBot.position.y = -0.76;
  g.add(frameBot);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.38, 0.022), mats.woodDarkFurniture);
      bar.position.set(sx * 0.17, -0.58, sz * 0.17);
      g.add(bar);
    }
  }
  return g;
}

/** Traditional Chinese open bookshelf stocked with thread-bound books (书架 + 线装书) */
function createBookshelf(width: number, height: number, depth: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  // Frame posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.042, height, 0.042), mats.woodDarkFurniture);
      post.position.set(sx * (width * 0.5 - 0.02), height * 0.5, sz * (depth * 0.5 - 0.02));
      g.add(post);
    }
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, height - 0.04, 0.02), mats.woodInterior);
  back.position.set(0, height * 0.5, -depth * 0.5 + 0.015);
  g.add(back);

  const bookMats = [mats.bookIndigo, mats.bookCream, mats.bookBurgundy];
  const nShelves = 5;
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i <= nShelves; i++) {
    const sy = 0.10 + (i / nShelves) * (height - 0.14);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(width, 0.032, depth), mats.woodInterior);
    shelf.position.y = sy;
    g.add(shelf);

    if (i < nShelves) {
      // Populate shelf with neatly arranged thread-bound book stacks & small porcelain piece
      let cx = -width * 0.44;
      while (cx < width * 0.38) {
        if (rnd() < 0.24) {
          // Horizontal stack of traditional Chinese thread-bound volumes (函套线装书)
          const stackN = 3 + Math.floor(rnd() * 3);
          const bm = bookMats[Math.floor(rnd() * bookMats.length)];
          for (let k = 0; k < stackN; k++) {
            const bk = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.028, 0.24), bm);
            bk.position.set(cx + 0.10, sy + 0.03 + k * 0.031, 0.02);
            g.add(bk);
          }
          cx += 0.25;
        } else {
          // Vertical row of books
          const count = 3 + Math.floor(rnd() * 4);
          for (let k = 0; k < count && cx < width * 0.42; k++) {
            const bh = 0.20 + rnd() * 0.08;
            const bw = 0.026 + rnd() * 0.016;
            const bm = bookMats[Math.floor(rnd() * bookMats.length)];
            const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.21), bm);
            bk.position.set(cx + bw * 0.5, sy + 0.016 + bh * 0.5, 0.02);
            g.add(bk);
            cx += bw + 0.008;
          }
          cx += 0.06;
        }
      }
    }
  }
  return g;
}

/** Asymmetric Jiangnan antique curio display rack (博古架 / 多宝阁) stocked with porcelain & curios */
function createBogujiaShelf(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const W = 1.75;
  const H = 2.08;
  const D = 0.36;

  // Outer dark timber frame
  const topB = new THREE.Mesh(new THREE.BoxGeometry(W, 0.045, D), mats.woodDarkFurniture);
  topB.position.y = H - 0.022;
  g.add(topB);
  const botB = new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, D), mats.woodDarkFurniture);
  botB.position.y = 0.34;
  g.add(botB);

  // Lower enclosed cabinet drawers base with aged brass pulls
  const lowerCab = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, 0.30, D - 0.02), mats.woodInterior);
  lowerCab.position.y = 0.18;
  g.add(lowerCab);
  for (const dx of [-0.42, 0.42]) {
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.015, 10), mats.brassAged);
    pull.rotation.x = Math.PI / 2;
    pull.position.set(dx, 0.20, D * 0.5);
    g.add(pull);
  }

  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.042, H, D), mats.woodDarkFurniture);
    side.position.set(sx * (W * 0.5 - 0.021), H * 0.5, 0);
    g.add(side);
  }

  // Asymmetric staggered horizontal & vertical dividers (classic Duobaoge geometry)
  const hDivs: Array<[number, number, number]> = [
    [-0.45, 0.82, 0.84],
    [0.32, 0.68, 1.06],
    [-0.22, 1.24, 1.26],
    [0.48, 1.12, 0.72],
    [-0.42, 1.62, 0.88],
    [0.34, 1.54, 1.02],
  ];
  for (const [cx, cy, cw] of hDivs) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.032, D - 0.02), mats.woodDarkFurniture);
    shelf.position.set(cx, cy, 0);
    g.add(shelf);
  }

  const vDivs: Array<[number, number, number]> = [
    [-0.04, 0.58, 0.48],
    [0.26, 0.96, 0.56],
    [-0.36, 1.43, 0.38],
    [0.14, 1.79, 0.52],
  ];
  for (const [vx, vy, vh] of vDivs) {
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.032, vh, D - 0.02), mats.woodDarkFurniture);
    div.position.set(vx, vy, 0);
    g.add(div);
  }

  // Curated antiques inside the compartments: blue-and-white porcelain, celadon vases, miniature Taihu stone, bronze censer
  const v1 = createPorcelainVase(0.32, 0.085, mats.porcelainBlueWhite);
  v1.position.set(-0.56, 0.84, 0);
  g.add(v1);

  const v2 = createPorcelainVase(0.28, 0.072, mats.porcelainCeladon);
  v2.position.set(0.55, 1.14, 0);
  g.add(v2);

  const v3 = createPorcelainVase(0.26, 0.08, mats.porcelainWhite);
  v3.position.set(-0.54, 1.64, 0);
  g.add(v3);

  // Miniature glazed ginger jar
  const jar = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mats.porcelainBlueWhite);
  jar.scale.set(1, 1.12, 1);
  jar.position.set(0.42, 0.80, 0);
  g.add(jar);

  // Miniature scholar's viewing stone on carved wood stand (赏石)
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.12), mats.woodDarkFurniture);
  stand.position.set(-0.18, 1.27, 0);
  g.add(stand);
  const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 1), mats.taihuRock);
  stone.scale.set(1.2, 1.35, 0.75);
  stone.position.set(-0.18, 1.38, 0);
  g.add(stone);

  // Aged bronze incense burner (铜香炉)
  const censer = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.052, 0.08, 12), mats.brassAged);
  censer.position.set(0.45, 1.60, 0);
  g.add(censer);

  // Stacked classic books on bottom right shelf
  for (let k = 0; k < 4; k++) {
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.18), k % 2 === 0 ? mats.bookIndigo : mats.bookCream);
    bk.position.set(0.48, 0.39 + k * 0.03, 0);
    g.add(bk);
  }

  return g;
}

/** Multi-panel Jiangnan folding screen (四扇折屏) with painted silk panorama */
function createFoldingScreen(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const panelW = 0.46;
  const panelH = 1.72;
  const angles = [0.28, -0.32, 0.30, -0.26];

  let curX = 0;
  let curZ = 0;
  for (let i = 0; i < 4; i++) {
    const pGroup = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, 0.034), mats.woodDarkFurniture);
    frame.position.y = panelH * 0.5 + 0.06;
    frame.castShadow = true;
    pGroup.add(frame);

    // Slice UV across the 4 panels so the misty ink painting flows continuously!
    const artGeo = new THREE.PlaneGeometry(panelW - 0.07, panelH - 0.24);
    const uvAttr = artGeo.attributes.uv;
    const u0 = i * 0.25;
    const u1 = (i + 1) * 0.25;
    uvAttr.setXY(0, u0, 1);
    uvAttr.setXY(1, u1, 1);
    uvAttr.setXY(2, u0, 0);
    uvAttr.setXY(3, u1, 0);
    uvAttr.needsUpdate = true;

    const artFront = new THREE.Mesh(artGeo, mats.screenArt);
    artFront.position.set(0, panelH * 0.5 + 0.08, 0.019);
    pGroup.add(artFront);

    const artBack = new THREE.Mesh(artGeo, mats.screenArt);
    artBack.rotation.y = Math.PI;
    artBack.position.set(0, panelH * 0.5 + 0.08, -0.019);
    pGroup.add(artBack);

    const ang = angles[i];
    pGroup.position.set(curX + Math.cos(ang) * panelW * 0.5, 0, curZ - Math.sin(ang) * panelW * 0.5);
    pGroup.rotation.y = ang;
    g.add(pGroup);

    curX += Math.cos(ang) * (panelW - 0.01);
    curZ -= Math.sin(ang) * (panelW - 0.01);
  }
  return g;
}

/** Ming-style wooden sideboard cabinet (圆角木柜 / 条案) with brass circular lockplate */
function createWoodenCabinet(width: number, height: number, depth: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height - 0.12, depth), mats.woodInterior);
  body.position.y = 0.12 + (height - 0.12) * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const topPlank = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.045, depth + 0.06), mats.woodDarkFurniture);
  topPlank.position.y = height;
  g.add(topPlank);

  // Legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.055), mats.woodDarkFurniture);
      leg.position.set(sx * (width * 0.45), 0.07, sz * (depth * 0.42));
      g.add(leg);
    }
  }

  // Aged brass circular lockplate (铜面叶) centered on double doors
  const lockPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.015, 16), mats.brassAged);
  lockPlate.rotation.x = Math.PI / 2;
  lockPlate.position.set(0, height * 0.58, depth * 0.5 + 0.008);
  g.add(lockPlate);

  // Vertical door seam line
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, height - 0.24, 0.012), mats.woodDarkFurniture);
  seam.position.set(0, 0.12 + (height - 0.12) * 0.5, depth * 0.5 + 0.004);
  g.add(seam);

  return g;
}

/** Hanging mounted Chinese ink-wash scroll (挂轴书画) */
function createHangingScroll(width: number, height: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const scrollPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mats.paintingLandscape);
  g.add(scrollPlane);

  // Wooden bottom roller rod (轴头) & top hanging stave
  const botRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, width + 0.10, 10), mats.woodDarkFurniture);
  botRod.rotation.z = Math.PI / 2;
  botRod.position.set(0, -height * 0.5, 0.012);
  g.add(botRod);

  const topRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, width + 0.04, 8), mats.woodDarkFurniture);
  topRod.rotation.z = Math.PI / 2;
  topRod.position.set(0, height * 0.5, 0.01);
  g.add(topRod);

  return g;
}

/** Gongfu Tea Set (茶盘 + 紫砂壶 + 公道杯 + 品茗杯 + 现代手冲电茶壶) */
function createTeaSetProps(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  // Slatted dark bamboo tea tray (茶盘)
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.36), mats.woodDarkFurniture);
  tray.position.y = 0.022;
  g.add(tray);

  // Yixing purple-clay teapot (紫砂壶)
  const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mats.yixingClay);
  potBody.scale.set(1.05, 0.82, 1.05);
  potBody.position.set(-0.08, 0.088, -0.02);
  g.add(potBody);

  const potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), mats.yixingClay);
  potKnob.position.set(-0.08, 0.145, -0.02);
  g.add(potKnob);

  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.016, 0.075, 6), mats.yixingClay);
  spout.position.set(-0.01, 0.095, -0.02);
  spout.rotation.z = -0.85;
  g.add(spout);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 12), mats.yixingClay);
  handle.position.set(-0.15, 0.09, -0.02);
  g.add(handle);

  // Tiny white porcelain tasting cups (品茗杯)
  const cupPos: Array<[number, number]> = [[0.08, 0.07], [0.16, 0.04], [0.11, -0.06], [0.19, -0.05]];
  for (const [cx, cz] of cupPos) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.018, 0.034, 10), mats.porcelainWhite);
    cup.position.set(cx, 0.062, cz);
    g.add(cup);
  }

  // Celadon tea canister (茶叶罐)
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.11, 10), mats.porcelainCeladon);
  canister.position.set(-0.20, 0.095, 0.08);
  g.add(canister);

  // Subtle modern matte-black gooseneck electric kettle (简约现代手冲茶壶) resting neatly beside tray
  const kettleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.085, 0.022, 14), mats.modernMatteBlack);
  kettleBase.position.set(-0.42, 0.011, -0.04);
  g.add(kettleBase);
  const kettleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.078, 0.17, 14), mats.modernMatteBlack);
  kettleBody.position.set(-0.42, 0.105, -0.04);
  g.add(kettleBody);
  const kettleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.14, 6), mats.modernMatteBlack);
  kettleNeck.position.set(-0.34, 0.11, -0.04);
  kettleNeck.rotation.z = -0.62;
  g.add(kettleNeck);

  return g;
}

/**
 * 固定室内灯位（书房 2 + 客厅 2 + 茶室 3）。
 * 单独导出，便于灯光阶段在室内陈设尚未加载时就能先建好完整灯组（渐进加载）。
 */
export function getInteriorLightSpecs(): InteriorLightSpec[] {
  const floorY = 0.40; // Top of interior wood floor
  return [
    { position: new THREE.Vector3(-2.95, floorY + 2.45, -6.25), color: 0xffb866, intensity: 6.2, distance: 10.5, flickerAmp: 0.035 },
    { position: new THREE.Vector3(-3.65, floorY + 1.25, -6.65), color: 0xffa64d, intensity: 2.6, distance: 5.5, flickerAmp: 0.045 },
    { position: new THREE.Vector3(3.25, floorY + 2.42, -6.15), color: 0xffba68, intensity: 7.2, distance: 12.0, flickerAmp: 0.03 },
    { position: new THREE.Vector3(5.35, floorY + 1.45, -7.25), color: 0xffa84f, intensity: 3.2, distance: 6.5, flickerAmp: 0.04 },
    { position: new THREE.Vector3(6.65, floorY + 2.22, 1.75), color: 0xffb562, intensity: 7.4, distance: 12.5, flickerAmp: 0.032 },
    { position: new THREE.Vector3(7.45, floorY + 1.55, -0.85), color: 0xffaa50, intensity: 3.4, distance: 6.5, flickerAmp: 0.038 },
    { position: new THREE.Vector3(7.35, floorY + 1.35, 4.55), color: 0xffa64a, intensity: 3.0, distance: 6.5, flickerAmp: 0.042 },
  ];
}

/**
 * Populates the North Main Hall (Scholar's Study + Living/Reception Hall)
 * and East Wing (Gongfu Tea Room & Antique Salon) with authentic, lived-in traditional Chinese interiors.
 */
export function buildInteriors(mats: MaterialLibrary): InteriorResult {
  const group = new THREE.Group();
  group.name = 'TraditionalChineseInteriors';
  const lights: InteriorLightSpec[] = getInteriorLightSpecs();

  const floorY = 0.40; // Top of interior wood floor

  // =========================================================================
  // ZONE A: NORTH-WEST SCHOLAR'S STUDY (正房西侧书房, X in [-6.1, 0.1], Z in [-8.7, -4.7])
  // Clearly seen straight through Bay 1 window & Bay 2 wide-open folding doors!
  // =========================================================================

  // 1. Tall Bookshelves along the Study back wall packed with thread-bound books
  const shelf1 = createBookshelf(1.65, 2.35, 0.36, mats);
  shelf1.position.set(-5.15, floorY, -8.52);
  group.add(shelf1);

  const shelf2 = createBookshelf(1.65, 2.35, 0.36, mats);
  shelf2.position.set(-1.35, floorY, -8.52);
  group.add(shelf2);

  // Hanging Shan-shui ink-wash landscape scroll centered between the two bookshelves!
  const studyScroll = createHangingScroll(0.95, 1.78, mats);
  studyScroll.position.set(-3.25, floorY + 1.82, -8.80);
  group.add(studyScroll);

  // 2. Broad Dark Walnut Scholar's Writing Desk (书桌 / 画案) facing south toward courtyard
  const deskGroup = new THREE.Group();
  const deskW = 2.05;
  const deskD = 0.88;
  const deskH = 0.78;
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(deskW, 0.06, deskD), mats.woodDarkFurniture);
  deskTop.position.y = deskH;
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  for (const sx of [-1, 1]) {
    const endFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, deskH, deskD - 0.12), mats.woodDarkFurniture);
    endFrame.position.set(sx * (deskW * 0.43), deskH * 0.5, 0);
    deskGroup.add(endFrame);
  }
  const deskApron = new THREE.Mesh(new THREE.BoxGeometry(deskW - 0.25, 0.12, 0.04), mats.woodInterior);
  deskApron.position.set(0, deskH - 0.08, deskD * 0.42);
  deskGroup.add(deskApron);

  // Study desk props: unrolled Xuan calligraphy paper, dark inkstone, brush stand, brass paperweight
  const paperSheet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.005, 0.42), mats.ricePaperLit);
  paperSheet.position.set(-0.18, deskH + 0.034, 0.04);
  deskGroup.add(paperSheet);

  const inkstone = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.20), mats.ironDark);
  inkstone.position.set(0.28, deskH + 0.042, -0.06);
  deskGroup.add(inkstone);

  // Calligraphy brush rack (毛笔架)
  const brushRack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.04), mats.woodDarkFurniture);
  brushRack.position.set(0.28, deskH + 0.36, -0.26);
  deskGroup.add(brushRack);
  for (const bx of [-0.11, 0.11]) {
    const brPost = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.34, 6), mats.woodDarkFurniture);
    brPost.position.set(0.28 + bx, deskH + 0.19, -0.26);
    deskGroup.add(brPost);
  }
  for (let k = -2; k <= 2; k++) {
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.24, 6), mats.bambooCulm);
    brush.position.set(0.28 + k * 0.042, deskH + 0.22, -0.26);
    deskGroup.add(brush);
  }

  // Warm rice-paper scholar's desk lamp (纸台灯)
  const deskLamp = createPaperLamp(0.20, 0.28, 0.06, mats);
  deskLamp.position.set(-0.74, deskH + 0.03, -0.18);
  deskGroup.add(deskLamp);

  // Subtle understated modern touches on right corner of scholar's desk: slim open laptop + matte mug
  const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.23), mats.modernMatteBlack);
  laptopBase.position.set(0.68, deskH + 0.036, 0.08);
  laptopBase.rotation.y = -0.28;
  deskGroup.add(laptopBase);

  const laptopLid = new THREE.Group();
  laptopLid.position.set(0.68 - Math.sin(-0.28) * -0.11, deskH + 0.042, 0.08 - Math.cos(-0.28) * 0.11);
  laptopLid.rotation.y = -0.28;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.009), mats.modernMatteBlack);
  lidBack.position.set(0, 0.11, 0);
  lidBack.rotation.x = -0.18;
  laptopLid.add(lidBack);
  const lidGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.19), mats.modernScreenGlow);
  lidGlow.position.set(0, 0.11, 0.006);
  lidGlow.rotation.x = -0.18;
  laptopLid.add(lidGlow);
  deskGroup.add(laptopLid);

  const modernMug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.088, 10), mats.porcelainWhite);
  modernMug.position.set(0.45, deskH + 0.074, 0.20);
  deskGroup.add(modernMug);

  deskGroup.position.set(-2.95, floorY, -6.55);
  group.add(deskGroup);

  // Ming chair tucked neatly behind scholar's desk + guest chair facing desk
  const studyChair = createMingChair(mats, mats.cushionIndigo);
  studyChair.position.set(-3.05, floorY, -7.28);
  group.add(studyChair);

  const studyGuestChair = createMingChair(mats, mats.cushionOat);
  studyGuestChair.position.set(-1.35, floorY, -5.85);
  studyGuestChair.rotation.y = -2.35;
  group.add(studyGuestChair);

  // Blue-and-white ceramic Scroll Jar (画缸) beside desk holding rolled paper scrolls (卷轴)
  const scrollJar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.56, 16), mats.porcelainBlueWhite);
  scrollJar.position.set(-4.35, floorY + 0.28, -6.45);
  scrollJar.castShadow = true;
  group.add(scrollJar);
  for (let s = 0; s < 5; s++) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.82, 8), mats.ricePaperLit);
    roll.position.set(-4.35 + (s - 2) * 0.035, floorY + 0.44, -6.45 + ((s % 2) - 0.5) * 0.06);
    roll.rotation.set((s - 2) * 0.08, 0, (s - 2) * 0.11);
    group.add(roll);
  }

  // Study Ceiling Pendant Lantern
  const studyPendant = createCeilingPendant(mats);
  studyPendant.position.set(-2.95, floorY + 3.20, -6.45);
  group.add(studyPendant);


  // =========================================================================
  // ZONE B: NORTH-EAST MAIN LIVING & RECEPTION HALL (正房东侧堂屋客厅, X in [0.5, 7.6], Z in [-8.7, -4.7])
  // Visible straight through Bay 3 window & Bay 4 wide-open folding doors!
  // =========================================================================

  // 1. Ming Sideboard Altar Table (条案) against back wall with tall porcelain vases & ink scroll
  const sideboard = createWoodenCabinet(2.45, 0.88, 0.48, mats);
  sideboard.position.set(3.15, floorY, -8.45);
  group.add(sideboard);

  // Prominent Hanging Shan-shui Scroll above the sideboard
  const hallScroll = createHangingScroll(1.18, 1.85, mats);
  hallScroll.position.set(3.15, floorY + 1.92, -8.80);
  group.add(hallScroll);

  // Tall Blue-and-White & Celadon Vases with plum branches flanking the sideboard
  const hallVaseL = createPorcelainVase(0.48, 0.125, mats.porcelainBlueWhite, true, mats.treeBark);
  hallVaseL.position.set(2.18, floorY + 0.90, -8.42);
  group.add(hallVaseL);

  const hallVaseR = createPorcelainVase(0.42, 0.11, mats.porcelainCeladon, true, mats.treeBark);
  hallVaseR.position.set(4.12, floorY + 0.90, -8.42);
  group.add(hallVaseR);

  // Warm paper table lamp on sideboard center-right
  const sbLamp = createPaperLamp(0.22, 0.30, 0.05, mats);
  sbLamp.position.set(3.55, floorY + 0.90, -8.40);
  group.add(sbLamp);

  // 2. Multi-panel Painted Silk Folding Screen (四扇山水屏风) gracefully angled on West side of Living Hall
  const foldingScreen = createFoldingScreen(mats);
  foldingScreen.position.set(0.65, floorY, -6.95);
  foldingScreen.rotation.y = 0.58;
  group.add(foldingScreen);

  // 3. Ming-style Wooden Dining / Gathering Table (木质方桌) & 4 Yoke-back Chairs with Cushions
  const mainTable = new THREE.Group();
  const tw = 1.65;
  const td = 1.12;
  const th = 0.76;
  const tTop = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.055, td), mats.woodDarkFurniture);
  tTop.position.y = th;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  mainTable.add(tTop);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, th, 0.065), mats.woodDarkFurniture);
      leg.position.set(sx * (tw * 0.44), th * 0.5, sz * (td * 0.42));
      leg.castShadow = true;
      mainTable.add(leg);
    }
  }
  // Celadon fruit bowl & small porcelain teapot on the living table
  const fruitBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.07, 14), mats.porcelainCeladon);
  fruitBowl.position.set(-0.24, th + 0.06, -0.06);
  mainTable.add(fruitBowl);
  const tableVase = createPorcelainVase(0.24, 0.06, mats.porcelainWhite, true, mats.treeBark);
  tableVase.position.set(0.28, th + 0.025, 0.08);
  mainTable.add(tableVase);

  mainTable.position.set(3.25, floorY, -6.28);
  group.add(mainTable);

  const c1 = createMingChair(mats, mats.cushionOat);
  c1.position.set(2.35, floorY, -6.28);
  c1.rotation.y = Math.PI / 2;
  group.add(c1);

  const c2 = createMingChair(mats, mats.cushionOat);
  c2.position.set(4.15, floorY, -6.28);
  c2.rotation.y = -Math.PI / 2;
  group.add(c2);

  const c3 = createMingChair(mats, mats.cushionMoss);
  c3.position.set(3.25, floorY, -7.08);
  group.add(c3);

  // Tall Pleated Rice-Paper Floor Lamp (中式落地纸灯) in Living Hall corner
  const floorLamp = createPaperLamp(0.30, 0.62, 0.92, mats);
  floorLamp.position.set(5.45, floorY, -7.45);
  group.add(floorLamp);

  // Tall Floor Porcelain Vase next to Living Hall pillar
  const floorVase = createPorcelainVase(0.76, 0.17, mats.porcelainBlueWhite, true, mats.treeBark);
  floorVase.position.set(5.85, floorY, -5.85);
  group.add(floorVase);

  // Living Hall Ceiling Pendant Lantern
  const hallPendant = createCeilingPendant(mats);
  hallPendant.position.set(3.25, floorY + 3.20, -6.28);
  group.add(hallPendant);


  // =========================================================================
  // ZONE C: EAST WING TEA SALON & ANTIQUE CURIO ROOM (东厢房茶室与雅室)
  // X in [5.2, 8.8], Z in [-2.3, +5.7] — facing West straight toward the Koi Pond & Camera!
  // =========================================================================

  // 1. Iconic Asymmetric Antique Curio Shelf (博古架) placed prominently against North-East back wall
  const bogujia = createBogujiaShelf(mats);
  bogujia.rotation.y = -Math.PI / 2;
  bogujia.position.set(8.55, floorY, -0.95);
  group.add(bogujia);

  // 2. Low Gongfu Tea Table (低矮中式茶桌) centered right in front of the wide-open West doors!
  const teaTableGroup = new THREE.Group();
  const teaTop = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.055, 1.82), mats.woodDarkFurniture);
  teaTop.position.y = 0.42;
  teaTop.castShadow = true;
  teaTop.receiveShadow = true;
  teaTableGroup.add(teaTop);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tLeg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), mats.woodDarkFurniture);
      tLeg.position.set(sx * 0.46, 0.21, sz * 0.78);
      teaTableGroup.add(tLeg);
    }
  }
  // Woven Tatami / Reed Floor Mat beneath tea table
  const floorMat = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.025, 2.75), mats.cushionOat);
  floorMat.position.y = 0.012;
  floorMat.receiveShadow = true;
  teaTableGroup.add(floorMat);

  // Gongfu Tea Set + modern matte gooseneck electric kettle on tea table!
  const teaSet = createTeaSetProps(mats);
  teaSet.rotation.y = Math.PI / 2;
  teaSet.position.set(0.04, 0.45, 0.02);
  teaTableGroup.add(teaSet);

  // Round/Square Linen Floor Cushions (坐垫) arranged naturally around the low tea table
  const cushCoords: Array<[number, number, THREE.Material]> = [
    [-0.82, -0.45, mats.cushionIndigo],
    [-0.82, 0.48, mats.cushionMoss],
    [0.82, -0.42, mats.cushionMoss],
    [0.82, 0.45, mats.cushionIndigo],
  ];
  for (const [cx, cz, cMat] of cushCoords) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.085, 16), cMat);
    pad.position.set(cx, 0.062, cz);
    pad.castShadow = true;
    teaTableGroup.add(pad);
  }

  teaTableGroup.position.set(6.75, floorY, 1.78);
  group.add(teaTableGroup);

  // 3. Ming Wooden Cabinet (木柜) + Hanging Scroll + Glowing Rice-Paper Lamp against Tea Room East wall
  const teaCab = createWoodenCabinet(1.55, 0.92, 0.46, mats);
  teaCab.rotation.y = -Math.PI / 2;
  teaCab.position.set(8.56, floorY, 2.05);
  group.add(teaCab);

  const teaScroll = createHangingScroll(0.92, 1.62, mats);
  teaScroll.rotation.y = -Math.PI / 2;
  teaScroll.position.set(8.86, floorY + 1.82, 2.05);
  group.add(teaScroll);

  const teaLamp = createPaperLamp(0.24, 0.34, 0.06, mats);
  teaLamp.position.set(8.54, floorY + 0.94, 1.52);
  group.add(teaLamp);

  const teaVase = createPorcelainVase(0.42, 0.105, mats.porcelainCeladon, true, mats.treeBark);
  teaVase.position.set(8.54, floorY + 0.94, 2.58);
  group.add(teaVase);

  // 4. Cozy Reading Corner in South bay of East Wing: low wooden cabinet + floor paper lamp + wooden stool
  const southFloorLamp = createPaperLamp(0.26, 0.56, 0.82, mats);
  southFloorLamp.position.set(7.45, floorY, 4.68);
  group.add(southFloorLamp);

  const southSideCab = createWoodenCabinet(1.12, 0.72, 0.42, mats);
  southSideCab.rotation.y = -Math.PI / 2;
  southSideCab.position.set(8.56, floorY, 4.55);
  group.add(southSideCab);

  // Quiet understated modern wall-mounted wood-louvered AC unit tucked discreetly high on East wall
  const modernAC = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.96), mats.plasterInterior);
  modernAC.position.set(8.78, floorY + 2.48, 4.45);
  group.add(modernAC);
  const acLouver = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.86), mats.woodInterior);
  acLouver.position.set(8.65, floorY + 2.40, 4.45);
  group.add(acLouver);

  // East Tea Room Ceiling Pendant Lantern
  const teaPendant = createCeilingPendant(mats);
  teaPendant.position.set(6.75, floorY + 2.90, 1.78);
  group.add(teaPendant);


  return { group, lights };
}
