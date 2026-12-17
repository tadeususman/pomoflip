// Retro 3D flap clock (Three.js) — Pomodoro Flip by Sonade.
// Build: npm run build:3d  ->  retro3d.js (IIFE, global `Retro3D`)
// Dua layout: landscape (kartu berdampingan) dan portrait (kartu ditumpuk atas-bawah).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const D = 2.4, CAV = 1.3, B = 0.08, Z_FRONT = D / 2, Z0 = D / 2 - CAV, LRU_MAX = 14;
const FONT = "600 {s}px Oswald, 'Helvetica Neue', Arial, sans-serif";

function layoutFor(p) {
  if (p) {
    const g = 0.27, ch = 1.75, wy = 0.45;
    return { p: true, W: 3.9, H: 6.3, WIN_W: 2.7, WIN_H: 4.0, WIN_CX: 0, WIN_CY: wy, CARD_W: 2.5, CARD_H: ch,
      CARD_POS: [[0, wy + ch / 2 + g / 2], [0, wy - ch / 2 - g / 2]], TW: 570, TH: 400, DH: 0.58 };
  }
  return { p: false, W: 5.8, H: 2.85, WIN_W: 3.0, WIN_H: 1.9, WIN_CX: -0.26, WIN_CY: 0, CARD_W: 1.28, CARD_H: 1.7,
    CARD_POS: [[-1.035, 0], [0.515, 0]], TW: 420, TH: 560, DH: 0.5 };
}

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function rrPath(p, cx, cy, w, h, r) {
  const x = cx - w / 2, y = cy - h / 2;
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  p.lineTo(x + w, y + h - r); p.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  p.lineTo(x + r, y + h); p.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  p.lineTo(x, y + r); p.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
}
const tex = (canvas, aniso = 8) => {
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
};
const setMap = (m, t) => { if (!m.map) { m.map = t; m.needsUpdate = true; } else m.map = t; };

/* ---------- tekstur kartu angka ---------- */
function makeFaces(str, L) {
  const { TW, TH } = L;
  const full = cv(TW, TH), g = full.getContext('2d');
  rrect(g, 0, 0, TW, TH, Math.min(TW, TH) * 0.075);
  const bg = g.createLinearGradient(0, 0, 0, TH);
  bg.addColorStop(0, '#2e2f31'); bg.addColorStop(0.5, '#232426'); bg.addColorStop(1, '#1a1b1c');
  g.fillStyle = bg; g.fill();
  g.save(); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = FONT.replace('{s}', 100);
  const r0 = g.measureText('0');
  const h100 = r0.actualBoundingBoxAscent + r0.actualBoundingBoxDescent;
  const size = 100 * (TH * L.DH) / h100;
  g.font = FONT.replace('{s}', size.toFixed(1));
  const ref = g.measureText('0'), m = g.measureText(str);
  const asc = ref.actualBoundingBoxAscent, desc = ref.actualBoundingBoxDescent;
  const sx = m.width > TW * 0.86 ? (TW * 0.86) / m.width : 1;
  const cy = TH / 2 + (asc - desc) / 2;
  const grd = g.createLinearGradient(0, cy - asc, 0, cy + desc);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#b3b7bc');
  g.translate(TW / 2, 0); g.scale(sx, 1); g.fillStyle = grd; g.fillText(str, 0, cy);
  g.restore();
  const half = TH / 2;
  const top = cv(TW, half); top.getContext('2d').drawImage(full, 0, 0, TW, half, 0, 0, TW, half);
  const bottom = cv(TW, half); bottom.getContext('2d').drawImage(full, 0, half, TW, half, 0, 0, TW, half);
  const flipC = cv(TW, half), fg = flipC.getContext('2d');
  fg.translate(0, half); fg.scale(1, -1); fg.drawImage(full, 0, half, TW, half, 0, 0, TW, half);
  return { top: tex(top), bottom: tex(bottom), flip: tex(flipC) };
}

