import * as THREE from 'three';
import { InteriorLightSpec } from './interior';
import { MaterialLibrary } from './materials';

export interface LightingSystem {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

/**
 * Generates a realistic rainy-night procedural PMREM environment texture so wet clay roof tiles,
 * bluestone, wet timber, porcelain, and brass reflect overcast sky & warm courtyard bounce accurately.
 */
function buildRainyNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
  return envRT.texture;
}

/**
 * Sets up film-grade rainy-night architectural lighting with natural warm/cool color contrast,
 * soft shadows, indirect sky fill, warm interior light spill, and subtle natural luminance breathing.
 */
export function buildLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  mats: MaterialLibrary,
  interiorSpecs: InteriorLightSpec[],
  lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }>,
  shadowMapSize = 2048,
): LightingSystem {
  const group = new THREE.Group();
  group.name = 'CinematicLightingRig';

  // 1. Physically accurate rainy-night PMREM environment for specular wetness & porcelain glaze
  scene.environment = buildRainyNightEnvironment(renderer);

  // Subtle atmospheric night mist fog (keeps diorama crisp while melting distant void)
  scene.fog = new THREE.FogExp2(0x0b121c, 0.0115);

  // 2. Overcast Night Sky Hemisphere Light (soft indirect cool ambient GI fill)
  const hemi = new THREE.HemisphereLight(0x557399, 0x181c22, 0.95);
  group.add(hemi);

  // 3. Soft Overcast Moonlight Directional Key Light (casts crisp soft shadows across roof tiles & courtyard)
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

  // 4. Cool Back-Rim Skylight sculpting wet grey clay roof ridges, Ma-tou-qiang gables & bamboo silhouettes
  const rimLight = new THREE.DirectionalLight(0x6485ad, 0.72);
  rimLight.position.set(16, 13, -15);
  group.add(rimLight);

  // 5. Warm Interior Room Lights (2700K–2900K) + Soft Veranda Light Spill
  const animatedLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    amp: number;
    phase: number;
    speed: number;
  }> = [];

  interiorSpecs.forEach((spec, idx) => {
    const pt = new THREE.PointLight(spec.color, spec.intensity, spec.distance, 1.55);
    pt.position.copy(spec.position);
    // Enable shadows on the two primary room ceiling lights for authentic warm window light shafts!
    if (idx === 0 || idx === 2 || idx === 4) {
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

  // Soft warm light spill pools right outside the open North Hall & East Tea Room doors onto the wet veranda & courtyard!
  const spillSpecs: Array<[number, number, number, number, number]> = [
    [-2.45, 1.85, -3.55, 4.2, 8.8], // Study door spill onto veranda & steps
    [2.85, 1.85, -3.45, 4.8, 9.5],  // Living Hall door spill onto wet flagstones & pond edge
    [4.25, 1.75, 1.78, 4.8, 9.2],   // East Tea Salon spill onto stepping stones & koi pond
    [-6.65, 1.55, 3.85, 2.3, 6.8],  // Gentle Moon Gate lantern bounce illuminating white plaster arch & bamboo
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

  // Subtle soft courtyard pond-edge aquatic ambient fill so swimming koi & Taihu stones read vividly under water
  const pondBounce = new THREE.PointLight(0xd2bfa4, 1.9, 6.8, 1.5);
  pondBounce.position.set(-0.75, 0.55, 1.25);
  group.add(pondBounce);

  // Also gently animate lantern lights & emissive rice-paper breathing
  const basePaperEmissive = mats.ricePaperLit.emissiveIntensity;
  const baseLanternEmissive = mats.lanternPaper.emissiveIntensity;

  const update = (elapsed: number) => {
    // Natural, subtle, restrained warm interior light luminance breathing (never jarring!)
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
