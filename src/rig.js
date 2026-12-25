import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU } from './utils.js';

// Builds stylised, fully articulated low-poly characters from primitives.
// All characters face +Z. Origin is at the soles of the feet.

function makeRigMaterials() {
  const mats = [];
  const mk = (color, o = {}) => {
    const m = new THREE.MeshStandardMaterial({
      color, roughness: o.rough ?? 0.82, metalness: o.metal ?? 0.0,
      flatShading: o.flat ?? false, side: o.side ?? THREE.FrontSide,
    });
    if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveI ?? 1; }
    m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEmissiveI = m.emissiveIntensity;
    if (o.flash !== false) mats.push(m);
    return m;
  };
  return { mk, mats };
}

function part(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  parent.add(m); return m;
}

function swordBlade(len, width, thick, mat) {
  // Diamond-cross-section tapering blade along +Y, base at y=0.15
  const geo = new THREE.CylinderGeometry(0.012, width, len, 4, 1);
  geo.scale(1, 1, thick / width);
  geo.translate(0, 0.15 + len / 2, 0);
  return geo;
}

function buildWeapon(kind, mk, colors, quality = 1) {
  const g = new THREE.Group();
  const wood = mk(0x5a3b25, { rough: 0.85 });
  const steel = mk(kind === 'greatsword' ? 0x5d606c : 0xc5ced9, { metal: 0.85, rough: 0.3 });
  const gold = mk(colors.gold, { metal: 0.8, rough: 0.35 });
  const dark = mk(0x292b31, { metal: 0.5, rough: 0.6 });
  if (kind === 'sword' || kind === 'greatsword') {
    const s = kind === 'greatsword' ? 1.55 : 1.0;
    part(g, new THREE.CylinderGeometry(0.045 * s, 0.05 * s, 0.34 * s, 6), wood, 0, -0.02, 0);
    part(g, new THREE.SphereGeometry(0.075 * s, 7, 5), gold, 0, -0.22 * s, 0);
    part(g, new THREE.BoxGeometry(0.42 * s, 0.075 * s, 0.1 * s), kind === 'greatsword' ? dark : gold, 0, 0.17 * s, 0);
    const blade = part(g, swordBlade((kind === 'greatsword' ? 1.35 : 1.15) * quality, 0.095 * s, 0.036 * s, steel), steel, 0, 0, 0);
    if (kind === 'greatsword') {
      const edge = mk(0xff4b3a, { emissive: 0xff2a1a, emissiveI: 1.6, rough: 0.4, metal: 0.2, flash: false });
      part(g, new THREE.BoxGeometry(0.022, 1.05, 0.02), edge, 0, 0.87, 0.03, { cast: false });
      part(g, new THREE.BoxGeometry(0.022, 1.05, 0.02), edge, 0, 0.87, -0.03, { cast: false });
    }
    g.userData.tip = kind === 'greatsword' ? 2.1 : 1.75;
  } else if (kind === 'axe') {
    part(g, new THREE.CylinderGeometry(0.045, 0.055, 1.28, 6), wood, 0, 0.3, 0);
    part(g, new THREE.BoxGeometry(0.07, 0.45, 0.5), steel, 0, 0.86, 0.19);
    part(g, new THREE.ConeGeometry(0.25, 0.38, 4), steel, 0, 0.86, 0.54, { rx: Math.PI / 2, ry: Math.PI / 4 });
    part(g, new THREE.CylinderGeometry(0.08, 0.08, 0.18, 6), dark, 0, 0.64, 0);
    g.userData.tip = 1.2;
  } else if (kind === 'hammer') {
    part(g, new THREE.CylinderGeometry(0.05, 0.055, 0.95, 6), wood, 0, 0.3, 0);
    part(g, new THREE.BoxGeometry(0.32, 0.26, 0.52), dark, 0, 0.78, 0.02);
    part(g, new THREE.BoxGeometry(0.34, 0.1, 0.2), steel, 0, 0.78, 0.02);
    g.userData.tip = 1.0;
  } else if (kind === 'staff') {
    part(g, new THREE.CylinderGeometry(0.05, 0.065, 2.25, 6), wood, 0, 0.25, 0);
    part(g, new THREE.TorusGeometry(0.16, 0.045, 6, 12), gold, 0, 1.45, 0);
    const crystal = mk(0x7fd8ff, { emissive: 0x35a8ff, emissiveI: 1.6, rough: 0.2, flash: false });
    part(g, new THREE.OctahedronGeometry(0.17, 0), crystal, 0, 1.45, 0);
    g.userData.tip = 1.7;
  } else if (kind === 'pitchfork') {
    part(g, new THREE.CylinderGeometry(0.045, 0.06, 2.3, 6), wood, 0, 0.3, 0);
    part(g, new THREE.BoxGeometry(0.52, 0.07, 0.07), dark, 0, 1.45, 0);
    for (const dx of [-0.22, 0, 0.22]) part(g, new THREE.ConeGeometry(0.045, 0.42, 5), dark, dx, 1.67, 0);
    g.userData.tip = 1.9;
  }
  return g;
}