/* ---------- kartu flap ---------- */
class Card {
  constructor(parent, pos, L, api) {
    this.api = api; this.cur = null; this.prevStr = null; this.anim = null; this.nf = null;
    const g = this.group = new THREE.Group();
    g.position.set(pos[0], pos[1], Z0 + 0.2); parent.add(g);
    const hh = L.CARD_H / 2, geo = new THREE.PlaneGeometry(L.CARD_W, hh);
    const mk = side => new THREE.MeshBasicMaterial({ alphaTest: 0.5, toneMapped: false, side });
    this.topMat = mk(THREE.FrontSide); this.botMat = mk(THREE.FrontSide);
    this.fFront = mk(THREE.FrontSide); this.fBack = mk(THREE.BackSide);
    const top = new THREE.Mesh(geo, this.topMat); top.position.y = hh / 2;
    const bot = new THREE.Mesh(geo, this.botMat); bot.position.y = -hh / 2;
    this.pivot = new THREE.Group(); this.pivot.position.z = 0.012; this.pivot.visible = false;
    const ff = new THREE.Mesh(geo, this.fFront), fb = new THREE.Mesh(geo, this.fBack);
    ff.position.y = hh / 2; fb.position.y = hh / 2; this.pivot.add(ff, fb);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(L.CARD_W + 0.05, L.CARD_H + 0.05, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.8 }));
    plate.position.z = -0.04;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(L.CARD_W, 0.014, 0.03), new THREE.MeshBasicMaterial({ color: 0x050506 }));
    seam.position.z = 0.02;
    g.add(plate, top, bot, this.pivot, seam);
  }
  setStatic(f) { setMap(this.topMat, f.top); setMap(this.botMat, f.bottom); this.botMat.color.setScalar(1); }
  set(str, instant) {
    if (this.cur === str) return;
    const prev = this.cur;
    if (this.anim) this.finish();
    this.cur = str;
    const nf = this.api.faces(str);
    if (prev == null || instant) { this.prevStr = null; this.setStatic(nf); return; }
    this.prevStr = prev;
    const pf = this.api.faces(prev);
    setMap(this.topMat, nf.top); setMap(this.botMat, pf.bottom);
    setMap(this.fFront, pf.top); setMap(this.fBack, nf.flip);
    this.nf = nf; this.pivot.visible = true; this.pivot.rotation.x = 0;
    this.anim = { t0: this.api.now(), dur: 560 };
  }
  tick(now) {
    const a = this.anim; if (!a) return false;
    const t = Math.min(1, Math.max(0, (now - a.t0) / a.dur));
    let th;
    if (t < 0.78) { const u = t / 0.78; th = Math.PI * u * u; }
    else { const u = (t - 0.78) / 0.22; th = Math.PI - 0.2 * Math.sin(Math.PI * u) * (1 - u); }
    this.pivot.rotation.x = th;
    const s = Math.sin(Math.min(th, Math.PI)), sh = 1 - 0.5 * s;
    this.fFront.color.setScalar(sh); this.fBack.color.setScalar(sh);
    this.botMat.color.setScalar(1 - 0.35 * s);
    if (t >= 1) { this.finish(); return false; }
    return true;
  }
  finish() {
    if (this.nf) setMap(this.botMat, this.nf.bottom);
    this.botMat.color.setScalar(1); this.pivot.visible = false; this.pivot.rotation.x = 0;
    this.anim = null; this.prevStr = null;
  }
}

