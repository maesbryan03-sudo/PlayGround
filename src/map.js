import * as THREE from 'three';
import { heightAt, terrainColor, PATHS, WATER_Y, WORLD, LAKE } from './terrain.js';
import { fbm, clamp, smoothstep, makeRng } from './utils.js';

// Renders the literal geography of the vale into a painterly world-map texture.
export function createWorldMap(size = 760) {
  const R = 256;
  const low = document.createElement('canvas'); low.width = low.height = R;
  const lg = low.getContext('2d');
  const img = lg.createImageData(R, R);
  const c = new THREE.Color(), deep = new THREE.Color('#234d5c'), shallow = new THREE.Color('#63939b');
  for (let py = 0; py < R; py++) {
    for (let px = 0; px < R; px++) {
      const x = ((px + 0.5) / R) * WORLD - WORLD / 2, z = ((py + 0.5) / R) * WORLD - WORLD / 2;
      const h = heightAt(x, z);
      let r, g, b;
      if (h < WATER_Y + 0.05) {
        const d = clamp((WATER_Y - h) / 3.2, 0, 1);
        c.copy(shallow).lerp(deep, d);
        const rip = Math.sin(x * 0.35 + z * 0.2) * 0.025;
        r = c.r + rip; g = c.g + rip; b = c.b + rip * 1.4;
      } else {
        const e = 2.2;
        const slope = Math.hypot(heightAt(x + e, z) - h, heightAt(x, z + e) - h) / e;
        terrainColor(x, z, h, slope, c);
        // stylised forests: darken where the woods are dense
        let forest = smoothstep(0.02, 0.3, fbm(x * 0.017 + 4, z * 0.017 - 2, 3, 900));
        if (x > 20 && z > 24) forest = Math.max(forest, 0.95);
        if (x > 26 && z < -6 && z > -78) forest = Math.max(forest, 0.8);
        if (x < -32 && z > 8 && z < 80) forest = Math.max(forest, 0.55);
        const n = fbm(x * 0.09, z * 0.09, 2, 44);
        c.lerp(new THREE.Color('#2f4f31'), forest * 0.55);
        const k = 1 + n * 0.05;
        // convert to sRGB-ish for display
        const col = c.clone().convertLinearToSRGB();
        r = col.r * k; g = col.g * k; b = col.b * k;
        // warm parchment lift
        r = r * 0.94 + 0.055; g = g * 0.92 + 0.045; b = b * 0.86 + 0.03;
      }
      const i = (py * R + px) * 4;
      img.data[i] = clamp(r, 0, 1) * 255; img.data[i + 1] = clamp(g, 0, 1) * 255; img.data[i + 2] = clamp(b, 0, 1) * 255; img.data[i + 3] = 255;
    }
  }
  lg.putImageData(img, 0, 0);

  const cvs = document.createElement('canvas'); cvs.width = cvs.height = size;
  const ctx = cvs.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(low, 0, 0, size, size);

  const k = size / WORLD;
  const X = (x) => (x + WORLD / 2) * k, Z = (z) => (z + WORLD / 2) * k;
  const rng = makeRng(5150);

  // Forest canopy stipple
  ctx.save();
  for (let i = 0; i < 2600; i++) {
    const x = rng.range(-160, 160), z = rng.range(-160, 160);
    const h = heightAt(x, z); if (h < WATER_Y + 1 || h > 44) continue;
    let forest = smoothstep(0.02, 0.3, fbm(x * 0.017 + 4, z * 0.017 - 2, 3, 900));
    if (x > 20 && z > 24) forest = Math.max(forest, 0.95);
    if (x > 26 && z < -6 && z > -78) forest = Math.max(forest, 0.8);
    if (x < -32 && z > 8 && z < 80) forest = Math.max(forest, 0.55);
    if (rng() > forest) continue;
    const r = (1.2 + rng() * 2.1) * (size / 760);
    ctx.fillStyle = rng() < 0.3 ? 'rgba(108, 128, 62, 0.34)' : 'rgba(28, 54, 32, 0.36)';
    ctx.beginPath(); ctx.arc(X(x) + rng.range(-2, 2), Z(z) + rng.range(-2, 2), r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Water highlights and shoreline
  ctx.save();
  // lake ripple strokes
  ctx.strokeStyle = 'rgba(220, 238, 238, 0.28)'; ctx.lineWidth = 1.5 * (size / 760); ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2, r = 4 + rng() * 21;
    const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r;
    ctx.beginPath(); ctx.moveTo(X(x) - 9, Z(z)); ctx.quadraticCurveTo(X(x), Z(z) - 4, X(x) + 9, Z(z)); ctx.stroke();
  }
  ctx.restore();

  // Roads
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const path of Object.values(PATHS)) {
    ctx.beginPath(); path.forEach(([x, z], i) => { if (i === 0) ctx.moveTo(X(x), Z(z)); else ctx.lineTo(X(x), Z(z)); });
    ctx.strokeStyle = 'rgba(72, 52, 32, 0.55)'; ctx.lineWidth = 12 * (size / 760); ctx.stroke();
    ctx.strokeStyle = '#d8bd8c'; ctx.lineWidth = 7 * (size / 760); ctx.stroke();
    ctx.strokeStyle = 'rgba(250, 235, 200, 0.32)'; ctx.lineWidth = 2.2 * (size / 760); ctx.stroke();
  }
  ctx.restore();

  // Plaza and village building footprints
  ctx.save();
  ctx.fillStyle = 'rgba(206, 190, 158, 0.9)'; ctx.strokeStyle = 'rgba(74, 56, 38, 0.7)'; ctx.lineWidth = 2 * (size / 760);
  ctx.beginPath(); ctx.arc(X(0), Z(10), 11.6 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const houses = [[17.5, 3.5, 9, 7, -1.2, '#a85b40'], [-18, 5.5, 7.2, 6, 1.33, '#b39a63'], [-17.5, 21, 8.8, 6.8, 2.13, '#6b7485'], [19.5, 25.5, 7.8, 6.4, -2.2, '#b39a63'], [11, -9, 7.4, 6.2, -0.53, '#a85b40']];
  for (const [hx, hz, hw, hd, rot, col] of houses) {
    ctx.save(); ctx.translate(X(hx), Z(hz)); ctx.rotate(-rot + Math.PI / 2);
    ctx.fillStyle = col; ctx.fillRect(-hw * k / 2, -hd * k / 2, hw * k, hd * k);
    ctx.strokeStyle = 'rgba(40, 26, 16, 0.8)'; ctx.lineWidth = 2 * (size / 760); ctx.strokeRect(-hw * k / 2, -hd * k / 2, hw * k, hd * k);
    ctx.restore();
  }
  // castle footprint
  ctx.save(); ctx.translate(X(-68), Z(-64));
  ctx.fillStyle = 'rgba(96, 98, 104, 0.92)'; ctx.strokeStyle = '#f0d7a2'; ctx.lineWidth = 2.5 * (size / 760);
  const cw = 36 * k, ch = 36 * k;
  ctx.fillRect(-cw / 2, -ch / 2, cw, ch); ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);
  ctx.fillStyle = '#4a4c54'; ctx.fillRect(-cw / 2 - 4, -ch / 2 - 4, 12 * k, 12 * k); ctx.fillRect(cw / 2 - 12 * k + 4, -ch / 2 - 4, 12 * k, 12 * k);
  ctx.fillRect(-cw / 2 - 4, ch / 2 - 12 * k + 4, 12 * k, 12 * k); ctx.fillRect(cw / 2 - 12 * k + 4, ch / 2 - 12 * k + 4, 12 * k, 12 * k);
  ctx.fillStyle = '#3a3c44'; ctx.fillRect(-6.5 * k, -ch / 2 - 1, 13 * k, 8 * k); ctx.strokeRect(-6.5 * k, -ch / 2 - 1, 13 * k, 8 * k);
  ctx.restore();
  // bandit tents
  ctx.fillStyle = '#8a3d30';
  for (const [tx, tz] of [[-5.8, -2], [5.8, 0.8], [0.8, -6.2]]) { ctx.beginPath(); ctx.moveTo(X(56 + tx), Z(-38 + tz) - 7); ctx.lineTo(X(56 + tx) + 7, Z(-38 + tz) + 6); ctx.lineTo(X(56 + tx) - 7, Z(-38 + tz) + 6); ctx.closePath(); ctx.fill(); }
  // mill icon
  ctx.save(); ctx.translate(X(-46), Z(36)); ctx.fillStyle = '#c9ad70'; ctx.strokeStyle = '#4a3520'; ctx.lineWidth = 2 * (size / 760);
  ctx.beginPath(); ctx.arc(0, 0, 6 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.rotate(0.6); ctx.strokeStyle = '#4a3520'; ctx.lineWidth = 2.4 * (size / 760);
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -10 * k); ctx.stroke(); }
  ctx.restore();
  // ruin stones dots
  ctx.fillStyle = '#d9d2c2'; ctx.strokeStyle = '#3c3830'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + 0.85 + i * ((Math.PI * 2 - 1.7) / 6); const x = X(30 + Math.cos(a) * 8.2), y = Z(92 + Math.sin(a) * 8.2); ctx.beginPath(); ctx.arc(x, y, 2.5 * (size / 760), 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  // dock
  ctx.strokeStyle = '#6b4b2c'; ctx.lineWidth = 4 * (size / 760); ctx.beginPath(); ctx.moveTo(X(54), Z(26)); ctx.lineTo(X(62.5), Z(31.5)); ctx.stroke();
  ctx.restore();

  // Aged parchment vignette + inner border
  ctx.save();
  const grd = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(20, 12, 6, 0.55)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(232, 204, 150, 0.35)'; ctx.lineWidth = 2; ctx.strokeRect(10, 10, size - 20, size - 20);
  ctx.restore();
  return cvs;
}
