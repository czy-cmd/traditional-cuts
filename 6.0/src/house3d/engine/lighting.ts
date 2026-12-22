import * as THREE from 'three';
import type { InteriorLightSpec } from './interior';
import type { LanternHook } from './architecture';
import type { MaterialLibrary } from './materials';

export interface LightingSystem {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

export interface LanternLightSpec {
  position: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  phase: number;
}

/** 由建筑里的灯笼挂点推导灯笼点光源（与 v1 atmosphere 中灯光的落点/参数一致） */
export function lanternSpecsFromHooks(hooks: LanternHook[]): LanternLightSpec[] {
  return (hooks || []).map((hook, idx) => ({
    position: new THREE.Vector3(hook.position.x, hook.position.y - 0.44 * hook.scale, hook.position.z),
    color: 0xffa448,
    intensity: hook.lightIntensity,
    distance: hook.lightDistance,
    phase: idx * 2.13,
  }));
}

/**
 * Generates a realistic rainy-night procedural PMREM environment texture so wet clay roof tiles,
 * bluestone, wet timber, porcelain, and brass reflect overcast sky & warm courtyard bounce accurately.
 */
export function buildRainyNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0c1522');

  // Cool overcast rainy cloud softboxes overhead
  const skyPatchMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#516c8c'), side: THREE.DoubleSide });
  const skyOverhead = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), skyPatchMat);
  skyOverhead.position.set(0, 9, 0);
  skyOverhead.rotation.x = Math.PI / 2;
  envScene.add(skyOverhead);

  const coolRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3b5472'), side: THREE.DoubleSide });
  const rim1 = new THREE.Mesh(new THREE.PlaneGeometry(20, 7), coolRimMat);
  rim1.position.set(-10, 4, -8);
  rim1.lookAt(0, 0, 0);
  envScene.add(rim1);

  const rim2 = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), coolRimMat);
  rim2.position.set(10, 3.5, 8);
  rim2.lookAt(0, 0, 0);
  envScene.add(rim2);

  // Subtle warm interior/lantern bounce patches near horizon for rich warm glints on wet roofs & ceramics
  const warmBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8f5928'), side: THREE.DoubleSide });
  const warm1 = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2), warmBounceMat);
  warm1.position.set(2, 1.2, -9);
  warm1.lookAt(0, 1, 0);
  envScene.add(warm1);

  const warm2 = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.0), warmBounceMat);
  warm2.position.set(9, 1.2, 2);
  warm2.lookAt(0, 1, 0);
  envScene.add(warm2);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  // envScene 里的临时几何/材质与 envRT 一起释放
  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = (m as unknown as { material?: THREE.Material }).material;
    if (mat && typeof mat.dispose === 'function') mat.dispose();
  });
  return envRT.texture;
}

/**
 * 基础灯光（进入即用）：冷色月光主光 + 环境光 + 轮廓光 + 3 盏暖色补光。
 * 不含阴影、不依赖 PMREM 环境贴图 —— 着色器编译快，让院子最先亮起来。
 */
export function buildBasicLightingRig(mats: MaterialLibrary): LightingSystem {
  const group = new THREE.Group();
  group.name = 'BasicLightingRig';

  const hemi = new THREE.HemisphereLight(0x6f8db0, 0x1b1f26, 1.15);
  group.add(hemi);

  const moonKey = new THREE.DirectionalLight(0x9db8da, 1.85);
  moonKey.position.set(-14, 21, 13);
  group.add(moonKey);

  const rimLight = new THREE.DirectionalLight(0x7b9bc0, 0.85);
  rimLight.position.set(16, 13, -15);
  group.add(rimLight);

  // 正房廊下、东厢廊下、月洞门三处暖光（让门窗与墙面先有烟火气）
  const warm: Array<[number, number, number, number, number]> = [
    [-2.6, 2.2, -2.6, 7.0, 11.5],
    [4.3, 2.2, 2.0, 6.2, 10.5],
    [-6.5, 2.0, 3.7, 3.6, 7.5],
  ];
  for (const [x, y, z, intensity, distance] of warm) {
    const pt = new THREE.PointLight(0xffb266, intensity, distance, 1.6);
    pt.position.set(x, y, z);
    group.add(pt);
  }

  const basePaperEmissive = mats.ricePaperLit.emissiveIntensity;
  const baseLanternEmissive = mats.lanternPaper.emissiveIntensity;
  const update = (elapsed: number) => {
    mats.ricePaperLit.emissiveIntensity = basePaperEmissive * (1.0 + Math.sin(elapsed * 0.72) * 0.032);
    mats.lanternPaper.emissiveIntensity = baseLanternEmissive * (1.0 + Math.sin(elapsed * 1.25 + 0.7) * 0.045);
  };
  return { group, update };
}

export interface FullLightingOptions {
  /** 室内点光源是否投射阴影（3 盏 512 立方体阴影贴图；关闭可省约 3~4s 首次着色器编译） */
  pointShadows?: boolean;
}

/**
 * 完整灯光（细节阶段）：PMREM 环境贴图由引擎生成并设置 scene.environment；
 * 本函数只负责真实灯光组：冷色月光主光（带阴影）+ 环境光 + 轮廓光 + 室内灯 + 门廊溢光 +
 * 池边补光 + 灯笼点光；并带自然的暖光呼吸动画。
 */
