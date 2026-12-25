import * as THREE from 'three';
import { makeRng } from './utils.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function finish(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
}

export function noiseTexture(size = 128) {
  const c = canvas(size, size), g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rng = makeRng(4242);
  for (let i = 0; i < size * size; i++) {
    const v = 225 + Math.floor(rng() * 30);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // a few soft blotches to break up tiling
  for (let i = 0; i < 22; i++) {
    const x = rng() * size, y = rng() * size, r = 6 + rng() * 16;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(120,120,100,${0.05 + rng() * 0.06})`);
    grd.addColorStop(1, 'rgba(120,120,100,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = finish(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function cobbleTexture(base = '#8d877a', size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(77);
  g.fillStyle = shade(base, -0.16); g.fillRect(0, 0, size, size);
  const rows = 7, rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 ? -rowH * 0.35 : 0;
    while (x < size) {
      const w = rowH * (0.7 + rng() * 0.55);
      const pad = 2.2;
      g.fillStyle = shade(base, -0.07 + rng() * 0.16);
      roundRect(g, x + pad, r * rowH + pad, w - pad * 2, rowH - pad * 2, 5);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.07)';
      roundRect(g, x + pad + 2, r * rowH + pad + 2, w - pad * 2 - 4, rowH * 0.3, 4); g.fill();
      x += w;
    }
  }
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(${rng() > 0.5 ? '255,255,255' : '20,20,20'},${0.04 + rng() * 0.05})`;
    g.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }
  return finish(c);
}

export function stoneTexture(base = '#93928a', size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(909);
  g.fillStyle = shade(base, -0.2); g.fillRect(0, 0, size, size);
  const rows = 6, rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offs = r % 2 ? -size / 6 : 0;
    for (let k = -1; k < 4; k++) {
      const w = size / 3 + (rng() - 0.5) * 14;
      const x = offs + k * (size / 3) + (rng() - 0.5) * 5;
      g.fillStyle = shade(base, -0.08 + rng() * 0.14);
      g.fillRect(x + 2, r * rowH + 2, w - 4, rowH - 4);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x + 3, r * rowH + 3, w - 6, 3);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(x + 3, (r + 1) * rowH - 7, w - 6, 4);
    }
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${rng() > 0.45 ? '255,255,255' : '0,0,0'},${0.02 + rng() * 0.055})`;
    const s = 1 + rng() * 4;
    g.fillRect(rng() * size, rng() * size, s, s);
  }
  return finish(c);
}

export function woodTexture(base = '#7b5635', size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(31);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const planks = 5, pw = size / planks;
  for (let p = 0; p < planks; p++) {
    g.fillStyle = shade(base, -0.06 + rng() * 0.1);
    g.fillRect(p * pw + 1.5, 0, pw - 3, size);
    g.fillStyle = 'rgba(20,10,0,0.32)';
    g.fillRect(p * pw, 0, 2.5, size);
    g.fillRect(p * pw + pw - 1.5, 0, 1.5, size);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(30,16,5,${0.05 + rng() * 0.1})`;
      g.lineWidth = 1;
      const x = p * pw + 4 + rng() * (pw - 8);
      g.beginPath(); g.moveTo(x, rng() * size); g.lineTo(x + (rng() - 0.5) * 4, rng() * size); g.stroke();
    }
  }
  return finish(c);
}

export function roofTexture(base = '#9c4b33', size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(64);
  g.fillStyle = shade(base, -0.18); g.fillRect(0, 0, size, size);
  const rows = 8, rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 7, cw = size / cols, off = r % 2 ? cw / 2 : 0;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off;
      g.fillStyle = shade(base, -0.08 + rng() * 0.16);
      roundRect(g, x + 1.5, r * rh + 1.5, cw - 3, rh - 3, 4); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(x + 3, r * rh + 2.5, cw - 6, 2);
      g.fillStyle = 'rgba(0,0,0,0.20)';
      g.fillRect(x + 1.5, (r + 1) * rh - 5, cw - 3, 3.5);
    }
  }
  return finish(c);
}

