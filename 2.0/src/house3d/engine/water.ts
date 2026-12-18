import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import { createPondShapeXY, POND_WATER_Y } from './pondShape';

export interface WaterSystem {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  reflectionTarget: THREE.WebGLRenderTarget;
  updateReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenObjects: THREE.Object3D[],
  ) => void;
  update: (elapsed: number) => void;
}

/**
 * Creates a streamlined 3D koi fish mesh with subtle dorsal, pectoral, and forked tail fins
 * and vertex-shader S-wave swimming undulation.
 */
function createKoiMesh(texture: THREE.Texture, length: number, uTime: { value: number }, phaseOffset: number): THREE.Group {
  const fish = new THREE.Group();

  // Streamlined fish body along -Z (tail) to +Z (head)
  const segs = 16;
  const radial = 10;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 = nose (+Z), 1 = tail tip (-Z)
    const z = (0.5 - t) * length;
    // Realistic koi fuselage taper profile
    const rx = Math.sin(Math.pow(t, 0.58) * Math.PI) * length * 0.145 * (1.0 - 0.35 * t);
    const ry = Math.sin(Math.pow(t, 0.52) * Math.PI) * length * 0.165 * (1.0 - 0.25 * t);

    for (let j = 0; j <= radial; j++) {
      // Shift start angle to -PI/2 (belly) so u = 0.5 sits cleanly along the dorsal back (+Y)!
      const a = -Math.PI * 0.5 + (j / radial) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      positions.push(x, y, z);
      uvs.push(j / radial, t);
    }
  }
  const stride = radial + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const bodyMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.24,
    metalness: 0.04,
    emissiveMap: texture,
    emissive: new THREE.Color('#ffd4b0'),
    emissiveIntensity: 0.36, // Subtle natural visibility beneath dark reflective pond water
  });

  // Gentle organic swimming S-wave in vertex shader
  bodyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uPhase = { value: phaseOffset };
    shader.uniforms.uLen = { value: length };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uPhase;
        uniform float uLen;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tailWeight = clamp((0.45 * uLen - transformed.z) / max(uLen, 0.01), 0.0, 1.2);
        tailWeight = tailWeight * tailWeight;
        transformed.x += sin(uTime * 4.4 + uPhase - transformed.z * 10.5) * 0.055 * tailWeight;`,
      );
  };

  const body = new THREE.Mesh(geo, bodyMat);
  fish.add(body);

  // Translucent graceful tail & pectoral fins
  const finMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f0dec8'),
    transparent: true,
    opacity: 0.68,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  finMat.onBeforeCompile = bodyMat.onBeforeCompile;

  // Organic graceful forked crescent caudal tail fin (no boxy rectangles!)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.02 * length);
  tailShape.quadraticCurveTo(-0.14 * length, 0.09 * length, -0.26 * length, 0.14 * length);
  tailShape.quadraticCurveTo(-0.17 * length, 0.0, -0.26 * length, -0.14 * length);
  tailShape.quadraticCurveTo(-0.14 * length, -0.09 * length, 0, -0.02 * length);
  tailShape.closePath();
  const tailGeo = new THREE.ShapeGeometry(tailShape, 8);
  tailGeo.rotateY(-Math.PI / 2); // align -X tail sweep along -Z behind fish
  const tail = new THREE.Mesh(tailGeo, finMat);
  tail.position.set(0, 0, -length * 0.45);
  fish.add(tail);

  // Delicate swept teardrop pectoral fins
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(0.11 * length, 0.05 * length, 0.18 * length, -0.05 * length);
  pecShape.quadraticCurveTo(0.08 * length, -0.10 * length, 0, -0.04 * length);
  pecShape.closePath();
  const pecGeo = new THREE.ShapeGeometry(pecShape, 8);
  pecGeo.rotateX(Math.PI / 2);
  for (const dir of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, finMat);
    pec.scale.x = dir;
    pec.position.set(dir * length * 0.08, -length * 0.03, length * 0.14);
    pec.rotation.z = -dir * 0.14;
    fish.add(pec);
  }

  return fish;
}

/**
 * Builds the shared real-time Planar Reflection rig, custom GLSL Koi Pond water surface
 * (with expanding concentric raindrop ripples, Fresnel reflection, and translucent depth),
 * and 6 smoothly swimming articulated koi fish.
 */
export function buildPondAndKoi(mats: MaterialLibrary): WaterSystem {
  const group = new THREE.Group();
  group.name = 'KoiPondAndWater';

  // Shared Planar Reflection Render Target (used by BOTH koi pond AND wet bluestone puddles!)
  const reflectionTarget = new THREE.WebGLRenderTarget(640, 640, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
  });
  reflectionTarget.texture.generateMipmaps = false;
  mats.uniforms.uReflectMap.value = reflectionTarget.texture;

  const virtualCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const reflectPlaneY = -0.02;

  // Custom GLSL Koi Pond Water Surface
  const waterGeo = new THREE.ShapeGeometry(createPondShapeXY(1.02, 64));
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: mats.uniforms.uTime,
      uReflectMap: mats.uniforms.uReflectMap,
      uReflectMatrix: mats.uniforms.uReflectMatrix,
      uDeepColor: { value: new THREE.Color('#091318') },
      uShallowColor: { value: new THREE.Color('#132429') },
      uWarmSpecColor: { value: new THREE.Color('#ffbd72') },
      uMoonSpecColor: { value: new THREE.Color('#6f8eb0') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec4 vReflectUv;
      uniform mat4 uReflectMatrix;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vReflectUv = uReflectMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      varying vec4 vReflectUv;
      uniform float uTime;
      uniform sampler2D uReflectMap;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uWarmSpecColor;
      uniform vec3 uMoonSpecColor;

      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      // Expanding multi-layer raindrop ripples on pond water surface
      vec3 computeRippleNormal(vec2 wp, float t) {
        vec2 grad = vec2(0.0);
        // Gentle slow background pond micro-swell
        grad.x += sin(wp.x * 3.4 + t * 0.9) * cos(wp.y * 2.8 - t * 0.7) * 0.014;
        grad.y += cos(wp.x * 2.9 - t * 0.8) * sin(wp.y * 3.7 + t * 1.1) * 0.014;

        // 3 staggered grids of crisp concentric raindrop impact rings
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float cellScale = (i == 0) ? 0.95 : ((i == 1) ? 1.55 : 2.35);
          vec2 p = wp * cellScale + vec2(fi * 5.3, fi * 2.7);
          vec2 id = floor(p);
          vec2 f = fract(p) - 0.5;
          float rnd = hash21(id + fi * 31.7);
          float speed = 0.42 + rnd * 0.24;
          float phase = fract(t * speed + rnd);
          vec2 center = (vec2(hash21(id + 11.3), hash21(id + 23.9)) - 0.5) * 0.56;
          vec2 d = f - center;
          float dist = length(d);
          float radius = phase * 0.46;
          float ring = sin((dist - radius) * 54.0);
          float env = exp(-abs(dist - radius) * 20.0) * (1.0 - phase) * smoothstep(0.0, 0.06, phase);
          if (dist > 0.001) {
            grad += normalize(d) * ring * env * 0.085;
          }
        }
        return normalize(vec3(-grad.x, 1.0, -grad.y));
      }

      void main() {
        vec3 N = computeRippleNormal(vWorldPos.xz, uTime);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Projected planar reflection distorted by ripple normal
        vec2 rUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
        vec2 sampleUv = clamp(rUv + N.xz * 0.065, 0.002, 0.998);
        vec3 reflCol = texture2D(uReflectMap, sampleUv).rgb;

        // Schlick Fresnel: clearer look at koi below at steep view, vivid reflection at grazing angles
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.14 + 0.86 * pow(1.0 - ndotv, 2.8);

        // Soft warm specular glints from the North Main Hall & East Tea Salon across ripples
        vec3 warmDir1 = normalize(vec3(2.2, 2.6, -4.5) - vWorldPos);
        vec3 warmDir2 = normalize(vec3(4.8, 2.2, 1.8) - vWorldPos);
        vec3 moonDir = normalize(vec3(-12.0, 18.0, -10.0));
        float specW1 = pow(max(dot(N, normalize(warmDir1 + V)), 0.0), 42.0) * 0.72;
        float specW2 = pow(max(dot(N, normalize(warmDir2 + V)), 0.0), 38.0) * 0.65;
        float specMoon = pow(max(dot(N, normalize(moonDir + V)), 0.0), 54.0) * 0.35;

        // Ripple crest subtle gleam so concentric rings read clearly even in dim patches
        float rippleEnergy = length(N.xz);
        vec3 specTotal = uWarmSpecColor * (specW1 + specW2 + rippleEnergy * 0.42) + uMoonSpecColor * (specMoon + rippleEnergy * 0.35);

        vec3 waterTint = mix(uDeepColor, uShallowColor, 0.35);
        vec3 col = mix(waterTint, reflCol * 1.18, clamp(fresnel * 1.08, 0.18, 0.92)) + specTotal;

        // Translucent alpha allows swimming koi fish underneath to stay softly visible!
        float alpha = clamp(0.36 + fresnel * 0.50 + rippleEnergy * 0.28, 0.36, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = POND_WATER_Y;
  waterMesh.renderOrder = 2;
  waterMesh.name = 'KoiPondWaterSurface';
  group.add(waterMesh);

  // =========================================================================
  // 6 ARTICULATED SWIMMING KOI FISH (锦鲤) gliding slowly beneath the surface
  // =========================================================================
  interface KoiSwimmer {
    mesh: THREE.Group;
    curve: THREE.CatmullRomCurve3;
    speed: number;
    offset: number;
    depth: number;
  }

  const koiSwimmers: KoiSwimmer[] = [];
  const koiPaths: Array<{ pts: Array<[number, number]>; speed: number; depth: number; len: number; texIdx: number }> = [
    {
      pts: [[-2.6, 0.2], [-1.2, -0.7], [0.6, -0.4], [1.2, 0.9], [0.2, 1.8], [-1.8, 1.6]],
      speed: 0.032,
      depth: -0.22,
      len: 0.66,
      texIdx: 0,
    },
    {
      pts: [[-0.8, 0.0], [1.0, 0.2], [1.3, 1.8], [0.1, 3.1], [-1.6, 2.7], [-2.5, 1.1]],
      speed: 0.026,
      depth: -0.25,
      len: 0.60,
      texIdx: 1,
    },
    {
      pts: [[-2.9, 1.3], [-2.0, 0.1], [-0.4, 0.6], [-0.9, 2.1], [-2.2, 2.4]],
      speed: 0.029,
      depth: -0.23,
      len: 0.56,
      texIdx: 2,
    },
    {
      pts: [[0.2, -0.6], [1.4, 0.4], [1.0, 1.9], [-0.4, 1.4], [-0.6, 0.1]],
      speed: 0.024,
      depth: -0.28,
      len: 0.62,
      texIdx: 0,
    },
    {
      pts: [[-2.1, 2.0], [-0.6, 1.9], [0.8, 2.9], [-0.4, 3.5], [-2.0, 3.1]],
      speed: 0.022,
      depth: -0.24,
      len: 0.54,
      texIdx: 1,
    },
    {
      pts: [[-1.5, -0.8], [0.3, -0.9], [0.9, 0.5], [-0.8, 0.9], [-2.2, 0.4]],
      speed: 0.027,
      depth: -0.30,
      len: 0.58,
      texIdx: 2,
    },
  ];

  koiPaths.forEach((kp, idx) => {
    const curve = new THREE.CatmullRomCurve3(
      kp.pts.map(([x, z]) => new THREE.Vector3(x, kp.depth, z)),
      true,
      'centripetal',
      0.5,
    );
    const tex = mats.koiTextures[kp.texIdx % mats.koiTextures.length];
    const koiMesh = createKoiMesh(tex, kp.len, mats.uniforms.uTime, idx * 1.47);
    group.add(koiMesh);
    koiSwimmers.push({
      mesh: koiMesh,
      curve,
      speed: kp.speed,
      offset: idx * 0.17,
      depth: kp.depth,
    });
  });

  // Reusable reflection update state (avoids GC churn per frame)
  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpAhead = new THREE.Vector3();
  const biasMat = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
  );

  const updateReflection = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenObjects: THREE.Object3D[],
  ) => {
    // Mirror main camera vertically across plane y = reflectPlaneY
    camera.getWorldPosition(tmpPos);
    camera.getWorldDirection(tmpLook);
    tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    virtualCam.fov = camera.fov;
    virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near;
    virtualCam.far = camera.far;
    virtualCam.updateProjectionMatrix();

    virtualCam.position.set(tmpPos.x, 2 * reflectPlaneY - tmpPos.y, tmpPos.z);
    tmpTarget.set(
      tmpPos.x + tmpLook.x * 10,
      2 * reflectPlaneY - (tmpPos.y + tmpLook.y * 10),
      tmpPos.z + tmpLook.z * 10,
    );
    virtualCam.up.set(tmpUp.x, -tmpUp.y, tmpUp.z).normalize();
    virtualCam.lookAt(tmpTarget);
    virtualCam.updateMatrixWorld();

    // Texture projection matrix for fragment shaders
    textureMatrix.copy(biasMat);
    textureMatrix.multiply(virtualCam.projectionMatrix);
    textureMatrix.multiply(virtualCam.matrixWorldInverse);
    mats.uniforms.uReflectMatrix.value.copy(textureMatrix);

    // Hide reflective ground/water surfaces during reflection pass
    const prevVis = hiddenObjects.map((o) => o.visible);
    hiddenObjects.forEach((o) => (o.visible = false));

    const prevTarget = renderer.getRenderTarget();
    // 注意：不要在这里关 renderer.shadowMap.enabled —— 程序缓存键包含 shadowMapEnabled，
    // 关掉会让所有受光材质在反射 pass 里重新编译一套「无阴影」程序（Intel 集显上要卡 2 秒）。
    // 阴影贴图本身由 renderer.shadowMap.autoUpdate=false / needsUpdate 控制，只在需要时渲染一次。
    renderer.setRenderTarget(reflectionTarget);
    renderer.clear();
    renderer.render(scene, virtualCam);
    renderer.setRenderTarget(prevTarget);

    hiddenObjects.forEach((o, i) => (o.visible = prevVis[i]));
  };

  const update = (elapsed: number) => {
    for (let i = 0; i < koiSwimmers.length; i++) {
      const k = koiSwimmers[i];
      // Subtle serene speed modulation (occasional leisurely glide/pause!)
      const glideMod = Math.sin(elapsed * 0.35 + i * 2.1) * 0.008;
      const t = (elapsed * k.speed + k.offset + glideMod) % 1.0;
      const u = t < 0 ? t + 1.0 : t;
      const uNext = (u + 0.015) % 1.0;

      k.curve.getPointAt(u, tmpPos);
      k.curve.getPointAt(uNext, tmpAhead);
      // Slight gentle vertical bobbing
      tmpPos.y = k.depth + Math.sin(elapsed * 0.8 + i * 1.9) * 0.035;
      k.mesh.position.copy(tmpPos);
      k.mesh.lookAt(tmpAhead.x, tmpPos.y, tmpAhead.z);
    }
  };

  return {
    group,
    waterMesh,
    reflectionTarget,
    updateReflection,
    update,
  };
}
