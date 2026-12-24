/**
 * Super Sprint — платформер (Mario-like) с инвентарём, баффами, крафтом,
 * спрайтовой анимацией, частицами, Web Audio и мобильным управлением.
 */
(() => {
  'use strict';

  const U = window.GameUtils;

  // -------------------------------------------------
  // CONFIG
  // -------------------------------------------------
  const TILE = 40;
  const GRAVITY = 1700;
  const JUMP_VELOCITY = -920;
  const MOVE_SPEED = 280;
  const MAX_FALL = 900;
  const WORLD_HEIGHT_TILES = 15;

  const DIFFICULTIES = {
    easy:   { id: 'easy',   label: 'Лёгкая',   lives: 5, time: 150, enemySpeed: 55,  enemyCountMul: 0.75, coinMul: 1.2 },
    normal: { id: 'normal', label: 'Нормальная', lives: 3, time: 120, enemySpeed: 75,  enemyCountMul: 1.0,  coinMul: 1.0 },
    hard:   { id: 'hard',   label: 'Сложная', lives: 2, time: 95,  enemySpeed: 105, enemyCountMul: 1.35, coinMul: 0.9 }
  };

  const STORAGE_KEY = 'super_sprint_records_v1';
  const MAX_RECORDS = 5;

  // -------------------------------------------------
  // STATE
  // -------------------------------------------------
  const state = {
    mode: 'menu', // menu, playing, paused, inventory, gameover, win
    difficulty: DIFFICULTIES.normal,
    level: 1,
    score: 0,
    bestScore: 0,
    lives: 3,
    maxLives: 3,
    timeLeft: 120,
    elapsed: 0,
    cameraX: 0,
    cameraY: 0,
    worldWidth: 3000,
    worldHeight: 600,
    shake: 0,
    combo: 1,
    comboTimer: 0,
    message: '',
    messageTimer: 0,
    newRecord: false,
    // objects
    player: null,
    platforms: [],
    coins: [],
    enemies: [],
    items: [],
    particles: [],
    flag: null,
    // inventory / buffs
    inventory: [], // array of item ids (max 8)
    selectedSlots: [], // indices in inventory
    consumables: { heal: 0, shield: 0, speed: 0, doubleScore: 0, power: 0 },
    buffs: {}, // {speed: seconds, shield: seconds, doubleScore: seconds}
    // input
    keys: new Set(),
    touch: { left: false, right: false, jump: false },
    // loop
    rafId: 0,
    lastTs: 0,
    accumulator: 0
  };

  // -------------------------------------------------
  // DOM
  // -------------------------------------------------
  const dom = {
    screenStart: document.getElementById('screenStart'),
    screenGame: document.getElementById('screenGame'),
    screenOver: document.getElementById('screenOver'),

    btnStart: document.getElementById('btnStart'),
    btnPause: document.getElementById('btnPause'),
    btnResume: document.getElementById('btnResume'),
    btnRestart: document.getElementById('btnRestart'),
    btnToMenu: document.getElementById('btnToMenu'),
    btnInventory: document.getElementById('btnInventory'),
    btnCloseInventory: document.getElementById('btnCloseInventory'),
    btnPlayAgain: document.getElementById('btnPlayAgain'),
    btnOverMenu: document.getElementById('btnOverMenu'),
    btnMute: document.getElementById('btnMute'),
    muteLabel: document.getElementById('muteLabel'),

    musicVolume: document.getElementById('musicVolume'),
    sfxVolume: document.getElementById('sfxVolume'),
    musicVolumeVal: document.getElementById('musicVolumeVal'),
    sfxVolumeVal: document.getElementById('sfxVolumeVal'),

    hudScore: document.getElementById('hudScore'),
    hudBest: document.getElementById('hudBest'),
    hudLives: document.getElementById('hudLives'),
    hudLevel: document.getElementById('hudLevel'),
    hudTime: document.getElementById('hudTime'),
    hudBuffs: document.getElementById('hudBuffs'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    inventoryOverlay: document.getElementById('inventoryOverlay'),
    inventoryGrid: document.getElementById('inventoryGrid'),
    craftSlotAVal: document.getElementById('craftSlotAVal'),
    craftSlotBVal: document.getElementById('craftSlotBVal'),
    btnCraft: document.getElementById('btnCraft'),
    btnCraftClear: document.getElementById('btnCraftClear'),
    craftResult: document.getElementById('craftResult'),

    qbSpeed: document.getElementById('qbSpeed'),
    qbShield: document.getElementById('qbShield'),
    qbDouble: document.getElementById('qbDouble'),
    qbPower: document.getElementById('qbPower'),
    qbHeal: document.getElementById('qbHeal'),

    overKicker: document.getElementById('overKicker'),
    overTitle: document.getElementById('overTitle'),
    overText: document.getElementById('overText'),
    overScore: document.getElementById('overScore'),
    overBest: document.getElementById('overBest'),
    overLevel: document.getElementById('overLevel'),
    overTime: document.getElementById('overTime'),
    newRecordBanner: document.getElementById('newRecordBanner'),

    recordsStart: document.getElementById('recordsStart'),
    recordsOver: document.getElementById('recordsOver'),

    stage: document.getElementById('gameStage'),
    canvas: document.getElementById('gameCanvas'),

    touchLeft: document.getElementById('touchLeft'),
    touchRight: document.getElementById('touchRight'),
    touchJump: document.getElementById('touchJump'),
    touchInv: document.getElementById('touchInv')
  };

  const ctx = dom.canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // -------------------------------------------------
  // UTIL / STORAGE
  // -------------------------------------------------
  function clamp(v, min, max) { return U.clamp(v, min, max); }
  function rand(min, max) { return Math.random() * (max - min) + min; }
  function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
  function formatTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(r => r && typeof r.score === 'number').slice(0, MAX_RECORDS) : [];
    } catch (_) { return []; }
  }
  function saveRecords(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECORDS))); } catch (_) {}
  }
  function bestScore() {
    const rec = loadRecords();
    return rec.length ? rec[0].score : 0;
  }
  function addRecord(entry) {
    const list = loadRecords();
    const prevBest = list.length ? list[0].score : 0;
    const record = { score: entry.score, level: entry.level, difficulty: entry.difficulty, date: Date.now() };
    list.push(record);
    list.sort((a, b) => b.score - a.score || b.level - a.level);
    const trimmed = list.slice(0, MAX_RECORDS);
    saveRecords(trimmed);
    const isNew = record.score > 0 && record.score >= prevBest && trimmed[0] && trimmed[0].date === record.date;
    return { list: trimmed, isNew };
  }
  function renderRecords(el, list) {
    el.innerHTML = '';
    if (!list || !list.length) {
      const li = document.createElement('li');
      li.className = 'records-empty';
      li.textContent = 'Пока нет рекордов. Первый забег — ваш!';
      el.appendChild(li);
      return;
    }
    list.forEach(r => {
      const li = document.createElement('li');
      const score = document.createElement('span');
      score.className = 'rec-score';
      score.textContent = String(r.score);
      const meta = document.createElement('span');
      meta.className = 'rec-meta';
      const diff = DIFFICULTIES[r.difficulty] ? DIFFICULTIES[r.difficulty].label : '—';
      meta.textContent = diff + ' · ур. ' + (r.level || 1);
      li.appendChild(score);
      li.appendChild(meta);
      el.appendChild(li);
    });
  }
  function refreshRecordsUI() {
    const list = loadRecords();
    renderRecords(dom.recordsStart, list);
    renderRecords(dom.recordsOver, list);
    state.bestScore = bestScore();
    dom.hudBest.textContent = String(state.bestScore);
  }

  // -------------------------------------------------
  // AUDIO (Web Audio API)
  // -------------------------------------------------
  const audio = {
    ctx: null,
    master: null,
    musicGain: null,
    sfxGain: null,
    muted: false,
    musicVolume: 0.45,
    sfxVolume: 0.7,
    musicTimer: null,
    musicStep: 0,
    musicOn: false,

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      this.sfxGain.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes();
    },

    applyVolumes() {
      if (!this.master) return;
      this.master.gain.value = this.muted ? 0 : 1;
      this.musicGain.gain.value = this.musicVolume;
      this.sfxGain.gain.value = this.sfxVolume;
    },

    setMusicVolume(v) { this.musicVolume = clamp(v, 0, 1); this.ensure(); this.applyVolumes(); },
    setSfxVolume(v) { this.sfxVolume = clamp(v, 0, 1); this.ensure(); this.applyVolumes(); },
    toggleMute() {
      this.muted = !this.muted;
      this.ensure();
      this.applyVolumes();
      dom.muteLabel.textContent = this.muted ? 'Звук: выкл' : 'Звук: вкл';
      dom.btnMute.setAttribute('aria-pressed', String(this.muted));
    },

    tone({ freq = 440, endFreq = null, dur = 0.1, type = 'square', vol = 0.2, when = 0, dest = 'sfx', attack = 0.01, release = 0.04 }) {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(dest === 'music' ? this.musicGain : this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },

    sfxJump() { this.ensure(); this.tone({ freq: 320, endFreq: 720, dur: 0.12, type: 'square', vol: 0.12 }); },
    sfxCoin() { this.ensure(); this.tone({ freq: 880, endFreq: 1400, dur: 0.08, type: 'square', vol: 0.1 }); this.tone({ freq: 1320, endFreq: 1760, dur: 0.1, type: 'square', vol: 0.08, when: 0.06 }); },
    sfxStomp() { this.ensure(); this.tone({ freq: 220, endFreq: 90, dur: 0.12, type: 'square', vol: 0.12 }); },
    sfxHit() { this.ensure(); this.tone({ freq: 160, endFreq: 50, dur: 0.2, type: 'sawtooth', vol: 0.12 }); },
    sfxPower() { this.ensure(); this.tone({ freq: 440, endFreq: 880, dur: 0.1, type: 'triangle', vol: 0.12 }); this.tone({ freq: 660, endFreq: 1320, dur: 0.14, type: 'triangle', vol: 0.1, when: 0.08 }); },
    sfxCraft() { this.ensure(); this.tone({ freq: 520, endFreq: 980, dur: 0.09, type: 'triangle', vol: 0.1 }); this.tone({ freq: 780, endFreq: 1200, dur: 0.12, type: 'triangle', vol: 0.08, when: 0.07 }); },
    sfxWin() { this.ensure(); [523,659,784,1047].forEach((f,i)=>this.tone({freq:f,endFreq:f*1.02,dur:0.16,type:'square',vol:0.09,when:i*0.1})); },
    sfxLose() { this.ensure(); [330,262,196,131].forEach((f,i)=>this.tone({freq:f,endFreq:f*0.8,dur:0.2,type:'triangle',vol:0.1,when:i*0.12})); },
    sfxSelect() { this.ensure(); this.tone({ freq: 500, endFreq: 700, dur: 0.05, type: 'square', vol: 0.06 }); },

    startMusic() {
      this.ensure();
      if (!this.ctx || this.musicTimer) return;
      this.musicOn = true;
      this.musicStep = 0;
      const melody = [262, 330, 392, 523, 392, 330, 294, 349, 440, 349, 294, 262, 330, 392, 330, 294];
      const bass =   [131, 131, 165, 165, 196, 196, 147, 147, 175, 175, 147, 147, 131, 165, 196, 131];
      const tick = () => {
        if (!this.musicOn || !this.ctx) return;
        const i = this.musicStep % melody.length;
        // melody
        this.tone({ freq: melody[i], dur: 0.16, type: 'square', vol: 0.05, dest: 'music' });
        // bass on even steps
        if (i % 2 === 0) this.tone({ freq: bass[i], dur: 0.2, type: 'triangle', vol: 0.045, dest: 'music' });
        this.musicStep++;
      };
      tick();
      this.musicTimer = window.setInterval(tick, 220);
    },

    stopMusic() {
      this.musicOn = false;
      if (this.musicTimer) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }
  };

  // -------------------------------------------------
  // SPRITES (procedurally generated sprite sheets)
  // -------------------------------------------------
  const sprites = {};

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return { c, x };
  }

  function makeSpriteSheet(frames, w, h, drawFrame) {
    const { c, x } = makeCanvas(w * frames, h);
    for (let i = 0; i < frames; i++) {
      x.save();
      x.translate(i * w, 0);
      drawFrame(x, i, w, h);
      x.restore();
    }
    return { image: c, frameWidth: w, frameHeight: h, frames };
  }

  function buildSprites() {
    // Original dusk-courier palette (no plumber/brick colors)
    const P = {
      suit: '#1fb5a8',
      suitDark: '#0e6f78',
      suitLight: '#6ff0dd',
      helm: '#f2efe2',
      helmShade: '#b8b4c8',
      visor: '#ffb02e',
      visorDark: '#b85c12',
      scarf: '#ff6b4a',
      dark: '#161233',
      white: '#fdfbff',
      boot: '#2a2550',
      bootLight: '#5a4fa0',
      gold: '#ffd23f'
    };

    // Player sprite sheet: 10 frames (idle, idle2, run1-4, jump, fall, skid, hurt)
    sprites.player = makeSpriteSheet(10, 40, 48, (x, f, w, h) => {
      const isRun = f >= 2 && f <= 5;
      const isJump = f === 6;
      const isFall = f === 7;
      const isSkid = f === 8;
      const isHurt = f === 9;

      let bob = 0;
      let legL = 0, legR = 0, armL = 0, armR = 0;
      let headBob = 0;

      if (f === 1) { headBob = 1; }
      if (f === 2) { legL = -4; legR = 3; armL = 3; armR = -3; }
      if (f === 3) { legL = -1; legR = 1; armL = 1; armR = -1; bob = 1; }
      if (f === 4) { legL = 3; legR = -4; armL = -3; armR = 3; }
      if (f === 5) { legL = 1; legR = -1; armL = -1; armR = 1; bob = 1; }
      if (isSkid) { legL = -2; legR = 2; armL = -2; armR = 2; }

      const px = (v) => Math.round(v);
      const r = (col, rx, ry, rw, rh) => { x.fillStyle = col; x.fillRect(px(rx), px(ry + bob), px(rw), px(rh)); };
      const rhb = (col, rx, ry, rw, rh) => { x.fillStyle = col; x.fillRect(px(rx), px(ry + bob + headBob), px(rw), px(rh)); };

      // === HELMET (ivory dome with amber visor and beacon) ===
      rhb(P.dark, 25, 0, 3, 2);          // antenna tip
      rhb(P.visor, 25, 2, 2, 2);
      rhb(P.dark, 14, 1, 12, 1);
      rhb(P.helm, 14, 2, 10, 2);
      rhb(P.helm, 12, 4, 16, 2);
      rhb(P.helm, 10, 6, 20, 4);
      rhb(P.helmShade, 10, 10, 4, 4);
      rhb(P.helmShade, 28, 10, 2, 4);
      rhb(P.dark, 12, 10, 18, 7);        // visor frame
      if (isHurt) {
        rhb(P.white, 15, 12, 4, 2);      // > < eyes
        rhb(P.visorDark, 17, 10, 2, 4);
        rhb(P.white, 23, 12, 4, 2);
        rhb(P.visorDark, 23, 10, 2, 4);
      } else if (f === 1) {
        rhb(P.visor, 14, 13, 14, 2);     // blink (visor narrows)
        rhb(P.visorDark, 14, 13, 14, 1);
      } else {
        rhb(P.visor, 14, 11, 14, 5);
        rhb(P.visorDark, 24, 13, 4, 3);
        rhb(P.white, 16, 11, 4, 2);      // glint
      }
      rhb(P.helm, 12, 17, 16, 2);        // jaw guard
      rhb(P.helmShade, 14, 19, 12, 1);
      rhb(P.visorDark, 8, 11, 2, 4);     // ear comm

      // === SCARF ===
      r(P.scarf, 12, 19, 16, 3);
      const tail = isRun ? (f % 2 === 0 ? 0 : 1) : 0;
      r(P.scarf, 5, 20 + tail, 7, 2);
      r(P.scarf, 2, 22 - tail, 4, 2);
      r(P.visorDark, 12, 21, 6, 1);

      // === TORSO ===
      r(P.suit, 12, 22, 16, 4);
      r(P.suit, 10, 24, 20, 4);
      r(P.suitDark, 10, 28, 4, 2);
      r(P.suitDark, 26, 28, 4, 2);
      // chest plate
      r(P.dark, 16, 23, 8, 5);
      r(P.helm, 17, 24, 6, 3);
      r(P.visor, 19, 25, 2, 2);
      // belt
      r(P.dark, 10, 29, 20, 2);
      r(P.gold, 18, 29, 4, 2);
      r(P.dark, 19, 29, 2, 2);

      // === ARMS ===
      if (isJump || isFall) {
        // arms raised
        r(P.suit, 6, 14, 4, 8);
        r(P.suitDark, 6, 20, 4, 2);
        r(P.helm, 6, 12, 4, 3);
        r(P.suit, 30, 14, 4, 8);
        r(P.suitDark, 30, 20, 4, 2);
        r(P.helm, 30, 12, 4, 3);
      } else if (isSkid) {
        // arms back
        r(P.suit, 6, 22, 4, 8);
        r(P.helm, 6, 30, 4, 3);
        r(P.suit, 28, 20, 6, 6);
        r(P.helm, 30, 26, 4, 3);
      } else if (isHurt) {
        r(P.suit, 6, 18, 4, 8);
        r(P.helm, 6, 16, 4, 3);
        r(P.suit, 30, 18, 4, 8);
        r(P.helm, 30, 16, 4, 3);
      } else {
        r(P.suit, 7 + armL, 24, 4, 6);
        r(P.suitDark, 7 + armL, 28, 4, 2);
        r(P.helm, 7 + armL, 30, 4, 3);
        r(P.suit, 29 + armR, 24, 4, 6);
        r(P.suitDark, 29 + armR, 28, 4, 2);
        r(P.helm, 29 + armR, 30, 4, 3);
      }

      // === LEGS / BOOTS ===
      if (isJump) {
        r(P.suitDark, 10, 30, 6, 6);
        r(P.suitDark, 24, 28, 6, 8);
        r(P.boot, 8, 36, 8, 4);
        r(P.boot, 24, 36, 8, 4);
        r(P.visor, 8, 36, 8, 1);
      } else if (isFall) {
        r(P.suitDark, 8, 30, 6, 8);
        r(P.suitDark, 26, 30, 6, 8);
        r(P.boot, 6, 38, 8, 4);
        r(P.boot, 26, 38, 8, 4);
        r(P.visor, 6, 38, 8, 1);
        r(P.visor, 26, 38, 8, 1);
      } else if (isSkid) {
        r(P.suitDark, 10, 30, 6, 8);
        r(P.suitDark, 22, 30, 6, 8);
        r(P.boot, 8, 38, 10, 4);
        r(P.boot, 22, 38, 8, 4);
        r(P.bootLight, 8, 38, 10, 1);
      } else {
        r(P.suitDark, 12 + legL, 30, 6, 8);
        r(P.suitDark, 22 + legR, 30, 6, 8);
        r(P.boot, 10 + legL, 38, 8, 4);
        r(P.boot, 22 + legR, 38, 8, 4);
        r(P.bootLight, 10 + legL, 38, 8, 1);
        r(P.bootLight, 22 + legR, 38, 8, 1);
      }

      if (isHurt) {
        x.fillStyle = 'rgba(255,255,255,0.35)';
        x.fillRect(0, 0, w, h);
      }
    });

    // Enemy: violet rune beetle, 4 frames
    sprites.enemy = makeSpriteSheet(4, 40, 32, (x, f, w, h) => {
      const squish = (f % 2 === 0) ? 0 : 1;
      const shift = (f % 2 === 0) ? 0 : 2;
      const r = (col, rx, ry, rw, rh) => { x.fillStyle = col; x.fillRect(rx, ry + squish, rw, rh); };

      // legs
      r('#161233', 4 + shift, 24, 8, 4);
      r('#161233', 28 - shift, 24, 8, 4);
      r('#161233', 10, 26 - shift, 6, 4);
      r('#161233', 24, 26 - shift, 6, 4);

      // shell outline
      r('#1e1548', 10, 6, 20, 2);
      r('#1e1548', 6, 8, 28, 4);
      r('#1e1548', 4, 12, 32, 10);
      r('#1e1548', 6, 22, 28, 4);
      // shell body
      r('#5a35b8', 10, 8, 20, 2);
      r('#5a35b8', 8, 10, 24, 4);
      r('#5a35b8', 6, 14, 28, 6);
      r('#5a35b8', 8, 20, 24, 2);
      // highlights
      r('#9d7bf0', 10, 8, 8, 2);
      r('#9d7bf0', 8, 10, 4, 4);
      r('#7a55d8', 12, 12, 4, 2);
      // center seam
      r('#2a1b66', 19, 8, 2, 14);
      // glowing rune spots
      r('#5ff2e0', 12, 15, 4, 3);
      r('#5ff2e0', 24, 15, 4, 3);
      r('#c8fff5', 13, 16, 2, 1);
      r('#c8fff5', 25, 16, 2, 1);

      // head plates + amber eyes
      r('#1e1548', 6, 18, 8, 6);
      r('#1e1548', 26, 18, 8, 6);
      r('#ffb02e', 8, 20, 5, 2);
      r('#ffb02e', 27, 20, 5, 2);
      r('#fff0b8', 8, 20, 2, 1);

      // mandibles
      r('#161233', 2, 20, 4, 2);
      r('#161233', 34, 20, 4, 2);
    });

    // Energy token 6 frames
    sprites.coin = makeSpriteSheet(6, 24, 24, (x, f, w, h) => {
      const widths = [14, 10, 6, 2, 6, 10];
      const cw = widths[f];
      const cx = Math.floor((24 - cw) / 2);
      // dark edge
      x.fillStyle = '#10103a';
      x.fillRect(cx - 1, 2, cw + 2, 20);
      // body (teal energy)
      x.fillStyle = '#2ee6c8';
      x.fillRect(cx, 3, cw, 18);
      // highlight
      x.fillStyle = '#d8fff7';
      if (cw >= 6) x.fillRect(cx + 2, 5, 2, 5);
      // shadow
      x.fillStyle = '#0d8f8c';
      if (cw >= 6) x.fillRect(cx + cw - 4, 5, 2, 14);
      // amber core
      x.fillStyle = '#ffb02e';
      if (cw >= 10) x.fillRect(cx + 4, 8, 2, 8);
      x.fillStyle = '#ffe38a';
      if (cw >= 10) x.fillRect(cx + 4, 8, 2, 2);
    });

    // Items 3 frames (0 = sunfruit for 'mushroom', 1 = crystal, 2 = herb)
    sprites.items = makeSpriteSheet(3, 28, 28, (x, f) => {
      if (f === 0) {
        // Sunfruit (amber fruit with leaf)
        x.fillStyle = '#7a2d12';
        x.fillRect(10, 4, 8, 2); x.fillRect(7, 6, 14, 2);
        x.fillRect(5, 8, 18, 8); x.fillRect(6, 16, 16, 6); x.fillRect(8, 22, 12, 2);
        // leaf + stem
        x.fillStyle = '#0f7a68';
        x.fillRect(15, 4, 2, 3);
        x.fillStyle = '#3fe0b0';
        x.fillRect(17, 2, 6, 3); x.fillRect(21, 1, 3, 2);
        x.fillStyle = '#9df5d8';
        x.fillRect(18, 2, 3, 1);
        // fruit body
        x.fillStyle = '#ff8a3d';
        x.fillRect(10, 6, 8, 2); x.fillRect(7, 8, 14, 8);
        x.fillRect(8, 16, 12, 4); x.fillRect(10, 20, 8, 2);
        // highlight
        x.fillStyle = '#ffd27a';
        x.fillRect(9, 9, 3, 4); x.fillRect(9, 13, 2, 2);
        // shadow
        x.fillStyle = '#c9551c';
        x.fillRect(17, 14, 3, 5); x.fillRect(14, 20, 4, 2);
      } else if (f === 1) {
        // Magenta crystal
        x.fillStyle = '#6d1449';
        x.fillRect(12, 2, 4, 2); x.fillRect(8, 4, 12, 2); x.fillRect(6, 6, 16, 4);
        x.fillRect(8, 10, 12, 4); x.fillRect(10, 14, 8, 4); x.fillRect(12, 18, 4, 4);
        x.fillStyle = '#ff4fa3';
        x.fillRect(12, 3, 4, 2); x.fillRect(9, 5, 10, 2); x.fillRect(8, 7, 12, 3);
        x.fillRect(10, 10, 8, 4); x.fillRect(11, 14, 6, 4); x.fillRect(13, 18, 2, 3);
        x.fillStyle = '#ffc1e3';
        x.fillRect(10, 6, 4, 4); x.fillRect(10, 10, 2, 4);
        x.fillStyle = '#fdfbff';
        x.fillRect(10, 6, 2, 2);
      } else {
        // Glow sprout
        x.fillStyle = '#0f7a68';
        x.fillRect(13, 14, 2, 10);
        x.fillRect(9, 21, 4, 2);
        x.fillRect(15, 19, 4, 2);
        x.fillStyle = '#38d6a4';
        x.fillRect(8, 6, 12, 2); x.fillRect(6, 8, 16, 4); x.fillRect(8, 12, 12, 2);
        x.fillRect(5, 15, 5, 3); x.fillRect(18, 13, 5, 3);
        x.fillStyle = '#9df5d8';
        x.fillRect(9, 8, 4, 2); x.fillRect(6, 15, 3, 2);
        x.fillStyle = '#ffb02e';
        x.fillRect(11, 8, 6, 4);
        x.fillStyle = '#ffe38a';
        x.fillRect(12, 9, 2, 2);
      }
    });

    // Beacon banner 2 frames (crystal pylon instead of flagpole)
    sprites.flag = makeSpriteSheet(2, 32, 64, (x, f) => {
      // pylon
      x.fillStyle = '#141033';
      x.fillRect(11, 6, 8, 56);
      x.fillStyle = '#2a2550';
      x.fillRect(12, 6, 6, 54);
      x.fillStyle = '#5a4fa0';
      x.fillRect(12, 6, 2, 52);
      // energy nodes
      x.fillStyle = '#5ff2e0';
      x.fillRect(13, 18, 4, 3);
      x.fillRect(13, 30, 4, 3);
      x.fillRect(13, 42, 4, 3);
      // beacon gem
      x.fillStyle = '#141033';
      x.fillRect(14, 0, 4, 2); x.fillRect(12, 2, 8, 4); x.fillRect(14, 6, 4, 2);
      x.fillStyle = '#ffb02e';
      x.fillRect(14, 1, 4, 2); x.fillRect(13, 3, 6, 3);
      x.fillStyle = '#ffe38a';
      x.fillRect(14, 2, 2, 2);
      // waving banner
      const wave = f === 0 ? 0 : 2;
      x.fillStyle = '#7a2d12';
      x.fillRect(18, 8 + wave, 13, 6);
      x.fillRect(18, 14 + wave, 10, 5);
      x.fillRect(18, 19 + wave, 6, 3);
      x.fillStyle = '#ff8a3d';
      x.fillRect(19, 9 + wave, 11, 4);
      x.fillRect(19, 14 + wave, 8, 4);
      x.fillRect(19, 19 + wave, 4, 2);
      x.fillStyle = '#ffd27a';
      x.fillRect(19, 9 + wave, 8, 1);
      x.fillStyle = '#ffb02e';
      x.fillRect(22, 12 + wave, 2, 2);
    });

    // Ground/platform tiles are drawn procedurally in render
  }

  function drawSprite(sprite, frame, dx, dy, dw, dh, flipX) {
    if (!sprite || !sprite.image) return;
    const fw = sprite.frameWidth;
    const fh = sprite.frameHeight;
    const sx = (frame % sprite.frames) * fw;
    ctx.save();
    if (flipX) {
      ctx.translate(dx + dw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(sprite.image, sx, 0, fw, fh, 0, 0, dw, dh);
    } else {
      ctx.drawImage(sprite.image, sx, 0, fw, fh, dx, dy, dw, dh);
    }
    ctx.restore();
  }

  // -------------------------------------------------
  // PARTICLES
  // -------------------------------------------------
  function spawnParticles(x, y, count, opts) {
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x, y,
        vx: rand(opts.vxMin || -80, opts.vxMax || 80),
        vy: rand(opts.vyMin || -120, opts.vyMax || -20),
        life: rand(opts.lifeMin || 0.25, opts.lifeMax || 0.7),
        maxLife: 0,
        size: rand(opts.sizeMin || 2, opts.sizeMax || 5),
        color: opts.color || '#fff',
        gravity: opts.gravity ?? 500
      });
    }
    const start = state.particles.length - count;
    for (let i = start; i < state.particles.length; i++) {
      if (state.particles[i]) state.particles[i].maxLife = state.particles[i].life;
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.particles.length > 500) state.particles.splice(0, state.particles.length - 500);
  }

  function drawParticles(camX, camY) {
    for (const p of state.particles) {
      const a = clamp(p.life / (p.maxLife || 0.5), 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - camX), Math.round(p.y - camY), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  // -------------------------------------------------
  // LEVEL / ENTITIES
  // -------------------------------------------------
  function createPlayer(x, y) {
    return {
      x, y, w: 30, h: 42,
      vx: 0, vy: 0,
      onGround: false,
      facing: 1,
      animTimer: 0,
      animFrame: 0,
      invuln: 0,
      dead: false
    };
  }

  function makeLevel(levelNum) {
    const layout = U.generateLevelLayout(levelNum, TILE);
    state.worldWidth = layout.width;
    state.worldHeight = layout.height;
    state.platforms = layout.platforms.map(p => ({ ...p }));
    state.coins = [];
    state.enemies = [];
    state.items = [];
    state.particles = [];
    state.flag = { x: layout.goalX, y: layout.goalY, w: 32, h: 64 };

    const diff = state.difficulty;

    // Coins on platforms
    for (const p of state.platforms) {
      if (p.w < 80) continue;
      const count = Math.floor((p.w / TILE) * 0.35 * diff.coinMul);
      for (let i = 0; i < count; i++) {
        const cx = p.x + 20 + i * TILE * 1.8 + rand(0, 20);
        if (cx > p.x + p.w - 20) break;
        if (cx < 180) continue;
        state.coins.push({ x: cx, y: p.y - 36 - (Math.random() < 0.25 ? 44 : 0), w: 24, h: 24, taken: false, bob: rand(0, Math.PI * 2) });
      }
    }

    // Enemies on ground platforms
    let enemyBudget = Math.floor((6 + levelNum * 2) * diff.enemyCountMul);
    for (const p of state.platforms) {
      if (enemyBudget <= 0) break;
      if (p.type !== 'ground' || p.w < 160) continue;
      if (p.x < 240) continue;
      if (Math.random() < 0.45) {
        const ex = p.x + p.w * 0.5;
        const ey = p.y - 32;
        state.enemies.push({
          x: ex, y: ey, w: 36, h: 28,
          vx: (Math.random() < 0.5 ? -1 : 1) * (diff.enemySpeed + levelNum * 4),
          minX: p.x + 6,
          maxX: p.x + p.w - 42,
          alive: true,
          hp: 1,
          anim: rand(0, 1)
        });
        enemyBudget--;
      }
    }

    // Items on some floating platforms
    const itemTypes = ['mushroom', 'crystal', 'herb'];
    for (const p of state.platforms) {
      if (p.type !== 'float') continue;
      if (Math.random() < 0.45) {
        const type = itemTypes[randInt(0, itemTypes.length - 1)];
        state.items.push({
          x: p.x + p.w / 2 - 14,
          y: p.y - 32,
          w: 28, h: 28,
          type,
          taken: false,
          bob: rand(0, Math.PI * 2)
        });
      }
    }
    // Ensure a few items exist
    while (state.items.length < 4) {
      const type = itemTypes[randInt(0, itemTypes.length - 1)];
      state.items.push({
        x: 400 + state.items.length * 420 + rand(0, 120),
        y: 200 + rand(0, 120),
        w: 28, h: 28,
        type,
        taken: false,
        bob: rand(0, Math.PI * 2)
      });
    }

    // Player spawn on first ground
    const startPlat = state.platforms.find(p => p.type === 'ground' && p.x === 0) || state.platforms[0];
    const spawnY = (startPlat ? startPlat.y : 480) - 48;
    state.player = createPlayer(80, spawnY);
    state.cameraX = 0;
    state.cameraY = 0;
  }

  function resetRun(fullReset) {
    if (fullReset) {
      state.level = 1;
      state.score = 0;
      state.elapsed = 0;
      state.inventory = [];
      state.consumables = { heal: 0, shield: 0, speed: 0, doubleScore: 0, power: 0 };
      state.buffs = {};
      state.selectedSlots = [];
      state.combo = 1;
      state.comboTimer = 0;
    }
    state.lives = state.difficulty.lives;
    state.maxLives = state.difficulty.lives;
    state.timeLeft = state.difficulty.time + (state.level - 1) * 10;
    state.message = '';
    state.messageTimer = 0;
    state.newRecord = false;
    makeLevel(state.level);
    updateHud();
    renderInventory();
  }

  function nextLevel() {
    state.level += 1;
    state.timeLeft += Math.max(30, state.difficulty.time * 0.5);
    state.combo = 1;
    state.comboTimer = 0;
    makeLevel(state.level);
    showMessage('Уровень ' + state.level + '!');
    audio.sfxWin();
    updateHud();
  }

  // -------------------------------------------------
  // UPDATE
  // -------------------------------------------------
  function showMessage(text) {
    state.message = text;
    state.messageTimer = 2.0;
  }

  function update(dt) {
    const p = state.player;
    if (!p) return;

    state.elapsed += dt;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      killPlayer(true);
      return;
    }

    // combo timer
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.combo = 1; state.comboTimer = 0; }
    }

    // buffs
    state.buffs = U.tickBuffs(state.buffs, dt);

    // input
    const left = state.keys.has('ArrowLeft') || state.keys.has('KeyA') || state.touch.left;
    const right = state.keys.has('ArrowRight') || state.keys.has('KeyD') || state.touch.right;
    const jumpPressed = state.keys.has('ArrowUp') || state.keys.has('KeyW') || state.keys.has('Space') || state.touch.jump;

    const speedMul = U.hasBuff(state.buffs, 'speed') ? 1.55 : 1;
    const move = (right ? 1 : 0) - (left ? 1 : 0);
    p.vx = move * MOVE_SPEED * speedMul;
    if (move !== 0) p.facing = move;

    if (jumpPressed && p.onGround) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      audio.sfxJump();
      spawnParticles(p.x + p.w / 2, p.y + p.h, 6, { vxMin: -60, vxMax: 60, vyMin: -40, vyMax: -10, lifeMin: 0.2, lifeMax: 0.4, color: '#6ff0dd', gravity: 300 });
    }

    // gravity
    p.vy += GRAVITY * dt;
    if (p.vy > MAX_FALL) p.vy = MAX_FALL;

    // horizontal move + collision
    p.x += p.vx * dt;
    resolveCollisions(p, 'x');

    // vertical move + collision
    const prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.onGround = false;
    resolveCollisions(p, 'y', prevBottom);

    // world bounds
    if (p.x < 0) p.x = 0;
    if (p.x + p.w > state.worldWidth) p.x = state.worldWidth - p.w;

    // fell into pit
    if (p.y > state.worldHeight + 200) {
      killPlayer(true);
      return;
    }

    // animation
    p.animTimer += dt;
    const animSpeed = p.onGround && Math.abs(p.vx) > 10 ? 0.1 : 0.25;
    if (p.animTimer >= animSpeed) {
      p.animTimer = 0;
      p.animFrame = (p.animFrame + 1) % 4;
    }
    if (p.invuln > 0) p.invuln -= dt;

    // coins
    for (const c of state.coins) {
      if (c.taken) continue;
      c.bob += dt * 4;
      if (U.intersects(p.x, p.y, p.w, p.h, c.x, c.y, c.w, c.h, 2)) {
        c.taken = true;
        const pts = U.calculateScore({
          actionBase: 100,
          combo: state.combo,
          level: state.level,
          doubleScoreActive: U.hasBuff(state.buffs, 'doubleScore'),
          timeBonus: 0
        });
        state.score += pts;
        state.combo = Math.min(10, state.combo + 1);
        state.comboTimer = 3;
        audio.sfxCoin();
        spawnParticles(c.x + c.w / 2, c.y + c.h / 2, 10, { vxMin: -90, vxMax: 90, vyMin: -140, vyMax: -20, lifeMin: 0.25, lifeMax: 0.6, color: '#5ff2e0', gravity: 350 });
        showMessage('+' + pts);
      }
    }

    // items
    for (const it of state.items) {
      if (it.taken) continue;
      it.bob += dt * 3;
      if (U.intersects(p.x, p.y, p.w, p.h, it.x, it.y, it.w, it.h, 2)) {
        if (state.inventory.length < 8) {
          it.taken = true;
          state.inventory.push(it.type);
          audio.sfxPower();
          spawnParticles(it.x + it.w / 2, it.y + it.h / 2, 12, { vxMin: -70, vxMax: 70, vyMin: -120, vyMax: -20, lifeMin: 0.3, lifeMax: 0.7, color: '#ff8a3d', gravity: 300 });
          showMessage('Предмет: ' + itemName(it.type));
          renderInventory();
        } else {
          showMessage('Инвентарь полон!');
        }
      }
    }

    // enemies
    for (const e of state.enemies) {
      if (!e.alive) continue;
      e.x += e.vx * dt;
      e.anim += dt * 6;
      if (e.x < e.minX) { e.x = e.minX; e.vx *= -1; }
      if (e.x > e.maxX) { e.x = e.maxX; e.vx *= -1; }

      if (U.intersects(p.x, p.y, p.w, p.h, e.x, e.y, e.w, e.h, 2)) {
        const stomp = U.isStomp(prevBottom, p.y + p.h, e.y, p.vy, 14);
        if (stomp) {
          // Stomp enemy (урон зависит от баффа силы и комбо)
          const damage = U.calculateDamage({ powerActive: U.hasBuff(state.buffs, 'power'), combo: state.combo });
          e.hp -= damage;
          if (e.hp <= 0) {
            e.alive = false;
            const pts = U.calculateScore({
              actionBase: 200,
              combo: state.combo,
              level: state.level,
              doubleScoreActive: U.hasBuff(state.buffs, 'doubleScore'),
              timeBonus: 0
            });
            state.score += pts;
            state.combo = Math.min(10, state.combo + 1);
            state.comboTimer = 3;
            spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 16, { vxMin: -120, vxMax: 120, vyMin: -180, vyMax: -30, lifeMin: 0.3, lifeMax: 0.8, color: '#5a35b8', gravity: 500 });
            showMessage('+' + pts);
          }
          p.vy = JUMP_VELOCITY * 0.55;
          p.onGround = false;
          audio.sfxStomp();
        } else if (p.invuln <= 0) {
          if (U.hasBuff(state.buffs, 'shield')) {
            // Shield absorbs hit
            state.buffs.shield = 0;
            p.invuln = 1.2;
            audio.sfxHit();
            spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, { vxMin: -100, vxMax: 100, vyMin: -120, vyMax: -20, lifeMin: 0.2, lifeMax: 0.6, color: '#ff6b4a', gravity: 400 });
            showMessage('Щит спас!');
          } else {
            hurtPlayer();
            if (state.mode !== 'playing') return;
          }
        }
      }
    }

    // flag / win
    if (state.flag && U.intersects(p.x, p.y, p.w, p.h, state.flag.x, state.flag.y, state.flag.w, state.flag.h, 0)) {
      winLevel();
      return;
    }

    // camera
    const viewW = dom.canvas.width;
    const viewH = dom.canvas.height;
    const targetCamX = p.x + p.w / 2 - viewW / 2;
    state.cameraX = clamp(targetCamX, 0, Math.max(0, state.worldWidth - viewW));
    const targetCamY = p.y + p.h / 2 - viewH / 2;
    state.cameraY = clamp(targetCamY, 0, Math.max(0, state.worldHeight - viewH));

    if (state.messageTimer > 0) {
      state.messageTimer -= dt;
      if (state.messageTimer <= 0) state.message = '';
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);

    updateParticles(dt);
    updateHud();
  }

  function resolveCollisions(p, axis, prevBottom) {
    for (const pl of state.platforms) {
      if (!U.intersects(p.x, p.y, p.w, p.h, pl.x, pl.y, pl.w, pl.h, 0)) continue;
      if (axis === 'x') {
        if (p.vx > 0) p.x = pl.x - p.w;
        else if (p.vx < 0) p.x = pl.x + pl.w;
        p.vx = 0;
      } else {
        if (p.vy > 0) {
          // landing on top
          p.y = pl.y - p.h;
          p.vy = 0;
          p.onGround = true;
        } else if (p.vy < 0) {
          p.y = pl.y + pl.h;
          p.vy = 0;
        }
      }
    }
  }

  function hurtPlayer() {
    const p = state.player;
    state.lives -= 1;
    p.invuln = 1.5;
    p.vy = -320;
    state.combo = 1;
    state.comboTimer = 0;
    audio.sfxHit();
    state.shake = 0.25;
    spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, { vxMin: -120, vxMax: 120, vyMin: -160, vyMax: -20, lifeMin: 0.25, lifeMax: 0.7, color: '#ff6b4a', gravity: 500 });
    updateHud();
    if (state.lives <= 0) {
      endGame(false);
    }
  }

  function killPlayer(fromPit) {
    if (state.lives <= 0) { endGame(false); return; }
    state.lives -= 1;
    audio.sfxHit();
    state.shake = 0.25;
    updateHud();
    if (state.lives <= 0) {
      endGame(false);
      return;
    }
    // respawn
    const startPlat = state.platforms.find(pl => pl.type === 'ground' && pl.x === 0) || state.platforms[0];
    const spawnY = (startPlat ? startPlat.y : 480) - 48;
    state.player.x = 80;
    state.player.y = spawnY;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.invuln = 1.5;
    state.cameraX = 0;
    showMessage(fromPit ? 'Падение! -1 жизнь' : 'Удар! -1 жизнь');
  }

  function winLevel() {
    // bonus for remaining time
    const timeBonus = Math.ceil(state.timeLeft) * 5;
    const levelBonus = U.calculateScore({
      actionBase: 500,
      combo: Math.max(1, state.combo),
      level: state.level,
      doubleScoreActive: U.hasBuff(state.buffs, 'doubleScore'),
      timeBonus: timeBonus
    });
    state.score += levelBonus;
    updateHud();

    // If level 3 completed, treat as big win, else next level
    if (state.level >= 3) {
      endGame(true);
    } else {
      // brief pause then next level
      state.mode = 'levelclear';
      showMessage('Уровень пройден! +' + levelBonus);
      audio.sfxWin();
      window.setTimeout(() => {
        if (state.mode === 'levelclear') {
          nextLevel();
          state.mode = 'playing';
          state.lastTs = 0;
        }
      }, 1400);
    }
  }

  function endGame(victory) {
    state.mode = 'gameover';
    audio.stopMusic();
    if (victory) audio.sfxWin(); else audio.sfxLose();

    const finalScore = Math.floor(state.score);
    const result = addRecord({ score: finalScore, level: state.level, difficulty: state.difficulty.id });
    state.bestScore = bestScore();
    state.newRecord = result.isNew;

    dom.overScore.textContent = String(finalScore);
    dom.overBest.textContent = String(state.bestScore);
    dom.overLevel.textContent = String(state.level);
    dom.overTime.textContent = formatTime(Math.max(0, state.timeLeft));

    if (victory) {
      dom.overKicker.textContent = 'Победа!';
      dom.overTitle.textContent = 'ВЫ ПРОШЛИ ИГРУ!';
      dom.overText.textContent = 'Все уровни пройдены. Отличный результат!';
    } else {
      dom.overKicker.textContent = 'Результат';
      dom.overTitle.textContent = 'ИГРА ОКОНЧЕНА';
      dom.overText.textContent = 'Можно попробовать ещё раз и улучшить результат.';
    }

    dom.newRecordBanner.classList.toggle('visible', !!state.newRecord);
    renderRecords(dom.recordsOver, result.list);
    renderRecords(dom.recordsStart, result.list);
    refreshRecordsUI();

    showScreen('over');
  }

  // -------------------------------------------------
  // HUD / INVENTORY / CRAFT UI
  // -------------------------------------------------
  function updateHud() {
    dom.hudScore.textContent = String(Math.floor(state.score));
    dom.hudBest.textContent = String(Math.max(state.bestScore, Math.floor(state.score)));
    dom.hudLives.textContent = '❤'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, state.maxLives - state.lives));
    dom.hudLevel.textContent = String(state.level);
    dom.hudTime.textContent = formatTime(state.timeLeft);
    dom.hudBuffs.textContent = formatBuffs(state.buffs);
  }

  function formatBuffs(buffs) {
    const parts = [];
    if (U.hasBuff(buffs, 'speed')) parts.push('⚡Скорость ' + Math.ceil(buffs.speed) + 'с');
    if (U.hasBuff(buffs, 'shield')) parts.push('🛡Щит ' + Math.ceil(buffs.shield) + 'с');
    if (U.hasBuff(buffs, 'doubleScore')) parts.push('x2 ' + Math.ceil(buffs.doubleScore) + 'с');
    if (U.hasBuff(buffs, 'power')) parts.push('💥Урон ' + Math.ceil(buffs.power) + 'с');
    return parts.length ? parts.join('  ') : '—';
  }

  function itemName(type) {
    if (type === 'mushroom') return 'Гриб';
    if (type === 'crystal') return 'Кристалл';
    if (type === 'herb') return 'Трава';
    return type;
  }
  function itemIcon(type) {
    if (type === 'mushroom') return '🍄';
    if (type === 'crystal') return '💎';
    if (type === 'herb') return '🌿';
    return '•';
  }

  function renderInventory() {
    dom.inventoryGrid.innerHTML = '';
    const totalSlots = 8;
    for (let i = 0; i < totalSlots; i++) {
      const type = state.inventory[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot' + (type ? '' : ' empty') + (state.selectedSlots.includes(i) ? ' selected' : '');
      btn.dataset.index = String(i);
      if (type) {
        const icon = document.createElement('span');
        icon.className = 'inv-icon';
        icon.textContent = itemIcon(type);
        const name = document.createElement('span');
        name.className = 'inv-name';
        name.textContent = itemName(type);
        btn.appendChild(icon);
        btn.appendChild(name);
      } else {
        btn.textContent = 'Пусто';
      }
      btn.addEventListener('click', () => onInventorySlotClick(i));
      dom.inventoryGrid.appendChild(btn);
    }
    updateCraftSlotsUI();
    updateQuickBuffsUI();
  }

  function onInventorySlotClick(index) {
    if (!state.inventory[index]) return;
    const pos = state.selectedSlots.indexOf(index);
    if (pos >= 0) {
      state.selectedSlots.splice(pos, 1);
    } else {
      if (state.selectedSlots.length >= 2) state.selectedSlots.shift();
      state.selectedSlots.push(index);
    }
    audio.sfxSelect();
    renderInventory();
  }

  function updateCraftSlotsUI() {
    const a = state.selectedSlots[0];
    const b = state.selectedSlots[1];
    dom.craftSlotAVal.textContent = (a !== undefined && state.inventory[a]) ? (itemIcon(state.inventory[a]) + ' ' + itemName(state.inventory[a])) : '—';
    dom.craftSlotBVal.textContent = (b !== undefined && state.inventory[b]) ? (itemIcon(state.inventory[b]) + ' ' + itemName(state.inventory[b])) : '—';
  }

  function updateQuickBuffsUI() {
    dom.qbSpeed.textContent = String(state.consumables.speed || 0);
    dom.qbShield.textContent = String(state.consumables.shield || 0);
    dom.qbDouble.textContent = String(state.consumables.doubleScore || 0);
    dom.qbPower.textContent = String(state.consumables.power || 0);
    dom.qbHeal.textContent = String(state.consumables.heal || 0);
  }

  function doCraft() {
    if (state.selectedSlots.length !== 2) {
      dom.craftResult.textContent = 'Выберите 2 слота для крафта.';
      return;
    }
    const [a, b] = state.selectedSlots;
    const res = U.craftFromInventory(state.inventory, a, b);
    if (!res.ok) {
      dom.craftResult.textContent = res.reason || 'Не удалось скрафтить.';
      return;
    }
    state.inventory = res.newInventory;
    state.selectedSlots = [];
    const recipe = res.recipe;
    if (recipe.result.type === 'heal') {
      state.consumables.heal = (state.consumables.heal || 0) + 1;
      dom.craftResult.textContent = 'Скрафчено: ' + recipe.name + ' (добавлено в расходники).';
    } else if (recipe.result.type === 'buff') {
      const buffName = recipe.result.buff;
      state.consumables[buffName] = (state.consumables[buffName] || 0) + 1;
      dom.craftResult.textContent = 'Скрафчено: ' + recipe.name + ' (добавлено в расходники).';
    }
    audio.sfxCraft();
    renderInventory();
  }

  function useConsumable(type) {
    const count = state.consumables[type] || 0;
    if (count <= 0) {
      dom.craftResult.textContent = 'Нет расходника: ' + consumableName(type) + '.';
      return;
    }

    if (type === 'heal') {
      if (state.lives >= state.maxLives) {
        dom.craftResult.textContent = 'Жизни уже полные.';
        return;
      }
      state.lives = Math.min(state.maxLives, state.lives + 1);
      state.consumables.heal -= 1;
      showMessage('+1 жизнь');
      audio.sfxPower();
    } else if (type === 'speed' || type === 'shield' || type === 'doubleScore' || type === 'power') {
      const duration = type === 'speed' ? 8 : (type === 'shield' ? 10 : (type === 'doubleScore' ? 12 : 10));
      // Продлеваем бафф (стак по времени)
      state.buffs[type] = (state.buffs[type] || 0) + duration;
      state.consumables[type] -= 1;
      showMessage('Бафф: ' + consumableName(type));
      audio.sfxPower();
    }

    updateHud();
    updateQuickBuffsUI();
  }

  function consumableName(type) {
    if (type === 'heal') return 'Лечение';
    if (type === 'speed') return 'Скорость';
    if (type === 'shield') return 'Щит';
    if (type === 'doubleScore') return 'Двойные очки';
    if (type === 'power') return 'Двойной урон';
    return type;
  }

  // -------------------------------------------------
  // RENDER
  // -------------------------------------------------
  function render() {
    const w = dom.canvas.width;
    const h = dom.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const camX = Math.floor(state.cameraX);
    const camY = Math.floor(state.cameraY);

    drawSky(w, h, camX);

    // platforms
    for (const p of state.platforms) {
      drawPlatform(p, camX, camY);
    }

    // flag
    if (state.flag) drawFlag(state.flag, camX, camY);

    // coins
    for (const c of state.coins) {
      if (c.taken) continue;
      const bob = Math.sin(c.bob) * 4;
      const frame = Math.floor((c.bob * 2) % 6);
      drawSprite(sprites.coin, frame, Math.round(c.x - camX), Math.round(c.y + bob - camY), c.w, c.h, false);
    }

    // items
    for (const it of state.items) {
      if (it.taken) continue;
      const bob = Math.sin(it.bob) * 5;
      const frame = it.type === 'mushroom' ? 0 : (it.type === 'crystal' ? 1 : 2);
      drawSprite(sprites.items, frame, Math.round(it.x - camX), Math.round(it.y + bob - camY), it.w, it.h, false);
    }

    // enemies
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const frame = Math.floor(e.anim) % 4;
      drawSprite(sprites.enemy, frame, Math.round(e.x - camX), Math.round(e.y - camY), e.w, e.h, e.vx < 0);
    }

    // player
    drawPlayer(camX, camY);

    // particles
    drawParticles(camX, camY);

    // message
    if (state.message && state.messageTimer > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(state.messageTimer, 0, 1);
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = '#fff8d8';
      ctx.strokeStyle = 'rgba(60,35,15,0.7)';
      ctx.lineWidth = 4;
      ctx.textAlign = 'center';
      ctx.strokeText(state.message, w / 2, 64);
      ctx.fillText(state.message, w / 2, 64);
      ctx.restore();
    }

    // combo
    if (state.combo > 1) {
      ctx.save();
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = '#ffef8a';
      ctx.textAlign = 'left';
      ctx.fillText('COMBO x' + state.combo, 16, 34);
      ctx.restore();
    }
  }

  function drawSky(w, h, camX) {
    // Dusk sky gradient (original theme)
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#141337');
    g.addColorStop(0.45, '#33276e');
    g.addColorStop(0.8, '#8f3f7a');
    g.addColorStop(1, '#e8795a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Stars (upper sky, very slow drift)
    const t = state.elapsed || 0;
    for (let i = 0; i < 26; i++) {
      const sx = ((i * 173 + 41 - camX * 0.04) % (w + 40) + (w + 40)) % (w + 40) - 20;
      const sy = 8 + (i * 47) % 190;
      const a = 0.35 + 0.45 * Math.abs(Math.sin(t * 1.6 + i));
      ctx.fillStyle = 'rgba(255,244,214,' + a.toFixed(2) + ')';
      ctx.fillRect(Math.round(sx), sy, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
    }

    const camY = Math.floor(state.cameraY || 0);
    const groundScreenY = (12 * 40) - camY; // world ground top
    const worldW = state.worldWidth || 4000;

    // Far mountain spires (static in world, scroll 1:1)
    const hillSpacing = 480;
    const hillStart = Math.floor(camX / hillSpacing) - 1;
    const hillEnd = Math.floor((camX + w) / hillSpacing) + 2;
    for (let i = hillStart; i <= hillEnd; i++) {
      const worldX = i * hillSpacing;
      if (worldX < -260 || worldX > worldW + 260) continue;
      const sx = Math.round(worldX - camX);
      drawNesHill(sx + 20, groundScreenY, 170, 86);
      drawNesHillSmall(sx + 250, groundScreenY, 90, 46);
    }

    // Crystal clusters on the ground line (static in world)
    const bushSpacing = 480;
    const bushStart = Math.floor(camX / bushSpacing) - 1;
    const bushEnd = Math.floor((camX + w) / bushSpacing) + 2;
    for (let i = bushStart; i <= bushEnd; i++) {
      const worldX = i * bushSpacing;
      if (worldX < -200 || worldX > worldW + 200) continue;
      const sx = Math.round(worldX - camX);
      drawNesBush(sx + 60, groundScreenY, 128);
      drawNesBush(sx + 320, groundScreenY, 96);
      drawNesBush(sx + 440, groundScreenY, 64);
    }

    // Dusk cloud bands (slight parallax)
    const cloudSpacing = 480;
    const cloudParallax = 0.2;
    const cloudOffset = camX * cloudParallax;
    const cloudStart = Math.floor((camX - cloudOffset) / cloudSpacing) - 1;
    const cloudEnd = Math.floor((camX + w - cloudOffset) / cloudSpacing) + 2;
    for (let i = cloudStart; i <= cloudEnd; i++) {
      const sx = Math.round(i * cloudSpacing - camX + cloudOffset);
      drawNesCloud(sx + 30, 48, 96);
      drawNesCloud(sx + 220, 88, 64);
      drawNesCloud(sx + 360, 56, 128);
    }
  }

  function drawNesCloud(x, y, size) {
    // Flat layered twilight cloud (no puffy white SMB look)
    if (size >= 96) {
      ctx.fillStyle = '#7d6bc9';
      ctx.fillRect(x + 18, y + 4, size - 46, 8);
      ctx.fillRect(x + 8, y + 12, size - 16, 10);
      ctx.fillRect(x, y + 20, size, 8);
      ctx.fillStyle = '#b79cff';
      ctx.fillRect(x + 22, y + 4, size - 54, 3);
      ctx.fillRect(x + 10, y + 11, size - 22, 2);
      ctx.fillStyle = '#e08ab0';
      ctx.fillRect(x + 10, y + 27, size - 22, 3);
    } else {
      ctx.fillStyle = '#7d6bc9';
      ctx.fillRect(x + 14, y + 4, size - 28, 7);
      ctx.fillRect(x + 4, y + 11, size - 8, 8);
      ctx.fillRect(x, y + 19, size, 6);
      ctx.fillStyle = '#b79cff';
      ctx.fillRect(x + 16, y + 4, size - 34, 2);
      ctx.fillRect(x + 6, y + 10, size - 14, 2);
      ctx.fillStyle = '#e08ab0';
      ctx.fillRect(x + 8, y + 24, size - 16, 2);
    }
  }

  function drawNesHill(x, baseY, w, h) {
    // Angular distant mountain silhouette
    ctx.fillStyle = '#2a2260';
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x + w * 0.30, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.40, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.52, baseY - h);
    ctx.lineTo(x + w * 0.62, baseY - h * 0.62);
    ctx.lineTo(x + w * 0.72, baseY - h * 0.62);
    ctx.lineTo(x + w, baseY);
    ctx.closePath();
    ctx.fill();

    // lit left slope facet
    ctx.fillStyle = '#443597';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.30, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.40, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.52, baseY - h);
    ctx.lineTo(x + w * 0.46, baseY - h * 0.66);
    ctx.lineTo(x + w * 0.40, baseY - h * 0.5);
    ctx.closePath();
    ctx.fill();

    // glowing cap
    ctx.fillStyle = '#b79cff';
    ctx.fillRect(Math.round(x + w * 0.52 - 5), Math.round(baseY - h + 3), 8, 3);
    ctx.fillRect(Math.round(x + w * 0.52 - 2), Math.round(baseY - h + 6), 6, 3);

    // rune vein
    ctx.fillStyle = '#5ff2e0';
    ctx.fillRect(Math.round(x + w * 0.50), Math.round(baseY - h * 0.42), 3, 8);
    ctx.fillRect(Math.round(x + w * 0.50) - 3, Math.round(baseY - h * 0.42) + 8, 9, 3);
  }

  function drawNesHillSmall(x, baseY, w, h) {
    // Narrow crystal spire
    ctx.fillStyle = '#2a2260';
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x + w * 0.38, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.5, baseY - h);
    ctx.lineTo(x + w * 0.62, baseY - h * 0.55);
    ctx.lineTo(x + w, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#443597';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.38, baseY - h * 0.55);
    ctx.lineTo(x + w * 0.5, baseY - h);
    ctx.lineTo(x + w * 0.47, baseY - h * 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#b79cff';
    ctx.fillRect(Math.round(x + w * 0.5 - 3), Math.round(baseY - h + 3), 5, 3);
  }

  function drawNesBush(x, baseY, w) {
    // Cluster of teal crystals sitting on the ground line
    const cx = Math.round(x + w / 2);
    // side crystals
    ctx.fillStyle = '#0b4f5c';
    ctx.fillRect(x + 12, baseY - 16, 12, 16);
    ctx.fillRect(x + w - 26, baseY - 20, 12, 20);
    ctx.fillStyle = '#159b96';
    ctx.fillRect(x + 14, baseY - 16, 6, 16);
    ctx.fillRect(x + w - 24, baseY - 20, 5, 20);
    ctx.fillStyle = '#8ff2e0';
    ctx.fillRect(x + 15, baseY - 16, 2, 8);
    ctx.fillRect(x + w - 23, baseY - 20, 2, 9);

    // main spire
    ctx.fillStyle = '#0b4f5c';
    ctx.fillRect(cx - 7, baseY - 32, 14, 6);
    ctx.fillRect(cx - 11, baseY - 26, 22, 8);
    ctx.fillRect(cx - 15, baseY - 18, 30, 18);
    ctx.fillStyle = '#1fc9b8';
    ctx.fillRect(cx - 5, baseY - 31, 10, 6);
    ctx.fillRect(cx - 9, baseY - 25, 18, 8);
    ctx.fillRect(cx - 12, baseY - 17, 24, 17);
    ctx.fillStyle = '#6ff0dd';
    ctx.fillRect(cx - 4, baseY - 31, 3, 12);
    ctx.fillRect(cx - 8, baseY - 24, 2, 8);
    ctx.fillStyle = '#c8fff5';
    ctx.fillRect(cx - 4, baseY - 31, 2, 5);
    // inner facet shadow
    ctx.fillStyle = '#0e6f78';
    ctx.fillRect(cx + 2, baseY - 14, 6, 14);
  }

  function drawPlatform(p, camX, camY) {
    const x = Math.round(p.x - camX);
    const y = Math.round(p.y - camY);
    const w = p.w;
    const h = p.h;

    if (p.type === 'ground') {
      drawNesGround(x, y, w, h);
    } else {
      drawNesBricks(x, y, w, h);
    }
  }

  function drawNesGround(x, y, w, h) {
    // Dark plum slate blocks with a glowing teal moss cap
    ctx.fillStyle = '#2a244f';
    ctx.fillRect(x, y, w, h);

    const tile = 20;
    for (let ty = 0; ty < h; ty += tile) {
      for (let tx = 0; tx < w; tx += tile) {
        const bx = x + tx;
        const by = y + ty;
        const tw = Math.min(tile, w - tx);
        const th = Math.min(tile, h - ty);
        // slab body
        ctx.fillStyle = '#342d63';
        ctx.fillRect(bx, by, tw, th);
        // seam
        ctx.fillStyle = '#120e2e';
        ctx.fillRect(bx, by, tw, 1);
        ctx.fillRect(bx, by, 1, th);
        // bevel highlight / shadow
        ctx.fillStyle = '#5a4fa0';
        ctx.fillRect(bx + 2, by + 2, Math.max(0, tw - 4), 2);
        ctx.fillStyle = '#1d1745';
        ctx.fillRect(bx + 2, by + th - 3, Math.max(0, tw - 3), 2);
        ctx.fillRect(bx + tw - 3, by + 2, 2, Math.max(0, th - 4));
        // rune crack
        const odd = ((tx / tile + ty / tile) & 1) === 0;
        ctx.fillStyle = '#231c4d';
        if (odd) {
          ctx.fillRect(bx + 6, by + 7, 2, 5);
          ctx.fillRect(bx + 8, by + 12, 4, 2);
        } else {
          ctx.fillRect(bx + 11, by + 8, 2, 6);
          ctx.fillRect(bx + 8, by + 13, 4, 2);
        }
      }
    }

    // glowing moss cap along the top
    if (h >= 10) {
      ctx.fillStyle = '#0e6f78';
      ctx.fillRect(x, y + 9, w, 3);
      ctx.fillStyle = '#1fc9b8';
      ctx.fillRect(x, y, w, 9);
      ctx.fillStyle = '#6ff0dd';
      ctx.fillRect(x, y, w, 3);
      ctx.fillStyle = '#c8fff5';
      for (let tx = 0; tx < w; tx += 40) {
        ctx.fillRect(x + tx + 4, y + 1, 8, 2);
      }
      ctx.fillStyle = '#159b96';
      for (let tx = 0; tx < w; tx += 20) {
        ctx.fillRect(x + tx + 6, y + 6, 3, 4);
        ctx.fillRect(x + tx + 15, y + 5, 2, 4);
      }
    }
    // dark top outline
    ctx.fillStyle = '#120e2e';
    ctx.fillRect(x, y, w, 1);
  }

  function drawNesBricks(x, y, w, h) {
    // Floating rune slabs (dark stone with amber energy trim)
    const tile = 20;
    for (let ty = 0; ty < h; ty += tile) {
      for (let tx = 0; tx < w; tx += tile) {
        const bx = x + tx;
        const by = y + ty;
        const tw = Math.min(tile, w - tx);
        const th = Math.min(tile, h - ty);

        // slab body
        ctx.fillStyle = '#362c70';
        ctx.fillRect(bx, by, tw, th);
        // outline
        ctx.fillStyle = '#120e2e';
        ctx.fillRect(bx, by, tw, 1);
        ctx.fillRect(bx, by, 1, th);
        ctx.fillRect(bx, by + th - 1, tw, 1);
        ctx.fillRect(bx + tw - 1, by, 1, th);
        // inner bevel
        ctx.fillStyle = '#5a4fa0';
        ctx.fillRect(bx + 2, by + 3, Math.max(0, tw - 4), 2);
        ctx.fillRect(bx + 2, by + 3, 2, Math.max(0, th - 6));
        ctx.fillStyle = '#241c50';
        ctx.fillRect(bx + 2, by + th - 3, Math.max(0, tw - 3), 2);
        ctx.fillRect(bx + tw - 3, by + 3, 2, Math.max(0, th - 5));

        // amber energy trim on top
        ctx.fillStyle = '#ffb02e';
        ctx.fillRect(bx + 2, by + 1, Math.max(0, tw - 4), 2);
        ctx.fillStyle = '#ffe38a';
        ctx.fillRect(bx + 4, by + 1, Math.max(0, Math.floor(tw / 3)), 1);

        // central rune
        const mx = bx + Math.floor(tw / 2) - 2;
        const my = by + Math.floor(th / 2) - 1;
        ctx.fillStyle = '#141033';
        ctx.fillRect(mx - 1, my, 6, 4);
        ctx.fillStyle = '#5ff2e0';
        ctx.fillRect(mx, my + 1, 4, 2);
        ctx.fillStyle = '#c8fff5';
        ctx.fillRect(mx, my + 1, 2, 1);
      }
    }
  }

  function drawFlag(flag, camX, camY) {
    const frame = Math.floor(Date.now() / 250) % 2;
    const x = Math.round(flag.x - camX);
    const y = Math.round(flag.y - camY);
    // stone pedestal
    ctx.fillStyle = '#120e2e';
    ctx.fillRect(x - 4, y + flag.h - 18, 40, 18);
    ctx.fillStyle = '#342d63';
    ctx.fillRect(x - 2, y + flag.h - 16, 36, 14);
    ctx.fillStyle = '#5a4fa0';
    ctx.fillRect(x - 2, y + flag.h - 16, 36, 2);
    ctx.fillStyle = '#1d1745';
    ctx.fillRect(x - 2, y + flag.h - 4, 36, 2);
    // amber rune
    ctx.fillStyle = '#141033';
    ctx.fillRect(x + 10, y + flag.h - 12, 12, 6);
    ctx.fillStyle = '#ffb02e';
    ctx.fillRect(x + 12, y + flag.h - 10, 8, 3);
    ctx.fillStyle = '#ffe38a';
    ctx.fillRect(x + 12, y + flag.h - 10, 3, 1);

    drawSprite(sprites.flag, frame, x, y, flag.w, flag.h, false);
  }

  function drawPlayer(camX, camY) {
    const p = state.player;
    if (!p) return;
    if (p.invuln > 0 && Math.floor(p.invuln * 16) % 2 === 0) return;

    let frame = 0;
    const moving = Math.abs(p.vx) > 10;
    const pressingLeft = state.keys.has('ArrowLeft') || state.keys.has('KeyA') || state.touch.left;
    const pressingRight = state.keys.has('ArrowRight') || state.keys.has('KeyD') || state.touch.right;
    const pressingDir = (pressingRight ? 1 : 0) - (pressingLeft ? 1 : 0);
    const skidding = p.onGround && moving && pressingDir !== 0 && Math.sign(p.vx) !== pressingDir;

    if (!p.onGround) {
      frame = p.vy < -40 ? 6 : 7; // jump / fall
    } else if (skidding) {
      frame = 8;
    } else if (moving) {
      frame = 2 + (p.animFrame % 4); // 2..5
    } else {
      // idle breathing/blink
      frame = (Math.floor(state.elapsed * 2) % 10 === 0) ? 1 : 0;
    }

    const drawX = Math.round(p.x - camX - 5);
    const drawY = Math.round(p.y - camY - 4);
    drawSprite(sprites.player, frame, drawX, drawY, 40, 48, p.facing < 0);

    // Shield visual
    if (U.hasBuff(state.buffs, 'shield')) {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 220, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(Math.round(p.x - camX + p.w / 2), Math.round(p.y - camY + p.h / 2), 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 220, 255, 0.08)';
      ctx.fill();
      ctx.restore();
    }
  }

  // -------------------------------------------------
  // LOOP
  // -------------------------------------------------
  function loop(ts) {
    state.rafId = window.requestAnimationFrame(loop);
    if (!state.lastTs) { state.lastTs = ts; render(); return; }
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;

    if (state.mode === 'playing') {
      update(dt);
      render();
    } else if (state.mode === 'levelclear') {
      updateParticles(dt);
      render();
    } else if (state.mode === 'paused' || state.mode === 'inventory' || state.mode === 'gameover') {
      render();
    } else {
      // menu - no game render needed
    }
  }

  // -------------------------------------------------
  // INPUT / CONTROLS
  // -------------------------------------------------
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(code)) {
        e.preventDefault();
      }

      if (e.repeat) return;

      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        if (state.mode === 'playing') pauseGame();
        else if (state.mode === 'paused') resumeGame();
        else if (state.mode === 'inventory') closeInventory();
        return;
      }

      if (code === 'KeyE') {
        e.preventDefault();
        if (state.mode === 'playing') openInventory();
        else if (state.mode === 'inventory') closeInventory();
        return;
      }

      // Use consumables 1-5
      if (state.mode === 'playing' || state.mode === 'inventory') {
        if (code === 'Digit1') { useConsumable('speed'); }
        if (code === 'Digit2') { useConsumable('shield'); }
        if (code === 'Digit3') { useConsumable('doubleScore'); }
        if (code === 'Digit4') { useConsumable('power'); }
        if (code === 'Digit5') { useConsumable('heal'); }
      }

      state.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      state.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      state.keys.clear();
      state.touch.left = state.touch.right = state.touch.jump = false;
      if (state.mode === 'playing') pauseGame();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.mode === 'playing') pauseGame();
    });

    // Mobile / pointer buttons
    bindHoldButton(dom.touchLeft, 'left');
    bindHoldButton(dom.touchRight, 'right');
    bindHoldButton(dom.touchJump, 'jump');

    dom.touchInv.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.mode === 'playing') openInventory();
      else if (state.mode === 'inventory') closeInventory();
    });
  }

  function bindHoldButton(el, key) {
    if (!el) return;
    const press = (e) => {
      e.preventDefault();
      state.touch[key] = true;
      el.classList.add('pressed');
      if (el.setPointerCapture && e.pointerId !== undefined) {
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      }
    };
    const release = (e) => {
      e.preventDefault();
      state.touch[key] = false;
      el.classList.remove('pressed');
    };
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', (e) => {
      // if pointer is captured, leave doesn't matter; otherwise release
      if (e.pressure === 0) { state.touch[key] = false; el.classList.remove('pressed'); }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // -------------------------------------------------
  // SCREEN FLOW
  // -------------------------------------------------
  function showScreen(name) {
    dom.screenStart.classList.toggle('active', name === 'start');
    dom.screenGame.classList.toggle('active', name === 'game');
    dom.screenOver.classList.toggle('active', name === 'over');
  }

  function getSelectedDifficulty() {
    const checked = document.querySelector('input[name="difficulty"]:checked');
    return DIFFICULTIES[checked ? checked.value : 'normal'] || DIFFICULTIES.normal;
  }

  function startGame() {
    audio.ensure();
    audio.startMusic();
    state.difficulty = getSelectedDifficulty();
    resetRun(true);
    showScreen('game');
    state.mode = 'playing';
    state.lastTs = 0;
    resizeCanvas();
    render();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    dom.pauseOverlay.classList.add('visible');
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    dom.pauseOverlay.classList.remove('visible');
    state.mode = 'playing';
    state.lastTs = 0;
  }

  function restartGame() {
    dom.pauseOverlay.classList.remove('visible');
    dom.inventoryOverlay.classList.remove('visible');
    resetRun(true);
    state.mode = 'playing';
    state.lastTs = 0;
    audio.ensure();
    audio.startMusic();
  }

  function goToMenu() {
    audio.stopMusic();
    dom.pauseOverlay.classList.remove('visible');
    dom.inventoryOverlay.classList.remove('visible');
    state.mode = 'menu';
    showScreen('start');
    refreshRecordsUI();
  }

  function openInventory() {
    if (state.mode !== 'playing') return;
    state.mode = 'inventory';
    dom.inventoryOverlay.classList.add('visible');
    dom.craftResult.textContent = '';
    renderInventory();
  }

  function closeInventory() {
    if (state.mode !== 'inventory') return;
    dom.inventoryOverlay.classList.remove('visible');
    state.mode = 'playing';
    state.lastTs = 0;
  }

  function resizeCanvas() {
    // Internal resolution stays fixed for crisp pixel-art style gameplay.
    // CSS scales canvas; nothing to do here except ensure it's set.
    if (dom.canvas.width !== 960) dom.canvas.width = 960;
    if (dom.canvas.height !== 540) dom.canvas.height = 540;
  }

  function bindUI() {
    dom.btnStart.addEventListener('click', startGame);
    dom.btnPause.addEventListener('click', () => {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
    });
    dom.btnResume.addEventListener('click', resumeGame);
    dom.btnRestart.addEventListener('click', restartGame);
    dom.btnToMenu.addEventListener('click', goToMenu);

    dom.btnInventory.addEventListener('click', () => {
      if (state.mode === 'playing') openInventory();
      else if (state.mode === 'inventory') closeInventory();
    });
    dom.btnCloseInventory.addEventListener('click', closeInventory);

    dom.btnPlayAgain.addEventListener('click', () => { showScreen('game'); restartGame(); });
    dom.btnOverMenu.addEventListener('click', goToMenu);

    dom.btnCraft.addEventListener('click', doCraft);
    dom.btnCraftClear.addEventListener('click', () => {
      state.selectedSlots = [];
      dom.craftResult.textContent = '';
      renderInventory();
    });

    // quick buffs
    dom.quickBuffs = document.getElementById('quickBuffs');
    dom.quickBuffs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-use]');
      if (!btn) return;
      useConsumable(btn.getAttribute('data-use'));
    });

    // sound
    dom.btnMute.addEventListener('click', () => { audio.toggleMute(); });
    dom.musicVolume.addEventListener('input', (e) => {
      const v = Number(e.target.value) / 100;
      audio.setMusicVolume(v);
      dom.musicVolumeVal.textContent = Math.round(v * 100) + '%';
    });
    dom.sfxVolume.addEventListener('input', (e) => {
      const v = Number(e.target.value) / 100;
      audio.setSfxVolume(v);
      dom.sfxVolumeVal.textContent = Math.round(v * 100) + '%';
    });
  }

  function init() {
    buildSprites();
    bindUI();
    bindInput();
    refreshRecordsUI();
    resizeCanvas();
    renderInventory();
    showScreen('start');

    // initial music volume UI
    dom.musicVolumeVal.textContent = dom.musicVolume.value + '%';
    dom.sfxVolumeVal.textContent = dom.sfxVolume.value + '%';
    audio.musicVolume = Number(dom.musicVolume.value) / 100;
    audio.sfxVolume = Number(dom.sfxVolume.value) / 100;

    state.lastTs = 0;
    window.requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