export function thatchTexture(base = '#b79b5d', size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(212);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i++) {
    g.strokeStyle = `rgba(${rng() > 0.5 ? '255,240,190' : '70,50,20'},${0.08 + rng() * 0.15})`;
    g.lineWidth = 1;
    const x = rng() * size, y = rng() * size;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 5, y + 8 + rng() * 14); g.stroke();
  }
  const rows = 10;
  for (let r = 1; r < rows; r++) {
    g.fillStyle = 'rgba(60,40,15,0.25)'; g.fillRect(0, r * size / rows, size, 2);
  }
  return finish(c);
}

export function barkTexture(base = '#5a4230', size = 128) {
  const c = canvas(size, size), g = c.getContext('2d');
  const rng = makeRng(19);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) {
    g.strokeStyle = `rgba(${rng() > 0.5 ? '255,230,200' : '20,10,5'},${0.05 + rng() * 0.14})`;
    const x = rng() * size;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, size * 0.3, x - 6, size * 0.6, x + (rng() - 0.5) * 8, size); g.stroke();
  }
  return finish(c);
}

export function glowTexture(size = 128) {
  const c = canvas(size, size), g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  return finish(c, false);
}

export function bannerTexture(kind = 'crown', bg = '#7d1f24', accent = '#d9b25a', size = 256) {
  const w = size, h = size * 2;
  const c = canvas(w, h), g = c.getContext('2d');
  // swallow-tail shape
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w / 2, h * 0.84); g.lineTo(0, h); g.closePath();
  g.fillStyle = bg; g.fill();
  g.save(); g.clip();
  g.strokeStyle = accent; g.lineWidth = w * 0.035;
  g.strokeRect(w * 0.075, w * 0.075, w * 0.85, h * 0.78);
  g.fillStyle = accent;
  g.translate(w / 2, h * 0.41);
  const s = w / 256;
  if (kind === 'crown') {
    g.beginPath();
    g.moveTo(-62 * s, 26 * s); g.lineTo(-70 * s, -26 * s); g.lineTo(-34 * s, 0); g.lineTo(0, -44 * s);
    g.lineTo(34 * s, 0); g.lineTo(70 * s, -26 * s); g.lineTo(62 * s, 26 * s); g.closePath(); g.fill();
    g.fillRect(-62 * s, 32 * s, 124 * s, 16 * s);
    for (const x of [-68, 0, 68]) { g.beginPath(); g.arc(x * s, -42 * s, 8 * s, 0, Math.PI * 2); g.fill(); }
    for (const x of [-36, 0, 36]) { g.beginPath(); g.arc(x * s, 14 * s, 7 * s, 0, Math.PI * 2); g.fillStyle = bg; g.fill(); g.fillStyle = accent; }
  } else if (kind === 'sword') {
    g.beginPath();
    g.moveTo(0, -66 * s); g.lineTo(11 * s, -44 * s); g.lineTo(11 * s, 30 * s); g.lineTo(-11 * s, 30 * s); g.lineTo(-11 * s, -44 * s); g.closePath(); g.fill();
    g.fillRect(-35 * s, 28 * s, 70 * s, 11 * s);
    g.fillRect(-6 * s, 36 * s, 12 * s, 30 * s);
    g.beginPath(); g.arc(0, 70 * s, 10 * s, 0, Math.PI * 2); g.fill();
  } else {
    // tower / keep
    g.fillRect(-24 * s, -44 * s, 48 * s, 96 * s);
    for (const x of [-34, -12, 12, 34]) g.fillRect((x - 8) * s, -58 * s, 16 * s, 20 * s);
    g.fillStyle = bg; g.beginPath(); g.arc(0, -8 * s, 13 * s, Math.PI, 0); g.fill(); g.fillRect(-13 * s, -8 * s, 26 * s, 22 * s);
    g.fillRect(-6 * s, 32 * s, 12 * s, 20 * s);
  }
  g.restore();
  const t = finish(c, false);
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