export function createHumanoid(opts = {}) {
  const {
    style = 'knight', scale = 1, weapon = 'sword', shield = false, cape = false, great = false,
    skin = 0xd7a47b, primary = 0x315a8d, secondary = 0xaebbc9, accent = 0xd9b25a,
    pants = 0x3c3a3e, boots = 0x3b2a20, capeColor = 0x8d2a2c, hair = 0x4b3324,
  } = opts;
  const { mk, mats } = makeRigMaterials();
  const colors = { gold: accent };
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);

  const clothRough = 0.92, armorRough = 0.36;
  const skinM = mk(skin, { rough: 0.78 });
  const primaryM = style === 'knight' || style === 'boss'
    ? mk(primary, { rough: armorRough, metal: 0.55 })
    : mk(primary, { rough: clothRough });
  const secondaryM = style === 'knight' || style === 'boss'
    ? mk(secondary, { rough: 0.34, metal: 0.8 })
    : mk(secondary, { rough: clothRough });
  const accentM = mk(accent, { rough: 0.5, metal: style === 'knight' || style === 'boss' ? 0.6 : 0.1 });
  const darkM = mk(pants, { rough: 0.9 });
  const bootM = mk(boots, { rough: 0.85 });
  const leatherM = mk(0x5b3c27, { rough: 0.85 });
  const capeM = mk(capeColor, { rough: 0.95, side: THREE.DoubleSide });

  // ── Legs ──
  function makeLeg(side) {
    const leg = new THREE.Group(); leg.position.set(side * 0.19, 1.02, 0); group.add(leg);
    part(leg, new THREE.CylinderGeometry(0.15, 0.13, 0.52, 6), darkM, 0, -0.26, 0);
    part(leg, new THREE.SphereGeometry(0.14, 7, 5), style === 'knight' || style === 'boss' ? secondaryM : darkM, 0, -0.5, 0.02);
    part(leg, new THREE.CylinderGeometry(0.13, 0.115, 0.44, 6), style === 'knight' || style === 'boss' ? secondaryM : bootM, 0, -0.73, 0);
    part(leg, new THREE.BoxGeometry(0.25, 0.17, 0.42), bootM, 0, -0.955, 0.07);
    return leg;
  }
  const legL = makeLeg(-1), legR = makeLeg(1);

  if (style === 'elder' || style === 'herbalist') {
    // long robe skirt
    const skirt = part(body, new THREE.CylinderGeometry(0.42, 0.68, 1.05, 9, 1, false), style === 'elder' ? primaryM : secondaryM, 0, 0.56, 0);
    skirt.scale.z = 0.82;
    const hem = part(body, new THREE.CylinderGeometry(0.69, 0.7, 0.1, 9, 1, true), accentM, 0, 0.08, 0); hem.scale.z = 0.82;
  }

  // ── Hips + torso ──
  part(body, new THREE.BoxGeometry(0.56, 0.26, 0.36), darkM, 0, 1.02, 0);
  const torso = part(body, new THREE.CylinderGeometry(0.45, 0.34, 0.84, 8), style === 'boss' ? secondaryM : (style === 'knight' ? secondaryM : primaryM), 0, 1.42, 0);
  torso.scale.z = 0.73;
  if (style === 'knight') {
    // blue tabard front and back, golden belt and sigil
    part(body, new THREE.BoxGeometry(0.42, 0.76, 0.06), primaryM, 0, 1.42, 0.285);
    part(body, new THREE.BoxGeometry(0.46, 0.76, 0.06), primaryM, 0, 1.42, -0.285);
    part(body, new THREE.BoxGeometry(0.66, 0.13, 0.44), accentM, 0, 1.06, 0);
    part(body, new THREE.BoxGeometry(0.2, 0.2, 0.05), accentM, 0, 1.5, 0.325, { rz: Math.PI / 4 });
    part(body, new THREE.BoxGeometry(0.34, 0.08, 0.06), accentM, 0, 1.83, 0.26);
  } else if (style === 'boss') {
    part(body, new THREE.BoxGeometry(0.62, 1.0, 0.44), secondaryM, 0, 1.42, 0).scale.z = 0.75;
    part(body, new THREE.BoxGeometry(0.26, 0.74, 0.06), primaryM, 0, 1.38, 0.31);
    part(body, new THREE.BoxGeometry(0.78, 0.15, 0.5), darkM, 0, 1.06, 0);
    part(body, new THREE.SphereGeometry(0.13, 8, 6), accentM, 0, 1.55, 0.34);
    // gauntlets / chest ridges
    for (const s of [-1, 1]) part(body, new THREE.BoxGeometry(0.06, 0.5, 0.08), accentM, s * 0.19, 1.58, 0.32, { rz: s * 0.2 });
  } else if (style === 'bandit') {
    // crossed leather straps, belt buckle
    part(body, new THREE.BoxGeometry(0.1, 0.95, 0.06), leatherM, 0, 1.43, 0.31, { rz: 0.6 });
    part(body, new THREE.BoxGeometry(0.1, 0.95, 0.06), leatherM, 0, 1.43, -0.31, { rz: -0.6 });
    part(body, new THREE.BoxGeometry(0.68, 0.12, 0.42), leatherM, 0, 1.05, 0);
    part(body, new THREE.BoxGeometry(0.14, 0.14, 0.08), accentM, 0, 1.05, 0.23);
    // fur collar
    part(body, new THREE.TorusGeometry(0.3, 0.1, 5, 10), secondaryM, 0, 1.8, 0, { rx: Math.PI / 2 });
  } else if (style === 'blacksmith') {
    part(body, new THREE.BoxGeometry(0.62, 0.95, 0.06), leatherM, 0, 1.34, 0.31);
    part(body, new THREE.BoxGeometry(0.7, 0.12, 0.44), leatherM, 0, 1.12, 0);
    part(body, new THREE.BoxGeometry(0.78, 0.2, 0.42), primaryM, 0, 1.74, 0);
  } else if (style === 'farmer') {
    part(body, new THREE.BoxGeometry(0.42, 0.68, 0.07), secondaryM, 0, 1.38, 0.29);
    part(body, new THREE.BoxGeometry(0.08, 0.55, 0.07), secondaryM, 0, 1.65, 0.3, { rz: 0.0 });
    for (const s of [-1, 1]) part(body, new THREE.BoxGeometry(0.1, 0.44, 0.07), secondaryM, s * 0.21, 1.72, 0.29, { rz: -s * 0.25 });
    part(body, new THREE.BoxGeometry(0.68, 0.11, 0.42), leatherM, 0, 1.05, 0);
  } else if (style === 'elder') {
    part(body, new THREE.BoxGeometry(0.09, 0.86, 0.06), accentM, 0, 1.42, 0.3);
    part(body, new THREE.BoxGeometry(0.68, 0.12, 0.42), accentM, 0, 1.06, 0);
  } else if (style === 'herbalist') {
    part(body, new THREE.BoxGeometry(0.16, 0.82, 0.06), accentM, 0, 1.43, 0.3);
    part(body, new THREE.BoxGeometry(0.68, 0.12, 0.42), leatherM, 0, 1.06, 0);
    part(body, new THREE.SphereGeometry(0.1, 7, 5), accentM, 0, 1.06, 0.24);
  }
  // neck
  part(body, new THREE.CylinderGeometry(0.11, 0.13, 0.16, 7), skinM, 0, 1.9, 0);

  // ── Head ──
  const head = new THREE.Group(); head.position.set(0, 2.12, 0); body.add(head);
  part(head, new THREE.SphereGeometry(0.235, 12, 9), skinM, 0, 0, 0.02).scale.set(0.95, 1.06, 0.95);
  // eyes
  const eyeM = mk(0x1d1714, { rough: 0.4, flash: false });
  for (const s of [-1, 1]) part(head, new THREE.SphereGeometry(0.032, 6, 5), eyeM, s * 0.088, 0.03, 0.21);
  // nose
  part(head, new THREE.BoxGeometry(0.055, 0.09, 0.07), skinM, 0, -0.02, 0.225);

  let plume = null, visor = null;
  if (style === 'knight') {
    const helmM = mk(secondary, { rough: 0.32, metal: 0.85 });
    const helm = part(head, new THREE.SphereGeometry(0.275, 12, 9, 0, TAU, 0, Math.PI * 0.62), helmM, 0, 0.085, 0.0);
    helm.scale.set(1, 1.02, 1.03);
    part(head, new THREE.BoxGeometry(0.34, 0.075, 0.08), mk(0x1a1c20, { rough: 0.6 }), 0, 0.025, 0.235);
    part(head, new THREE.BoxGeometry(0.05, 0.24, 0.06), helmM, 0, -0.06, 0.248);
    for (const s of [-1, 1]) part(head, new THREE.BoxGeometry(0.09, 0.24, 0.24), helmM, s * 0.225, -0.07, 0.06);
    part(head, new THREE.TorusGeometry(0.268, 0.035, 5, 14), accentM, 0, 0.02, 0.02, { rx: Math.PI / 2 });
    plume = new THREE.Group(); head.add(plume);
    const plumeM = mk(capeColor, { rough: 0.8 });
    for (let i = 0; i < 5; i++) {
      const sp = part(plume, new THREE.SphereGeometry(0.1 - i * 0.008, 7, 5), plumeM, 0, 0.25 + Math.sin(i * 0.7) * 0.06 - i * 0.035, 0.12 - i * 0.12);
      sp.scale.set(0.9, 1.15, 1.2);
    }
  } else if (style === 'boss') {
    const helmM = mk(0x24252c, { rough: 0.4, metal: 0.8 });
    part(head, new THREE.SphereGeometry(0.285, 12, 9), helmM, 0, 0.075, -0.01).scale.set(1, 1.0, 1.02);
    part(head, new THREE.BoxGeometry(0.38, 0.1, 0.1), mk(0x0f0f12, { rough: 0.6 }), 0, 0.0, 0.245);
    visor = mk(0xff3a26, { emissive: 0xff2a14, emissiveI: 2.4, flash: false });
    for (const s of [-1, 1]) part(head, new THREE.BoxGeometry(0.1, 0.045, 0.04), visor, s * 0.09, 0.0, 0.295, { cast: false });
    part(head, new THREE.BoxGeometry(0.055, 0.3, 0.08), helmM, 0, -0.04, 0.27);
    for (const s of [-1, 1]) part(head, new THREE.BoxGeometry(0.1, 0.28, 0.22), helmM, s * 0.245, -0.08, 0.04);
    // horns
    for (const s of [-1, 1]) {
      const horn = part(head, new THREE.ConeGeometry(0.085, 0.62, 6), mk(0x3a332c, { rough: 0.7 }), s * 0.34, 0.3, -0.02, { rz: -s * 0.65 });
      horn.rotation.x = -0.2;
      part(head, new THREE.ConeGeometry(0.06, 0.3, 6), mk(0x3a332c, { rough: 0.7 }), s * 0.52, 0.52, -0.08, { rz: -s * 0.2 });
    }
    // crown-like dark iron crest
    for (let i = -1; i <= 1; i++) part(head, new THREE.ConeGeometry(0.06, 0.26, 4), helmM, i * 0.12, 0.38, -0.02);
  } else if (style === 'bandit') {
    const hoodM = mk(secondary, { rough: 0.95 });
    part(head, new THREE.SphereGeometry(0.278, 10, 8, 0, TAU, 0, Math.PI * 0.68), hoodM, 0, 0.06, -0.035).scale.set(1.02, 1.06, 1.04);
    part(head, new THREE.BoxGeometry(0.42, 0.2, 0.1), primaryM, 0, -0.16, 0.17);
    // headband knot
    part(head, new THREE.BoxGeometry(0.5, 0.07, 0.06), accentM, 0, 0.09, 0.2);
    part(head, new THREE.BoxGeometry(0.12, 0.28, 0.06), accentM, 0.23, -0.05, -0.04, { rz: 0.3 });
  } else if (style === 'elder') {
    const hairM = mk(0xd9d4cb, { rough: 0.95 });
    part(head, new THREE.SphereGeometry(0.25, 10, 7, 0, TAU, 0, Math.PI * 0.52), hairM, 0, -0.01, -0.09).scale.set(1.0, 1.15, 0.82);
    for (const s of [-1, 1]) part(head, new THREE.SphereGeometry(0.1, 8, 6), hairM, s * 0.21, 0.02, 0.07);
    // long beard
    const beard = part(head, new THREE.ConeGeometry(0.17, 0.56, 7), hairM, 0, -0.33, 0.13, { rx: 0.16 });
    part(head, new THREE.BoxGeometry(0.26, 0.07, 0.06), hairM, 0, -0.065, 0.225);
    // circlet
    part(head, new THREE.TorusGeometry(0.235, 0.025, 5, 14), accentM, 0, 0.09, 0, { rx: Math.PI / 2 });
  } else if (style === 'blacksmith') {
    const hairM = mk(hair, { rough: 0.95 });
    part(head, new THREE.SphereGeometry(0.25, 9, 7, 0, TAU, 0, Math.PI * 0.45), mk(accent, { rough: 0.9 }), 0, 0.02, 0.0);
    part(head, new THREE.SphereGeometry(0.23, 9, 6, 0, TAU, Math.PI * 0.45, Math.PI * 0.3), hairM, 0, -0.08, -0.1);
    part(head, new THREE.BoxGeometry(0.34, 0.16, 0.12), hairM, 0, -0.2, 0.14);
    part(head, new THREE.BoxGeometry(0.14, 0.09, 0.07), hairM, 0, -0.07, 0.22);
  } else if (style === 'farmer') {
    const straw = mk(0xc9ad63, { rough: 1 });
    part(head, new THREE.CylinderGeometry(0.46, 0.5, 0.06, 14), straw, 0, 0.16, 0.0);
    part(head, new THREE.CylinderGeometry(0.2, 0.27, 0.24, 12), straw, 0, 0.31, 0.0);
    part(head, new THREE.TorusGeometry(0.235, 0.045, 5, 14), mk(0x8a4a32, { rough: 1 }), 0, 0.21, 0.0, { rx: Math.PI / 2 });
    part(head, new THREE.BoxGeometry(0.14, 0.07, 0.06), mk(0x6b4a2f, { rough: 1 }), 0, -0.065, 0.225);
  } else if (style === 'herbalist') {
    const hairM = mk(hair, { rough: 0.95 });
    part(head, new THREE.SphereGeometry(0.26, 10, 8, 0, TAU, 0, Math.PI * 0.6), hairM, 0, 0.06, -0.03).scale.set(1.02, 1.05, 1.0);
    part(head, new THREE.SphereGeometry(0.16, 8, 6), hairM, 0.02, 0.3, -0.2);
    const leaf = mk(0x5f9a4e, { rough: 0.8 });
    part(head, new THREE.ConeGeometry(0.07, 0.28, 5), leaf, 0.08, 0.4, -0.2, { rz: -0.5 });
    part(head, new THREE.ConeGeometry(0.06, 0.22, 5), leaf, -0.05, 0.38, -0.21, { rz: 0.5 });
  }

  // ── Arms ──
  function makeArm(side) {
    const arm = new THREE.Group(); arm.position.set(side * 0.5, 1.72, 0); body.add(arm);
    const sleeveM = (style === 'blacksmith' && side) ? skinM : (style === 'knight' || style === 'boss' ? primaryM : primaryM);
    part(arm, new THREE.CylinderGeometry(0.135, 0.115, 0.46, 6), style === 'blacksmith' ? skinM : sleeveM, 0, -0.23, 0);
    if (style === 'knight' || style === 'boss') {
      const pad = part(arm, new THREE.SphereGeometry(0.25, 9, 6), secondaryM, side * 0.04, 0.02, 0);
      pad.scale.set(1.05, 0.72, 1.05);
      part(arm, new THREE.TorusGeometry(0.215, 0.035, 5, 12), accentM, side * 0.04, -0.12, 0, { rx: Math.PI / 2 });
      if (style === 'boss') part(arm, new THREE.ConeGeometry(0.1, 0.34, 5), mk(0x35333a, { metal: 0.5, rough: 0.6 }), side * 0.14, 0.23, 0, { rz: -side * 0.5 });
    } else if (style === 'bandit') {
      part(arm, new THREE.SphereGeometry(0.18, 8, 6), secondaryM, side * 0.02, 0.0, 0).scale.set(1.05, 0.75, 1.05);
    }
    const fore = new THREE.Group(); fore.position.set(0, -0.46, 0); arm.add(fore);
    part(fore, new THREE.CylinderGeometry(0.115, 0.105, 0.42, 6), style === 'knight' || style === 'boss' ? secondaryM : sleeveM, 0, -0.21, 0);
    if (style === 'knight' || style === 'boss') part(fore, new THREE.CylinderGeometry(0.135, 0.12, 0.2, 6), secondaryM, 0, -0.3, 0);
    part(fore, new THREE.SphereGeometry(0.12, 8, 6), skinM, 0, -0.45, 0);
    return { arm, fore };
  }
  const R = makeArm(1), L = makeArm(-1);
  const armR = R.arm, foreR = R.fore, armL = L.arm, foreL = L.fore;

  // shield on left forearm
  let shieldGroup = null;
  if (shield) {
    shieldGroup = new THREE.Group(); shieldGroup.position.set(-0.15, -0.3, 0.18); armL.add(shieldGroup);
    const faceM = mk(primary, { rough: 0.42, metal: 0.45 });
    const rimM = mk(secondary, { rough: 0.32, metal: 0.85 });
    const plate = part(shieldGroup, new THREE.CylinderGeometry(0.46, 0.46, 0.08, 6), faceM, 0, 0, 0, { rx: Math.PI / 2, rz: Math.PI / 6 });
    plate.scale.set(0.92, 1, 1.12);
    const rim = part(shieldGroup, new THREE.TorusGeometry(0.44, 0.045, 6, 20), rimM, 0, 0, 0.05); rim.scale.set(0.92, 1.12, 1.0);
    part(shieldGroup, new THREE.SphereGeometry(0.115, 8, 6), accentM, 0, 0, 0.09).scale.z = 0.6;
    part(shieldGroup, new THREE.BoxGeometry(0.07, 0.72, 0.05), accentM, 0, 0, 0.065);
    part(shieldGroup, new THREE.BoxGeometry(0.66, 0.07, 0.05), accentM, 0, 0.08, 0.065);
  }

  // weapon in right hand
  const weaponGroup = buildWeapon(weapon, mk, colors, great ? 1.2 : 1);
  weaponGroup.position.set(0, -0.48, 0.05); weaponGroup.rotation.x = -0.08;
  foreR.add(weaponGroup);

  // cape
  let capeGroup = null;
  if (cape) {
    const geo = new THREE.PlaneGeometry(1.0, 1.45, 4, 5);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (0.725 - p.getY(i)) / 1.45; // 0 at shoulders, 1 at hem
      p.setX(i, p.getX(i) * (0.62 + 0.5 * t));
      p.setY(i, -t * 1.45);
      p.setZ(i, -0.04 - t * t * 0.34 + Math.sin(p.getX(i) * 4.0) * 0.03 * t);
    }
    geo.computeVertexNormals();
    capeGroup = new THREE.Group(); capeGroup.position.set(0, 1.82, -0.3); body.add(capeGroup);
    part(capeGroup, geo, capeM, 0, 0, 0);
    // mantle across shoulders
    part(body, new THREE.BoxGeometry(0.9, 0.17, 0.44), capeM, 0, 1.83, -0.05);
  }

  // ── Poses ──
  const base = {
    armRx: weapon === 'staff' || weapon === 'pitchfork' ? -0.22 : -0.06,
    armRz: style === 'boss' ? -0.2 : -0.12,
    armLx: shield ? -0.58 : weapon === 'staff' || weapon === 'pitchfork' ? -0.22 : -0.1,
    armLz: shield ? 0.18 : 0.12,
    foreL: shield ? -0.35 : -0.12,
    foreR: weapon === 'staff' ? -0.35 : -0.22,
  };
  const rig = {
    group, parts: { body, head, torso, armL, armR, foreL, foreR, legL, legR, cape: capeGroup, weapon: weaponGroup, shield: shieldGroup, plume, visor },
    mats, base, style, weapon, shield, great, scale, walkPhase: Math.random() * 6,
    height: 2.4 * scale, radius: (great ? 0.75 : 0.48) * scale,
    setFlash(v) {
      for (const m of mats) {
        m.emissive.setRGB(v > 0 ? 0.95 : m.userData.baseEmissive.r, v > 0 ? 0.34 * v : m.userData.baseEmissive.g, v > 0 ? 0.2 * v : m.userData.baseEmissive.b);
        m.emissiveIntensity = v > 0 ? v * 1.5 : m.userData.baseEmissiveI;
      }
    },
  };
  group.scale.setScalar(scale);
  applyRestPose(rig);
  return rig;
}

