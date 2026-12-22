import * as THREE from 'three';
import { EavesDripLine, LanternHook } from './architecture';
import { MaterialLibrary } from './materials';

export interface AtmosphereSystem {
  group: THREE.Group;
  lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }>;
  update: (elapsed: number, dt: number) => void;
}

/** Overcast rainy-night sky dome (deep moody slate-blue twilight, never pitch black or neon) */
function createSkyDome(uTime: { value: number }): THREE.Mesh {
  const geo = new THREE.SphereGeometry(95, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float h = clamp(vDir.y, -0.35, 1.0);
        // Subtle moody overcast rainy night gradient (deep grounded backdrop below square diorama plinth)
        vec3 abyssCol = vec3(0.015, 0.023, 0.036);
        vec3 horizonCol = vec3(0.048, 0.070, 0.102);
        vec3 zenithCol = vec3(0.024, 0.038, 0.064);

        vec3 col = mix(horizonCol, zenithCol, smoothstep(0.0, 0.72, max(h, 0.0)));
        col = mix(abyssCol, col, smoothstep(-0.32, 0.04, h));

        // Soft drifting overcast cloud veil overhead
        if (h > 0.02) {
          vec2 cloudUv = vDir.xz / (h + 0.35) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
          float cl = fbm(cloudUv);
          float cloudMask = smoothstep(0.38, 0.78, cl) * smoothstep(0.02, 0.25, h);
          col += vec3(0.045, 0.062, 0.088) * cloudMask;
        }

        // Subtle cool misty horizon halo behind the miniature diorama
        float horizonGlow = exp(-abs(h - 0.02) * 8.5);
        col += vec3(0.030, 0.044, 0.064) * horizonGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/** Detailed traditional Jiangnan wood-framed oiled-paper hanging lantern (中式木框纸灯笼) */
function createChineseLantern(scale: number, mats: MaterialLibrary): THREE.Group {
  const pivot = new THREE.Group();

  // Dark iron hanging chain & hook
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24 * scale, 6), mats.ironDark);
  cord.position.y = -0.12 * scale;
  pivot.add(cord);

  const bodyY = -0.44 * scale;
  // Slightly tapered wooden cap & base collar
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.16 * scale, 0.07 * scale, 6), mats.woodExterior);
  cap.position.y = bodyY + 0.22 * scale;
  pivot.add(cap);

  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.09 * scale, 0.06 * scale, 6), mats.woodExterior);
  botCap.position.y = bodyY - 0.21 * scale;
  pivot.add(botCap);

  // Warm glowing oiled rice-paper lantern drum
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135 * scale, 0.125 * scale, 0.36 * scale, 6),
    mats.lanternPaper,
  );
  paper.position.y = bodyY;
  pivot.add(paper);

  // Six slender dark wooden vertical ribs framing the glowing lantern paper
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.015 * scale, 0.39 * scale, 0.015 * scale), mats.woodExterior);
    rib.position.set(Math.cos(a) * 0.138 * scale, bodyY, Math.sin(a) * 0.138 * scale);
    pivot.add(rib);
  }

  // Delicate dark tassel underneath
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * scale, 0.022 * scale, 0.14 * scale, 6), mats.ironDark);
  tassel.position.y = bodyY - 0.30 * scale;
  pivot.add(tassel);

  return pivot;
}

/**
 * GPU-driven gentle continuous drizzle / rain streaks (持续细雨 + 微风漂移).
 * Soft, thin, restrained rain streaks that catch warm glow near the buildings and cool skylight outside.
 */