/* ---------- dial & label ---------- */
function pointer(g, x, y, dir) { // segitiga merah kecil
  g.fillStyle = '#e5392b'; g.beginPath();
  if (dir === 'right') { g.moveTo(x, y - 9); g.lineTo(x + 14, y); g.lineTo(x, y + 9); }
  else { g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(x, y + 14); }
  g.closePath(); g.fill();
}
function drawDialV(g, cw, ch, d) { // vertikal (landscape)
  g.clearRect(0, 0, cw, ch);
  const sx = cw * 0.245, sw = cw - sx - cw * 0.012;
  rrect(g, sx, 6, sw, ch - 12, 22); g.fillStyle = '#0b0b0c'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#3a3b3d'; g.stroke();
  const top = 58, bot = ch - 58, n = Math.max(1, d.n);
  const yy = i => (n <= 1 ? ch / 2 : top + (bot - top) * i / (n - 1));
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = "500 30px Oswald, Arial, sans-serif";
  g.fillStyle = '#d6d8db'; g.strokeStyle = '#c9cbce';
  for (let i = 0; i < n; i++) {
    const y = yy(i);
    g.lineWidth = 3; line(sx + sw * 0.58, y, sx + sw - 14, y);
    g.fillText(String(d.labels && d.labels[i] != null ? d.labels[i] : ''), sx + sw * 0.5, y + 1);
    if (i < n - 1) for (let k = 1; k <= 3; k++) {
      const ym = y + (yy(i + 1) - y) * k / 4; g.lineWidth = 1.5; line(sx + sw - 34, ym, sx + sw - 14, ym);
    }
  }
  const idx = Math.max(0, Math.min(n - 1, d.idx || 0));
  const my = n <= 1 ? ch / 2 : top + (bot - top) * idx / (n - 1);
  g.strokeStyle = '#e5392b'; g.lineWidth = 4; line(sx + 8, my, sx + 34, my); pointer(g, sx + 34, my, 'right');
}
function drawDialH(g, cw, ch, d) { // horizontal (portrait)
  g.clearRect(0, 0, cw, ch);
  const x0 = cw * 0.03, w = cw - 2 * x0, y0 = ch * 0.3, h = ch - y0 - 4;
  rrect(g, x0, y0, w, h, 22); g.fillStyle = '#0b0b0c'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#3a3b3d'; g.stroke();
  const left = x0 + 60, right = x0 + w - 60, n = Math.max(1, d.n);
  const xx = i => (n <= 1 ? cw / 2 : left + (right - left) * i / (n - 1));
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "500 30px Oswald, Arial, sans-serif";
  g.fillStyle = '#d6d8db'; g.strokeStyle = '#c9cbce';
  const yl = y0 + h * 0.42, yt0 = y0 + h * 0.62, yt1 = y0 + h - 12;
  for (let i = 0; i < n; i++) {
    const x = xx(i);
    g.lineWidth = 3; line(x, yt0, x, yt1);
    g.fillText(String(d.labels && d.labels[i] != null ? d.labels[i] : ''), x, yl);
    if (i < n - 1) for (let k = 1; k <= 3; k++) {
      const xm = x + (xx(i + 1) - x) * k / 4; g.lineWidth = 1.5; line(xm, yt1 - 18, xm, yt1);
    }
  }
  const idx = Math.max(0, Math.min(n - 1, d.idx || 0));
  const mx = n <= 1 ? cw / 2 : left + (right - left) * idx / (n - 1);
  g.strokeStyle = '#e5392b'; g.lineWidth = 4; line(mx, y0 + 6, mx, y0 + 24); pointer(g, mx, y0 + 24, 'down');
}
function drawLabel(g, cw, ch, text) {
  g.clearRect(0, 0, cw, ch);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = "600 44px Oswald, Arial, sans-serif"; g.fillStyle = '#9a9da1';
  g.fillText(String(text || '').toUpperCase().split('').join('\u200A'), cw / 2, ch / 2);
}
function decal(w, h, cw, ch, x, y, parent, draw) {
  const c = cv(cw, ch), g = c.getContext('2d'), t = tex(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map: t, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.set(x, y, Z_FRONT + 0.006); m.renderOrder = 2; parent.add(m);
  return { mesh: m, redraw: arg => { draw(g, cw, ch, arg); t.needsUpdate = true; } };
}
function disposeTree(o) {
  o.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
    ms.forEach(m => { ['map', 'bumpMap'].forEach(k => m[k] && m[k].dispose()); m.dispose(); });
  });
}