export function applyRestPose(rig) {
  const { parts: p, base: b } = rig;
  p.body.position.set(0, 0, 0); p.body.rotation.set(0, 0, 0);
  p.head.rotation.set(0, 0, 0);
  p.armR.rotation.set(b.armRx, 0, b.armRz); p.foreR.rotation.set(b.foreR, 0, 0);
  p.armL.rotation.set(b.armLx, 0, b.armLz); p.foreL.rotation.set(b.foreL, 0, 0);
  p.legL.rotation.set(0, 0, 0); p.legR.rotation.set(0, 0, 0);
  if (p.cape) p.cape.rotation.set(0.12, 0, 0);
}

// Procedural locomotion + idle + block pose. Attack poses are layered on top by poseAttack.
export function poseHumanoid(rig, dt, t, o = {}) {
  const { speed = 0, moving = false, sprint = false, blocking = false } = o;
  const { parts: p, base: b } = rig;
  const twoHanded = rig.weapon === 'staff' || rig.weapon === 'pitchfork';
  rig.walkPhase += dt * (moving ? (2.0 + Math.min(speed, 11) * 0.85) : 1.1);
  const ph = rig.walkPhase;
  const sw = moving ? clamp(speed / 6.2, 0.35, 1.25) * (sprint ? 1.15 : 0.82) : 0;
  const s = Math.sin(ph), c = Math.cos(ph);
  p.body.position.y = moving ? Math.abs(c) * 0.055 * Math.min(sw, 1.1) : Math.sin(t * 1.7 + rig.walkPhase * 0.3) * 0.012;
  p.body.rotation.x = moving ? 0.06 * sw : 0;
  p.body.rotation.y = 0;
  p.body.rotation.z = 0;
  p.legL.rotation.x = s * 0.72 * sw; p.legR.rotation.x = -s * 0.72 * sw;
  p.legL.rotation.z = 0; p.legR.rotation.z = 0;
  p.head.rotation.x = moving ? -0.03 : Math.sin(t * 1.1 + rig.walkPhase) * 0.025;
  p.head.rotation.y = moving ? 0 : Math.sin(t * 0.6 + rig.walkPhase) * 0.12;

  if (blocking && rig.shield) {
    p.armL.rotation.x = lerp(p.armL.rotation.x, -1.38, clamp(dt * 16, 0, 1));
    p.armL.rotation.z = lerp(p.armL.rotation.z, 0.34, clamp(dt * 16, 0, 1));
    p.foreL.rotation.x = lerp(p.foreL.rotation.x, -0.42, clamp(dt * 16, 0, 1));
    p.body.rotation.y = lerp(p.body.rotation.y, 0.22, clamp(dt * 14, 0, 1));
    p.armR.rotation.x = lerp(p.armR.rotation.x, -0.55, clamp(dt * 12, 0, 1));
    p.armR.rotation.z = lerp(p.armR.rotation.z, -0.3, clamp(dt * 12, 0, 1));
    p.legL.rotation.x *= 0.4; p.legR.rotation.x *= 0.4;
  } else {
    if (twoHanded && !moving) {
      // plant staff / pitchfork upright
      p.armR.rotation.x = lerp(p.armR.rotation.x, b.armRx, clamp(dt * 10, 0, 1));
      p.armL.rotation.x = lerp(p.armL.rotation.x, b.armLx, clamp(dt * 10, 0, 1));
      p.foreR.rotation.x = lerp(p.foreR.rotation.x, b.foreR, clamp(dt * 10, 0, 1));
    } else {
      p.armR.rotation.x = lerp(p.armR.rotation.x, b.armRx + s * 0.6 * sw, clamp(dt * 14, 0, 1));
      p.armL.rotation.x = lerp(p.armL.rotation.x, b.armLx - s * (rig.shield ? 0.2 : 0.6) * sw, clamp(dt * 14, 0, 1));
    }
    p.armR.rotation.z = lerp(p.armR.rotation.z, b.armRz, clamp(dt * 10, 0, 1));
    p.armL.rotation.z = lerp(p.armL.rotation.z, b.armLz, clamp(dt * 10, 0, 1));
    p.foreR.rotation.x = lerp(p.foreR.rotation.x, b.foreR - (moving ? 0.1 : 0.02), clamp(dt * 10, 0, 1));
    p.foreL.rotation.x = lerp(p.foreL.rotation.x, b.foreL, clamp(dt * 10, 0, 1));
  }
  if (p.cape) {
    const target = 0.12 + sw * 0.38 + Math.sin(t * 2.2 + rig.walkPhase * 0.4) * 0.045 + (blocking ? -0.05 : 0);
    p.cape.rotation.x = lerp(p.cape.rotation.x, target, clamp(dt * 7, 0, 1));
    p.cape.rotation.z = Math.sin(t * 1.4 + rig.walkPhase * 0.5) * 0.035 + (moving ? s * 0.04 * sw : 0);
  }
  if (p.plume) p.plume.rotation.x = Math.sin(t * 3.0 + ph * 0.5) * 0.04 + sw * 0.12;
}