export function buildFullLightingRig(
  mats: MaterialLibrary,
  interiorSpecs: InteriorLightSpec[],
  lanternSpecs: LanternLightSpec[],
  shadowMapSize = 2048,
  options: FullLightingOptions = {},
): LightingSystem {
  const pointShadows = options.pointShadows !== false;
  const group = new THREE.Group();
  group.name = 'CinematicLightingRig';

  // Overcast Night Sky Hemisphere Light (soft indirect cool ambient GI fill)
  const hemi = new THREE.HemisphereLight(0x557399, 0x181c22, 0.95);
  group.add(hemi);

  // Soft Overcast Moonlight Directional Key Light (casts crisp soft shadows across roof tiles & courtyard)
  const moonKey = new THREE.DirectionalLight(0x88aad4, 1.48);
  moonKey.position.set(-14, 21, 13);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  moonKey.shadow.camera.near = 4;
  moonKey.shadow.camera.far = 55;
  moonKey.shadow.camera.left = -14.5;
  moonKey.shadow.camera.right = 14.5;
  moonKey.shadow.camera.top = 14.5;
  moonKey.shadow.camera.bottom = -14.5;
  moonKey.shadow.bias = -0.00045;
  moonKey.shadow.normalBias = 0.025;
  group.add(moonKey);

  // Cool Back-Rim Skylight sculpting wet grey clay roof ridges, Ma-tou-qiang gables & bamboo silhouettes
  const rimLight = new THREE.DirectionalLight(0x6485ad, 0.72);
  rimLight.position.set(16, 13, -15);
  group.add(rimLight);

  const animatedLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    amp: number;
    phase: number;
    speed: number;
  }> = [];

  // Warm Interior Room Lights (2700K–2900K)
  (interiorSpecs || []).forEach((spec, idx) => {
    const pt = new THREE.PointLight(spec.color, spec.intensity, spec.distance, 1.55);
    pt.position.copy(spec.position);
    // 三个主房间顶灯可投暖光阴影；默认在 v2 关闭以换取更快的着色器编译与更稳的帧率
    if (pointShadows && (idx === 0 || idx === 2 || idx === 4)) {
      pt.castShadow = true;
      pt.shadow.mapSize.set(512, 512);
      pt.shadow.bias = -0.0012;
      pt.shadow.radius = 3;
    }
    group.add(pt);
    animatedLights.push({
      light: pt,
      baseIntensity: spec.intensity,
      amp: spec.flickerAmp,
      phase: idx * 1.73,
      speed: 0.65 + (idx % 3) * 0.22,
    });
  });

  // Soft warm light spill pools outside the open doors onto the wet veranda & courtyard
  const spillSpecs: Array<[number, number, number, number, number]> = [
    [-2.45, 1.85, -3.55, 4.2, 8.8],
    [2.85, 1.85, -3.45, 4.8, 9.5],
    [4.25, 1.75, 1.78, 4.8, 9.2],
    [-6.65, 1.55, 3.85, 2.3, 6.8],
  ];
  spillSpecs.forEach(([sx, sy, sz, inten, dist], idx) => {
    const spill = new THREE.PointLight(0xffb460, inten, dist, 1.65);
    spill.position.set(sx, sy, sz);
    group.add(spill);
    animatedLights.push({
      light: spill,
      baseIntensity: inten,
      amp: 0.028,
      phase: idx * 2.4 + 0.8,
      speed: 0.58,
    });
  });

  // Subtle soft pond-edge ambient fill so koi & Taihu stones read vividly under water
  const pondBounce = new THREE.PointLight(0xd2bfa4, 1.9, 6.8, 1.5);
  pondBounce.position.set(-0.75, 0.55, 1.25);
  group.add(pondBounce);

  // Lantern point lights (previously created inside atmosphere.ts; moved here so the full light
  // rig is assembled in one place and can be precompiled as a whole)
  const lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  (lanternSpecs || []).forEach((spec) => {
    const light = new THREE.PointLight(spec.color, spec.intensity, spec.distance, 1.65);
    light.position.copy(spec.position);
    group.add(light);
    lanternLights.push({ light, baseIntensity: spec.intensity, phase: spec.phase });
  });

  // Gently animate lantern lights & emissive rice-paper breathing
  const basePaperEmissive = mats.ricePaperLit.emissiveIntensity;
  const baseLanternEmissive = mats.lanternPaper.emissiveIntensity;

  const update = (elapsed: number) => {
    for (const al of animatedLights) {
      const wave =
        Math.sin(elapsed * al.speed + al.phase) * 0.55
        + Math.sin(elapsed * al.speed * 2.3 + al.phase * 1.7) * 0.30
        + Math.sin(elapsed * al.speed * 4.1 + al.phase) * 0.15;
      al.light.intensity = al.baseIntensity * (1.0 + wave * al.amp);
    }

    for (const ll of lanternLights) {
      const wave = Math.sin(elapsed * 1.15 + ll.phase) * 0.6 + Math.sin(elapsed * 2.8 + ll.phase) * 0.4;
      ll.light.intensity = ll.baseIntensity * (1.0 + wave * 0.042);
    }

    mats.ricePaperLit.emissiveIntensity = basePaperEmissive * (1.0 + Math.sin(elapsed * 0.72) * 0.032);
    mats.lanternPaper.emissiveIntensity = baseLanternEmissive * (1.0 + Math.sin(elapsed * 1.25 + 0.7) * 0.045);
  };

  return { group, update };
}
