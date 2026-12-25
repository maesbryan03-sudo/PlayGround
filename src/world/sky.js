import * as THREE from 'three';
import { clamp, lerp, smoothstep, mod, TAU } from '../utils.js';
import { LAKE, WATER_Y } from '../terrain.js';

const STOPS = [
  { t: 0.0, top: '#040817', hor: '#0f1832', sun: '#9db4ff', sunI: 0.22, hs: '#2a3963', hg: '#131420', hi: 0.62, fog: '#0b1328', exp: 1.02, night: 1 },
  { t: 4.6, top: '#050a1d', hor: '#131d3d', sun: '#9db4ff', sunI: 0.22, hs: '#2a3963', hg: '#131420', hi: 0.62, fog: '#0c142b', exp: 1.02, night: 1 },
  { t: 5.8, top: '#29386b', hor: '#e79877', sun: '#ffb27a', sunI: 0.75, hs: '#6c7bb0', hg: '#3a2c2c', hi: 0.78, fog: '#b07b72', exp: 1.04, night: 0.35 },
  { t: 7.4, top: '#3f78c2', hor: '#f2cda6', sun: '#ffe3b8', sunI: 2.0, hs: '#a8c8ec', hg: '#5d5844', hi: 1.0, fog: '#d9c5ad', exp: 1.05, night: 0 },
  { t: 10.0, top: '#3d82d2', hor: '#c3e0f0', sun: '#fff5df', sunI: 2.55, hs: '#b7d9f5', hg: '#6b7350', hi: 1.05, fog: '#c9dfe9', exp: 1.04, night: 0 },
  { t: 13.5, top: '#4284cf', hor: '#cfe4e8', sun: '#fff3d6', sunI: 2.6, hs: '#b2d5f2', hg: '#70744f', hi: 1.05, fog: '#cfe1e4', exp: 1.04, night: 0 },
  { t: 16.2, top: '#4b72ae', hor: '#f4d09e', sun: '#ffd79a', sunI: 2.25, hs: '#a9c2dd', hg: '#6f6244', hi: 0.98, fog: '#e2c8a4', exp: 1.06, night: 0.06 },
  { t: 18.0, top: '#3d3f7f', hor: '#f08a5a', sun: '#ff9c5f', sunI: 1.35, hs: '#8e7ba8', hg: '#4f3c3b', hi: 0.82, fog: '#c8826e', exp: 1.05, night: 0.42 },
  { t: 19.3, top: '#151f4a', hor: '#6a4a79', sun: '#b7baff', sunI: 0.5, hs: '#4c568b', hg: '#221f2c', hi: 0.68, fog: '#3f3b66', exp: 1.04, night: 0.86 },
  { t: 20.6, top: '#050b1e', hor: '#152244', sun: '#9db4ff', sunI: 0.24, hs: '#2c3c67', hg: '#141521', hi: 0.62, fog: '#0d1730', exp: 1.02, night: 1 },
  { t: 24.0, top: '#040817', hor: '#0f1832', sun: '#9db4ff', sunI: 0.22, hs: '#2a3963', hg: '#131420', hi: 0.62, fog: '#0b1328', exp: 1.02, night: 1 },
];
const COLOR_KEYS = ['top', 'hor', 'sun', 'hs', 'hg', 'fog'];
const stops = STOPS.map((s) => {
  const o = { ...s };
  for (const k of COLOR_KEYS) o[k] = new THREE.Color(s[k]);
  return o;
});

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      topColor: { value: new THREE.Color() },
      horizonColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color() },
      sunAmount: { value: 1 },
      moonDir: { value: new THREE.Vector3(0, 1, 0) },
      moonAmount: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 topColor, horizonColor, sunColor, sunDir, moonDir;
      uniform float sunAmount, moonAmount;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.15, 1.0);
        float t = pow(clamp(h, 0.0, 1.0), 0.48);
        vec3 col = mix(horizonColor, topColor, t);
        // warm horizon haze
        col += horizonColor * 0.16 * exp(-abs(h) * 14.0);
        // sun halo + disc
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * (pow(sd, 300.0) * 2.4 + pow(sd, 14.0) * 0.28 + pow(sd, 3.0) * 0.08) * sunAmount;
        // moon disc + halo
        float md = max(dot(d, normalize(moonDir)), 0.0);
        col += vec3(0.82, 0.88, 1.0) * (smoothstep(0.9993, 0.9997, md) * 1.3 + pow(md, 70.0) * 0.22) * moonAmount;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