/* ---------- controller ---------- */
async function create(container, opts = {}) {
  try { await Promise.race([document.fonts.load("600 100px Oswald"), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: !!opts.debug });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.42;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-3, 5, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35); fill.position.set(5, 1, 4); scene.add(fill);
  const root = new THREE.Group(); scene.add(root);

  let nowFn = () => performance.now();
  let L = null, clock = null, cards = [], dial = null, label = null, shadowMat = null;
  let cache = new Map(), logoTex = null, theme = 'dark', build = 0;
  let last = null, first = true, dialKey = '', labelKey = null, lastState = '';

  const api = {
    now: () => nowFn(),
    faces(str) {
      let f = cache.get(str);
      if (f) { cache.delete(str); cache.set(str, f); return f; }
      f = makeFaces(str, L); [f.top, f.bottom, f.flip].forEach(t => (t.anisotropy = aniso)); cache.set(str, f);
      if (cache.size > LRU_MAX) {
        const keep = new Set([str]); cards.forEach(c => { keep.add(c.cur); keep.add(c.prevStr); });
        for (const [k, v] of cache) {
          if (cache.size <= LRU_MAX - 2) break;
          if (keep.has(k)) continue;
          v.top.dispose(); v.bottom.dispose(); v.flip.dispose(); cache.delete(k);
        }
      }
      return f;
    }
  };

  function buildClock(p) {
    if (clock) { root.remove(clock); disposeTree(clock); }
    cache.forEach(v => { v.top.dispose(); v.bottom.dispose(); v.flip.dispose(); }); cache = new Map();
    L = layoutFor(p); const token = ++build;
    clock = new THREE.Group(); clock.position.set(p ? 0 : -0.15, p ? 0 : -0.05, 0); root.add(clock);
    const { W, H } = L;

    const body = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.5, metalness: 0.12, envMapIntensity: 1.0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.25, metalness: 0.1 });
    const base = new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.55, metalness: 0.1 });

    const outer = new THREE.Shape(); rrPath(outer, 0, 0, W - 2 * B, H - 2 * B, 0.28 - B);
    const hole = new THREE.Path(); rrPath(hole, L.WIN_CX, L.WIN_CY, L.WIN_W + 2 * B, L.WIN_H + 2 * B, 0.15);
    outer.holes.push(hole);
    const sg = new THREE.ExtrudeGeometry(outer, { depth: CAV - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelSegments: 5, curveSegments: 16 });
    const shell = new THREE.Mesh(sg, [body, body]); shell.position.z = Z_FRONT - CAV + B; clock.add(shell);
    const Dr = D - CAV;
    const rear = new THREE.Mesh(new RoundedBoxGeometry(W, H, Dr, 6, 0.28), body); rear.position.z = -D / 2 + Dr / 2; clock.add(rear);
    const topBtn = new THREE.Mesh(new RoundedBoxGeometry(p ? 1.8 : 2.54, 0.4, 1.0, 5, 0.1), dark);
    topBtn.position.set(p ? 0 : -0.1, H / 2 + 0.12, -0.1); clock.add(topBtn);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(p ? 3.2 : 5.0, 0.5, D * 0.8, 5, 0.08), base);
    foot.position.set(0, -H / 2 - 0.2, -0.1); clock.add(foot);

    const sc = cv(512, 8), sg2 = sc.getContext('2d');
    for (let i = 0; i < 72; i++) { sg2.fillStyle = i % 2 ? '#1a1a1b' : '#3a3b3d'; sg2.fillRect(i * (512 / 72), 0, 512 / 72 + 1, 8); }
    const stripe = tex(sc, aniso); stripe.wrapS = THREE.RepeatWrapping;
    const knobSide = new THREE.MeshStandardMaterial({ color: 0xffffff, map: stripe, bumpMap: stripe, bumpScale: 1.2, roughness: 0.5, metalness: 0.2 });
    const kr = p ? 0.55 : 0.76;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(kr, kr, 0.34, 96, 1), [knobSide, dark, dark]);
    knob.rotation.z = Math.PI / 2; knob.position.set(W / 2 + 0.12, p ? -0.6 : -0.165, -0.15); if (!p) clock.add(knob);   // portrait: tanpa knob agar simetris

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(L.WIN_W + 0.5, L.WIN_H + 0.5), new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.9 }));
    wall.position.set(L.WIN_CX, L.WIN_CY, Z0 + 0.004); clock.add(wall);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, p ? 2.1 : 1.5, 24), new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.35, metalness: 0.6 }));
    if (p) axle.rotation.z = Math.PI / 2;
    axle.position.set(L.WIN_CX, L.WIN_CY, Z0 + 0.26); clock.add(axle);

    cards = L.CARD_POS.map(pos => new Card(clock, pos, L, api));

    const gc = cv(256, 128), gg = gc.getContext('2d');
    const gl = gg.createLinearGradient(0, 0, 256, 128);
    gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.38, 'rgba(255,255,255,0)');
    gl.addColorStop(0.5, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.62, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = gl; gg.fillRect(0, 0, 256, 128);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(L.WIN_W, L.WIN_H), new THREE.MeshBasicMaterial({ map: tex(gc), transparent: true, depthWrite: false, toneMapped: false }));
    glass.position.set(L.WIN_CX, L.WIN_CY, Z_FRONT - 0.05); glass.renderOrder = 3; clock.add(glass);
    const sc2 = cv(8, 128), sg3 = sc2.getContext('2d');
    const sh = sg3.createLinearGradient(0, 0, 0, 128); sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(0.35, 'rgba(0,0,0,0)');
    sg3.fillStyle = sh; sg3.fillRect(0, 0, 8, 128);
    const innerShade = new THREE.Mesh(new THREE.PlaneGeometry(L.WIN_W, L.WIN_H), new THREE.MeshBasicMaterial({ map: tex(sc2), transparent: true, depthWrite: false, toneMapped: false }));
    innerShade.position.set(L.WIN_CX, L.WIN_CY, Z_FRONT - 0.08); innerShade.renderOrder = 2; clock.add(innerShade);

    const hm = new THREE.MeshBasicMaterial({ color: 0x050506, toneMapped: false });
    const hg = new THREE.CircleGeometry(0.045, 20);
    const holes = [];
    if (p) [-0.34, -0.17, 0, 0.17, 0.34].forEach(x => [-1.8, -1.97].forEach(y => holes.push([x, y])));
    else [1.48, 1.67].forEach(x => [0.38, 0.205, 0.03, -0.145, -0.32].forEach(y => holes.push([x, y])));
    holes.forEach(([x, y]) => { const h = new THREE.Mesh(hg, hm); h.position.set(x, y, Z_FRONT + 0.004); clock.add(h); });

    if (p) {
      dial = decal(2.9, 0.8, 870, 240, 0, -2.45 + 0.125, clock, drawDialH);
      label = decal(0.9, 0.2, 360, 80, 0.95, 2.8, clock, drawLabel);
    } else {
      dial = decal(0.83, 1.8, 250, 542, 2.185, 0.025, clock, drawDialV);
      label = decal(0.9, 0.2, 360, 80, -2.33, -0.2, clock, drawLabel);
    }
    const addLogo = t => {
      const lw = 0.62, lh = lw * (t.image.height / t.image.width);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      m.position.set(p ? -0.8 : -2.33, p ? 2.8 : 0.04, Z_FRONT + 0.006); m.renderOrder = 2; clock.add(m);
    };
    if (logoTex) addLogo(logoTex);
    else if (opts.logoUrl) new THREE.TextureLoader().load(opts.logoUrl, t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; logoTex = t;
      if (token === build) { addLogo(t); kick(); }
    });

    const sh2 = cv(256, 256), s2 = sh2.getContext('2d');
    const rg = s2.createRadialGradient(128, 128, 8, 128, 128, 128);
    rg.addColorStop(0, 'rgba(0,0,0,0.85)'); rg.addColorStop(0.55, 'rgba(0,0,0,0.35)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    s2.fillStyle = rg; s2.fillRect(0, 0, 256, 256);
    shadowMat = new THREE.MeshBasicMaterial({ map: tex(sh2), transparent: true, depthWrite: false, toneMapped: false, opacity: theme === 'light' ? 0.5 : 0.85 });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(p ? 6.2 : 8.2, 4.4), shadowMat);
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.1, -H / 2 - 0.45, -0.1); clock.add(shadow);

    first = true; dialKey = ''; labelKey = null; lastState = '';
    if (last) ctl.setState(last);
  }

  /* loop on-demand */
  let raf = 0, visible = true, debug = !!opts.debug, forced = null;
  let rotX = 0, rotY = 0, tgtX = 0, tgtY = 0;
  function frame(now) {
    raf = 0; let more = false;
    cards.forEach(c => { if (c.tick(now)) more = true; });
    rotX += (tgtX - rotX) * 0.12; rotY += (tgtY - rotY) * 0.12;
    if (Math.abs(tgtX - rotX) > 0.0008 || Math.abs(tgtY - rotY) > 0.0008) more = true;
    root.rotation.set(rotX, rotY, 0);
    renderer.render(scene, camera);
    if (more && !debug) kick();
  }
  function kick() { if (!raf && visible && !debug) raf = requestAnimationFrame(frame); }
  function layout() {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    const p = forced != null ? forced : w / h < 0.85;
    if (!L || L.p !== p) buildClock(p);
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), asp = camera.aspect;
    let d, ly;
    if (!p && h < 480) { d = Math.max(3.85 / t, 3.9 / (t * asp)); ly = -0.1; }   // layar pendek (HP landscape): sisakan ruang untuk tab & footer
    else if (!p) { d = Math.max(3.2 / t, 3.55 / (t * asp)); ly = -0.3; }
    else {
      const visH = 6.9 / 0.585;                       // jam mengisi ±56% tinggi layar
      d = Math.max((visH / 2) / t, 2.5 / (t * asp)); ly = -0.072 * (2 * d * t);   // naikkan: sisakan ruang untuk tombol di bawah
    }
    const el = 0.1;
    camera.position.set(0, d * Math.sin(el) + ly, d * Math.cos(el)); camera.lookAt(0, ly, 0); camera.updateProjectionMatrix();
    kick();
  }
  const ro = new ResizeObserver(layout); ro.observe(container);
  /* putar dengan drag / tahan (mouse & sentuh); lepas = kembali menghadap depan */
  const UI = 'button,a,input,label,dialog,select,textarea,header,footer,.controls,.side';
  let drag = null; const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  window.addEventListener('pointerdown', e => {
    if (!visible || !container.clientWidth) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest && e.target.closest(UI)) return;
    drag = { x: e.clientX, y: e.clientY, ry: tgtY, rx: tgtX };
    document.body.classList.add('dragging3d');
  }, { passive: true });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    tgtY = clamp(drag.ry + (e.clientX - drag.x) * 0.008, 0.9);
    tgtX = clamp(drag.rx + (e.clientY - drag.y) * 0.008, 0.5);
    kick();
  }, { passive: true });
  const release = () => { if (!drag) return; drag = null; tgtX = tgtY = 0; document.body.classList.remove('dragging3d'); kick(); };
  ['pointerup', 'pointercancel', 'blur'].forEach(ev => window.addEventListener(ev, release));

  const ctl = {
    setState(s) {
      last = s;
      if (!clock) return;
      const sk = JSON.stringify([s.a, s.b, s.label, s.dial && [s.dial.n, Math.round((s.dial.idx || 0) * 20), s.dial.labels]]);
      if (sk === lastState) return; lastState = sk;
      cards[0].set(String(s.a), first); cards[1].set(String(s.b), first); first = false;
      if (s.label !== labelKey) { labelKey = s.label; label.redraw(s.label); }
      if (s.dial) {
        const k = JSON.stringify([s.dial.n, Math.round((s.dial.idx || 0) * 20), s.dial.labels]);
        if (k !== dialKey) { dialKey = k; dial.redraw(s.dial); }
      }
      kick();
    },
    setTheme(t) { theme = t; if (shadowMat) shadowMat.opacity = t === 'light' ? 0.5 : 0.85; kick(); },
    show() { visible = true; layout(); kick(); },
    hide() { visible = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    resize: layout,
    /* khusus pengujian */
    _renderAt(t) { nowFn = () => t; frame(t); },
    _clock(t) { nowFn = () => t; },
    _aim(x, y) { tgtX = rotX = x; tgtY = rotY = y; },
    _portrait(v) { forced = v; layout(); }
  };
  layout();
  return ctl;
}

export { create };