function createDrizzleSystem(uTime: { value: number }): THREE.Mesh {
  const count = 1250;
  const baseGeo = new THREE.PlaneGeometry(0.012, 0.72);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseGeo.index;
  geo.attributes.position = baseGeo.attributes.position;
  geo.attributes.uv = baseGeo.attributes.uv;

  const offsets = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const scales = new Float32Array(count);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    offsets[i * 3] = (rand() - 0.5) * 23.0;
    offsets[i * 3 + 1] = rand() * 14.5;
    offsets[i * 3 + 2] = (rand() - 0.5) * 23.0;
    speeds[i] = 6.2 + rand() * 3.4;
    scales[i] = 0.68 + rand() * 0.65;
  }

  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime,
    },
    vertexShader: `
      attribute vec3 aOffset;
      attribute float aSpeed;
      attribute float aScale;
      uniform float uTime;
      varying vec2 vUv;
      varying float vWarmth;
      varying float vFade;

      void main() {
        vUv = uv;
        float spanY = 14.5;
        float y = mod(aOffset.y - uTime * aSpeed, spanY);
        // Gentle evening breeze drift along X/Z
        float gust = sin(uTime * 0.45) * 0.35 + 0.55;
        float x = aOffset.x + (spanY - y) * 0.075 * gust;
        float z = aOffset.z + (spanY - y) * 0.03 * gust;

        vec3 center = vec3(x, y, z);

        // Cylindrical Y-axis billboard facing camera while tilting slightly with wind
        vec3 toCam = normalize(cameraPosition - center);
        vec3 upDir = normalize(vec3(-0.075 * gust, 1.0, -0.03 * gust));
        vec3 rightDir = normalize(cross(upDir, toCam));

        vec3 worldPos = center
          + rightDir * position.x * (0.9 + aScale * 0.3)
          + upDir * position.y * aScale;

        // Rain streaks softly catch warm interior & veranda light near the courtyard center/houses!
        float dHouse1 = length(center - vec3(1.5, 2.2, -3.5));
        float dHouse2 = length(center - vec3(4.5, 2.0, 1.8));
        float dMoon = length(center - vec3(-6.8, 2.0, 2.4));
        vWarmth = clamp(
          exp(-dHouse1 * 0.24) + exp(-dHouse2 * 0.24) + exp(-dMoon * 0.32),
          0.0,
          1.0
        );

        // Smooth vertical fade near top spawn and right above ground.
        // Also fade streaks that are very close to the camera, so close-up views
        // (e.g. the "正房" preset) don't get giant white slivers across the screen.
        float camDist = distance(cameraPosition, center);
        vFade = smoothstep(0.0, 0.9, y) * smoothstep(spanY, spanY - 2.0, y)
              * smoothstep(0.9, 2.8, camDist);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vWarmth;
      varying float vFade;

      void main() {
        // Tapered soft streak profile (brightest near lower droplet tip, feathery tail above)
        float horiz = exp(-pow((vUv.x - 0.5) * 4.5, 2.0));
        float vert = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float alpha = horiz * vert * vFade * mix(0.085, 0.185, vWarmth);

        vec3 coolDrop = vec3(0.42, 0.56, 0.72);
        vec3 warmDrop = vec3(0.95, 0.74, 0.48);
        vec3 col = mix(coolDrop, warmDrop, vWarmth * 0.78);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/**
 * Soft drifting volumetric mist layers (庭院水面与竹林间薄雾)
 * Slowly drifts with organic shader turbulence, catching warm light near eaves & cool slate elsewhere.
 */
function createVolumetricMist(uTime: { value: number }): THREE.Group {
  const g = new THREE.Group();
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 c = vUv - 0.5;
        float radial = smoothstep(0.5, 0.06, length(c));
        vec2 flowUv = vUv * 2.8 + vec2(uTime * 0.032, -uTime * 0.018);
        float n = noise(flowUv) * 0.65 + noise(flowUv * 2.1 - uTime * 0.022) * 0.35;
        float density = radial * smoothstep(0.32, 0.85, n);

        // Mist picks up gentle warm amber tint near the glowing house bays
        float warmProx = exp(-length(vWorldPos.xz - vec2(1.5, -1.5)) * 0.18)
                       + exp(-length(vWorldPos.xz - vec2(4.2, 1.8)) * 0.22);
        vec3 col = mix(vec3(0.18, 0.25, 0.34), vec3(0.48, 0.38, 0.26), clamp(warmProx * 0.55, 0.0, 0.65));

        gl_FragColor = vec4(col, density * 0.11);
      }
    `,
  });

  // Layered low-lying horizontal & gently tilted mist veils over pond, bamboo & perimeter
  const mistSpecs: Array<[number, number, number, number, number, number]> = [
    [-0.8, 0.42, 1.4, 8.2, 7.2, 0.0],   // Pond surface mist
    [-7.4, 1.15, 5.4, 6.8, 6.2, 0.2],   // Bamboo grove low mist
    [-6.2, 0.85, -0.5, 5.5, 6.0, -0.15],// West corridor & Moon Gate mist
    [0.5, 0.65, 5.8, 9.5, 5.8, 0.1],    // South courtyard damp mist
    [-2.5, 1.65, -2.5, 8.5, 6.5, 0.05], // Elevated courtyard air vapor
  ];

  for (const [mx, my, mz, mw, md, rot] of mistSpecs) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(mw, md), mistMat);
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = rot;
    plane.position.set(mx, my, mz);
    plane.renderOrder = 4;
    g.add(plane);
  }
  return g;
}

/**
 * Builds the complete Rainy Night Atmosphere:
 * - Overcast night sky dome
 * - Continuous drizzle rain streaks
 * - Roof eaves dripping water droplets + ground splash rings
 * - Gently swaying hanging Chinese courtyard lanterns with synced warm lights
 * - Drifting volumetric courtyard mist
 */
