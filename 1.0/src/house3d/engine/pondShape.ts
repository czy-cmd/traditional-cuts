import * as THREE from 'three';

/**
 * Shared organic Jiangnan koi pond footprint (in XZ world coordinates).
 * Centered in the courtyard in front of both the North Main Hall and East Tea Salon
 * so warm interior lights reflect naturally across the water surface.
 */
export const POND_WATER_Y = -0.09;
export const POND_BED_Y = -0.78;

const POND_CONTROL_POINTS: Array<[number, number]> = [
  [-4.05, 0.25],
  [-3.45, -1.15],
  [-1.65, -1.75],
  [0.55, -1.45],
  [1.95, -0.35],
  [2.35, 1.45],
  [1.75, 3.25],
  [0.15, 4.15],
  [-1.85, 4.05],
  [-3.35, 3.05],
  [-4.25, 1.75],
];

let cachedCurve: THREE.CatmullRomCurve3 | null = null;
let cachedPolygon2D: THREE.Vector2[] | null = null;

export function getPondCurve(): THREE.CatmullRomCurve3 {
  if (!cachedCurve) {
    cachedCurve = new THREE.CatmullRomCurve3(
      POND_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal',
      0.5,
    );
  }
  return cachedCurve;
}

export function getPondPolygon2D(segments = 64): THREE.Vector2[] {
  if (!cachedPolygon2D || cachedPolygon2D.length !== segments) {
    const pts = getPondCurve().getPoints(segments);
    pts.pop(); // remove duplicate end point
    cachedPolygon2D = pts.map((p) => new THREE.Vector2(p.x, p.z));
  }
  return cachedPolygon2D;
}

/**
 * Creates a THREE.Shape in XY plane where shape X = world X and shape Y = -world Z
 * (matching rotation.x = -Math.PI / 2 placement in Three.js).
 */
export function createPondShapeXY(scale = 1.0, segments = 64): THREE.Shape {
  const poly = getPondPolygon2D(segments);
  const cx = -0.85;
  const cz = 1.35;
  const shape = new THREE.Shape();
  poly.forEach((pt, idx) => {
    const sx = cx + (pt.x - cx) * scale;
    const sz = cz + (pt.y - cz) * scale;
    // When rotated by rotation.x = -PI/2: local (x, y, 0) -> world (x, 0, -y)
    const sy = -sz;
    if (idx === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();
  return shape;
}

export function createPondHolePathXY(scale = 1.0, segments = 64): THREE.Path {
  const poly = getPondPolygon2D(segments);
  const cx = -0.85;
  const cz = 1.35;
  const path = new THREE.Path();
  // Reverse winding for hole
  for (let i = poly.length - 1; i >= 0; i--) {
    const pt = poly[i];
    const sx = cx + (pt.x - cx) * scale;
    const sz = cz + (pt.y - cz) * scale;
    const sy = -sz;
    if (i === poly.length - 1) path.moveTo(sx, sy);
    else path.lineTo(sx, sy);
  }
  path.closePath();
  return path;
}
