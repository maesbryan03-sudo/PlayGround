import * as THREE from 'three';
import { clamp, fbm, lerp, smoothstep, distToSegment } from './utils.js';

// ── World layout ────────────────────────────────────────────────────────────
export const WORLD = 360;
export const WATER_Y = -1.7;
export const VILLAGE = { x: 0, z: 10, h: 2.4, r: 34, falloff: 22, name: 'Aldermere' };
export const CASTLE = { x: -68, z: -64, h: 26, r: 25, falloff: 27, name: 'Ravenspire Castle' };
export const LAKE = { x: 82, z: 44, r: 29, falloff: 15, name: 'Mirrormere' };
export const DOCK = { x: 53.5, z: 25.5, h: 0.35, name: 'Mirrormere Landing' };
export const CAMP = { x: 56, z: -38, r: 14, falloff: 13, name: 'Bandit Camp' };
export const RUINS = { x: 30, z: 92, r: 13, falloff: 15, name: 'The Old Stones' };
export const WINDMILL = { x: -46, z: 36, name: 'Harrow Mill' };

export const PATHS = {
  castle: [[-7, 0], [-10, -6], [-18, -16], [-33, -27], [-50, -35], [-68, -42]],
  bandit: [[8, 3], [18, 2], [26, -4], [34, -11], [45, -22], [53, -32], [56, -37]],
  lake: [[10, 12.5], [15, 19], [24, 20], [32, 17], [42, 19], [48, 22.5], [52.5, 25.5]],
  windmill: [[-8, 12], [-16, 16], [-24, 19], [-29, 22], [-37, 30], [-46, 36]],
  ruins: [[3, 21], [4, 28], [9, 45], [17, 62], [25, 82], [30, 90]],
};
const PATH_LIST = Object.values(PATHS);

function ridgeNoise(x, z, seed) {
  return Math.abs(fbm(x, z, 3, seed));
}

// Rolling vale + hills + mountain rim, before points-of-interest are carved in.
function baseHeight(x, z) {
  const broad = fbm(x * 0.0072 + 11, z * 0.0072 - 4, 4, 101);
  const mid = fbm(x * 0.021 - 7, z * 0.021 + 3, 3, 211);
  const fine = fbm(x * 0.07, z * 0.07, 2, 331);
  let h = 6.5 + broad * 15 + mid * 3.4 + fine * 0.6;
  // gently raise the western highlands
  h += smoothstep(10, -100, x) * 4.5;
  // Mountains that ring the playable vale
  const d = Math.hypot(x, z);
  const rim = smoothstep(112, 176, d);
  const ridge = ridgeNoise(x * 0.014 + 5, z * 0.014 + 9, 401);
  h += rim * (30 + ridge * 52 + fbm(x * 0.045, z * 0.045, 3, 509) * 12);
  return h;
}

function poiWeight(x, z, poi) {
  const d = Math.hypot(x - poi.x, z - poi.z);
  return 1 - smoothstep(poi.r, poi.r + poi.falloff, d);
}

// Approximate heights for small flattened locations derived once from base terrain.
const CAMP_H = 10.2;
const RUINS_H = 9.6;

export const FLATS = [
  { ...VILLAGE, h: VILLAGE.h },
  { ...CASTLE, h: CASTLE.h },
  { ...CAMP, h: CAMP_H },
  { ...RUINS, h: RUINS_H },
  // small flattened mill yard and lake dock
  { x: WINDMILL.x, z: WINDMILL.z, r: 8, falloff: 12, h: 10.8 },
  { ...DOCK, r: 2.8, falloff: 6 },
];

// Lake digs a basin instead of a flat.
const LAKE_BASIN = -4.6;

export function heightAt(x, z) {
  let h = baseHeight(x, z);
  // Lake basin
  const wl = poiWeight(x, z, { ...LAKE, r: LAKE.r, falloff: LAKE.falloff });
  if (wl > 0) h = lerp(h, LAKE_BASIN, wl);
  // Flattened locations
  for (const f of FLATS) {
    const w = poiWeight(x, z, f);
    if (w > 0) h = lerp(h, f.h, w);
  }
  // Slightly sunken roadbeds for readability
  const pd = distanceToPaths(x, z);
  if (pd < 2.2) h -= (1 - smoothstep(0.8, 2.2, pd)) * 0.12;
  return h;
}