// p goes 0..1 over the whole swing. combo 0/1 = quick slashes, 2 = heavy finisher.
export function poseAttack(rig, p, combo = 0) {
  const { parts: r } = rig, b = rig.base;
  const wind = combo === 2 ? 0.32 : 0.25, hit = combo === 2 ? 0.62 : 0.55;
  const heavy = combo === 2;
  let armX, twist, armZ;
  const startX = -0.05, raiseX = heavy ? -2.85 : -2.55, endX = heavy ? -0.35 : -0.55;
  if (p < wind) {
    const k = smoothstep(0, wind, p);
    armX = lerp(startX, raiseX, k); twist = lerp(0, heavy ? -0.85 : -0.6, k); armZ = lerp(b.armRz, heavy ? 0.25 : 0.05, k);
  } else if (p < hit) {
    const k = smoothstep(wind, hit, p);
    armX = lerp(raiseX, endX, k); twist = lerp(heavy ? -0.85 : -0.6, heavy ? 0.95 : 0.7, k); armZ = lerp(heavy ? 0.25 : 0.05, -0.55, k);
  } else {
    const k = smoothstep(hit, 1, p);
    armX = lerp(endX, startX, k); twist = lerp(heavy ? 0.95 : 0.7, 0, k); armZ = lerp(-0.55, b.armRz, k);
  }
  r.body.rotation.y = twist;
  r.body.rotation.x = 0.1 + Math.sin(Math.min(p / hit, 1) * Math.PI) * 0.12;
  r.body.position.y = -Math.sin(Math.min(p / 0.9, 1) * Math.PI) * (heavy ? 0.12 : 0.06);
  r.armR.rotation.x = armX; r.armR.rotation.z = armZ;
  r.foreR.rotation.x = lerp(-0.25, -0.05, Math.sin(p * Math.PI));
  // shield stays guarding, legs lunge
  r.armL.rotation.x = lerp(b.armLx, rig.shield ? -0.95 : -0.45, Math.sin(p * Math.PI));
  r.legL.rotation.x = -Math.sin(p * Math.PI) * 0.32;
  r.legR.rotation.x = Math.sin(p * Math.PI) * 0.38;
  if (r.cape) r.cape.rotation.x = 0.2 + Math.sin(p * Math.PI) * 0.35;
}

