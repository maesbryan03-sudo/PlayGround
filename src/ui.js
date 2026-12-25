import { clamp, lerp, mod, TAU, smoothstep } from './utils.js';
import { WORLD } from './terrain.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || (('ontouchstart' in window) && window.innerWidth < 1024);
    if (this.isTouch) document.body.classList.add('touch-mode');
    window.addEventListener('touchstart', () => {
      if (!this.isTouch) {
        this.isTouch = true; document.body.classList.add('touch-mode');
        game.onTouchDetected?.();
      }
    }, { once: true, passive: true });

    this.el = {};
    for (const id of [
      'hud', 'title-screen', 'pause-screen', 'journal-screen', 'help-screen', 'death-screen', 'victory-screen', 'dialogue', 'boot',
      'hp-fill', 'hp-text', 'stamina-fill', 'gold-text', 'potion-text', 'kills-text', 'boss-bar', 'boss-name', 'boss-sub', 'boss-fill',
      'compass', 'minimap', 'fullmap', 'toasts', 'quest-tracker', 'qt-title', 'qt-objective', 'qt-distance', 'area-banner',
      'interact-prompt', 'interact-text', 'enemy-layer', 'float-layer', 'lock-hint', 'dlg-crest', 'dlg-name', 'dlg-text', 'dlg-options',
      'btn-continue', 'continue-sub', 'btn-start', 'btn-help', 'btn-resume', 'btn-save', 'btn-pause-journal', 'btn-pause-help',
      'btn-pause-title', 'btn-journal-close', 'btn-help-close', 'btn-respawn', 'btn-victory-continue', 'btn-victory-title',
      'btn-journal', 'btn-mute', 'btn-pause', 'music-volume', 'sfx-volume', 'music-volume-out', 'sfx-volume-out',
      'btn-sound-toggle', 'btn-shadow-toggle', 'save-note', 'pause-sub', 'victory-stats', 'quest-list', 'char-stats', 'journal-lore',
      'death-text', 'chapter-card', 'fade', 'title-time', 'player-title', 'hurt-fx', 'heal-fx', 'tb-interact',
    ]) this.el[id] = $(id);
    this.compass = this.el.compass.getContext('2d');
    this.mini = this.el.minimap.getContext('2d');
    this.full = this.el.fullmap.getContext('2d');
    this.dialogueOptions = [];
    this.floats = [];
    this.tags = new Map();
    this.flashTimer = 0;
    this.toastQueue = [];
    this.minimapAccum = 0; this.compassAccum = 0;
    this.worldMap = null;
    this.areaTimer = null;
    this._bindBase();
  }

  _bindBase() {
    const click = (el, fn) => el?.addEventListener('click', (e) => { this.game.audio?.init(); this.game.audio?.sfx('click'); fn(e); });
    click(this.el['btn-start'], () => this.game.startNewGame());
    click(this.el['btn-continue'], () => this.game.continueGame());
    click(this.el['btn-help'], () => { this.el['help-screen'].classList.remove('hidden'); this.helpFromTitle = true; });
    click(this.el['btn-help-close'], () => this.closeHelp());
    click(this.el['btn-resume'], () => this.game.togglePause(false));
    click(this.el['btn-save'], () => this.game.saveGame(true));
    click(this.el['btn-pause-journal'], () => { this.game.togglePause(false, true); this.showJournal(true); });
    click(this.el['btn-pause-help'], () => { this.el['pause-screen'].classList.add('hidden'); this.el['help-screen'].classList.remove('hidden'); this.helpFromPause = true; });
    click(this.el['btn-pause-title'], () => this.game.returnToTitle());
    click(this.el['btn-journal-close'], () => this.showJournal(false));
    click(this.el['btn-journal'], () => { if (this.game.state === 'playing' || this.game.state === 'paused' || this.game.state === 'journal') { this.showJournal(!this.game.state.includes('journal') && !this.isJournalOpen); } });
    click(this.el['btn-mute'], () => this.game.toggleSound());
    click(this.el['btn-pause'], () => this.game.togglePause());
    click(this.el['btn-respawn'], () => this.game.respawnPlayer());
    click(this.el['btn-victory-continue'], () => this.game.continueAfterVictory());
    click(this.el['btn-victory-title'], () => this.game.returnToTitle(true));
    this.el['music-volume']?.addEventListener('input', (e) => { const v = +e.target.value; this.el['music-volume-out'].textContent = v + '%'; this.game.setMusicVolume(v / 100); });
    this.el['sfx-volume']?.addEventListener('input', (e) => { const v = +e.target.value; this.el['sfx-volume-out'].textContent = v + '%'; this.game.setSfxVolume(v / 100); });
    click(this.el['btn-sound-toggle'], () => this.game.toggleSound());
    click(this.el['btn-shadow-toggle'], () => this.game.toggleShadows());
  }

  closeHelp() {
    this.el['help-screen'].classList.add('hidden');
    if (this.helpFromPause) { this.el['pause-screen'].classList.remove('hidden'); this.helpFromPause = false; }
    this.helpFromTitle = false;
  }

  // ── Title / screens ─────────────────────────────────────────────────────
  hideBoot() { this.el.boot.classList.add('done'); setTimeout(() => this.el.boot.classList.add('hidden'), 800); }
  setContinue(available, sub = '') {
    this.el['btn-continue'].classList.toggle('hidden', !available);
    if (available) this.el['continue-sub'].textContent = sub;
  }
  showTitle(show) { this.el['title-screen'].classList.toggle('hidden', !show); }
  setTitleCaption(text) { if (this.el['title-time']) this.el['title-time'].textContent = text; }
  showHUD(show) { this.el.hud.classList.toggle('hidden', !show); }
  setHudVisible(show) { this.el.hud.style.opacity = show ? '1' : '0'; this.el.hud.style.transition = 'opacity .4s ease'; }

  togglePause(show, sub = '') {
    this.el['pause-screen'].classList.toggle('hidden', !show);
    if (show) {
      if (sub) this.el['pause-sub'].textContent = sub;
      this.el['btn-sound-toggle'].textContent = this.game.soundOn ? 'On' : 'Off';
      this.el['btn-shadow-toggle'].textContent = this.game.shadowsOn ? 'High' : 'Low';
      this.el['save-note'].classList.remove('flash');
      this.el['save-note'].textContent = 'Progress is saved automatically at milestones. You can also save here at any time.';
    }
  }
  showJournal(show) {
    this.isJournalOpen = show;
    this.el['journal-screen'].classList.toggle('hidden', !show);
    if (show) this.game.populateJournal();
  }
  flashSaveNote(text) { this.el['save-note'].textContent = text; this.el['save-note'].classList.add('flash'); }
  showDeath(show, text) {
    this.el['death-screen'].classList.toggle('hidden', !show);
    if (text) this.el['death-text'].textContent = text;
  }
  showVictory(show, stats = null) {
    this.el['victory-screen'].classList.toggle('hidden', !show);
    if (stats) {
      this.el['victory-stats'].innerHTML = stats.map(([v, l]) => `<div class="vs-item"><b>${v}</b><span>${l}</span></div>`).join('');
    }
  }
  setHurt(v) { this.el['hurt-fx'].style.opacity = String(clamp(v, 0, 1)); }
  flashHeal() { this.el['heal-fx'].style.opacity = '1'; setTimeout(() => { this.el['heal-fx'].style.opacity = '0'; }, 420); }

  // ── HUD setters ────────────────────────────────────────────────────────
  setPlayerHud(p) {
    const hpPct = clamp(p.hp / p.maxHp, 0, 1) * 100;
    this.el['hp-fill'].style.width = hpPct + '%';
    this.el['hp-text'].textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.el['stamina-fill'].style.width = (clamp(p.stamina / p.maxStamina, 0, 1) * 100) + '%';
    this.el['gold-text'].textContent = p.gold;
    this.el['potion-text'].textContent = p.potions;
    this.el['kills-text'].textContent = p.kills;
  }
  setQuest(title, obj, dist) {
    this.el['qt-title'].textContent = title; this.el['qt-objective'].innerHTML = obj;
    this.el['qt-distance'].textContent = dist || '';
  }
  setBoss(visible, name, sub, pct) {
    this.el['boss-bar'].classList.toggle('hidden', !visible);
    if (visible) { if (name) this.el['boss-name'].textContent = name; if (sub) this.el['boss-sub'].textContent = sub; this.el['boss-fill'].style.width = (clamp(pct, 0, 1) * 100) + '%'; }
  }
  prompt(text) {
    if (this.isTouch) { this.el['tb-interact'].classList.toggle('hidden', !text); this.promptText = text; return; }
    const p = this.el['interact-prompt'];
    if (!text) { p.classList.add('hidden'); return; }
    if (p.classList.contains('hidden') || this.el['interact-text'].textContent !== text) {
      this.el['interact-text'].textContent = text; p.classList.remove('hidden');
      p.style.animation = 'none'; void p.offsetWidth; p.style.animation = '';
    }
  }
  toast(html, kind = '', duration = 2800) {
    const el = document.createElement('div'); el.className = 'toast ' + kind; el.innerHTML = html;
    this.el.toasts.appendChild(el);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 520); }, duration);
  }
  areaBanner(kicker, title, chapter = false, duration = 2600) {
    const el = this.el['area-banner'];
    el.querySelector('.ab-kicker').textContent = kicker;
    el.querySelector('.ab-title').textContent = title;
    el.classList.toggle('chapter', chapter);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.areaTimer);
    this.areaTimer = setTimeout(() => el.classList.remove('show'), duration);
  }
  chapterCard(kicker, title, sub, duration = 2500) {
    const el = this.el.chapterCard;
    el.querySelector('.cc-kicker').textContent = kicker; el.querySelector('.cc-title').textContent = title; el.querySelector('.cc-sub').textContent = sub;
    el.classList.remove('hidden', 'out'); void el.offsetWidth;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.classList.add('hidden'), 900); }, duration);
  }
  fade(on) { this.el.fade.classList.toggle('on', on); }
  lockHint(show) { if (!this.isTouch) this.el['lock-hint'].classList.toggle('hidden', !show); }

  // ── Dialogue ───────────────────────────────────────────────────────────
  showDialogue(data) {
    this.el.dialogue.classList.remove('hidden');
    this.el['dlg-name'].textContent = data.name;
    this.el['dlg-text'].innerHTML = data.text;
    this.el['dlg-crest'].textContent = data.crest || data.name.charAt(0);
    this.el['dlg-crest'].style.background = data.crestBg || '';
    this.dialogueOptions = data.options || [];
    const box = this.el['dlg-options']; box.innerHTML = '';
    this.dialogueOptions.forEach((opt, i) => {
      const b = document.createElement('button'); b.className = 'dlg-opt' + (opt.disabled ? ' disabled' : '');
      b.innerHTML = `<span class="opt-n">${i + 1}</span><span>${opt.label}</span>${opt.price ? `<span class="opt-price">${opt.price}</span>` : ''}`;
      b.addEventListener('click', () => { this.game.audio?.sfx('click'); if (!opt.disabled) opt.action(); });
      box.appendChild(b);
    });
  }
  hideDialogue() { this.el.dialogue.classList.add('hidden'); this.dialogueOptions = []; }
  pickDialogueOption(i) { const o = this.dialogueOptions[i]; if (o && !o.disabled) { this.game.audio?.sfx('click'); o.action(); return true; } return false; }

  // ── World map drawing ──────────────────────────────────────────────────
  setWorldMap(canvas) { this.worldMap = canvas; }
  _mapUV(x, z, size) { return [((x + WORLD / 2) / WORLD) * size, ((z + WORLD / 2) / WORLD) * size]; }
  _bearing(dx, dz) { return Math.atan2(dx, -dz); }
  wrapAngle(a) { return mod(a + Math.PI, TAU) - Math.PI; }

  _drawMarkers(ctx, map, size, o = {}) {
    const markers = this.game.getMapMarkers();
    const s = size / 760;
    // chests first
    for (const m of markers) {
      if (m.type === 'chest') {
        const [x, y] = this._mapUV(m.x, m.z, size);
        ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#e0a74e'; ctx.strokeStyle = 'rgba(20,12,6,.9)'; ctx.lineWidth = 2 * s;
        ctx.fillRect(-5 * s, -4 * s, 10 * s, 8 * s); ctx.strokeRect(-5 * s, -4 * s, 10 * s, 8 * s); ctx.fillStyle = '#4a2c14'; ctx.fillRect(-1.2 * s, -4 * s, 2.4 * s, 8 * s); ctx.restore();
      }
    }
    for (const m of markers) {
      const [x, y] = this._mapUV(m.x, m.z, size);
      ctx.save(); ctx.translate(x, y);
      if (m.type === 'npc') {
        ctx.fillStyle = m.quest ? '#ffd36b' : '#8fc3f2'; ctx.strokeStyle = 'rgba(8,10,16,.9)'; ctx.lineWidth = 2.4 * s;
        ctx.beginPath(); ctx.arc(0, 0, (m.quest ? 6.5 : 5) * s, 0, TAU); ctx.fill(); ctx.stroke();
        if (m.quest) { ctx.fillStyle = '#2a1c0c'; ctx.font = `900 ${10 * s}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, 0.5 * s); }
      } else if (m.type === 'foe') {
        ctx.fillStyle = m.elite ? '#ff8b4a' : '#d5524e'; ctx.strokeStyle = 'rgba(8,10,16,.9)'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.moveTo(0, -6 * s); ctx.lineTo(6 * s, 0); ctx.lineTo(0, 6 * s); ctx.lineTo(-6 * s, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (m.type === 'herb') {
        ctx.fillStyle = '#8fd7ff'; ctx.beginPath(); ctx.arc(0, 0, 4 * s, 0, TAU); ctx.fill();
      } else if (m.type === 'landmark') {
        ctx.fillStyle = '#15110d'; ctx.strokeStyle = '#e7c887'; ctx.lineWidth = 2.5 * s;
        ctx.beginPath(); ctx.arc(0, 0, 5 * s, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    // labels for the full map
    if (o.labels) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const l of o.labels) {
        const [x, y] = this._mapUV(l.x, l.z, size);
        ctx.font = `700 ${Math.round((l.big ? 21 : 15) * s)}px Cinzel, Georgia, serif`;
        ctx.lineWidth = 5 * s; ctx.strokeStyle = 'rgba(20, 14, 9, 0.86)'; ctx.strokeText(l.name, x, y + (l.dy || -18) * s);
        ctx.fillStyle = l.big ? '#fbecd0' : '#ead7b2'; ctx.fillText(l.name, x, y + (l.dy || -18) * s);
      }
    }
    // quest marker (always on top)
    const q = markers.find((m) => m.type === 'quest');
    if (q) {
      const [x, y] = this._mapUV(q.x, q.z, size);
      const pulse = 1 + 0.16 * Math.sin(performance.now() / 260);
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.scale(pulse, pulse);
      ctx.shadowColor = 'rgba(255, 196, 84, 0.95)'; ctx.shadowBlur = 16 * s;
      ctx.fillStyle = '#ffd15c'; ctx.strokeStyle = '#3a250c'; ctx.lineWidth = 2.6 * s;
      ctx.fillRect(-9 * s, -9 * s, 18 * s, 18 * s); ctx.strokeRect(-9 * s, -9 * s, 18 * s, 18 * s);
      ctx.shadowBlur = 0; ctx.fillStyle = '#3a250c'; ctx.beginPath(); ctx.arc(0, 0, 3.2 * s, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  _drawPlayerArrow(ctx, cx, cy, size, rot, alpha = 1) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI - rot); ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = size * 0.8;
    ctx.fillStyle = '#fff6df'; ctx.strokeStyle = '#2a1e12'; ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.72, size * 0.78); ctx.lineTo(0, size * 0.36); ctx.lineTo(-size * 0.72, size * 0.78); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = '#d9a94e'; ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.36, size * 0.22); ctx.lineTo(0, size * 0.08); ctx.lineTo(-size * 0.36, size * 0.22); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawMinimap(player) {
    const ctx = this.mini; const W = 360, H = 360;
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2, 0, TAU); ctx.clip();
    if (this.worldMap) {
      const range = 96; // world units shown across the minimap diameter
      const mw = this.worldMap.width, mh = this.worldMap.height;
      const sw = (range / WORLD) * mw, sh = (range / WORLD) * mh;
      let sx = ((player.x + WORLD / 2) / WORLD) * mw - sw / 2, sy = ((player.z + WORLD / 2) / WORLD) * mh - sh / 2;
      ctx.fillStyle = '#3a3a2c'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(this.worldMap, sx, sy, sw, sh, 0, 0, W, H);
      // vignette
      const grd = ctx.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, W * 0.52);
      grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(10,8,6,0.55)');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
      const scale = W / range;
      const toMini = (x, z) => [(x - player.x) * scale + W / 2, (z - player.z) * scale + H / 2];
      const markers = this.game.getMapMarkers();
      for (const m of markers) {
        const dx = m.x - player.x, dz = m.z - player.z;
        if (Math.hypot(dx, dz) > range * 0.52) continue;
        const [x, y] = toMini(m.x, m.z);
        if (m.type === 'chest') {
          ctx.fillStyle = '#f0b455'; ctx.strokeStyle = '#22150a'; ctx.lineWidth = 2.5; ctx.fillRect(x - 6, y - 5, 12, 10); ctx.strokeRect(x - 6, y - 5, 12, 10);
        } else if (m.type === 'npc') {
          ctx.fillStyle = m.quest ? '#ffd36b' : '#93c6f4'; ctx.strokeStyle = 'rgba(8,10,16,.95)'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(x, y, m.quest ? 8 : 5.5, 0, TAU); ctx.fill(); ctx.stroke();
          if (m.quest) { ctx.fillStyle = '#2b1d0d'; ctx.font = '900 12px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, y + 0.5); }
        } else if (m.type === 'foe') {
          ctx.fillStyle = m.elite ? '#ff924f' : '#e05a54'; ctx.strokeStyle = 'rgba(8,10,16,.95)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        } else if (m.type === 'herb') {
          ctx.fillStyle = '#9be0ff'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
        }
      }
      // edge-clamped quest arrow
      const q = markers.find((m) => m.type === 'quest');
      if (q) {
        let dx = (q.x - player.x) * scale, dy = (q.z - player.z) * scale;
        const d = Math.hypot(dx, dy), maxD = W * 0.42;
        if (d > maxD) { const k = maxD / d; dx *= k; dy *= k; }
        const x = W / 2 + dx, y = H / 2 + dy, pulse = 1 + 0.14 * Math.sin(performance.now() / 240);
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.scale(pulse, pulse);
        ctx.shadowColor = 'rgba(255,200,90,.95)'; ctx.shadowBlur = 18; ctx.fillStyle = '#ffd15c'; ctx.strokeStyle = '#33210b'; ctx.lineWidth = 3;
        ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20); ctx.restore();
      }
    }
    ctx.restore();
    // player arrow at centre
    this._drawPlayerArrow(ctx, W / 2, H / 2, 15, player.rot, 1);
  }

  drawFullMap() {
    const ctx = this.full, S = 760;
    ctx.clearRect(0, 0, S, S);
    if (this.worldMap) ctx.drawImage(this.worldMap, 0, 0, S, S);
    const labels = [
      { x: 0, z: 10, name: 'Aldermere', big: true, dy: -32 },
      { x: -68, z: -64, name: 'Ravenspire Castle', big: true, dy: -45 },
      { x: 82, z: 46, name: 'Mirrormere', big: false, dy: 14 },
      { x: 56, z: -38, name: 'Bandit Camp', big: false, dy: 22 },
      { x: 30, z: 92, name: 'The Old Stones', big: false, dy: 24 },
      { x: -46, z: 36, name: 'Harrow Mill', big: false, dy: 24 },
      { x: -22, z: 29, name: 'Wolf Meadow', big: false, dy: 22 },
    ];
    this._drawMarkers(ctx, this.worldMap, S, { labels });
    this._drawPlayerArrow(ctx, ...this._mapUV(this.game.player.x, this.game.player.z, S), 14, this.game.player.rot, 1);
    // compass rose
    ctx.save(); ctx.translate(S - 60, 60); ctx.strokeStyle = 'rgba(244,228,188,.75)'; ctx.fillStyle = 'rgba(244,228,188,.9)';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 28, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) { ctx.save(); ctx.rotate(i * Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(6, -6); ctx.lineTo(-6, -6); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.font = '700 12px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f8e4bd'; ctx.fillText('N', 0, -45);
    ctx.restore();
  }

  drawCompass(player, cameraYaw) {
    const ctx = this.compass, W = 520, H = 58, cx = W / 2, cy = 34;
    ctx.clearRect(0, 0, W, H);
    const heading = -cameraYaw; // bearing the camera faces
    const span = 100; // degrees visible to each side
    const pxPerDeg = (W * 0.42) / span;
    // baseline arc
    ctx.strokeStyle = 'rgba(224,187,114,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(30, cy + 10); ctx.lineTo(W - 30, cy + 10); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let deg = 0; deg < 360; deg += 15) {
      const d = this.wrapAngle((deg - heading) * Math.PI / 180) * 180 / Math.PI;
      if (Math.abs(d) > span) continue;
      const x = cx + d * pxPerDeg;
      const fade = 1 - smoothstep(span * 0.6, span, Math.abs(d));
      const major = deg % 45 === 0;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = major ? '#f2d596' : 'rgba(236,220,188,0.6)';
      ctx.lineWidth = major ? 2.2 : 1.2;
      ctx.beginPath(); ctx.moveTo(x, cy + 10); ctx.lineTo(x, cy + (major ? -2 : 4)); ctx.stroke();
      const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      if (deg % 45 === 0) {
        ctx.font = deg % 90 === 0 ? '700 17px Cinzel, Georgia, serif' : '600 10px Cinzel, Georgia, serif';
        ctx.fillStyle = deg === 0 ? '#ffd985' : (deg % 90 === 0 ? '#f4e5c6' : 'rgba(232,214,178,0.72)');
        ctx.fillText(names[deg], x, cy - 13);
      }
    }
    // center notch
    ctx.globalAlpha = 1; ctx.fillStyle = '#f8d992';
    ctx.beginPath(); ctx.moveTo(cx, cy + 13); ctx.lineTo(cx - 6, cy + 22); ctx.lineTo(cx + 6, cy + 22); ctx.closePath(); ctx.fill();
    // markers
    const markers = this.game.getMapMarkers().filter((m) => m.type === 'quest' || m.type === 'npc' && m.quest);
    const seen = new Set();
    for (const m of markers) {
      const key = m.id || (m.x + ',' + m.z);
      if (seen.has(key)) continue; seen.add(key);
      const bearing = this._bearing(m.x - player.x, m.z - player.z);
      let d = this.wrapAngle(bearing - heading) * 180 / Math.PI;
      const clamped = clamp(d, -span + 4, span - 4);
      const x = cx + clamped * pxPerDeg;
      const dist = Math.hypot(m.x - player.x, m.z - player.z);
      ctx.save(); ctx.translate(x, 13);
      if (m.type === 'quest') {
        ctx.rotate(Math.PI / 4); ctx.fillStyle = '#ffd15c'; ctx.strokeStyle = '#34220c'; ctx.lineWidth = 2;
        ctx.fillRect(-5.5, -5.5, 11, 11); ctx.strokeRect(-5.5, -5.5, 11, 11);
        ctx.rotate(-Math.PI / 4); ctx.restore();
        ctx.font = '700 10px Cinzel, Georgia, serif'; ctx.fillStyle = '#ffe3a3'; ctx.textAlign = 'center';
        ctx.fillText(dist < 1000 ? Math.round(dist) + 'm' : '', x, 2);
      } else {
        ctx.restore(); ctx.fillStyle = '#8fc3f2'; ctx.strokeStyle = '#0c1119'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, 13, 4.5, 0, TAU); ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ── Enemy tags & floats ────────────────────────────────────────────────
  ensureEnemyTag(enemy) {
    if (this.tags.has(enemy.id)) return;
    const el = document.createElement('div'); el.className = 'enemy-tag' + (enemy.elite ? ' elite' : '');
    el.innerHTML = `<div class="et-name">${enemy.elite ? '<span class="et-mark">✦</span>' : ''}${enemy.name}</div><div class="et-bar"><div class="et-fill"></div></div>`;
    this.el['enemy-layer'].appendChild(el);
    this.tags.set(enemy.id, { el, fill: el.querySelector('.et-fill') });
  }
  removeEnemyTag(id) { const t = this.tags.get(id); if (t) { t.el.remove(); this.tags.delete(id); } }
  updateEnemyTags(camera, enemies, player) {
    const w = window.innerWidth, h = window.innerHeight;
    for (const e of enemies) {
      const t = this.tags.get(e.id); if (!t) continue;
      const show = e.alive && !e.hidden && e !== this.game.boss || (e === this.game.boss && e.alive && e.state !== 'idle' && e.state !== 'dormant');
      if (!show || e.type === 'boss') { t.el.style.opacity = '0'; continue; }
      const pos = e.headPos();
      const dist = Math.hypot(e.x - player.x, e.z - player.z);
      const p = pos.clone().project(camera);
      if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1 || dist > 46) { t.el.style.opacity = '0'; continue; }
      const sx = (p.x * 0.5 + 0.5) * w, sy = (-p.y * 0.5 + 0.5) * h;
      const sc = clamp(1.25 - dist / 55, 0.55, 1.05);
      t.el.style.opacity = String(clamp(1.3 - dist / 42, 0.25, 1));
      t.el.style.transform = `translate(${sx}px, ${sy}px) scale(${sc})`;
      t.el.style.left = '0'; t.el.style.top = '0'; t.el.style.marginLeft = '-60px';
      t.el.style.display = 'block';
      t.fill.style.width = clamp(e.hp / e.maxHp, 0, 1) * 100 + '%';
    }
  }
  spawnFloat(worldPos, text, cls = '', o = {}) {
    const el = document.createElement('div'); el.className = 'dmg-num ' + cls; el.textContent = text;
    this.el['float-layer'].appendChild(el);
    this.floats.push({ el, pos: worldPos.clone(), vx: (Math.random() - 0.5) * 30, life: o.life || 0.95, max: o.life || 0.95, rise: o.rise || 1.5 });
  }
  updateFloats(camera, dt) {
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.life -= dt;
      if (f.life <= 0) { f.el.remove(); this.floats.splice(i, 1); continue; }
      f.pos.y += dt * f.rise;
      const p = f.pos.clone().project(camera);
      if (p.z > 1 || p.z < -1) { f.el.style.opacity = '0'; continue; }
      const t = 1 - f.life / f.max;
      const sx = (p.x * 0.5 + 0.5) * w + f.vx * t, sy = (-p.y * 0.5 + 0.5) * h;
      const scale = t < 0.15 ? lerp(0.5, 1.15, t / 0.15) : lerp(1.15, 0.92, (t - 0.15) / 0.85);
      f.el.style.left = sx + 'px'; f.el.style.top = sy + 'px';
      f.el.style.opacity = String(clamp(f.life / (f.max * 0.45), 0, 1));
      f.el.style.transform = `translate(-50%, -50%) scale(${scale})`;
    }
  }
  project(worldPos, camera) {
    const p = worldPos.clone().project(camera);
    if (p.z > 1 || p.z < -1) return null;
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  }
}