export function distanceToPaths(x, z) {
  let best = Infinity;
  for (const path of PATH_LIST) {
    for (let i = 0; i < path.length - 1; i++) {
      const d = distToSegment(x, z, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]).dist;
      if (d < best) best = d;
    }
  }
  return best;
}

export function nearestPathPoint(x, z) {
  let best = { dist: Infinity };
  for (const [key, path] of Object.entries(PATHS)) {
    for (let i = 0; i < path.length - 1; i++) {
      const r = distToSegment(x, z, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
      if (r.dist < best.dist) best = { ...r, key };
    }
  }
  return best;
}

export function groundNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.8;
  const hl = heightAt(x - e, z), hr = heightAt(x + e, z);
  const hd = heightAt(x, z - e), hu = heightAt(x, z + e);
  return out.set(hl - hr, 2 * e, hd - hu).normalize();
}

export function areaAt(x, z) {
  if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 35) return 'Ravenspire Castle';
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 30) return 'Aldermere Village';
  if (Math.hypot(x - CAMP.x, z - CAMP.z) < 22) return 'The Bandit Camp';
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < 42) return 'Mirrormere';
  if (Math.hypot(x - RUINS.x, z - RUINS.z) < 22) return 'The Old Stones';
  if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 18) return 'Harrow Mill';
  if (x > 18 && z > 25) return 'The Hollow Wood';
  if (x < -22 && z < -18) return 'The Broken Foothills';
  return 'The Vale of Aldermere';
}

// ── Terrain colours (vertex-painted, low-poly painterly look) ───────────────
const C = (hex) => new THREE.Color(hex);
const COL = {
  grassA: C('#5c8b45'), grassB: C('#7fa24f'), grassDry: C('#a39d58'),
  sand: C('#cbb787'), mud: C('#8a7a55'), rock: C('#7c7d76'), rockDark: C('#5c605f'),
  snow: C('#eef2f4'), alpine: C('#6b7c61'), forestFloor: C('#4b6c3e'),
};
export function terrainColor(x, z, h, slope, out = new THREE.Color()) {
  const n = fbm(x * 0.055 + 3, z * 0.055 - 8, 2, 700);
  const n2 = fbm(x * 0.18, z * 0.18, 2, 811);
  out.copy(COL.grassA).lerp(COL.grassB, clamp(0.5 + n * 0.75, 0, 1));
  // sunny dry patches on open southern meadows
  out.lerp(COL.grassDry, clamp((n2 * 0.5 + 0.15) * smoothstep(0.1, 0.55, n + 0.3), 0, 0.4));
  // woodland floor tint
  if ((x > 20 && z > 30) || (x > 35 && z < -5 && z > -70)) out.lerp(COL.forestFloor, 0.35);

  // sandy shore and lake bed
  if (h < WATER_Y + 1.6) {
    out.lerp(COL.sand, smoothstep(WATER_Y + 1.6, WATER_Y + 0.5, h));
  }
  if (h < WATER_Y - 0.1) out.lerp(COL.mud, smoothstep(WATER_Y - 0.1, WATER_Y - 2.0, h));

  // rocky slopes
  const rockMix = smoothstep(0.30, 0.62, slope);
  out.lerp(COL.rock, rockMix * 0.9);
  // high altitude
  const alpine = smoothstep(31, 48, h + n * 4);
  out.lerp(COL.alpine, alpine * 0.8);
  out.lerp(COL.rock, smoothstep(42, 58, h + n * 5) * 0.85);
  out.lerp(COL.snow, smoothstep(58, 72, h + n2 * 7));
  // subtle brightness variation
  const shade = 1 + n2 * 0.07;
  out.multiplyScalar(shade);
  return out;
}

export function buildTerrain(detailTexture) {
  const seg = 172;
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const e = 1.1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const hx = heightAt(x + e, z), hz = heightAt(x, z + e);
    const slope = Math.hypot(hx - h, hz - h) / e;
    terrainColor(x, z, h, slope, c);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  if (detailTexture) {
    detailTexture.wrapS = detailTexture.wrapT = THREE.RepeatWrapping;
    detailTexture.repeat.set(72, 72);
  }
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.96, metalness: 0.0,
    map: detailTexture || null,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
