import * as THREE from 'three';
import { textureUrl } from './textures';

export interface SharedShaderUniforms {
  uTime: { value: number };
  uReflectMap: { value: THREE.Texture | null };
  uReflectMatrix: { value: THREE.Matrix4 };
  uReflectStrength: { value: number };
  uWindStrength: { value: number };
}

export interface MaterialLibrary {
  uniforms: SharedShaderUniforms;
  /** Resolves once every inlined texture has been decoded by the browser. */
  ready: Promise<void>;
  // Exterior architectural PBR
  bluestoneWet: THREE.MeshStandardMaterial;
  bluestoneDryRim: THREE.MeshStandardMaterial;
  plinthDarkStone: THREE.MeshStandardMaterial;
  plinthBronzeTrim: THREE.MeshStandardMaterial;
  plasterWall: THREE.MeshStandardMaterial;
  plasterInterior: THREE.MeshStandardMaterial;
  roofTileWet: THREE.MeshStandardMaterial;
  roofRidgeClay: THREE.MeshStandardMaterial;
  brickGrey: THREE.MeshStandardMaterial;
  woodExterior: THREE.MeshStandardMaterial;
  woodVerandaFloor: THREE.MeshStandardMaterial;
  copperAged: THREE.MeshStandardMaterial;
  ironDark: THREE.MeshStandardMaterial;
  // Windows & lighting
  rainWindowGlass: THREE.ShaderMaterial;
  ricePaperLit: THREE.MeshStandardMaterial;
  lanternPaper: THREE.MeshStandardMaterial;
  // Interior PBR
  woodInterior: THREE.MeshStandardMaterial;
  woodDarkFurniture: THREE.MeshStandardMaterial;
  floorInterior: THREE.MeshStandardMaterial;
  brassAged: THREE.MeshStandardMaterial;
  porcelainBlueWhite: THREE.MeshPhysicalMaterial;
  porcelainCeladon: THREE.MeshPhysicalMaterial;
  porcelainWhite: THREE.MeshPhysicalMaterial;
  yixingClay: THREE.MeshStandardMaterial;
  cushionOat: THREE.MeshStandardMaterial;
  cushionIndigo: THREE.MeshStandardMaterial;
  cushionMoss: THREE.MeshStandardMaterial;
  paintingLandscape: THREE.MeshStandardMaterial;
  screenArt: THREE.MeshStandardMaterial;
  modernMatteBlack: THREE.MeshStandardMaterial;
  modernScreenGlow: THREE.MeshStandardMaterial;
  bookIndigo: THREE.MeshStandardMaterial;
  bookCream: THREE.MeshStandardMaterial;
  bookBurgundy: THREE.MeshStandardMaterial;
  // Landscape & organic PBR
  taihuRock: THREE.MeshStandardMaterial;
  mossVelvet: THREE.MeshStandardMaterial;
  pondBedDark: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  bambooCulm: THREE.MeshStandardMaterial;
  bambooLeaf: THREE.MeshStandardMaterial;
  treeLeaf: THREE.MeshStandardMaterial;
  bajiaoLeaf: THREE.MeshStandardMaterial;
  // Koi textures
  koiTextures: THREE.Texture[];
}