export function poseBlock(rig) {
  const { parts: p, base: b } = rig;
  p.armL.rotation.x = -1.38; p.armL.rotation.z = 0.34; p.foreL.rotation.x = -0.42;
  p.body.rotation.y = 0.22; p.armR.rotation.x = -0.55; p.armR.rotation.z = -0.3;
  p.legL.rotation.x = 0; p.legR.rotation.x = 0.12;
}

// ── Wolf rig ────────────────────────────────────────────────────────────────
export function createWolf(opts = {}) {
  const { fur = 0x625c55, dark = 0x3e3a37, scale = 1.0 } = opts;
  const { mk, mats } = makeRigMaterials();
  const furM = mk(fur, { rough: 1, flat: true });
  const darkM = mk(dark, { rough: 1, flat: true });
  const bellyM = mk(0x9c8c78, { rough: 1, flat: true });
  const eyeM = mk(0xffcf4a, { emissive: 0xffb21e, emissiveI: 2.0, flash: false });
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  const torso = part(body, new THREE.SphereGeometry(0.52, 10, 7), furM, 0, 1.0, 0); torso.scale.set(0.82, 0.78, 1.62);
  part(body, new THREE.SphereGeometry(0.44, 9, 7), furM, 0, 1.1, 0.5).scale.set(0.92, 0.95, 1.0);
  part(body, new THREE.SphereGeometry(0.38, 8, 6), bellyM, 0, 0.82, 0.05).scale.set(0.72, 0.5, 1.45);
  // mane tufts
  for (let i = 0; i < 3; i++) part(body, new THREE.ConeGeometry(0.2, 0.38, 4), darkM, 0, 1.42 - i * 0.03, 0.36 - i * 0.32, { rx: -0.5 });
  const head = new THREE.Group(); head.position.set(0, 1.32, 0.86); body.add(head);
  part(head, new THREE.SphereGeometry(0.33, 9, 7), furM, 0, 0, 0.08).scale.set(0.96, 0.9, 1.05);
  part(head, new THREE.CylinderGeometry(0.14, 0.21, 0.34, 6), bellyM, 0, -0.08, 0.42, { rx: Math.PI / 2 });
  part(head, new THREE.SphereGeometry(0.085, 6, 5), darkM, 0, -0.03, 0.61).scale.set(1.25, 0.85, 0.9);
  for (const s of [-1, 1]) {
    part(head, new THREE.ConeGeometry(0.105, 0.32, 5), darkM, s * 0.21, 0.3, 0.0, { rz: -s * 0.18 });
    part(head, new THREE.SphereGeometry(0.048, 6, 5), eyeM, s * 0.14, 0.07, 0.33, { cast: false });
  }
  // legs: front pair + rear pair
  function makeLeg(x, z, flip) {
    const leg = new THREE.Group(); leg.position.set(x, 0.78, z); group.add(leg);
    part(leg, new THREE.CylinderGeometry(0.11, 0.085, 0.42, 6), furM, 0, -0.2, 0);
    part(leg, new THREE.CylinderGeometry(0.085, 0.07, 0.36, 6), darkM, 0, -0.56, flip * 0.05, { rx: flip * 0.18 });
    part(leg, new THREE.BoxGeometry(0.22, 0.12, 0.32), darkM, 0, -0.76, 0.1);
    return leg;
  }
  const legFL = makeLeg(-0.28, 0.52, 0), legFR = makeLeg(0.28, 0.52, 0), legBL = makeLeg(-0.28, -0.5, 0), legBR = makeLeg(0.28, -0.5, 0);
  const tail = new THREE.Group(); tail.position.set(0, 1.05, -0.82); body.add(tail);
  part(tail, new THREE.ConeGeometry(0.16, 0.95, 6), furM, 0, 0.12, -0.42, { rx: -1.25 });
  group.scale.setScalar(scale);
  return { group, parts: { body, torso, head, legFL, legFR, legBL, legBR, tail }, mats, scale, walkPhase: Math.random() * 6, height: 1.9 * scale, radius: 0.62 * scale, setFlash(v) { for (const m of mats) { m.emissive.setRGB(v * 0.95, v * 0.28, v * 0.15); m.emissiveIntensity = v > 0 ? v * 1.4 : 0; } } };
}

