import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  heightAt, groundNormal, buildTerrain, PATHS, VILLAGE, CASTLE, LAKE, CAMP, RUINS, WINDMILL, DOCK, WATER_Y, distanceToPaths,
} from './terrain.js';
import {
  noiseTexture, cobbleTexture, stoneTexture, woodTexture, roofTexture, thatchTexture, barkTexture, glowTexture, bannerTexture,
} from './textures.js';
import { makeRng, clamp, lerp, smoothstep, TAU } from './utils.js';

// ── Collision helpers ───────────────────────────────────────────────────────
export function addBoxCollider(list, x, z, hx, hz, rot = 0) {
  const c = { type: 'box', x, z, hx, hz, rot, enabled: true };
  list.push(c); return c;
}
export function addCircleCollider(list, x, z, r) {
  const c = { type: 'circle', x, z, r, enabled: true };
  list.push(c); return c;
}

// ── Geometry helpers ────────────────────────────────────────────────────────
function tiledBoxGeo(w, h, d, tile = 4) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv, nrm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    let su, sv;
    if (nx > 0.5) { su = d / tile; sv = h / tile; }
    else if (ny > 0.5) { su = w / tile; sv = d / tile; }
    else { su = w / tile; sv = h / tile; }
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  return geo;
}
function tbox(parent, w, h, d, mat, x = 0, y = 0, z = 0, o = {}) {
  const geo = o.tile ? tiledBoxGeo(w, h, d, o.tile) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  parent.add(m); return m;
}
function cyl(parent, rt, rb, h, seg, mat, x = 0, y = 0, z = 0, o = {}) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  parent.add(m); return m;
}
function cone(parent, r, h, seg, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  parent.add(m); return m;
}
function sphere(parent, r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, o = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, o.ws || 12, o.hs || 8), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  parent.add(m); return m;
}
function cloneTex(tex, rx, ry, ox = 0, oy = 0) {
  const t = tex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.offset.set(ox, oy); t.needsUpdate = true; return t;
}
function faceRot(fromX, fromZ, toX, toZ) { return Math.atan2(toX - fromX, toZ - fromZ); }

function makeMaterials() {
  const T = {
    stone: stoneTexture('#9a968b'), stoneDark: stoneTexture('#73757a'), cobble: cobbleTexture('#8d8779'),
    wood: woodTexture('#7b5636'), woodDark: woodTexture('#52351f'), woodPale: woodTexture('#a27a4f'),
    roofRed: roofTexture('#9d4d36'), roofSlate: roofTexture('#4a5266'), roofBrown: roofTexture('#7a5336'),
    thatch: thatchTexture('#b89c5f'), bark: barkTexture('#5b4130'),
  };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    T,
    stone: std({ map: T.stone, roughness: 0.95 }),
    stoneDark: std({ map: T.stoneDark, roughness: 0.92 }),
    plaster: std({ color: 0xe9ddc4, roughness: 0.98 }),
    plasterWarm: std({ color: 0xdcc4a0, roughness: 0.98 }),
    plasterCool: std({ color: 0xcfd0c2, roughness: 0.98 }),
    wood: std({ map: T.wood, roughness: 0.9 }),
    woodDark: std({ map: T.woodDark, roughness: 0.9 }),
    woodPale: std({ map: T.woodPale, roughness: 0.9 }),
    roofRed: std({ map: T.roofRed, roughness: 0.9 }),
    roofSlate: std({ map: T.roofSlate, roughness: 0.82 }),
    roofBrown: std({ map: T.roofBrown, roughness: 0.9 }),
    thatch: std({ map: T.thatch, roughness: 1 }),
    gold: std({ color: 0xdcb257, roughness: 0.32, metalness: 0.85 }),
    iron: std({ color: 0x3a3e45, roughness: 0.52, metalness: 0.7 }),
    steel: std({ color: 0xa9b4c2, roughness: 0.36, metalness: 0.85 }),
    darkStone: std({ color: 0x3b3e45, roughness: 0.95 }),
    window: std({ color: 0xffd489, emissive: 0xffa63c, emissiveIntensity: 0.15, roughness: 0.4 }),
    bannerRed: std({ map: bannerTexture('crown', '#7d1f24', '#e0b65a'), roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.4 }),
    bannerBlue: std({ map: bannerTexture('sword', '#1f3a63', '#e0b65a'), roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.4 }),
    bannerDark: std({ map: bannerTexture('tower', '#18181f', '#b5342f'), roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.4 }),
    hay: std({ color: 0xc9ad63, roughness: 1 }),
    clothRed: std({ color: 0x9c3b32, roughness: 0.95, side: THREE.DoubleSide }),
    clothCream: std({ color: 0xe3d5b8, roughness: 0.95, side: THREE.DoubleSide }),
    clothGreen: std({ color: 0x3f6144, roughness: 0.95, side: THREE.DoubleSide }),
    clothBrown: std({ color: 0x6b4b33, roughness: 0.95, side: THREE.DoubleSide }),
    bread: std({ color: 0xc58f4a, roughness: 0.9 }),
    apple: std({ color: 0xb3322b, roughness: 0.7 }),
    pot: std({ color: 0x8c5c3e, roughness: 0.85 }),
    moss: std({ color: 0x60744b, roughness: 1 }),
    rune: std({ color: 0x8fe0ff, emissive: 0x4db8ff, emissiveIntensity: 1.8, roughness: 0.3 }),
    waterTrough: std({ color: 0x355e73, roughness: 0.25, metalness: 0.2 }),
  };
}