const waterVert = /* glsl */`
  uniform float uTime;
  varying vec3 vWorld;
  varying float vWave;
  float waveH(vec2 p, float t) {
    return sin(p.x * 0.42 + t * 1.1) * 0.06 + sin(p.y * 0.55 - t * 1.4) * 0.05 + sin((p.x + p.y) * 0.23 + t * 0.7) * 0.06;
  }
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w = waveH(wp.xz, uTime);
    wp.y += w * 1.8;
    vWorld = wp.xyz;
    vWave = w;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const waterFrag = /* glsl */`
  uniform float uTime;
  uniform vec3 uDeep, uShallow, uSky, uSunDir, uSunColor, uHorizon;
  uniform float uSunI;
  varying vec3 vWorld;
  varying float vWave;
  vec2 waveGrad(vec2 p, float t) {
    float e = 0.2;
    float dx = sin((p.x + e) * 0.9 + t * 1.3) - sin((p.x - e) * 0.9 + t * 1.3);
    float dz = sin((p.y + e) * 1.1 - t * 1.6) - sin((p.y - e) * 1.1 - t * 1.6);
    float dx2 = sin((p.x + p.y + e) * 0.5 + t * 0.8) - sin((p.x + p.y - e) * 0.5 + t * 0.8);
    return vec2(dx + dx2 * 0.5, dz + dx2 * 0.5) * 0.09;
  }
  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec2 g = waveGrad(vWorld.xz, uTime);
    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
    float ripple = sin(vWorld.x * 0.8 + uTime) * sin(vWorld.z * 0.9 - uTime * 1.2);
    vec3 col = mix(uDeep, uShallow, 0.25 + 0.28 * ripple);
    col = mix(col, uSky, clamp(0.18 + fres * 0.72, 0.0, 1.0));
    col = mix(col, uHorizon, 0.14);
    vec3 H = normalize(normalize(uSunDir) + V);
    float spec = pow(max(dot(N, H), 0.0), 160.0) * 2.2 + pow(max(dot(N, H), 0.0), 24.0) * 0.16;
    col += uSunColor * spec * uSunI;
    gl_FragColor = vec4(col, 0.95);
  }`;

export function createSky(scene, renderer) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(460, 32, 20), skyMaterial());
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Stars
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = Math.random() * TAU, v = Math.acos(1 - Math.random() * 1.1);
    const r = 425;
    starPos[i * 3] = r * Math.sin(v) * Math.cos(u);
    starPos[i * 3 + 1] = r * Math.cos(v) * 0.95 + 12;
    starPos[i * 3 + 2] = r * Math.sin(v) * Math.sin(u);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  scene.add(stars);

  // Sun & moon glow sprites (the discs themselves are in the sky shader)
  const makeGlow = (color, scale) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(scale);
    s.renderOrder = -8;
    return s;
  };
  const sunSprite = makeGlow(0xffd9a0, 90);
  const moonSprite = makeGlow(0xbfd0ff, 55);
  scene.add(sunSprite, moonSprite);

  // Lights
  const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x5a5a44, 1.0);
  scene.add(hemi);
  const light = new THREE.DirectionalLight(0xfff2dd, 2.4);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 260;
  light.shadow.camera.left = -62; light.shadow.camera.right = 62;
  light.shadow.camera.top = 62; light.shadow.camera.bottom = -62;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.045;
  scene.add(light, light.target);
  const ambient = new THREE.AmbientLight(0x7f8bb5, 0.22);
  scene.add(ambient);

  scene.fog = new THREE.Fog(0xcfe1e4, 70, 330);

  // Lake water
  const waterGeo = new THREE.PlaneGeometry(96, 96, 80, 80);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: waterVert, fragmentShader: waterFrag, transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color('#153f52') }, uShallow: { value: new THREE.Color('#3c7f86') },
      uSky: { value: new THREE.Color('#9cc4e4') }, uHorizon: { value: new THREE.Color('#d7e8ee') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color('#fff2d4') }, uSunI: { value: 1 },
    },
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(LAKE.x, WATER_Y, LAKE.z);
  water.renderOrder = 2;
  scene.add(water);

  const state = {
    time: 15.5, // hours; late afternoon golden light at the start
    night: 0, day: 0,
    sunDir: new THREE.Vector3(0, 1, 0),
    moonDir: new THREE.Vector3(0, 1, 0),
    lightDir: new THREE.Vector3(0, 1, 0),
    sunColor: new THREE.Color(),
    focus: new THREE.Vector3(),
  };

  function sampleStops(t) {
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (t >= stops[i].t && t <= stops[i + 1].t) { a = stops[i]; b = stops[i + 1]; break; }
    }
    const k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
    return { a, b, k };
  }

  function update(dt, elapsed, camera, advance = true) {
    if (advance) state.time = mod(state.time + dt * 0.0175, 24);
    const t = state.time;
    const { a, b, k } = sampleStops(t);
    const top = new THREE.Color().lerpColors(a.top, b.top, k);
    const hor = new THREE.Color().lerpColors(a.hor, b.hor, k);
    const sunCol = new THREE.Color().lerpColors(a.sun, b.sun, k);
    const hs = new THREE.Color().lerpColors(a.hs, b.hs, k);
    const hg = new THREE.Color().lerpColors(a.hg, b.hg, k);
    const fog = new THREE.Color().lerpColors(a.fog, b.fog, k);
    const sunI = lerp(a.sunI, b.sunI, k);
    const hi = lerp(a.hi, b.hi, k);
    const night = lerp(a.night, b.night, k);
    const exp = lerp(a.exp, b.exp, k);
    state.night = night;

    const ang = ((t - 6) / 12) * Math.PI;
    const elev = Math.sin(ang);
    state.sunDir.set(Math.cos(ang) * 0.78, elev, 0.52).normalize();
    // moon travels opposite the sun with a tilted arc
    state.moonDir.set(-Math.cos(ang) * 0.7 + 0.12, -elev * 0.85 + 0.08, -0.45).normalize();
    const day = smoothstep(-0.08, 0.16, elev);
    state.day = day;
    state.sunColor.copy(sunCol);

    const useSun = elev > -0.03;
    state.lightDir.copy(useSun ? state.sunDir : state.moonDir);
    if (!useSun) state.lightDir.y = Math.max(state.lightDir.y, 0.28);
    state.lightDir.normalize();

    light.color.copy(sunCol);
    light.intensity = sunI * 1.12;
    hemi.color.copy(hs); hemi.groundColor.copy(hg); hemi.intensity = hi;
    ambient.intensity = lerp(0.18, 0.34, night);
    ambient.color.set(night > 0.5 ? 0x5a6ea8 : 0x9a8f85);
    renderer.toneMappingExposure = exp;

    scene.fog.color.copy(fog);
    scene.fog.near = lerp(75, 45, night);
    scene.fog.far = lerp(335, 250, night);

    // Sky uniforms
    const u = sky.material.uniforms;
    u.topColor.value.copy(top); u.horizonColor.value.copy(hor); u.sunColor.value.copy(sunCol);
    u.sunDir.value.copy(state.sunDir); u.moonDir.value.copy(state.moonDir);
    u.sunAmount.value = smoothstep(-0.15, 0.05, elev);
    u.moonAmount.value = night * smoothstep(-0.02, 0.2, state.moonDir.y);

    // Sky objects follow camera
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    stars.rotation.y = elapsed * 0.004;
    starMat.opacity = Math.pow(night, 1.6) * 0.95;

    sunSprite.position.copy(camera.position).addScaledVector(state.sunDir, 420);
    sunSprite.material.opacity = smoothstep(-0.12, 0.04, elev) * 0.95;
    sunSprite.material.color.copy(sunCol);
    moonSprite.position.copy(camera.position).addScaledVector(state.moonDir, 415);
    moonSprite.material.opacity = night * 0.85;

    // Key light follows the player focus area so shadows stay crisp nearby
    light.target.position.copy(state.focus);
    light.position.copy(state.focus).addScaledVector(state.lightDir, 110);
    light.target.updateMatrixWorld();

    // Water
    waterMat.uniforms.uTime.value = elapsed;
    waterMat.uniforms.uSunDir.value.copy(useSun ? state.sunDir : state.moonDir);
    waterMat.uniforms.uSunColor.value.copy(sunCol);
    waterMat.uniforms.uSunI.value = lerp(0.12, 1.0, day);
    waterMat.uniforms.uSky.value.copy(top).lerp(hor, 0.45);
    waterMat.uniforms.uHorizon.value.copy(hor);
    waterMat.uniforms.uDeep.value.setRGB(lerp(0.014, 0.028, day), lerp(0.045, 0.15, day), lerp(0.085, 0.2, day));
    waterMat.uniforms.uShallow.value.setRGB(lerp(0.025, 0.08, day), lerp(0.075, 0.28, day), lerp(0.11, 0.3, day));
  }

  function setTime(t) { state.time = mod(t, 24); }

  return { update, state, setTime, light, hemi, sky, stars, water, waterMat, get night() { return state.night; }, get day() { return state.day; } };
}