function loadTex(
  loader: THREE.TextureLoader,
  url: string,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1,
  wrapV: THREE.Wrapping = THREE.RepeatWrapping,
  onSettled?: () => void,
): THREE.Texture {
  const tex = loader.load(
    url,
    () => onSettled?.(),
    undefined,
    (err) => {
      console.warn('[PaperBloomHouse3D] texture decode failed', err);
      onSettled?.();
    },
  );
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = wrapV;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

export function createMaterialLibrary(
  maxAnisotropy = 8,
  onProgress?: (done: number, total: number) => void,
): MaterialLibrary {
  const loader = new THREE.TextureLoader();
  // Every texture is an inlined WebP data URL (see build-house3d.mjs / virtual:textures),
  // so the 3D scene works offline from file:// with zero network requests.
  const pending: Array<Promise<void>> = [];
  let settled = 0;

  const tex = (file: string, srgb: boolean, rx = 1, ry = 1, wrapV: THREE.Wrapping = THREE.RepeatWrapping) => {
    let resolvePending!: () => void;
    pending.push(new Promise<void>((resolve) => { resolvePending = resolve; }));
    const t = loadTex(loader, textureUrl(file), srgb, rx, ry, wrapV, () => {
      settled++;
      try {
        onProgress?.(settled, pending.length);
      } catch {
        /* ignore */
      }
      resolvePending();
    });
    t.anisotropy = Math.min(maxAnisotropy, 8);
    return t;
  };

  const uniforms: SharedShaderUniforms = {
    uTime: { value: 0 },
    uReflectMap: { value: null },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uReflectStrength: { value: 0.84 },
    uWindStrength: { value: 1.0 },
  };

  // --- Bluestone Courtyard Floor (Real-time planar puddle reflections + raindrop ripple rings!) ---
  const bluestoneAlbedo = tex('bluestone_albedo.png', true, 6.8, 6.8);
  const bluestoneNormal = tex('bluestone_normal.png', false, 6.8, 6.8);
  const bluestoneRough = tex('bluestone_roughness.png', false, 6.8, 6.8);
  const bluestonePuddle = tex('bluestone_puddle.png', false, 3.2, 3.2);

  const bluestoneWet = new THREE.MeshStandardMaterial({
    map: bluestoneAlbedo,
    normalMap: bluestoneNormal,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: bluestoneRough,
    roughness: 0.88,
    metalness: 0.06,
    envMapIntensity: 1.15,
  });

  bluestoneWet.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uReflectMap = uniforms.uReflectMap;
    shader.uniforms.uReflectMatrix = uniforms.uReflectMatrix;
    shader.uniforms.uReflectStrength = uniforms.uReflectStrength;
    shader.uniforms.uPuddleMap = { value: bluestonePuddle };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec4 vReflectUv;
        uniform mat4 uReflectMatrix;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wpBS = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wpBS.xyz;
        vReflectUv = uReflectMatrix * wpBS;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec4 vReflectUv;
        uniform float uTime;
        uniform sampler2D uReflectMap;
        uniform sampler2D uPuddleMap;
        uniform float uReflectStrength;

        float bsHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        // Subtle expanding concentric raindrop ripples in courtyard puddles
        vec2 puddleRipples(vec2 wp, float t) {
          vec2 grad = vec2(0.0);
          for (int i = 0; i < 2; i++) {
            float fi = float(i);
            vec2 scale = (i == 0) ? vec2(1.35) : vec2(2.15);
            vec2 p = wp * scale + vec2(fi * 3.7, fi * 1.9);
            vec2 id = floor(p);
            vec2 f = fract(p) - 0.5;
            float rnd = bsHash(id + fi * 19.3);
            float phase = fract(t * (0.48 + rnd * 0.25) + rnd);
            vec2 center = (vec2(bsHash(id + 7.1), bsHash(id + 13.7)) - 0.5) * 0.55;
            vec2 d = f - center;
            float dist = length(d);
            float ring = sin((dist - phase * 0.48) * 58.0);
            float env = exp(-abs(dist - phase * 0.48) * 26.0) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
            if (dist > 0.001) {
              grad += normalize(d) * ring * env * 0.014;
            }
          }
          return grad;
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        // Sample broad organic puddle mask from world coordinates (spanning multiple stones naturally)
        vec2 puddleUv = vWorldPos.xz * 0.16 + 0.5;
        float puddleMask = smoothstep(0.18, 0.78, texture2D(uPuddleMap, puddleUv).r);
        float wetFilm = clamp(puddleMask * 0.88 + 0.24, 0.0, 1.0);

        // Compute projected planar reflection UV with ripple distortion
        vec2 rUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
        vec2 ripple = puddleRipples(vWorldPos.xz, uTime) * (0.35 + 0.65 * puddleMask);
        vec2 stoneDistort = (normal.xz) * (0.016 * (1.0 - puddleMask * 0.85));
        vec2 sampleUv = clamp(rUv + ripple + stoneDistort, 0.002, 0.998);

        // Soft 5-tap blur on rougher damp stone, crisp mirror inside puddles
        float blurRad = mix(0.0065, 0.0012, puddleMask);
        vec3 reflCol = texture2D(uReflectMap, sampleUv).rgb * 0.44;
        reflCol += texture2D(uReflectMap, clamp(sampleUv + vec2(blurRad, 0.0), 0.002, 0.998)).rgb * 0.14;
        reflCol += texture2D(uReflectMap, clamp(sampleUv - vec2(blurRad, 0.0), 0.002, 0.998)).rgb * 0.14;
        reflCol += texture2D(uReflectMap, clamp(sampleUv + vec2(0.0, blurRad), 0.002, 0.998)).rgb * 0.14;
        reflCol += texture2D(uReflectMap, clamp(sampleUv - vec2(0.0, blurRad), 0.002, 0.998)).rgb * 0.14;

        vec3 viewDirW = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(vec3(0.0, 1.0, 0.0), viewDirW), 0.0, 1.0);
        float fresnel = 0.08 + 0.92 * pow(1.0 - ndotv, 3.2);
        float reflWeight = uReflectStrength * wetFilm * mix(0.32, 0.88, puddleMask) * mix(0.45, 1.0, fresnel);

        // Subtle warm-key boost on reflected indoor/lantern light while staying grounded & natural
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.55 + reflCol * 1.15, reflWeight);`,
      );
  };

  const bluestoneDryRim = new THREE.MeshStandardMaterial({
    map: tex('bluestone_albedo.png', true, 2, 2),
    normalMap: tex('bluestone_normal.png', false, 2, 2),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: tex('bluestone_roughness.png', false, 2, 2),
    roughness: 0.72,
    metalness: 0.05,
    color: new THREE.Color('#c8d0d8'),
    envMapIntensity: 1.1,
  });

  const plinthDarkStone = new THREE.MeshStandardMaterial({
    map: tex('brick_albedo.png', true, 6, 1),
    normalMap: tex('brick_normal.png', false, 6, 1),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: tex('brick_roughness.png', false, 6, 1),
    color: new THREE.Color('#3a4048'),
    roughness: 0.78,
    metalness: 0.06,
  });

  const plinthBronzeTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#221f1c'),
    roughness: 0.36,
    metalness: 0.78,
    envMapIntensity: 1.2,
  });

  // --- Jiangnan Whitewashed Lime Plaster (with rain streaks & damp bottom gradient) ---
  const plasterWall = new THREE.MeshStandardMaterial({
    map: tex('plaster_albedo.png', true, 1.5, 1, THREE.ClampToEdgeWrapping),
    normalMap: tex('plaster_normal.png', false, 1.5, 1, THREE.ClampToEdgeWrapping),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex('plaster_roughness.png', false, 1.5, 1, THREE.ClampToEdgeWrapping),
    roughness: 0.92,
    metalness: 0.0,
    color: new THREE.Color('#dedbd3'),
  });

  const plasterInterior = new THREE.MeshStandardMaterial({
    map: tex('ricepaper_albedo.png', true, 3, 2),
    roughness: 0.88,
    metalness: 0.0,
    color: new THREE.Color('#e8dfd0'),
  });

  // --- Wet Grey Clay Roof Tiles with Flowing Rainwater Rivulets Shader ---
  const roofTileWet = new THREE.MeshStandardMaterial({
    map: tex('rooftile_albedo.png', true, 3.5, 2.5),
    normalMap: tex('rooftile_normal.png', false, 3.5, 2.5),
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: tex('rooftile_roughness.png', false, 3.5, 2.5),
    roughness: 0.85,
    metalness: 0.06,
    envMapIntensity: 1.55,
  });

  roofTileWet.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRoofUv;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvRoofUv = uv;`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vRoofUv;
        uniform float uTime;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Animated rainwater rivulets flowing slowly down concave pan tile channels
        float tileCol = fract(vRoofUv.x * 14.0 * 3.5);
        float inTrough = smoothstep(0.18, 0.36, abs(tileCol - 0.5));
        float flowWave = sin(vRoofUv.y * 42.0 + uTime * 2.4 + sin(vRoofUv.x * 31.0) * 3.0) * 0.5 + 0.5;
        float flowWave2 = sin(vRoofUv.y * 85.0 + uTime * 3.8 + vRoofUv.x * 19.0) * 0.5 + 0.5;
        float rivulet = inTrough * smoothstep(0.35, 0.92, flowWave * 0.65 + flowWave2 * 0.35);
        roughnessFactor = mix(roughnessFactor, 0.09, rivulet * 0.82);`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Slight rain-soaked wet sheen darkening
        diffuseColor.rgb *= 0.92;`,
      );
  };

  const roofRidgeClay = new THREE.MeshStandardMaterial({
    map: tex('brick_albedo.png', true, 2, 1),
    normalMap: tex('brick_normal.png', false, 2, 1),
    roughness: 0.38,
    metalness: 0.06,
    color: new THREE.Color('#474d54'),
    envMapIntensity: 1.2,
  });

  const brickGrey = new THREE.MeshStandardMaterial({
    map: tex('brick_albedo.png', true, 2.5, 2.5),
    normalMap: tex('brick_normal.png', false, 2.5, 2.5),
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: tex('brick_roughness.png', false, 2.5, 2.5),
    roughness: 0.85,
    metalness: 0.04,
    color: new THREE.Color('#8e949c'),
  });

  // --- Exterior Rain-Damp Cedar / Nanmu Timber ---
  const woodExterior = new THREE.MeshStandardMaterial({
    map: tex('wood_ext_albedo.png', true, 1.5, 2.0),
    normalMap: tex('wood_ext_normal.png', false, 1.5, 2.0),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex('wood_ext_roughness.png', false, 1.5, 2.0),
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 1.25,
  });

  const woodVerandaFloor = new THREE.MeshStandardMaterial({
    map: tex('wood_ext_albedo.png', true, 4.0, 2.0),
    normalMap: tex('wood_ext_normal.png', false, 4.0, 2.0),
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex('wood_ext_roughness.png', false, 4.0, 2.0),
    roughness: 0.52,
    metalness: 0.06,
    color: new THREE.Color('#9a7b63'),
    envMapIntensity: 1.45,
  });

  const copperAged = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5c4a38'),
    roughness: 0.36,
    metalness: 0.82,
    envMapIntensity: 1.3,
  });

  const ironDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#25282c'),
    roughness: 0.42,
    metalness: 0.78,
  });

  // --- Raindrop-Sliding Window Glass Custom Shader (雨水沿木窗和玻璃缓慢滑落) ---
  const rainWindowGlass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime,
      uTint: { value: new THREE.Color('#8ea9c4') },
      uWarmGlow: { value: new THREE.Color('#ffbe73') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uWarmGlow;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      // Elongated organic raindrop streaks sliding irregularly downward down glass panes (zero grid look!)
      float rainLayer(vec2 uv, float t, float density) {
        vec2 aspect = vec2(density, density * 0.26);
        vec2 st = uv * aspect;
        float colRand = hash21(vec2(floor(st.x), 3.17));
        st.y += t * (0.14 + colRand * 0.18) + colRand * 7.3;
        vec2 id = floor(st);
        vec2 gv = fract(st) - 0.5;

        float n = hash21(id);
        if (n < 0.42) return 0.0; // Sparse organic spacing so glass stays clean & clear
        float localT = t * (0.45 + n * 0.35) + n * 6.2831;
        float ySlide = -sin(localT + sin(localT) * 0.45) * 0.36;
        float xWiggle = sin(uv.y * 22.0 + n * 19.0) * 0.055;

        vec2 dropPos = vec2(xWiggle + (n - 0.7) * 0.55, ySlide);
        vec2 d = (gv - dropPos) * vec2(1.4, 3.2);
        float drop = smoothstep(0.085, 0.015, length(d));

        // Delicate narrow vertical wet trail behind sliding bead
        float trailX = smoothstep(0.036, 0.006, abs(gv.x - dropPos.x));
        float trailY = smoothstep(dropPos.y, 0.48, gv.y) * smoothstep(0.49, dropPos.y + 0.04, gv.y);
        float trail = trailX * trailY * 0.32;

        return clamp(drop + trail, 0.0, 1.0);
      }

      void main() {
        float drops = rainLayer(vUv, uTime * 0.55, 8.5) + rainLayer(vUv + vec2(0.41, 0.23), uTime * 0.38, 13.5) * 0.55;
        drops = clamp(drops, 0.0, 1.0);

        float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
        float fresnel = pow(1.0 - ndotv, 2.8);

        vec3 baseCol = mix(uTint * 0.45, uWarmGlow * 0.36, 0.45);
        vec3 dropHighlight = mix(vec3(0.72, 0.82, 0.94), uWarmGlow * 1.25, 0.60);
        vec3 col = mix(baseCol, dropHighlight, drops * 0.72);
        float alpha = clamp(0.07 + fresnel * 0.20 + drops * 0.24, 0.0, 0.48);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // --- Glowing Warm Translucent Rice Paper (窗纸 & 灯笼) ---
  const ricePaperTex = tex('ricepaper_albedo.png', true, 2, 2);
  const ricePaperLit = new THREE.MeshStandardMaterial({
    map: ricePaperTex,
    color: new THREE.Color('#ffe2b4'),
    emissive: new THREE.Color('#ffaa4c'),
    emissiveMap: ricePaperTex,
    emissiveIntensity: 1.45,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const lanternPaper = new THREE.MeshStandardMaterial({
    map: ricePaperTex,
    color: new THREE.Color('#ffdfaa'),
    emissive: new THREE.Color('#ff9d3b'),
    emissiveMap: ricePaperTex,
    emissiveIntensity: 2.35,
    roughness: 0.65,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // --- Interior Materials ---
  const woodInterior = new THREE.MeshStandardMaterial({
    map: tex('wood_int_albedo.png', true, 1.5, 1.5),
    normalMap: tex('wood_int_normal.png', false, 1.5, 1.5),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: tex('wood_int_roughness.png', false, 1.5, 1.5),
    roughness: 0.75,
    metalness: 0.02,
  });

  const woodDarkFurniture = new THREE.MeshStandardMaterial({
    map: tex('wood_int_albedo.png', true, 1.2, 1.2),
    normalMap: tex('wood_int_normal.png', false, 1.2, 1.2),
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: tex('wood_int_roughness.png', false, 1.2, 1.2),
    color: new THREE.Color('#6c4b37'),
    roughness: 0.62,
    metalness: 0.04,
  });

  const floorInterior = new THREE.MeshStandardMaterial({
    map: tex('floor_int_albedo.png', true, 4, 3),
    normalMap: tex('floor_int_normal.png', false, 4, 3),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: tex('floor_int_roughness.png', false, 4, 3),
    roughness: 0.68,
    metalness: 0.02,
  });

  const brassAged = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b69254'),
    roughness: 0.34,
    metalness: 0.88,
  });

  const porcelainBlueWhite = new THREE.MeshPhysicalMaterial({
    map: tex('porcelain_bw.png', true, 1, 1),
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const porcelainCeladon = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9db3a3'),
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.09,
  });

  const porcelainWhite = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ebe6dc'),
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const yixingClay = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a3228'),
    roughness: 0.64,
    metalness: 0.04,
  });

  const cushionOat = new THREE.MeshStandardMaterial({
    map: ricePaperTex,
    color: new THREE.Color('#c8baa2'),
    roughness: 0.92,
    metalness: 0.0,
  });

  const cushionIndigo = new THREE.MeshStandardMaterial({
    map: ricePaperTex,
    color: new THREE.Color('#3b4c5e'),
    roughness: 0.9,
    metalness: 0.0,
  });

  const cushionMoss = new THREE.MeshStandardMaterial({
    map: ricePaperTex,
    color: new THREE.Color('#58634d'),
    roughness: 0.92,
    metalness: 0.0,
  });

  const paintingLandscape = new THREE.MeshStandardMaterial({
    map: tex('painting_landscape.png', true, 1, 1, THREE.ClampToEdgeWrapping),
    roughness: 0.86,
    metalness: 0.0,
  });

  const screenArt = new THREE.MeshStandardMaterial({
    map: tex('screen_art.png', true, 1, 1, THREE.ClampToEdgeWrapping),
    roughness: 0.84,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const modernMatteBlack = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#222428'),
    roughness: 0.42,
    metalness: 0.45,
  });

  const modernScreenGlow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8d2c2'),
    emissive: new THREE.Color('#e6c89c'),
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.05,
  });

  const bookIndigo = new THREE.MeshStandardMaterial({ color: '#27384c', roughness: 0.88 });
  const bookCream = new THREE.MeshStandardMaterial({ color: '#cfc4ad', roughness: 0.88 });
  const bookBurgundy = new THREE.MeshStandardMaterial({ color: '#5b302b', roughness: 0.88 });

  // --- Landscape Materials ---
  const taihuRock = new THREE.MeshStandardMaterial({
    map: tex('rock_albedo.png', true, 2, 2),
    normalMap: tex('rock_normal.png', false, 2, 2),
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: tex('rock_roughness.png', false, 2, 2),
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 1.25,
  });

  const mossVelvet = new THREE.MeshStandardMaterial({
    map: tex('rock_albedo.png', true, 3, 3),
    color: new THREE.Color('#3b5632'),
    roughness: 0.92,
    metalness: 0.0,
  });

  const pondBedDark = new THREE.MeshStandardMaterial({
    map: tex('rock_albedo.png', true, 4, 4),
    color: new THREE.Color('#131b1d'),
    roughness: 0.95,
    metalness: 0.0,
  });

  const treeBark = new THREE.MeshStandardMaterial({
    map: tex('bark_albedo.png', true, 2, 4),
    normalMap: tex('bark_normal.png', false, 2, 4),
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.56, // Rain-damp dark bark
    metalness: 0.02,
    envMapIntensity: 1.1,
  });

  // Helper to attach gentle organic breeze sway vertex shader to bamboo & tree foliage
  const applyWindSway = (mat: THREE.MeshStandardMaterial, amplitude: number, speed: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWindStrength = uniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uWindStrength;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wpWind = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wpWind = instanceMatrix * wpWind;
          #endif
          wpWind = modelMatrix * wpWind;
          float hFactor = clamp((wpWind.y - 0.35) / 4.2, 0.0, 1.4);
          hFactor = hFactor * hFactor;
          float phase = wpWind.x * 0.65 + wpWind.z * 0.55;
          float swayX = sin(uTime * ${speed.toFixed(2)} + phase) * 0.65 + sin(uTime * ${(speed * 1.9).toFixed(2)} + phase * 1.7) * 0.35;
          float swayZ = cos(uTime * ${(speed * 0.85).toFixed(2)} + phase * 1.3) * 0.55;
          transformed.x += swayX * ${amplitude.toFixed(4)} * hFactor * uWindStrength;
          transformed.z += swayZ * ${amplitude.toFixed(4)} * hFactor * uWindStrength;`,
        );
    };
  };

  const bambooCulm = new THREE.MeshStandardMaterial({
    map: tex('bamboo_albedo.png', true, 1, 5),
    roughnessMap: tex('bamboo_roughness.png', false, 1, 5),
    color: new THREE.Color('#c8e0bd'),
    roughness: 0.34, // Damp waxy bamboo skin
    metalness: 0.02,
    envMapIntensity: 1.5,
  });
  applyWindSway(bambooCulm, 0.085, 1.15);

  const bambooLeafTex = tex('bamboo_leaf.png', true, 1, 1, THREE.ClampToEdgeWrapping);
  const bambooLeaf = new THREE.MeshStandardMaterial({
    map: bambooLeafTex,
    color: new THREE.Color('#c8e4bc'),
    emissive: new THREE.Color('#132414'),
    emissiveIntensity: 0.38,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.30, // Wet glossy rain-beaded leaf surface
    metalness: 0.02,
    envMapIntensity: 1.55,
  });
  applyWindSway(bambooLeaf, 0.125, 1.45);

  const treeLeafTex = tex('tree_leaf.png', true, 1, 1, THREE.ClampToEdgeWrapping);
  const treeLeaf = new THREE.MeshStandardMaterial({
    map: treeLeafTex,
    color: new THREE.Color('#c4ddb8'),
    emissive: new THREE.Color('#122012'),
    emissiveIntensity: 0.34,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.32,
    metalness: 0.02,
    envMapIntensity: 1.45,
  });
  applyWindSway(treeLeaf, 0.095, 1.25);

  const bajiaoLeaf = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c4b2b'),
    roughness: 0.22, // Very wet broad banana leaf sheen (雨打芭蕉)
    metalness: 0.04,
    side: THREE.DoubleSide,
    envMapIntensity: 1.6,
  });
  applyWindSway(bajiaoLeaf, 0.055, 1.05);

  const koiTextures = [
    tex('koi_kohaku.png', true, 1, 1, THREE.ClampToEdgeWrapping),
    tex('koi_sanke.png', true, 1, 1, THREE.ClampToEdgeWrapping),
    tex('koi_gold.png', true, 1, 1, THREE.ClampToEdgeWrapping),
  ];

  return {
    uniforms,
    ready: Promise.all(pending).then(() => undefined),
    bluestoneWet,
    bluestoneDryRim,
    plinthDarkStone,
    plinthBronzeTrim,
    plasterWall,
    plasterInterior,
    roofTileWet,
    roofRidgeClay,
    brickGrey,
    woodExterior,
    woodVerandaFloor,
    copperAged,
    ironDark,
    rainWindowGlass,
    ricePaperLit,
    lanternPaper,
    woodInterior,
    woodDarkFurniture,
    floorInterior,
    brassAged,
    porcelainBlueWhite,
    porcelainCeladon,
    porcelainWhite,
    yixingClay,
    cushionOat,
    cushionIndigo,
    cushionMoss,
    paintingLandscape,
    screenArt,
    modernMatteBlack,
    modernScreenGlow,
    bookIndigo,
    bookCream,
    bookBurgundy,
    taihuRock,
    mossVelvet,
    pondBedDark,
    treeBark,
    bambooCulm,
    bambooLeaf,
    treeLeaf,
    bajiaoLeaf,
    koiTextures,
  };
}