// ── Roads ───────────────────────────────────────────────────────────────────
function buildRoads(scene) {
  const rng = makeRng(991);
  const positions = [], colors = [], indices = [];
  let vi = 0;
  for (const path of Object.values(PATHS)) {
    const pts = [];
    for (let s = 0; s < path.length - 1; s++) {
      const [ax, az] = path[s], [bx, bz] = path[s + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(len / 1.8));
      for (let i = 0; i < n; i++) pts.push([lerp(ax, bx, i / n), lerp(az, bz, i / n)]);
    }
    pts.push(path[path.length - 1]);
    let prev = null;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const [px, pz] = pts[Math.max(0, i - 1)], [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
      let tx = nx - px, tz = nz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nxv = -tz, nzv = tx;
      const w = 1.35 + Math.sin(i * 1.7) * 0.14 + (rng() - 0.5) * 0.25;
      const row = [];
      for (const k of [-1, 0, 1]) {
        const off = k * w;
        const wx = x + nxv * off, wz = z + nzv * off;
        const y = heightAt(wx, wz) + 0.085 + (k === 0 ? 0.015 : 0);
        positions.push(wx, y, wz);
        const sh = k === 0 ? 0.78 : 0.6;
        colors.push(0.68 * sh, 0.6 * sh, 0.47 * sh);
        row.push(vi++);
      }
      if (prev) {
        indices.push(prev[0], prev[1], row[0], prev[1], row[1], row[0]);
        indices.push(prev[1], prev[2], row[1], prev[2], row[2], row[1]);
      }
      prev = row;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  mesh.receiveShadow = true;
  mesh.name = 'roads';
  scene.add(mesh);
}

function signTexture(text, sub = '', bg = '#6b4729') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 160);
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + (i % 3) * 0.02})`; g.fillRect(0, i * 12, 512, 2); }
  g.strokeStyle = '#d7b46a'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 140);
  g.fillStyle = '#f4e3bd'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${sub ? 52 : 62}px Georgia, serif`;
  g.fillText(text, 256, sub ? 62 : 82);
  if (sub) { g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#d9bd86'; g.fillText(sub, 256, 116); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildWorld(scene) {
  const M = makeMaterials();
  const rng = makeRng(20260214);
  const ctx = {
    scene, M, rng, colliders: [], root: new THREE.Group(),
    flames: [], lanterns: [], herbSpots: [], chests: [], dock: null,
  };
  scene.add(ctx.root);
  const glowTex = glowTexture();

  // ── Terrain & roads ───────────────────────────────────────────────────────
  const terrain = buildTerrain(noiseTexture());
  scene.add(terrain);
  buildRoads(scene);

  // ── Small prop builders ───────────────────────────────────────────────────
  function makeBarrel(parent, x, y, z, s = 1) {
    cyl(parent, 0.42 * s, 0.46 * s, 1.05 * s, 12, M.wood, x, y + 0.525 * s, z);
    for (const yy of [0.22, 0.82]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.455 * s, 0.035 * s, 5, 14), M.iron);
      ring.rotation.x = Math.PI / 2; ring.position.set(x, y + yy * s, z); ring.castShadow = true; parent.add(ring);
    }
  }
  function makeCrate(parent, x, y, z, s = 1, ry = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
    tbox(g, 0.95 * s, 0.95 * s, 0.95 * s, M.wood, 0, 0.475 * s, 0, { tile: 1.1 });
    tbox(g, 1.02 * s, 0.1 * s, 1.02 * s, M.woodDark, 0, 0.93 * s, 0);
    tbox(g, 0.1 * s, 0.97 * s, 1.0 * s, M.woodDark, 0.45 * s, 0.48 * s, 0);
    tbox(g, 0.1 * s, 0.97 * s, 1.0 * s, M.woodDark, -0.45 * s, 0.48 * s, 0);
    return g;
  }
  function makeHayBale(parent, x, y, z, ry = 0, s = 1) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
    cyl(g, 0.62 * s, 0.62 * s, 1.15 * s, 12, M.hay, 0, 0.62 * s, 0, { rz: Math.PI / 2 });
    for (const dx of [-0.32, 0.32]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.63 * s, 0.035, 4, 12), M.woodDark);
      ring.rotation.y = Math.PI / 2; ring.position.set(dx * s, 0.62 * s, 0); g.add(ring);
    }
    return g;
  }

  function addGlowSprite(parent, x, y, z, color, scale, o = {}) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: o.opacity ?? 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.setScalar(scale); parent.add(sp); return sp;
  }

  function addFire(parent, x, y, z, scale = 1, intensity = 46, dist = 22) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const flameMatA = new THREE.MeshBasicMaterial({ color: 0xff7a1f, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameMatB = new THREE.MeshBasicMaterial({ color: 0xffd15a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const outer = cone(g, 0.42 * scale, 1.35 * scale, 6, flameMatA, 0, 0.67 * scale, 0, { cast: false, receive: false });
    const inner = cone(g, 0.25 * scale, 0.9 * scale, 5, flameMatB, 0.04, 0.5 * scale, 0.03, { cast: false, receive: false });
    const side = cone(g, 0.26 * scale, 0.75 * scale, 5, flameMatA, -0.28 * scale, 0.4 * scale, 0.1, { cast: false, receive: false });
    const glow = addGlowSprite(g, 0, 0.7 * scale, 0, 0xff8e3a, 3.4 * scale, { opacity: 0.65 });
    const light = new THREE.PointLight(0xff9a4a, intensity, dist, 2);
    light.position.set(0, 1.4 * scale, 0); g.add(light);
    ctx.flames.push({ group: g, outer, inner, side, glow, light, base: scale, intensity, phase: rng() * 10 });
    return g;
  }

  function makeLanternPost(x, z, ry = 0, withLight = true) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; ctx.root.add(g);
    tbox(g, 0.26, 0.32, 0.26, M.stoneDark, 0, 0.16, 0, { tile: 1 });
    cyl(g, 0.085, 0.11, 3.35, 7, M.woodDark, 0, 1.67, 0);
    tbox(g, 0.1, 0.1, 0.95, M.woodDark, 0, 3.25, 0.4);
    tbox(g, 0.06, 0.28, 0.06, M.iron, 0, 3.1, 0.78);
    // lantern housing
    tbox(g, 0.36, 0.44, 0.36, M.window, 0, 2.72, 0.78);
    tbox(g, 0.44, 0.07, 0.44, M.iron, 0, 2.97, 0.78);
    tbox(g, 0.44, 0.07, 0.44, M.iron, 0, 2.47, 0.78);
    for (const dx of [-0.19, 0.19]) for (const dz of [-0.19, 0.19]) tbox(g, 0.055, 0.5, 0.055, M.iron, dx, 2.72, 0.78 + dz);
    cone(g, 0.32, 0.26, 4, M.iron, 0, 3.12, 0.78, { ry: Math.PI / 4 });
    let light = null;
    if (withLight) {
      light = new THREE.PointLight(0xffb055, 0, 19, 2); light.position.set(0, 2.7, 0.78); g.add(light);
    }
    const sp = addGlowSprite(g, 0, 2.72, 0.78, 0xffb45a, 2.1, { opacity: 0.0 });
    ctx.lanterns.push({ light, sprite: sp, x, z });
    addCircleCollider(ctx.colliders, x, z, 0.3);
    return g;
  }

  // ── Houses ────────────────────────────────────────────────────────────────
  const gableMats = {};
  function gableMat(style) {
    if (!gableMats[style]) {
      const color = style === 'warm' ? 0xdcc4a0 : style === 'cool' ? 0xcfd0c2 : 0xe9ddc4;
      gableMats[style] = new THREE.MeshStandardMaterial({ color, roughness: 0.98, side: THREE.DoubleSide });
    }
    return gableMats[style];
  }
  function addWindowFront(g, x, y, z, w = 0.95, h = 1.0) {
    tbox(g, w, h, 0.1, M.window, x, y, z + 0.02, { cast: false });
    tbox(g, w + 0.24, 0.12, 0.16, M.woodDark, x, y + h / 2 + 0.05, z + 0.05);
    tbox(g, w + 0.24, 0.12, 0.16, M.woodDark, x, y - h / 2 - 0.05, z + 0.05);
    tbox(g, 0.12, h + 0.1, 0.16, M.woodDark, x - w / 2 - 0.06, y, z + 0.05);
    tbox(g, 0.12, h + 0.1, 0.16, M.woodDark, x + w / 2 + 0.06, y, z + 0.05);
    tbox(g, 0.06, h, 0.14, M.woodDark, x, y, z + 0.06);
    tbox(g, w, 0.06, 0.14, M.woodDark, x, y, z + 0.06);
  }
  function addWindowSide(g, side, x, y, z, w = 0.9, h = 1.0) {
    const sx = side * 0.02, fx = side * 0.05;
    tbox(g, 0.1, h, w, M.window, x + sx, y, z, { cast: false });
    tbox(g, 0.16, 0.12, w + 0.24, M.woodDark, x + fx, y + h / 2 + 0.05, z);
    tbox(g, 0.16, 0.12, w + 0.24, M.woodDark, x + fx, y - h / 2 - 0.05, z);
    tbox(g, 0.16, h + 0.1, 0.12, M.woodDark, x + fx, y, z - w / 2 - 0.06);
    tbox(g, 0.16, h + 0.1, 0.12, M.woodDark, x + fx, y, z + w / 2 + 0.06);
    tbox(g, 0.14, h, 0.06, M.woodDark, x + fx, y, z);
    tbox(g, 0.14, 0.06, w, M.woodDark, x + fx, y, z);
  }
  function makeHouse(cfg) {
    const { x, z, rot, w, d, wallH = 3.3, roofH = 2.5, roof = 'red', wall = 'plaster', doorX = 0, twoStory = false, flowers = true, name = 'house' } = cfg;
    const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = rot; g.name = name; ctx.root.add(g);
    const baseH = 0.7, wallTop = baseH + wallH;
    tbox(g, w + 0.36, baseH, d + 0.36, M.stone, 0, baseH / 2, 0, { tile: 2.2 });
    const wallMat = wall === 'warm' ? M.plasterWarm : wall === 'cool' ? M.plasterCool : M.plaster;
    tbox(g, w, wallH, d, wallMat, 0, baseH + wallH / 2, 0);

    // Gable ends (ridge runs along local X)
    const gPos = [], gIdx = [];
    for (const s of [-1, 1]) {
      const xx = s * (w / 2 + 0.005), base = gPos.length / 3;
      gPos.push(xx, wallTop, -d / 2, xx, wallTop, d / 2, xx, wallTop + roofH, 0);
      gIdx.push(base, base + 1, base + 2);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3)); gg.setIndex(gIdx); gg.computeVertexNormals();
    const gm = new THREE.Mesh(gg, gableMat(wall)); gm.castShadow = true; g.add(gm);

    // Timber framing
    const beam = 0.17, depth = 0.11;
    for (const s of [-1, 1]) {
      const zz = s * (d / 2 + 0.035);
      tbox(g, w + 0.12, beam, depth, M.woodDark, 0, wallTop - 0.1, zz);
      tbox(g, w + 0.12, beam, depth, M.woodDark, 0, baseH + 0.1, zz);
      if (twoStory) tbox(g, w + 0.1, beam, depth, M.woodDark, 0, baseH + wallH * 0.5, zz);
      for (const sx of [-1, 1]) tbox(g, beam, wallH, depth, M.woodDark, sx * (w / 2 - 0.02), baseH + wallH / 2, zz);
      for (const sx of [-1, 1]) {
        if (twoStory) {
          const bl = Math.hypot(w * 0.22, wallH * 0.34);
          tbox(g, bl, 0.14, 0.1, M.woodDark, sx * w * 0.24, baseH + wallH * 0.73, zz, { rz: s * sx * 0.72 });
        }
      }
    }
    for (const s of [-1, 1]) {
      const xx = s * (w / 2 + 0.035);
      tbox(g, depth, beam, d + 0.1, M.woodDark, xx, wallTop - 0.1, 0);
      tbox(g, depth, beam, d + 0.1, M.woodDark, xx, baseH + 0.1, 0);
      for (const sz of [-1, 1]) tbox(g, depth, wallH, beam, M.woodDark, xx, baseH + wallH / 2, sz * (d / 2 - 0.02));
      tbox(g, depth, wallH, beam, M.woodDark, xx, baseH + wallH / 2, 0);
      for (const sz of [-1, 1]) {
        const bl = Math.hypot(d * 0.26, wallH * 0.38);
        tbox(g, 0.1, bl, 0.14, M.woodDark, xx, baseH + wallH * 0.55, sz * d * 0.24, { rx: -s * sz * 0.62 });
      }
    }

    // Roof
    const roofMat = roof === 'slate' ? M.roofSlate : roof === 'brown' ? M.roofBrown : roof === 'thatch' ? M.thatch : M.roofRed;
    const ov = 0.55, ang = Math.atan2(roofH, d / 2), L = (d / 2 + ov) / Math.cos(ang);
    const cz = (d / 2 + ov) / 2, cy = wallTop + roofH - Math.sin(ang) * L / 2;
    tbox(g, w + 1.05, 0.24, L, roofMat, 0, cy, cz, { tile: 2.4, rx: ang });
    tbox(g, w + 1.05, 0.24, L, roofMat, 0, cy, -cz, { tile: 2.4, rx: -ang });
    tbox(g, w + 1.15, 0.22, 0.32, M.woodDark, 0, wallTop + roofH + 0.11, 0);
    // chimney
    const chBase = wallTop + 0.5, chTop = wallTop + roofH + 1.15;
    tbox(g, 0.88, chTop - chBase, 0.88, M.stone, w * 0.25, (chBase + chTop) / 2, -d * 0.2, { tile: 1.5 });
    tbox(g, 1.06, 0.17, 1.06, M.stoneDark, w * 0.25, chTop + 0.06, -d * 0.2);

    // Door and step
    const fz = d / 2 + 0.075;
    tbox(g, 1.28, 2.12, 0.16, M.woodDark, doorX, baseH + 1.06, fz);
    tbox(g, 0.86, 1.6, 0.06, M.woodPale, doorX, baseH + 1.0, fz + 0.1, { tile: 1.2 });
    tbox(g, 0.15, 2.3, 0.24, M.woodDark, doorX - 0.72, baseH + 1.15, fz);
    tbox(g, 0.15, 2.3, 0.24, M.woodDark, doorX + 0.72, baseH + 1.15, fz);
    tbox(g, 1.72, 0.2, 0.28, M.woodDark, doorX, baseH + 2.28, fz);
    sphere(g, 0.07, M.gold, doorX + 0.32, baseH + 1.02, fz + 0.16, 1, 1, 1, { ws: 8, hs: 6 });
    tbox(g, 2.0, 0.42, 1.0, M.stone, doorX, 0.21, d / 2 + 0.58, { tile: 2 });

    // Windows
    const wf = d / 2 + 0.045, wy = baseH + wallH * (twoStory ? 0.28 : 0.57);
    if (twoStory) {
      addWindowFront(g, -w * 0.29, wy, wf); addWindowFront(g, w * 0.29, wy, wf);
      addWindowFront(g, -w * 0.29, baseH + wallH * 0.745, wf); addWindowFront(g, 0, baseH + wallH * 0.745, wf); addWindowFront(g, w * 0.29, baseH + wallH * 0.745, wf);
    } else {
      addWindowFront(g, -w * 0.3, wy, wf); addWindowFront(g, w * 0.3, wy, wf);
    }
    for (const side of [-1, 1]) {
      addWindowSide(g, side, side * (w / 2 + 0.045), baseH + wallH * 0.58, 0);
      if (twoStory) addWindowSide(g, side, side * (w / 2 + 0.045), baseH + wallH * 0.8, 0, 0.8, 0.85);
    }
    if (flowers) {
      for (const sx of [-w * 0.3, w * 0.3]) {
        tbox(g, 1.05, 0.2, 0.28, M.woodDark, sx, wy - 0.72, d / 2 + 0.2);
        for (let i = 0; i < 3; i++) sphere(g, 0.12, i === 1 ? M.apple : M.hay, sx - 0.3 + i * 0.3, wy - 0.56, d / 2 + 0.24, 1.1, 0.8, 1, { ws: 7, hs: 5 });
      }
    }
    // Rustic signboard for shops
    if (cfg.signText) {
      const sx = doorX + 1.35, sy = baseH + 2.65;
      tbox(g, 0.08, 0.08, 1.05, M.woodDark, sx, sy, fz + 0.5);
      tbox(g, 0.05, 0.36, 0.36, M.iron, sx, sy - 0.14, fz + 0.6);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.55), new THREE.MeshStandardMaterial({ map: signTexture(cfg.signText, '', '#5d3d24'), side: THREE.DoubleSide, roughness: 0.9 }));
      board.position.set(sx, sy - 0.5, fz + 0.86); board.rotation.y = Math.PI / 2; board.castShadow = true; g.add(board);
    }
    addBoxCollider(ctx.colliders, x, z, w / 2 + 0.3, d / 2 + 0.3, rot);
    return g;
  }

  function makeWell(x, z) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); ctx.root.add(g);
    // stone ring
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.65, 1.05, 18, 1, true), M.stone);
    ring.position.y = 0.52; ring.castShadow = true; ring.receiveShadow = true; g.add(ring);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.0, 18, 1, true), M.stoneDark);
    inner.material = M.stoneDark.clone(); inner.material.side = THREE.BackSide; inner.position.y = 0.54; g.add(inner);
    cyl(g, 1.56, 1.56, 0.16, 18, M.stoneDark, 0, 1.08, 0, { open: true });
    const capRing = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.17, 6, 20), M.stone); capRing.rotation.x = Math.PI / 2; capRing.position.y = 1.1; capRing.castShadow = true; g.add(capRing);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.3, 22), M.waterTrough); water.rotation.x = -Math.PI / 2; water.position.y = 0.55; g.add(water);
    for (const s of [-1, 1]) tbox(g, 0.22, 3.1, 0.22, M.woodDark, s * 1.45, 1.55, 0);
    tbox(g, 3.5, 0.2, 0.2, M.woodDark, 0, 3.0, 0);
    cyl(g, 0.13, 0.13, 2.9, 10, M.wood, 0, 2.5, 0, { rz: Math.PI / 2 });
    for (const s of [-1, 1]) {
      cyl(g, 0.035, 0.035, 1.4, 5, M.wood, s * 0.55, 2.0, 0);
      tbox(g, 0.3, 0.28, 0.3, M.woodPale, s * 0.55, 1.28, 0);
    }
    // little shingle roof
    const a = 0.62, L = 1.4;
    tbox(g, 4.0, 0.16, L, M.roofRed, 0, 3.65, Math.cos(a) * L * 0.42, { rx: a, tile: 2 });
    tbox(g, 4.0, 0.16, L, M.roofRed, 0, 3.65, -Math.cos(a) * L * 0.42, { rx: -a, tile: 2 });
    tbox(g, 4.05, 0.16, 0.2, M.woodDark, 0, 3.93, 0);
    addCircleCollider(ctx.colliders, x, z, 1.95);
  }

  function makeStall(x, z, rot, title, awningA, awningB, goods = 'fruit') {
    const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = rot; ctx.root.add(g);
    const w = 3.6, d = 1.9;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(g, 0.14, 2.7, 0.14, M.woodDark, sx * w * 0.46, 1.35, sz * d * 0.42);
    // counter
    tbox(g, w * 0.94, 0.85, d * 0.62, M.wood, 0, 0.44, 0.12, { tile: 1.6 });
    tbox(g, w * 1.0, 0.12, d * 0.72, M.woodPale, 0, 0.92, 0.12);
    // striped awning, sloping toward shopper (+z)
    const strips = 6, sw = (w + 0.5) / strips;
    for (let i = 0; i < strips; i++) {
      tbox(g, sw + 0.01, 0.1, d + 1.0, i % 2 ? awningA : awningB, -w / 2 - 0.25 + sw * (i + 0.5), 2.86, 0.35, { rx: 0.22, cast: true });
    }
    tbox(g, w + 0.5, 0.12, 0.12, M.woodDark, 0, 2.5, d / 2 + 0.76);
    tbox(g, w + 0.5, 0.12, 0.12, M.woodDark, 0, 3.27, -d / 2 - 0.05);
    // hanging banner
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.52), new THREE.MeshStandardMaterial({ map: signTexture(title, '', '#5a3a22'), side: THREE.DoubleSide, roughness: 0.9 }));
    board.position.set(0, 2.25, -d / 2 - 0.03); board.rotation.y = Math.PI; g.add(board);
    const board2 = board.clone(); board2.position.z = d / 2 + 0.11; board2.rotation.y = 0; g.add(board2);
    // goods
    if (goods === 'fruit') {
      for (let i = 0; i < 9; i++) {
        const bx = -1.2 + (i % 5) * 0.5, bz = 0.0 + Math.floor(i / 5) * 0.38;
        sphere(g, 0.16, M.apple, bx, 1.08, bz + 0.12, 1, 1, 1, { ws: 8, hs: 6 });
      }
      tbox(g, 0.9, 0.16, 0.55, M.woodDark, 1.05, 1.04, 0.1);
      for (let i = 0; i < 3; i++) sphere(g, 0.2, M.hay, 1.05 + (i - 1) * 0.28, 1.08, 0.1, 1.2, 0.7, 1, { ws: 8, hs: 6 });
    } else {
      for (let i = 0; i < 4; i++) sphere(g, 0.23, M.bread, -1.2 + i * 0.48, 1.08, 0.1, 1.35, 0.72, 0.95, { ws: 10, hs: 6 });
      makeBarrel(g, 1.1, 0, -0.3, 0.7); makeBarrel(g, 1.55, 0, -0.5, 0.62);
    }
    addBoxCollider(ctx.colliders, x, z, w / 2 + 0.15, d / 2 + 0.35, rot);
  }

  // ── Village of Aldermere ──────────────────────────────────────────────────
  const plazaTex = cloneTex(M.T.cobble, 7, 7);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(11.6, 56), new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.96 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, VILLAGE.h + 0.055, 10); plaza.receiveShadow = true; ctx.root.add(plaza);
  // decorative cobble ring cracks/border
  const border = new THREE.Mesh(new THREE.RingGeometry(11.55, 12.05, 56), new THREE.MeshStandardMaterial({ color: 0x6f6a5e, roughness: 1 }));
  border.rotation.x = -Math.PI / 2; border.position.set(0, VILLAGE.h + 0.05, 10); border.receiveShadow = true; ctx.root.add(border);

  const inn = { x: 17.5, z: 3.5 }; // face the square
  makeHouse({ x: inn.x, z: inn.z, rot: faceRot(inn.x, inn.z, 0, 10), w: 9, d: 7, wallH: 4.5, roofH: 2.9, roof: 'red', wall: 'warm', twoStory: true, doorX: 0, signText: 'The Golden Stag', name: 'inn' });
  const herb = { x: -18, z: 5.5 };
  makeHouse({ x: herb.x, z: herb.z, rot: faceRot(herb.x, herb.z, 0, 10), w: 7.2, d: 6, wallH: 3.15, roofH: 2.2, roof: 'thatch', wall: 'plaster', doorX: 0, name: 'herbalist' });
  const smith = { x: -17.5, z: 21 };
  makeHouse({ x: smith.x, z: smith.z, rot: faceRot(smith.x, smith.z, 0, 10), w: 8.8, d: 6.8, wallH: 3.4, roofH: 2.5, roof: 'slate', wall: 'cool', doorX: 0, flowers: false, signText: 'Blacksmith', name: 'blacksmith' });
  const farm = { x: 19.5, z: 25.5 };
  makeHouse({ x: farm.x, z: farm.z, rot: faceRot(farm.x, farm.z, 0, 10), w: 7.8, d: 6.4, wallH: 3.05, roofH: 2.25, roof: 'thatch', wall: 'warm', doorX: 0, name: 'farmhouse' });
  const north = { x: 11, z: -9 };
  makeHouse({ x: north.x, z: north.z, rot: faceRot(north.x, north.z, 0, 8), w: 7.4, d: 6.2, wallH: 3.25, roofH: 2.35, roof: 'red', wall: 'plaster', doorX: 0, name: 'north-cottage' });

  makeWell(5.6, 7.6);
  makeStall(-10.2, 9.2, 0.35, 'FRESH FRUIT', M.clothRed, M.clothCream, 'fruit');
  makeStall(10.4, 13.6, -0.35, 'BAKERY', M.clothGreen, M.clothCream, 'bread');

  // Blacksmith forge beside the smithy
  {
    const fx = -12.0, fz = 17.2, fy = heightAt(fx, fz);
    const g = new THREE.Group(); g.position.set(fx, fy, fz); g.rotation.y = faceRot(fx, fz, smith.x, smith.z) + 0.3; ctx.root.add(g);
    tbox(g, 2.4, 0.95, 1.5, M.stone, 0, 0.48, 0, { tile: 1.5 });
    tbox(g, 1.9, 0.16, 1.05, M.darkStone, 0, 0.99, 0);
    tbox(g, 1.45, 0.22, 0.7, M.iron, 0, 1.12, 0);
    for (let i = 0; i < 4; i++) sphere(g, 0.22, M.apple, -0.5 + i * 0.33, 1.22, (i % 2 - 0.5) * 0.2, 1.3, 0.5, 1, { ws: 7, hs: 5 });
    // small canopy on four posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(g, 0.12, 2.5, 0.12, M.woodDark, sx * 1.15, 1.25, sz * 0.75);
    tbox(g, 3.0, 0.14, 2.3, M.roofSlate, 0, 2.6, 0, { rx: 0.08, tile: 2 });
    // anvil
    tbox(g, 0.55, 0.55, 0.4, M.woodDark, 1.9, 0.275, 0.7);
    tbox(g, 0.95, 0.26, 0.34, M.iron, 1.9, 0.68, 0.7);
    tbox(g, 0.34, 0.22, 0.5, M.iron, 2.25, 0.68, 0.7);
    makeBarrel(g, -1.8, 0, 0.2, 0.8); makeCrate(g, -2.2, 0, 1.0, 0.7, 0.3);
    addFire(g, 0, 1.22, 0, 0.55, 26, 13);
    addBoxCollider(ctx.colliders, fx, fz, 1.45, 1.05, g.rotation.y);
    ctx.forge = { x: fx, z: fz, rot: g.rotation.y };
  }

  // Farm field and fences (east of village)
  {
    const field = new THREE.Group(); ctx.root.add(field);
    for (let r = 0; r < 6; r++) {
      const t = r / 5;
      const x = 23.5 + r * 2.1;
      const geom = new THREE.PlaneGeometry(1.35, 10.5);
      geom.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: r % 2 ? 0xb79c4f : 0x9d8a46, roughness: 1 });
      const row = new THREE.Mesh(geom, mat); row.position.set(x, heightAt(x, 24.5) + 0.11, 25.2); row.receiveShadow = true; field.add(row);
      for (let k = 0; k < 9; k++) {
        const zz = 20.2 + k * 1.22;
        cone(field, 0.16, 0.85, 5, M.hay, x + ((k % 3) - 1) * 0.35, heightAt(x, zz) + 0.48, zz, { cast: false });
      }
    }
    // split-rail fence around three sides
    const posts = [];
    for (let i = 0; i <= 6; i++) posts.push([22.2, 19.2 + i * 2.1]);
    for (let i = 1; i <= 6; i++) posts.push([22.2 + i * 2.15, 31.8]);
    for (let i = 0; i <= 5; i++) posts.push([35.1, 19.4 + i * 2.2]);
    for (const [px, pz] of posts) tbox(field, 0.16, 1.15, 0.16, M.woodDark, px, heightAt(px, pz) + 0.57, pz);
    const rail = (x1, z1, x2, z2) => {
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, len = Math.hypot(x2 - x1, z2 - z1);
      for (const yy of [0.45, 0.85]) tbox(field, 0.09, 0.11, len, M.woodPale, mx, heightAt(mx, mz) + yy, mz, { ry: Math.atan2(x2 - x1, z2 - z1) });
    };
    for (let i = 0; i < 6; i++) rail(22.2, 19.2 + i * 2.1, 22.2, 19.2 + (i + 1) * 2.1);
    for (let i = 0; i < 6; i++) rail(22.2 + i * 2.15, 31.8, 22.2 + (i + 1) * 2.15, 31.8);
    for (let i = 0; i < 5; i++) rail(35.1, 19.4 + i * 2.2, 35.1, 19.4 + (i + 1) * 2.2);
    // hay bales by the farmhouse
    makeHayBale(field, 14.2, heightAt(14.2, 31.2), 31.2, 0.3, 1);
    makeHayBale(field, 15.6, heightAt(15.6, 32.0), 32.0, 0.1, 0.9);
    makeHayBale(field, 14.7, heightAt(14.7, 31.7) + 1.0, 31.7, 1.2, 0.85);
  }

  // Plaza props: cart, crates, barrels, benches, lanterns, signpost
  {
    const cx = -5.2, cz = 18.9, cy = heightAt(cx, cz);
    const cart = new THREE.Group(); cart.position.set(cx, cy, cz); cart.rotation.y = 0.32; ctx.root.add(cart);
    tbox(cart, 2.5, 0.2, 1.25, M.woodPale, 0, 0.9, 0, { tile: 1.2 });
    tbox(cart, 2.5, 0.55, 0.12, M.wood, 0, 1.2, 0.62, { tile: 1.2 });
    tbox(cart, 2.5, 0.55, 0.12, M.wood, 0, 1.2, -0.62, { tile: 1.2 });
    tbox(cart, 0.12, 0.55, 1.25, M.wood, -1.25, 1.2, 0, { tile: 1.2 });
    tbox(cart, 0.12, 0.55, 1.25, M.wood, 1.25, 1.2, 0, { tile: 1.2 });
    for (const sx of [-0.75, 0.75]) {
      for (const sz of [-0.7, 0.7]) {
        const wheel = cyl(cart, 0.56, 0.56, 0.14, 14, M.woodDark, sx, 0.56, sz, { rx: Math.PI / 2 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 5, 16), M.iron); ring.position.set(sx, 0.56, sz + Math.sign(sz) * 0.06); cart.add(ring);
      }
    }
    tbox(cart, 0.11, 0.11, 2.3, M.woodDark, -1.55, 0.85, 0.4, { ry: 0.35 });
    makeHayBale(cart, -0.5, 1.0, 0, 0.05, 0.55); makeCrate(cart, 0.65, 1.0, 0.02, 0.62, 0.2);
    addBoxCollider(ctx.colliders, cx, cz, 1.55, 1.0, cart.rotation.y);
    makeBarrel(ctx.root, 7.3, heightAt(7.3, 2.3), 2.3, 1.0); makeBarrel(ctx.root, 8.1, heightAt(8.1, 2.9), 2.9, 0.9); makeCrate(ctx.root, 9.4, heightAt(9.4, 2.2), 2.2, 0.85, 0.4);
    makeCrate(ctx.root, -11.6, heightAt(-11.6, 25.0), 25.0, 0.9, 0.2); makeCrate(ctx.root, -12.6, heightAt(-12.6, 24.4), 24.4, 0.75, 0.6);
    makeBarrel(ctx.root, -13.8, heightAt(-13.8, 25.8), 25.8, 0.95);
    const b1 = new THREE.Group(); b1.position.set(-3.2, heightAt(-3.2, 11.9), 11.9); b1.rotation.y = 0.1; ctx.root.add(b1);
    tbox(b1, 2.1, 0.12, 0.52, M.wood, 0, 0.58, 0, { tile: 1 });
    tbox(b1, 0.16, 0.55, 0.45, M.woodDark, -0.8, 0.28, 0); tbox(b1, 0.16, 0.55, 0.45, M.woodDark, 0.8, 0.28, 0);
  }
  makeLanternPost(-9.8, 12.8, 0.5, true);
  makeLanternPost(9.2, 11.2, -0.4, true);
  makeLanternPost(-6.2, 3.4, 1.2, true);
  makeLanternPost(7.6, 3.0, -1.2, true);
  makeLanternPost(1.2, 22.2, 0.1, false);
  makeLanternPost(-13.4, 15.8, 0.9, false);
  makeLanternPost(14.6, 16.6, -0.8, false);

  // Signpost at the village entrance
  {
    const sx = 4.6, sz = 19.4, sy = heightAt(sx, sz);
    const g = new THREE.Group(); g.position.set(sx, sy, sz); ctx.root.add(g);
    tbox(g, 0.2, 3.4, 0.2, M.woodDark, 0, 1.7, 0);
    const mk = (text, sub, y, rot, w = 2.2) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.68), new THREE.MeshStandardMaterial({ map: signTexture(text, sub, '#68452a'), side: THREE.DoubleSide, roughness: 0.9 }));
      b.position.set(0, y, 0.13); b.rotation.y = rot; g.add(b);
    };
    mk('Ravenspire', 'north-west road', 2.95, -0.2);
    mk('Mirrormere', 'east road', 2.25, 0.16);
    mk('Harrow Mill', 'west road', 1.58, -0.05);
    addCircleCollider(ctx.colliders, sx, sz, 0.35);
  }

  // ── Harrow Mill (windmill) ────────────────────────────────────────────────
  {
    const { x, z } = WINDMILL, y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = faceRot(x, z, 0, 10); ctx.root.add(g);
    const stoneCyl = new THREE.MeshStandardMaterial({ map: cloneTex(M.T.stone, 3, 2), roughness: 0.95 });
    const woodCyl = new THREE.MeshStandardMaterial({ map: cloneTex(M.T.wood, 3, 2), roughness: 0.9 });
    cyl(g, 3.05, 3.35, 0.8, 18, M.stone, 0, 0.4, 0).material = stoneCyl;
    cyl(g, 2.65, 3.1, 5.0, 18, stoneCyl, 0, 3.3, 0);
    cyl(g, 2.3, 2.62, 4.4, 18, woodCyl, 0, 8.0, 0);
    for (const yy of [5.75, 9.95]) cyl(g, 2.8, 2.8, 0.24, 18, M.woodDark, 0, yy, 0);
    cyl(g, 3.25, 2.9, 0.24, 18, M.woodDark, 0, 10.28, 0);
    cone(g, 3.1, 3.3, 18, M.thatch, 0, 12.0, 0);
    sphere(g, 0.22, M.gold, 0, 13.72, 0, 1, 1, 1, { ws: 8, hs: 6 });
    // door & slit windows on the front (+z)
    tbox(g, 1.15, 2.05, 0.22, M.woodDark, 0, 1.72, 3.02);
    tbox(g, 1.55, 0.2, 0.28, M.woodDark, 0, 2.86, 3.0);
    tbox(g, 0.34, 0.95, 0.14, M.window, 0, 5.0, 2.86, { cast: false });
    tbox(g, 0.34, 0.85, 0.14, M.window, 0, 8.1, 2.48, { cast: false });
    tbox(g, 0.55, 0.12, 0.2, M.woodDark, 0, 4.48, 2.87); tbox(g, 0.55, 0.12, 0.2, M.woodDark, 0, 5.52, 2.87);
    // blades
    const blades = new THREE.Group(); blades.position.set(0, 9.7, 3.25); g.add(blades);
    cyl(blades, 0.46, 0.46, 0.8, 12, M.woodDark, 0, 0, 0, { rx: Math.PI / 2 });
    sphere(blades, 0.28, M.iron, 0, 0, 0.46, 1, 1, 0.7, { ws: 8, hs: 6 });
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2; blades.add(arm);
      tbox(arm, 0.22, 6.6, 0.18, M.woodDark, 0, 3.55, 0.05);
      tbox(arm, 1.25, 4.7, 0.07, M.clothCream, 0.66, 4.05, 0.0, { cast: true });
      for (let j = 0; j < 6; j++) tbox(arm, 1.35, 0.09, 0.13, M.woodDark, 0.66, 1.9 + j * 0.86, 0.04);
      tbox(arm, 0.09, 4.85, 0.13, M.woodDark, 1.31, 4.05, 0.04);
      tbox(arm, 0.09, 4.85, 0.13, M.woodDark, 0.08, 4.05, 0.04);
    }
    ctx.windmill = { blades };
    addCircleCollider(ctx.colliders, x, z, 3.6);
    // yard dressing
    makeHayBale(ctx.root, x - 5.8, heightAt(x - 5.8, z + 4.2), z + 4.2, 0.4, 1.0);
    makeHayBale(ctx.root, x - 4.6, heightAt(x - 4.6, z + 5.6), z + 5.6, 1.0, 0.9);
    makeCrate(ctx.root, x + 4.6, heightAt(x + 4.6, z + 3.4), z + 3.4, 0.85, 0.3);
    makeBarrel(ctx.root, x + 5.3, heightAt(x + 5.3, z + 4.2), z + 4.2, 0.9);
    // low stone wall arc
    for (let i = 0; i < 9; i++) {
      const a = -0.4 + i * 0.21, rr = 8.8;
      const wx = x + Math.cos(a) * rr, wz = z + Math.sin(a) * rr * 0.8 + 2.0;
      if (distanceToPaths(wx, wz) < 2.4) continue;
      tbox(ctx.root, 1.45, 0.85, 0.55, M.stone, wx, heightAt(wx, wz) + 0.42, wz, { ry: -a + Math.PI / 2, tile: 1.6 });
    }
  }

  // ── The Old Stones (ruins) ────────────────────────────────────────────────
  {
    const { x, z } = RUINS, y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); ctx.root.add(g);
    const menhirGeo = (w, h, d, seed) => {
      const geo = new THREE.BoxGeometry(w, h, d, 1, 3, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const yy = p.getY(i) + h / 2;
        const k = 1 - (yy / h) * 0.28 + Math.sin(i * seed) * 0.05;
        p.setX(i, p.getX(i) * k + Math.sin(i * 2.1 + seed) * 0.07);
        p.setZ(i, p.getZ(i) * k + Math.cos(i * 1.7 + seed) * 0.06);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const stoneMat = M.stone;
    const stones = [];
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + 0.85 + i * ((TAU - 1.7) / 6);
      const rr = 8.2 + Math.sin(i * 2.3) * 0.35;
      const sx = Math.cos(a) * rr, sz = Math.sin(a) * rr;
      const h = 4.2 + Math.sin(i * 1.7 + 1) * 0.7;
      const geo = new THREE.BoxGeometry(1.6, h, 1.0, 1, 3, 1);
      const p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const yy = p.getY(j) / h + 0.5;
        const k = 1 - yy * 0.25;
        p.setX(j, p.getX(j) * k + Math.sin(j * 1.9 + i) * 0.08);
        p.setZ(j, p.getZ(j) * k + Math.cos(j * 2.3 + i) * 0.07);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, stoneMat);
      m.position.set(sx, h / 2 - 0.15, sz); m.rotation.y = -a + Math.PI / 2 + Math.sin(i) * 0.15;
      m.castShadow = true; m.receiveShadow = true; g.add(m);
      stones.push({ sx, sz, h });
      addCircleCollider(ctx.colliders, x + sx, z + sz, 1.15);
      // mossy base
      tbox(g, 1.7, 0.35, 1.3, M.moss, sx, 0.15, sz, { ry: m.rotation.y });
    }
    // one great trilithon on the eastern side (last two stones)
    {
      const a1 = -Math.PI / 2 + 0.85 + 5 * ((TAU - 1.7) / 6), a2 = -Math.PI / 2 + 0.85 + 6 * ((TAU - 1.7) / 6);
      const p1 = [Math.cos(a1) * 8.2, Math.sin(a1) * 8.2], p2 = [Math.cos(a2) * 8.0, Math.sin(a2) * 8.0];
      const mx = (p1[0] + p2[0]) / 2, mz = (p1[1] + p2[1]) / 2, len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const lintel = tbox(g, len + 1.5, 0.85, 1.25, stoneMat, mx, 4.95, mz, { ry: -Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), tile: 3 });
    }
    // central altar
    tbox(g, 3.2, 0.45, 2.3, M.stone, 0, 0.22, 0, { tile: 2 });
    tbox(g, 2.4, 0.9, 1.5, M.stone, 0, 0.88, 0, { tile: 1.6 });
    tbox(g, 3.0, 0.25, 2.0, M.stoneDark, 0, 1.43, 0, { tile: 2 });
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.055, 6, 30), M.rune);
    runeRing.rotation.x = Math.PI / 2; runeRing.position.y = 1.58; g.add(runeRing);
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5;
      tbox(g, 0.11, 0.04, 0.5, M.rune, Math.cos(a) * 0.52, 1.585, Math.sin(a) * 0.52, { ry: -a, cast: false });
    }
    const sp = addGlowSprite(g, 0, 1.8, 0, 0x66c8ff, 3.4, { opacity: 0.5 }); ctx.ruinGlow = sp;
    addCircleCollider(ctx.colliders, x, z, 1.9);
    // scattered fallen stones
    for (let i = 0; i < 6; i++) {
      const a = i * 1.21 + 0.4, rr = 11.5 + (i % 2) * 1.6;
      const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
      if (Math.hypot(bx, bz - 2) < 3) continue;
      tbox(g, 1.4, 0.55, 0.8, stoneMat, bx, 0.25, bz, { ry: a, rz: (i % 3 - 1) * 0.12, tile: 2 });
    }
  }

  // ── Mirrormere landing & dock ─────────────────────────────────────────────
  {
    const sx = 54.2, sz = 25.9;
    const dx = (LAKE.x - sx), dz = (LAKE.z - sz), dl = Math.hypot(dx, dz);
    const dir = { x: dx / dl, z: dz / dl };
    const length = 10.2, yaw = Math.atan2(dir.x, dir.z);
    const deckY = WATER_Y + 0.52;
    const g = new THREE.Group(); g.position.set(sx, 0, sz); g.rotation.y = yaw; ctx.root.add(g);
    const planks = Math.round(length / 0.72);
    for (let i = 0; i < planks; i++) {
      const zz = 0.35 + i * 0.7;
      tbox(g, 2.7 + Math.sin(i * 2.2) * 0.08, 0.14, 0.64, i % 3 === 0 ? M.wood : M.woodPale, 0, deckY - 0.07, zz, { tile: 1.3 });
    }
    for (const xx of [-0.95, 0.95]) tbox(g, 0.2, 0.26, length + 0.4, M.woodDark, xx, deckY - 0.28, length / 2 + 0.1, { tile: 1.5 });
    for (const xx of [-1.22, 1.22]) {
      for (let i = 0; i < 4; i++) {
        const zz = 1.2 + i * 2.8;
        cyl(g, 0.16, 0.19, 3.4, 7, M.woodDark, xx, deckY - 1.35, zz);
        if (i > 1) cyl(g, 0.19, 0.19, 0.75, 7, M.woodDark, xx, deckY + 0.32, zz);
      }
    }
    // crates & coils on the dock
    makeCrate(g, -0.75, deckY, 1.1, 0.55, 0.2); makeBarrel(g, 0.82, deckY, 1.25, 0.55);
    // shore lantern bollard
    cyl(g, 0.09, 0.12, 1.9, 7, M.woodDark, 1.5, 0.95, 0.2);
    tbox(g, 0.3, 0.36, 0.3, M.window, 1.5, 2.02, 0.2);
    cone(g, 0.28, 0.24, 4, M.iron, 1.5, 2.33, 0.2, { ry: Math.PI / 4 });
    const sp = addGlowSprite(g, 1.5, 2.02, 0.2, 0xffb45a, 2.0, { opacity: 0.15 });
    ctx.lanterns.push({ light: null, sprite: sp, x: sx, z: sz });
    // rowboat moored beside the dock
    const boat = new THREE.Group();
    const bx = sx + dir.x * 8.2 + dir.z * 3.4, bz = sz + dir.z * 8.2 - dir.x * 3.4;
    boat.position.set(bx, WATER_Y + 0.16, bz); boat.rotation.y = yaw + 0.16; ctx.root.add(boat);
    tbox(boat, 1.35, 0.24, 2.7, M.wood, 0, 0.1, 0, { tile: 1 });
    tbox(boat, 0.16, 0.55, 3.3, M.woodDark, 0.74, 0.33, 0, { rz: -0.18 });
    tbox(boat, 0.16, 0.55, 3.3, M.woodDark, -0.74, 0.33, 0, { rz: 0.18 });
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.1, 4), M.wood);
      end.rotation.x = s * Math.PI / 2; end.rotation.y = Math.PI / 4; end.position.set(0, 0.26, s * 1.85); end.scale.y = 0.5; end.castShadow = true; boat.add(end);
    }
    tbox(boat, 1.25, 0.1, 0.42, M.woodPale, 0, 0.42, 0.5);
    tbox(boat, 1.25, 0.1, 0.42, M.woodPale, 0, 0.42, -0.6);
    tbox(boat, 0.08, 0.06, 2.6, M.woodPale, 0.36, 0.52, 0.2, { ry: 0.1 });
    ctx.dock = { ax: sx, az: sz, bx: sx + dir.x * (length + 0.5), bz: sz + dir.z * (length + 0.5), halfW: 1.45, deckY: deckY + 0.02 };
  }

  // ── Bandit camp in the eastern wood ───────────────────────────────────────
  {
    const cx = CAMP.x, cz = CAMP.z, cy = heightAt(cx, cz);
    const g = new THREE.Group(); g.position.set(cx, cy, cz); ctx.root.add(g);
    // fire pit
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26 + (i % 3) * 0.05, 0), M.stoneDark);
      rock.position.set(Math.cos(a) * 0.85, 0.15, Math.sin(a) * 0.85); rock.rotation.set(i, i * 2, 0); rock.castShadow = true; g.add(rock);
    }
    for (let i = 0; i < 3; i++) tbox(g, 1.25, 0.18, 0.2, M.woodDark, 0, 0.18 + i * 0.02, 0, { ry: i * Math.PI / 3 + 0.3 });
    addFire(g, 0, 0.22, 0, 1.25, 60, 26);
    addCircleCollider(ctx.colliders, cx, cz, 1.2);

    function makeTent(lx, lz, rot, clothMat) {
      const wx = cx + lx, wz = cz + lz, wy = heightAt(wx, wz);
      const t = new THREE.Group(); t.position.set(wx, wy, wz); t.rotation.y = rot; ctx.root.add(t);
      const rise = 2.45, half = 2.0, L = Math.hypot(rise, half), a = Math.atan2(rise, half);
      tbox(t, L, 0.09, 4.1, clothMat, -half / 2, rise / 2 + 0.05, 0, { rz: a });
      tbox(t, L, 0.09, 4.1, clothMat, half / 2, rise / 2 + 0.05, 0, { rz: -a });
      tbox(t, 0.12, 0.12, 4.5, M.woodDark, 0, rise + 0.04, 0);
      for (const sz of [-2.0, 2.0]) {
        tbox(t, 0.1, rise + 0.15, 0.1, M.woodDark, 0, (rise + 0.15) / 2, sz);
        for (const sx of [-half, half]) {
          tbox(t, 0.09, L + 0.25, 0.09, M.woodDark, sx / 2, rise / 2, sz, { rz: sx > 0 ? -a : a });
        }
      }
      // bedroll and loot sack
      tbox(t, 1.0, 0.14, 1.8, M.clothCream, -0.55, 0.1, 0.2);
      sphere(t, 0.38, M.hay, 0.75, 0.32, -0.9, 1, 0.85, 1, { ws: 8, hs: 6 });
      addBoxCollider(ctx.colliders, wx, wz, 1.95, 2.0, rot);
    }
    makeTent(-5.8, -2.0, faceRot(-5.8, -2.0, 0, 0), M.clothBrown);
    makeTent(5.8, 0.8, faceRot(5.8, 0.8, 0, 0), M.clothRed);
    makeTent(0.8, -6.2, faceRot(0.8, -6.2, 0, 0), M.clothGreen);

    // palisade of sharpened stakes around the north side
    for (let i = 0; i <= 13; i++) {
      const a = Math.PI + 0.25 + i * (Math.PI - 0.5) / 13;
      const rr = 11.6 + Math.sin(i * 1.9) * 0.35;
      const px = Math.cos(a) * rr, pz = Math.sin(a) * rr * 0.95;
      const wx = cx + px, wz = cz + pz, wy = heightAt(wx, wz);
      const h = 2.8 + ((i * 7) % 3) * 0.35;
      cyl(ctx.root, 0.2, 0.26, h, 6, M.woodDark, wx, wy + h / 2, wz);
      cone(ctx.root, 0.26, 0.55, 6, M.woodDark, wx, wy + h + 0.27, wz);
    }
    // banner pole
    const bp = new THREE.Group(); bp.position.set(cx + 7.8, cy, cz - 5.2); ctx.root.add(bp);
    cyl(bp, 0.09, 0.12, 5.0, 7, M.woodDark, 0, 2.5, 0);
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTexture('sword', '#241a1a', '#b3382f'), side: THREE.DoubleSide, alphaTest: 0.4, roughness: 0.9 });
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.7), bannerMat); ban.position.set(0.74, 3.55, 0); ban.rotation.y = 0.2; bp.add(ban);
    // weapon rack
    const rack = new THREE.Group(); rack.position.set(cx - 4.4, cy, cz + 3.5); rack.rotation.y = 0.5; ctx.root.add(rack);
    for (const sx of [-0.8, 0.8]) tbox(rack, 0.13, 1.6, 0.13, M.woodDark, sx, 0.8, 0);
    tbox(rack, 1.85, 0.12, 0.12, M.woodDark, 0, 1.45, 0); tbox(rack, 1.85, 0.12, 0.12, M.woodDark, 0, 0.55, 0);
    for (let i = 0; i < 3; i++) {
      const sw = new THREE.Group(); sw.position.set(-0.5 + i * 0.5, 0.82, 0.12); sw.rotation.z = -0.14 + i * 0.14; rack.add(sw);
      tbox(sw, 0.1, 1.5, 0.05, M.steel, 0, 0.65, 0); tbox(sw, 0.36, 0.07, 0.08, M.woodDark, 0, -0.08, 0); tbox(sw, 0.07, 0.32, 0.07, M.woodDark, 0, -0.25, 0);
    }
    addBoxCollider(ctx.colliders, cx - 4.4, cz + 3.5, 1.2, 0.5, 0.5);
    makeCrate(ctx.root, cx - 2.7, heightAt(cx - 2.7, cz - 5.0), cz - 5.0, 0.9, 0.2);
    makeCrate(ctx.root, cx - 3.7, heightAt(cx - 3.7, cz - 5.3), cz - 5.3, 0.75, 0.6);
    makeBarrel(ctx.root, cx + 3.0, heightAt(cx + 3.0, cz - 4.6), cz - 4.6, 1.0);
    makeBarrel(ctx.root, cx + 4.0, heightAt(cx + 4.0, cz - 4.9), cz - 4.9, 0.85);
    addCircleCollider(ctx.colliders, cx - 3.1, cz - 5.1, 1.1);
    addCircleCollider(ctx.colliders, cx + 3.4, cz - 4.7, 1.0);
  }

  // ── Ravenspire Castle ─────────────────────────────────────────────────────
  {
    const cg = new THREE.Group(); cg.position.set(CASTLE.x, CASTLE.h, CASTLE.z); ctx.root.add(cg);
    const courtTex = cloneTex(M.T.cobble, 9, 9);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(35.2, 35.2), new THREE.MeshStandardMaterial({ map: courtTex, roughness: 0.97 }));
    court.rotation.x = -Math.PI / 2; court.position.y = 0.045; court.receiveShadow = true; cg.add(court);
    // blood-red carpet from the gate to the dais
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 22.2), new THREE.MeshStandardMaterial({ color: 0x6d1f26, roughness: 0.95 }));
    carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.075, 5.65); carpet.receiveShadow = true; cg.add(carpet);
    for (const s of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 22.2), new THREE.MeshStandardMaterial({ color: 0xc7a052, roughness: 0.5, metalness: 0.5 }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(s * 1.2, 0.082, 5.65); cg.add(edge);
    }
    const towerStone = new THREE.MeshStandardMaterial({ map: cloneTex(M.T.stoneDark, 4, 3), roughness: 0.93 });
    const towerStone2 = new THREE.MeshStandardMaterial({ map: cloneTex(M.T.stoneDark, 2.5, 2.2), roughness: 0.93 });

    function curtain(cx, cz, len, alongX) {
      const h = 7.0;
      if (alongX) {
        tbox(cg, len, h, 1.5, M.stoneDark, cx, h / 2, cz, { tile: 3 });
        const n = Math.floor(len / 2.25);
        for (let i = 0; i < n; i++) tbox(cg, 1.25, 0.95, 0.82, M.stoneDark, cx - len / 2 + 0.9 + i * (len - 1.4) / (n - 1), h + 0.47, cz, { tile: 1.5 });
        addBoxCollider(ctx.colliders, CASTLE.x + cx, CASTLE.z + cz, len / 2, 0.78);
      } else {
        tbox(cg, 1.5, h, len, M.stoneDark, cx, h / 2, cz, { tile: 3 });
        const n = Math.floor(len / 2.25);
        for (let i = 0; i < n; i++) tbox(cg, 0.82, 0.95, 1.25, M.stoneDark, cx, h + 0.47, cz - len / 2 + 0.9 + i * (len - 1.4) / (n - 1), { tile: 1.5 });
        addBoxCollider(ctx.colliders, CASTLE.x + cx, CASTLE.z + cz, 0.78, len / 2);
      }
    }
    curtain(0, -18, 36, true);
    curtain(-18, 0, 36, false);
    curtain(18, 0, 36, false);
    curtain(-10.7, 18, 14.6, true);
    curtain(10.7, 18, 14.6, true);

    function tower(lx, lz, radius, bodyH, roofH, mat, withBanner = false, bannerMat = M.bannerDark) {
      cyl(cg, radius, radius * 1.1, bodyH, 18, mat, lx, bodyH / 2, lz);
      cyl(cg, radius * 1.2, radius * 1.06, 1.05, 18, mat, lx, bodyH + 0.35, lz);
      const n = Math.max(7, Math.round(radius * 2.3));
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n;
        tbox(cg, 0.85, 0.82, 0.6, mat, lx + Math.cos(a) * radius * 1.04, bodyH + 1.25, lz + Math.sin(a) * radius * 1.04, { ry: -a + Math.PI / 2 });
      }
      cone(cg, radius * 1.14, roofH, 18, M.roofSlate, lx, bodyH + 1.55 + roofH / 2, lz);
      sphere(cg, 0.22, M.gold, lx, bodyH + 1.6 + roofH, lz, 1, 1.5, 1, { ws: 7, hs: 5 });
      // arrow-slit windows
      for (const [dx, dz, ry] of [[0, radius * 0.98, 0], [radius * 0.98, 0, Math.PI / 2], [-radius * 0.98, 0, -Math.PI / 2]]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.9), M.window);
        win.position.set(lx + dx, bodyH * 0.55, lz + dz); win.rotation.y = ry; cg.add(win);
      }
      if (withBanner) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(radius * 0.95, radius * 1.85), bannerMat);
        b.position.set(lx, bodyH - radius * 0.95, lz + radius * 1.02 + 0.02); cg.add(b);
      }
      addCircleCollider(ctx.colliders, CASTLE.x + lx, CASTLE.z + lz, radius * 1.1);
    }
    tower(-18, 18, 4.0, 12, 5.2, towerStone, false, M.bannerDark);
    tower(18, 18, 4.0, 12, 5.2, towerStone, false, M.bannerDark);
    tower(-18, -18, 4.0, 12, 5.2, towerStone, false, M.bannerDark);
    tower(18, -18, 4.0, 12, 5.2, towerStone, false, M.bannerDark);
    tower(-6.2, 18, 2.6, 10.2, 3.9, towerStone2, true, M.bannerDark);
    tower(6.2, 18, 2.6, 10.2, 3.9, towerStone2, true, M.bannerDark);

    // Gate lintel + crenels
    tbox(cg, 8.2, 1.55, 2.1, M.stoneDark, 0, 6.2, 18, { tile: 2.4 });
    for (let i = -2; i <= 2; i++) tbox(cg, 1.05, 0.95, 1.3, M.stoneDark, i * 1.55, 7.45, 18, { tile: 1.3 });
    tbox(cg, 8.6, 0.28, 2.4, M.stone, 0, 7.0, 18, { tile: 2.4 });

    // Portcullis
    const port = new THREE.Group(); port.position.set(0, 0, 18); cg.add(port);
    for (let i = 0; i <= 8; i++) {
      const bx = -3.25 + i * 0.8125;
      tbox(port, 0.15, 5.4, 0.16, M.iron, bx, 2.7, 0);
      cone(port, 0.14, 0.45, 4, M.iron, bx, 0.0, 0, { rx: Math.PI });
    }
    for (const yy of [0.55, 1.85, 3.2, 4.55]) tbox(port, 6.8, 0.17, 0.2, M.iron, 0, yy, 0.02);
    const gateCollider = addBoxCollider(ctx.colliders, CASTLE.x, CASTLE.z + 18, 3.6, 0.5);
    ctx.castleGate = { portcullis: port, collider: gateCollider, open: 0 };

    // Keep (great tower) against the north wall
    tbox(cg, 13.2, 16, 6.0, M.stone, 0, 8, -15.0, { tile: 3.2 });
    tbox(cg, 14.4, 0.6, 6.8, M.stone, 0, 16.2, -15.0, { tile: 2.4 });
    for (let i = -2; i <= 2; i++) {
      tbox(cg, 1.25, 1.05, 0.8, M.stone, i * 2.75, 17.0, -12.15, { tile: 1.5 });
      tbox(cg, 1.25, 1.05, 0.8, M.stone, i * 2.75, 17.0, -17.85, { tile: 1.5 });
    }
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) tbox(cg, 0.8, 1.05, 1.25, M.stone, s * 6.75, 17.0, -14.0 - i * 2.2, { tile: 1.5 });
    // central spire
    cyl(cg, 3.3, 3.5, 4.2, 16, towerStone, 0, 18.5, -15.0);
    cone(cg, 4.1, 6.4, 16, M.roofSlate, 0, 23.8, -15.0);
    sphere(cg, 0.26, M.gold, 0, 27.15, -15.0, 1, 1.6, 1, { ws: 7, hs: 5 });
    // banners on the keep
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), M.bannerDark);
      b.position.set(s * 4.2, 11.2, -11.96); cg.add(b);
    }
    // tall windows on keep front
    for (const s of [-1, 1]) for (const yy of [6.0, 9.2, 12.4]) {
      tbox(cg, 0.5, 1.5, 0.14, M.window, s * 5.3, yy, -11.96, { cast: false });
      tbox(cg, 0.75, 0.16, 0.22, M.stoneDark, s * 5.3, yy + 0.83, -11.95);
    }
    // arched dark doorway below the dais
    tbox(cg, 3.2, 4.0, 0.25, M.darkStone, 0, 2.4, -11.9);
    cyl(cg, 1.6, 1.6, 0.25, 20, M.darkStone, 0, 4.4, -11.9, { rx: Math.PI / 2, cast: false });
    addBoxCollider(ctx.colliders, CASTLE.x, CASTLE.z - 15.0, 6.9, 3.25);

    // Throne dais and canopy with the Ashen Crown
    tbox(cg, 11.2, 0.36, 6.2, M.stoneDark, 0, 0.18, -9.15, { tile: 2.6 });
    tbox(cg, 4.6, 0.12, 0.9, M.stone, 0, 0.06, -5.85, { tile: 1.6 });
    tbox(cg, 4.0, 0.24, 0.9, M.stone, 0, 0.12, -6.2, { tile: 1.6 });
    for (const sx of [-4.6, 4.6]) for (const sz of [-11.7, -6.8]) {
      cyl(cg, 0.34, 0.4, 5.4, 10, M.stone, sx, 2.7, sz);
      tbox(cg, 0.9, 0.25, 0.9, M.stoneDark, sx, 5.45, sz);
      tbox(cg, 0.85, 0.22, 0.85, M.gold, sx, 0.55, sz);
      addCircleCollider(ctx.colliders, CASTLE.x + sx, CASTLE.z + sz, 0.58);
    }
    tbox(cg, 11.2, 0.35, 6.8, M.roofSlate, 0, 5.72, -9.15, { tile: 2 });
    // pitched canopy roof
    {
      const w = 11.8, d = 6.8, wallTop = 5.9, roofH = 2.1, ov = 0.45;
      const ang = Math.atan2(roofH, d / 2), Lr = (d / 2 + ov) / Math.cos(ang), czr = (d / 2 + ov) / 2, cyr = wallTop + roofH - Math.sin(ang) * Lr / 2;
      tbox(cg, w, 0.22, Lr, M.roofSlate, 0, cyr, -9.15 + czr, { rx: ang, tile: 2.3 });
      tbox(cg, w, 0.22, Lr, M.roofSlate, 0, cyr, -9.15 - czr, { rx: -ang, tile: 2.3 });
      tbox(cg, w + 0.1, 0.2, 0.3, M.woodDark, 0, wallTop + roofH + 0.1, -9.15);
    }
    // pedestal + crown
    const pedZ = -6.95;
    tbox(cg, 1.15, 1.2, 1.15, M.stone, 0, 0.36 + 0.6, pedZ, { tile: 1.2 });
    tbox(cg, 1.36, 0.16, 1.36, M.gold, 0, 0.36 + 1.22, pedZ);
    tbox(cg, 1.28, 2.0, 1.28, M.stoneDark, 0, 0.18, -7.0, { tile: 1.2 });
    const crown = new THREE.Group(); crown.position.set(0, 0.36 + 1.3, pedZ); cg.add(crown);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xf0c768, emissive: 0xffb84a, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.9 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.3, 12, 1, true), crownMat); band.position.y = 0.2; crown.add(band);
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, i % 2 ? 0.42 : 0.56, 4), crownMat);
      spike.position.set(Math.cos(a) * 0.44, 0.55 + (i % 2 ? 0.0 : 0.08), Math.sin(a) * 0.44); crown.add(spike);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshStandardMaterial({ color: 0x9a2a3a, emissive: 0x7a1526, emissiveIntensity: 0.6, roughness: 0.2 }));
      gem.position.set(Math.cos(a) * 0.48, 0.2, Math.sin(a) * 0.48); crown.add(gem);
    }
    cyl(crown, 0.46, 0.46, 0.07, 12, crownMat, 0, 0.04, 0);
    const crownGlow = addGlowSprite(crown, 0, 0.4, 0, 0xffc56a, 3.6, { opacity: 0.55 });
    ctx.crown = { group: crown, worldPos: new THREE.Vector3(CASTLE.x, CASTLE.h + 0.36 + 1.7, CASTLE.z + pedZ), glow: crownGlow };
    // glowing runes on dais step
    for (const s of [-1, 1]) {
      cyl(cg, 0.17, 0.17, 6.8, 6, M.rune, s * 5.2, 0.1, -9.1, { rx: Math.PI / 2, cast: false });
    }

    // Braziers
    function brazier(lx, lz, scale = 0.8, intensity = 36, dist = 20) {
      const wy = heightAt(CASTLE.x + lx, CASTLE.z + lz);
      const base = CASTLE.h;
      // local ground is flat; brazier fully inside flat plateau
      cyl(cg, 0.42, 0.56, 1.0, 8, M.stoneDark, lx, 0.5, lz);
      cyl(cg, 0.78, 0.46, 0.38, 10, M.iron, lx, 1.18, lz);
      addFire(cg, lx, 1.28, lz, scale, intensity, dist);
      addCircleCollider(ctx.colliders, CASTLE.x + lx, CASTLE.z + lz, 0.72);
    }
    brazier(-6.8, 7.2, 0.8, 38, 20);
    brazier(6.8, 7.2, 0.8, 38, 20);
    brazier(-5.9, -4.4, 0.62, 28, 16);
    brazier(5.9, -4.4, 0.62, 28, 16);

    // courtyard dressing (east side, clear of the duel ground)
    makeCrate(cg, 14.6, 0.05, 9.8, 0.9, 0.2); makeCrate(cg, 14.9, 0.05, 11.0, 0.8, 0.5); makeBarrel(cg, 15.3, 0.05, 8.6, 1.0);
    makeBarrel(cg, 13.6, 0.05, 8.2, 0.85);
    addCircleCollider(ctx.colliders, CASTLE.x + 14.7, CASTLE.z + 9.8, 1.4);
    // banners on the inner north wall
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.8), M.bannerDark);
      b.position.set(s * 11.4, 4.4, -17.12); cg.add(b);
    }
  }

  // ── Treasure chests ───────────────────────────────────────────────────────
  function makeChest(id, x, z, rot, loot) {
    const y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; ctx.root.add(g);
    tbox(g, 1.2, 0.62, 0.78, M.woodDark, 0, 0.36, 0, { tile: 1.2 });
    for (const sx of [-0.45, 0.45]) tbox(g, 0.12, 0.66, 0.83, M.iron, sx, 0.36, 0, { tile: 1 });
    const lid = new THREE.Group(); lid.position.set(0, 0.68, -0.39); g.add(lid);
    tbox(lid, 1.22, 0.28, 0.8, M.wood, 0, 0.14, 0.39, { tile: 1.2 });
    for (const sx of [-0.45, 0.45]) tbox(lid, 0.12, 0.32, 0.85, M.iron, sx, 0.14, 0.39, { tile: 1 });
    tbox(lid, 1.26, 0.08, 0.84, M.iron, 0, 0.29, 0.39);
    tbox(g, 0.2, 0.24, 0.1, M.gold, 0, 0.62, 0.42);
    sphere(g, 0.045, M.darkStone, 0, 0.62, 0.48, 1, 1, 1, { ws: 6, hs: 5 });
    g.userData.glow = addGlowSprite(g, 0, 0.75, 0, 0xffc76a, 2.2, { opacity: 0.2 });
    addBoxCollider(ctx.colliders, x, z, 0.72, 0.52, rot);
    ctx.chests.push({ id, x, y, z, group: g, lid, loot, opened: false });
  }
  makeChest('ruins', RUINS.x + 4.8, RUINS.z - 2.6, -1.05, { gold: 35, potions: 1, text: 'A crumbling offering box' });
  makeChest('camp', CAMP.x + 5.0, CAMP.z - 3.1, -0.6, { gold: 40, potions: 1, text: "The bandits' strongbox" });
  makeChest('mill', WINDMILL.x - 4.4, WINDMILL.z + 3.4, 0.8, { gold: 25, potions: 1, text: "The miller's hiding place" });
  makeChest('dock', DOCK.x + 3.2, DOCK.z - 3.0, 0.3, { gold: 20, potions: 1, text: 'A fisherman\'s chest' });
  // small chest glow hints (ember motes) so explorers notice them
  ctx.chestGlowTex = glowTex;

  // ── Nature: forests, meadows, rocks, clouds, fireflies ────────────────────
  {
    const blockedZones = [
      { x: VILLAGE.x, z: VILLAGE.z, r: 33 }, { x: CASTLE.x, z: CASTLE.z, r: 48 },
      { x: CAMP.x, z: CAMP.z, r: 19.5 }, { x: RUINS.x, z: RUINS.z, r: 18 },
      { x: WINDMILL.x, z: WINDMILL.z, r: 11.5 }, { x: LAKE.x, z: LAKE.z, r: 39.5 },
    ];
    function zoneDist(x, z) {
      let m = Infinity;
      for (const b of blockedZones) { const d = Math.hypot(x - b.x, z - b.z) - b.r; if (d < m) m = d; }
      return m;
    }
    function slopeAt(x, z) {
      const e = 1.2, h = heightAt(x, z);
      return Math.hypot(heightAt(x + e, z) - h, heightAt(x, z + e) - h) / e;
    }
    function baseAllowed(x, z, margin = 0) {
      if (Math.hypot(x, z) > 154) return false;
      if (zoneDist(x, z) < margin) return false;
      if (distanceToPaths(x, z) < 3.2 + margin) return false;
      if (heightAt(x, z) < WATER_Y + 1.2) return false;
      if (slopeAt(x, z) > 0.72) return false;
      if (Math.abs(x - CASTLE.x) < 19.5 && Math.abs(z - CASTLE.z) < 19.5) return false;
      return true;
    }
    function insideCollider(x, z, pad = 0.4) {
      for (const c of ctx.colliders) {
        if (c.type === 'circle') { if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true; }
        else {
          const dx = x - c.x, dz = z - c.z, cs = Math.cos(-c.rot), sn = Math.sin(-c.rot);
          const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
          if (Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad) return true;
        }
      }
      return false;
    }
    function forestDensity(x, z) {
      let d = smoothstep(-0.08, 0.3, fbm(x * 0.017 + 4, z * 0.017 - 2, 3, 900));
      if (x > 20 && z > 24) d = Math.max(d, 0.92);           // Hollow Wood
      if (x > 26 && z < -6 && z > -78) d = Math.max(d, 0.8); // eastern woods
      if (x < -32 && z > 8 && z < 80) d = Math.max(d, 0.62); // western copses
      if (x < -35 && z < -15) d = Math.max(d, 0.45);
      d = Math.max(d, Math.max(0, 1 - Math.abs(zoneDist(x, z) - 10) / 10) * 0.38);
      return d;
    }

    // ── Trees ──
    const pineTrunkGeo = new THREE.CylinderGeometry(0.25, 0.46, 4.4, 6); pineTrunkGeo.translate(0, 2.2, 0);
    const c1 = new THREE.ConeGeometry(2.05, 3.7, 7); c1.translate(0, 5.0, 0);
    const c2 = new THREE.ConeGeometry(1.62, 3.2, 7); c2.translate(0, 7.05, 0);
    const c3 = new THREE.ConeGeometry(1.08, 2.7, 7); c3.translate(0, 8.85, 0);
    const pineCrownGeo = mergeGeometries([c1, c2, c3]);
    const broadTrunkGeo = new THREE.CylinderGeometry(0.3, 0.56, 4.8, 6); broadTrunkGeo.translate(0, 2.4, 0);
    const b1 = new THREE.IcosahedronGeometry(1.85, 1); b1.translate(0, 6.0, 0);
    const b2 = new THREE.IcosahedronGeometry(1.4, 1); b2.translate(1.3, 5.45, 0.25);
    const b3 = new THREE.IcosahedronGeometry(1.3, 1); b3.translate(-1.25, 5.5, -0.3);
    const b4 = new THREE.IcosahedronGeometry(1.25, 1); b4.translate(0.2, 7.05, -0.35);
    const broadCrownGeo = mergeGeometries([b1, b2, b3, b4]);
    const trunkMat = new THREE.MeshStandardMaterial({ map: M.T.bark, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, flatShading: true });
    const pines = [], broads = [];
    const pineCols = [0x2f5a3f, 0x376647, 0x274f3c, 0x3e6e49, 0x2c5548];
    const broadCols = [0x4f7d3c, 0x5d8941, 0x6e8f43, 0x4b7439, 0x7c8c40, 0xb2873a, 0xc07a35, 0xa65d33, 0x9a6a38];
    // feature trees placed by hand near the village fringe
    const handTrees = [[-27.5, 11.5, 'b'], [27.0, 10.5, 'b'], [-25.5, 32.0, 'p'], [4.5, 40.0, 'b'], [-37.5, 12.5, 'p'], [34.0, 4.0, 'b']];
    for (const [tx, tz, kind] of handTrees) {
      const h = heightAt(tx, tz), s = 1.0 + rng() * 0.25;
      if (kind === 'p') pines.push({ x: tx, z: tz, y: h - 0.1, s, rot: rng() * TAU, c: pineCols[Math.floor(rng() * pineCols.length)] });
      else broads.push({ x: tx, z: tz, y: h - 0.1, s: s * 0.92, rot: rng() * TAU, c: broadCols[Math.floor(rng() * broadCols.length)] });
      addCircleCollider(ctx.colliders, tx, tz, 0.62 * s);
    }
    let attempts = 0;
    while (pines.length + broads.length < 470 && attempts++ < 14000) {
      const x = rng.range(-150, 150), z = rng.range(-150, 150);
      if (!baseAllowed(x, z, 1.2)) continue;
      const dens = forestDensity(x, z);
      if (rng() > dens * 0.78) continue;
      const h = heightAt(x, z);
      const s = 0.78 + rng() * 0.58;
      if (insideCollider(x, z, 0.6)) continue;
      // keep the camp's approach lane readable
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 24 && z > -40) continue;
      const pineChance = clamp(0.25 + smoothstep(16, 38, h) * 0.55 + (x < -20 ? 0.12 : 0) - (x > 20 && z > 25 ? 0.15 : 0), 0.05, 0.9);
      if (rng() < pineChance) {
        pines.push({ x, z, y: h - 0.12, s, rot: rng() * TAU, c: pineCols[Math.floor(rng() * pineCols.length)] });
      } else {
        const roll = rng();
        let c;
        if (roll < 0.78) c = broadCols[Math.floor(rng() * 5)];
        else if (roll < 0.93) c = rng() < 0.5 ? 0xb2873a : 0xc07a35;
        else c = rng() < 0.5 ? 0xa65d33 : 0x9a6a38;
        broads.push({ x, z, y: h - 0.12, s: s * 0.94, rot: rng() * TAU, c });
      }
      addCircleCollider(ctx.colliders, x, z, 0.62 * s);
    }
    function buildTreeInstances(list, trunkGeo, crownGeo) {
      const n = list.length;
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
      const crowns = new THREE.InstancedMesh(crownGeo, leafMat, n);
      trunks.castShadow = true; crowns.castShadow = true; crowns.receiveShadow = true;
      const dummy = new THREE.Object3D(), col = new THREE.Color();
      list.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s * (0.92 + ((i * 37) % 23) / 100), t.s); dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix); crowns.setMatrixAt(i, dummy.matrix);
        col.setHex(t.c); col.offsetHSL(0, 0, (((i * 53) % 13) - 6) * 0.008); crowns.setColorAt(i, col);
        col.setHex(0xffffff); col.offsetHSL(0, 0, (((i * 29) % 9) - 4) * 0.02); trunks.setColorAt(i, col);
      });
      trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
      if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.frustumCulled = false; crowns.frustumCulled = false;
      ctx.root.add(trunks, crowns);
    }
    buildTreeInstances(pines, pineTrunkGeo, pineCrownGeo);
    buildTreeInstances(broads, broadTrunkGeo, broadCrownGeo);
    ctx.treeCount = pines.length + broads.length;

    // ── Bushes ──
    {
      const bg = mergeGeometries([
        new THREE.IcosahedronGeometry(0.95, 1).translate(0, 0.62, 0),
        new THREE.IcosahedronGeometry(0.7, 1).translate(0.72, 0.48, 0.1),
        new THREE.IcosahedronGeometry(0.62, 1).translate(-0.62, 0.45, -0.15),
      ]);
      const N = 130; const bushes = new THREE.InstancedMesh(bg, leafMat.clone(), N);
      bushes.castShadow = true; bushes.receiveShadow = true;
      const dummy = new THREE.Object3D(), col = new THREE.Color();
      let placed = 0, tries = 0;
      while (placed < N && tries++ < 3000) {
        const x = rng.range(-120, 120), z = rng.range(-120, 120);
        if (!baseAllowed(x, z, 0.5)) continue;
        if (zoneDist(x, z) > 26 && rng() < 0.5) continue;
        if (insideCollider(x, z, 0.8)) continue;
        const s = 0.7 + rng() * 1.0;
        dummy.position.set(x, heightAt(x, z) - 0.08, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.set(s, s * (0.75 + rng() * 0.3), s); dummy.updateMatrix();
        bushes.setMatrixAt(placed, dummy.matrix);
        col.setHex(rng() < 0.25 ? 0x7a8a3e : (rng() < 0.5 ? 0x466b37 : 0x557a3c)); col.offsetHSL(0, 0, (rng() - 0.5) * 0.07); bushes.setColorAt(placed, col);
        placed++;
      }
      bushes.count = placed; bushes.frustumCulled = false; ctx.root.add(bushes);
    }

    // ── Rocks ──
    {
      const rg = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
      const N = 110; const rocks = new THREE.InstancedMesh(rg, rockMat, N);
      rocks.castShadow = true; rocks.receiveShadow = true;
      const dummy = new THREE.Object3D(), col = new THREE.Color();
      let placed = 0, tries = 0;
      // boulders around the ruins and mountain fringe first
      while (placed < N && tries++ < 5000) {
        const x = rng.range(-148, 148), z = rng.range(-148, 148);
        if (!baseAllowed(x, z, 0.2)) continue;
        if (insideCollider(x, z, 1.2)) continue;
        if (rng() > 0.42 && zoneDist(x, z) > 22) continue;
        const s = 0.35 + Math.pow(rng(), 2.2) * 2.2;
        dummy.position.set(x, heightAt(x, z) + s * 0.22, z);
        dummy.rotation.set(rng() * TAU, rng() * TAU, rng() * TAU);
        dummy.scale.set(s * (0.8 + rng() * 0.5), s * (0.55 + rng() * 0.5), s * (0.8 + rng() * 0.5)); dummy.updateMatrix();
        rocks.setMatrixAt(placed, dummy.matrix);
        col.setHex(rng() < 0.3 ? 0x70726b : 0x8a8a81); col.offsetHSL(0, 0, (rng() - 0.5) * 0.08); rocks.setColorAt(placed, col);
        if (s > 1.15 && zoneDist(x, z) > 2) addCircleCollider(ctx.colliders, x, z, s * 0.72);
        placed++;
      }
      rocks.count = placed; rocks.frustumCulled = false; ctx.root.add(rocks);
    }

    // ── Grass, flowers, reeds ──
    {
      const blade = (rx, rz, len) => { const c = new THREE.ConeGeometry(0.075, len, 4); c.translate(0, len / 2, 0); c.rotateZ(rz); c.rotateX(rx); return c; };
      const grassGeo = mergeGeometries([blade(0.12, 0.1, 0.8), blade(-0.18, -0.26, 0.65).translate(0.12, 0, 0.05), blade(0.1, 0.32, 0.72).translate(-0.12, 0, -0.04), blade(0.24, -0.05, 0.55).translate(0.02, 0, 0.14)]);
      const N = 2300; const grass = new THREE.InstancedMesh(grassGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), N);
      grass.receiveShadow = true;
      const dummy = new THREE.Object3D(), col = new THREE.Color();
      const grassCols = [0x6f9c48, 0x7fa64c, 0x5c8a42, 0x93a552, 0xa7a258, 0x829a48];
      let placed = 0, tries = 0;
      while (placed < N && tries++ < 18000) {
        const x = rng.range(-140, 140), z = rng.range(-140, 140);
        if (zoneDist(x, z) < 0.5) continue;
        if (distanceToPaths(x, z) < 1.8) continue;
        if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 12.2) continue;
        if (Math.abs(x - CASTLE.x) < 18.5 && Math.abs(z - CASTLE.z) < 18.5) continue;
        if (Math.hypot(x - CAMP.x, z - CAMP.z) < 10.5 || Math.hypot(x - RUINS.x, z - RUINS.z) < 8.5) continue;
        const h = heightAt(x, z);
        if (h < WATER_Y + 0.9 || h > 44) continue;
        if (insideCollider(x, z, 0.3)) continue;
        // denser in the village vale and meadows
        const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
        if (dv > 50 && rng() < 0.62) continue;
        if (slopeAt(x, z) > 0.6) continue;
        const s = 0.65 + rng() * 0.8;
        dummy.position.set(x, h - 0.05, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.set(s, s * (0.8 + rng() * 0.5), s); dummy.updateMatrix();
        grass.setMatrixAt(placed, dummy.matrix);
        col.setHex(grassCols[Math.floor(rng() * grassCols.length)]); col.offsetHSL(0, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.06); grass.setColorAt(placed, col);
        placed++;
      }
      grass.count = placed; grass.frustumCulled = false; ctx.root.add(grass);

      // wildflowers
      const NF = 260;
      const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.035, 0.5, 4).translate(0, 0.25, 0), new THREE.MeshStandardMaterial({ color: 0x4f7d3c, roughness: 1 }), NF);
      const heads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.11, 0).translate(0, 0.52, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }), NF);
      const fCols = [0xf1e6c8, 0xf2cc55, 0xb87bd6, 0xe47b7b, 0x7fa8e8, 0xffffff, 0xf0a742];
      let fp = 0; tries = 0;
      while (fp < NF && tries++ < 6000) {
        const x = rng.range(-115, 115), z = rng.range(-115, 115);
        if (zoneDist(x, z) < 2) continue;
        if (distanceToPaths(x, z) < 2.2) continue;
        if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 12.5) continue;
        if (h0Bad(x, z)) continue;
        if (insideCollider(x, z, 0.2)) continue;
        const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
        if (dv > 42 && rng() < 0.5) continue;
        const h = heightAt(x, z), s = 0.8 + rng() * 0.7;
        dummy.position.set(x, h, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
        stems.setMatrixAt(fp, dummy.matrix); heads.setMatrixAt(fp, dummy.matrix);
        col.setHex(fCols[Math.floor(rng() * fCols.length)]); heads.setColorAt(fp, col);
        fp++;
      }
      stems.count = heads.count = fp; stems.frustumCulled = heads.frustumCulled = false; ctx.root.add(stems, heads);
      function h0Bad(x, z) { const h = heightAt(x, z); return h < WATER_Y + 1.0 || h > 34 || slopeAt(x, z) > 0.55; }

      // reeds around Mirrormere
      const reedGeo = mergeGeometries([
        new THREE.CylinderGeometry(0.035, 0.055, 2.0, 4).translate(0, 1.0, 0),
        new THREE.CylinderGeometry(0.03, 0.05, 1.6, 4).translate(0, 0.8, 0).rotateZ(0.18).translate(0.16, 0, 0.05),
        new THREE.CylinderGeometry(0.03, 0.045, 1.75, 4).translate(0, 0.875, 0).rotateZ(-0.15).translate(-0.14, 0, -0.04),
      ]);
      const reedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
      const reedN = 240; const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedN);
      let rp = 0; tries = 0;
      while (rp < reedN && tries++ < 5000) {
        const a = rng() * TAU, rr = 31 + rng() * 8.5;
        const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
        const h = heightAt(x, z);
        if (h < WATER_Y - 1.3 || h > WATER_Y + 0.75) continue;
        if (Math.hypot(x - DOCK.x, z - DOCK.z) < 7) continue;
        const s = 0.7 + rng() * 0.8;
        dummy.position.set(x, Math.max(h, WATER_Y - 0.5) - 0.08, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.set(s, s, s); dummy.updateMatrix();
        reeds.setMatrixAt(rp, dummy.matrix);
        col.setHex(rng() < 0.5 ? 0x7a8242 : 0x9b8c4b); col.offsetHSL(0, 0, (rng() - 0.5) * 0.06); reeds.setColorAt(rp, col);
        rp++;
      }
      reeds.count = rp; reeds.frustumCulled = false; ctx.root.add(reeds);
    }

    // ── Clouds ──
    const cloudGroupCount = 16, perCloud = 4, cloudN = cloudGroupCount * perCloud;
    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false, flatShading: true, depthWrite: false });
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudN);
    clouds.frustumCulled = false; clouds.renderOrder = -5; ctx.root.add(clouds);
    const cloudClusters = [];
    for (let i = 0; i < cloudGroupCount; i++) {
      const cluster = { x: rng.range(-280, 280), y: 72 + rng() * 34, z: rng.range(-300, 260), speed: 0.7 + rng() * 0.9, blobs: [] };
      for (let j = 0; j < perCloud; j++) {
        cluster.blobs.push({ dx: (j - 1.5) * (10 + rng() * 4), dy: (rng() - 0.5) * 3.5, dz: (rng() - 0.5) * 11, sx: 9 + rng() * 8, sy: 3.2 + rng() * 2.6, sz: 7 + rng() * 5 });
      }
      cloudClusters.push(cluster);
    }
    ctx.clouds = { mesh: clouds, mat: cloudMat, clusters: cloudClusters, dummy };

    // ── Fireflies ──
    const FF = 170;
    const ffPos = new Float32Array(FF * 3), ffBase = [];
    let ffi = 0, ftries = 0;
    while (ffi < FF && ftries++ < 3000) {
      const x = rng.range(-110, 110), z = rng.range(-110, 110);
      if (zoneDist(x, z) < 1) continue;
      const h = heightAt(x, z);
      if (h < WATER_Y + 0.8 || h > 36) continue;
      const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
      if (dv > 60 && rng() < 0.5) continue;
      const y = Math.max(h, WATER_Y) + 0.8 + rng() * 2.8;
      ffBase.push({ x, y, z, ph: rng() * TAU, sp: 0.3 + rng() * 0.6 });
      ffPos[ffi * 3] = x; ffPos[ffi * 3 + 1] = y; ffPos[ffi * 3 + 2] = z; ffi++;
    }
    const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffe27a, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const fireflies = new THREE.Points(ffGeo, ffMat); fireflies.frustumCulled = false; ctx.root.add(fireflies);
    ctx.fireflies = { points: fireflies, mat: ffMat, base: ffBase, count: ffi };
  }

  // ── World update ──────────────────────────────────────────────────────────
  const tmpColor = new THREE.Color();
  let cloudInit = false;
  function update(dt, elapsed, env) {
    const night = env?.night ?? 0;
    M.window.emissiveIntensity = lerp(0.2, 2.6, night);
    if (ctx.windmill) ctx.windmill.blades.rotation.z -= dt * 0.52;
    const lampOn = smoothstep(0.12, 0.75, night);
    for (const l of ctx.lanterns) {
      if (l.light) l.light.intensity = 26 * lampOn;
      l.sprite.material.opacity = 0.78 * lampOn;
    }
    for (const f of ctx.flames) {
      const s = f.base;
      const fl = 0.88 + 0.12 * Math.sin(elapsed * 13 + f.phase) + 0.05 * Math.sin(elapsed * 29 + f.phase * 1.7);
      f.outer.scale.set(0.9 + 0.1 * Math.sin(elapsed * 9 + f.phase), fl * 1.05, 0.9 + 0.1 * Math.cos(elapsed * 8 + f.phase));
      f.inner.scale.set(1, 0.85 + 0.25 * Math.sin(elapsed * 17 + f.phase), 1);
      f.side.rotation.z = Math.sin(elapsed * 10 + f.phase) * 0.22; f.side.rotation.x = Math.cos(elapsed * 8 + f.phase) * 0.16;
      f.light.intensity = f.intensity * fl * lerp(0.72, 1.0, night);
      f.glow.material.opacity = (0.5 + 0.12 * Math.sin(elapsed * 11 + f.phase)) * lerp(0.6, 1.0, night);
      f.light.position.x = Math.sin(elapsed * 7 + f.phase) * 0.08;
    }
    if (ctx.ruinGlow) ctx.ruinGlow.material.opacity = lerp(0.22, 0.7, night) + 0.08 * Math.sin(elapsed * 2.2);
    if (ctx.crown && !ctx.crown.claimed) {
      ctx.crown.group.rotation.y = Math.sin(elapsed * 0.6) * 0.25;
      ctx.crown.glow.material.opacity = lerp(0.35, 0.7, night) + 0.12 * Math.sin(elapsed * 2.6);
      ctx.crown.group.position.y = 0.36 + 1.3 + Math.sin(elapsed * 1.4) * 0.045;
    }
    if (ctx.clouds) {
      const { mesh, mat, clusters, dummy } = ctx.clouds;
      let idx = 0;
      for (const c of clusters) {
        c.x += c.speed * dt * 2.0;
        if (c.x > 310) c.x = -310;
        for (const b of c.blobs) {
          dummy.position.set(c.x + b.dx, c.y + b.dy, c.z + b.dz);
          dummy.rotation.set(0, 0, 0); dummy.scale.set(b.sx, b.sy, b.sz); dummy.updateMatrix();
          mesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      mat.color.copy(M.window.color).setHex(0xffffff).lerp(tmpColor.setHex(0xf2b58e), 0.35).lerp(tmpColor.setHex(0x27345c), night * 0.85);
      mat.opacity = lerp(0.82, 0.56, night);
    }
    if (ctx.fireflies) {
      const { mat, base, count, points } = ctx.fireflies;
      mat.opacity = Math.pow(night, 1.4) * 0.95;
      if (night > 0.05) {
        const arr = points.geometry.attributes.position.array;
        for (let i = 0; i < count; i++) {
          const b = base[i];
          arr[i * 3] = b.x + Math.sin(elapsed * b.sp + b.ph) * 1.6;
          arr[i * 3 + 1] = b.y + Math.sin(elapsed * b.sp * 1.7 + b.ph * 2.0) * 0.6;
          arr[i * 3 + 2] = b.z + Math.cos(elapsed * b.sp * 0.8 + b.ph) * 1.6;
        }
        points.geometry.attributes.position.needsUpdate = true;
      }
    }
    // resting glow around unopened chests
    for (const c of ctx.chests) {
      if (!c.opened && c.group.userData.glow) {
        c.group.userData.glow.material.opacity = (0.18 + 0.1 * Math.sin(elapsed * 2.4 + c.x)) * (0.5 + night * 0.7);
      }
    }
  }

  return {
    update, ctx, colliders: ctx.colliders, root: ctx.root,
    chests: ctx.chests, crown: ctx.crown, castleGate: ctx.castleGate, dock: ctx.dock,
    windmill: ctx.windmill, flames: ctx.flames, treeCount: ctx.treeCount || 0,
  };
}