export function poseWolf(wolf, dt, t, o = {}) {
  const { speed = 0, moving = false, attacking = false, attackP = 0 } = o;
  const p = wolf.parts;
  wolf.walkPhase += dt * (moving ? 4.0 + speed * 1.3 : 1.4);
  const ph = wolf.walkPhase, s = Math.sin(ph), sw = moving ? clamp(speed / 6, 0.4, 1.1) : 0;
  p.body.position.y = moving ? Math.abs(Math.cos(ph)) * 0.07 * sw : Math.sin(t * 2.1 + wolf.walkPhase) * 0.015;
  p.body.rotation.x = 0; p.body.rotation.y = 0;
  p.legFL.rotation.x = s * 0.8 * sw; p.legBR.rotation.x = s * 0.8 * sw;
  p.legFR.rotation.x = -s * 0.8 * sw; p.legBL.rotation.x = -s * 0.8 * sw;
  p.tail.rotation.y = Math.sin(t * 3 + wolf.walkPhase) * 0.35 + (moving ? 0 : Math.sin(t * 1.7) * 0.2);
  p.tail.rotation.x = Math.sin(t * 2.2) * 0.08 + sw * 0.2;
  p.head.rotation.x = moving ? -0.04 : Math.sin(t * 1.3) * 0.04;
  p.head.rotation.y = moving ? 0 : Math.sin(t * 0.8 + wolf.walkPhase) * 0.15;
  if (attacking) {
    const wind = 0.35, hit = 0.55;
    let lunge, crouch;
    if (attackP < wind) { const k = smoothstep(0, wind, attackP); crouch = k; lunge = -0.3 * k; }
    else if (attackP < hit) { const k = smoothstep(wind, hit, attackP); crouch = 1 - k; lunge = lerp(-0.3, 0.75, k); }
    else { const k = smoothstep(hit, 1, attackP); crouch = 0; lunge = lerp(0.75, 0, k); }
    p.body.position.y = -crouch * 0.22;
    p.body.rotation.x = lunge * 0.28;
    p.head.rotation.x = lunge * 0.45;
    p.legFR.rotation.x = -crouch * 0.5; p.legFL.rotation.x = 0.3 * crouch;
    p.tail.rotation.x = -0.2 + crouch * 0.5;
  }
}