export function buildAtmosphere(
  mats: MaterialLibrary,
  lanternHooks: LanternHook[],
  eavesDripLines: EavesDripLine[],
): AtmosphereSystem {
  const group = new THREE.Group();
  group.name = 'RainyNightAtmosphere';

  // 1. Overcast rainy night sky dome
  group.add(createSkyDome(mats.uniforms.uTime));

  // 2. Continuous gentle drizzle
  group.add(createDrizzleSystem(mats.uniforms.uTime));

  // 3. Volumetric drifting mist
  group.add(createVolumetricMist(mats.uniforms.uTime));

  // 4. Gently swaying hanging Chinese lanterns (灯笼点光源现在由 full lighting rig 统一创建，
  //    这样完整灯光组可以在灯光阶段整体预编译；这里只保留灯笼本体与摆动)
  const lanternPivots: Array<{ pivot: THREE.Group; phase: number; freq: number; amp: number }> = [];
  const lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];

  lanternHooks.forEach((hook, idx) => {
    const pivot = createChineseLantern(hook.scale, mats);
    pivot.position.copy(hook.position);
    group.add(pivot);

    lanternPivots.push({
      pivot,
      phase: idx * 1.37 + 0.5,
      freq: 0.78 + (idx % 3) * 0.14,
      amp: 0.032 + (idx % 2) * 0.014, // ~2 degrees delicate breeze sway!
    });
  });

  // 5. Continuous Eaves Dripping Water Droplets & Ground Impact Splash Rings (屋檐连续滴水)
  interface DripParticle {
    x: number;
    z: number;
    startY: number;
    groundY: number;
    y: number;
    vy: number;
    wait: number;
    splashAge: number;
  }

  const drips: DripParticle[] = [];
  let seed = 31415;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (const line of eavesDripLines) {
    const len = line.start.distanceTo(line.end);
    const count = Math.max(6, Math.round(len * 2.4));
    for (let i = 0; i < count; i++) {
      const t = (i + rand() * 0.7) / count;
      const pos = new THREE.Vector3().lerpVectors(line.start, line.end, Math.min(1, t));
      drips.push({
        x: pos.x,
        z: pos.z,
        startY: pos.y,
        groundY: line.groundY,
        y: pos.y,
        vy: 0,
        wait: rand() * 2.2,
        splashAge: 1.0,
      });
    }
  }

  const dropGeo = new THREE.SphereGeometry(0.017, 6, 6);
  dropGeo.scale(0.65, 2.6, 0.65);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xcfe2f5,
    transparent: true,
    opacity: 0.68,
  });
  const dropInst = new THREE.InstancedMesh(dropGeo, dropMat, drips.length);
  group.add(dropInst);

  const splashGeo = new THREE.RingGeometry(0.03, 0.055, 16);
  splashGeo.rotateX(-Math.PI / 2);
  const splashMat = new THREE.MeshBasicMaterial({
    color: 0xcadbf0,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, drips.length);
  group.add(splashInst);

  const dummy = new THREE.Object3D();

  const update = (elapsed: number, dt: number) => {
    const clampedDt = Math.min(dt, 0.05);

    // Subtle pendulum micro-sway of courtyard lanterns
    for (const lp of lanternPivots) {
      const breeze = Math.sin(elapsed * lp.freq + lp.phase) * 0.7 + Math.sin(elapsed * lp.freq * 2.1 + lp.phase * 1.4) * 0.3;
      lp.pivot.rotation.z = breeze * lp.amp;
      lp.pivot.rotation.x = Math.cos(elapsed * lp.freq * 0.85 + lp.phase) * lp.amp * 0.55;
    }

    // Continuous eaves dripping physics + landing ripple splashes
    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      if (d.wait > 0) {
        d.wait -= clampedDt;
        // Bead swelling quietly at eave lip right before detaching
        const swell = Math.max(0.001, 1.0 - Math.min(1.0, d.wait * 1.8));
        dummy.position.set(d.x, d.startY - 0.02, d.z);
        dummy.scale.set(swell * 0.8, swell * 0.55, swell * 0.8);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dropInst.setMatrixAt(i, dummy.matrix);
      } else {
        d.vy += 8.6 * clampedDt;
        d.y -= d.vy * clampedDt;
        if (d.y <= d.groundY) {
          d.y = d.startY;
          d.vy = 0;
          d.wait = 0.55 + ((Math.sin(elapsed * 13.7 + i * 7.3) * 0.5 + 0.5) * 1.65);
          d.splashAge = 0.0;
        }
        dummy.position.set(d.x, d.y, d.z);
        const stretch = 1.0 + Math.min(1.8, d.vy * 0.25);
        dummy.scale.set(0.85, stretch, 0.85);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dropInst.setMatrixAt(i, dummy.matrix);
      }

      // Expanding splash ring on ground/pond where droplet just hit
      if (d.splashAge < 0.65) {
        d.splashAge += clampedDt;
        const p = d.splashAge / 0.65;
        const sc = 0.4 + p * 3.8;
        dummy.position.set(d.x, d.groundY + 0.015, d.z);
        dummy.scale.set(sc, 1, sc);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        splashInst.setMatrixAt(i, dummy.matrix);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        splashInst.setMatrixAt(i, dummy.matrix);
      }
    }
    dropInst.instanceMatrix.needsUpdate = true;
    splashInst.instanceMatrix.needsUpdate = true;
  };

  return { group, lanternLights, update };
}
