/**
 * The 30-second film, one frame at a time: window.frame(t) draws second t, in either shape (?shape=v or ?shape=h).
 * 120 beats a minute, so a beat is half a second, and every cut falls on one.
 * The screens are the app's own (shots/), the values are from its database, and the ring is the one in the logo.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = new URLSearchParams(location.search).get('shape') !== 'h';
const W = V ? 1080 : 1920, H = V ? 1920 : 1080;
const pick = (v, h) => (V ? v : h);
const stage = document.getElementById('stage');
document.body.className = V ? 'v' : 'h';

const C = { yolk: '#FFBE2E', yolk2: '#FFDA80', cobalt: '#2347F0', mint: '#5CE0B4', ink: '#0B1433', paper: '#F3F6FD' };
const SKY = {
  noon: ['#DCEEFF', '#A9D6FF', '#FFE59C', '#CFF5E6'], morning: ['#FFF0CC', '#FFD36B', '#FFD9C2', '#CFE6FF'],
  night: ['#0B1338', '#2338A8', '#0E5672', '#3A2C7C'],
};

// ---- time
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, d) => clamp((t - a) / d);
const mix = (a, b, k) => a + (b - a) * k;
const out = (k) => 1 - (1 - k) ** 4;
const expo = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
const inout = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
/** Reaches 1 with a small overshoot. */
const spring = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-7 * k) * Math.cos(9.5 * k));

// ---- 3D
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NeutralToneMapping;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
camera.position.z = 14;
const UNIT = H / (2 * 14 * Math.tan(Math.PI / 12)); // pixels to one unit at z = 0
const px = (x, y) => [(x - W / 2) / UNIT, (H / 2 - y) / UNIT];

const loader = new THREE.TextureLoader();
const loads = [];
const texture = (src) => {
  const t = loader.load(src, undefined, undefined, () => { throw new Error(src); });
  loads.push(new Promise((ok) => { const wait = () => (t.image?.complete ? ok() : setTimeout(wait, 20)); wait(); }));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
const newScene = (light = 1) => {
  const s = new THREE.Scene();
  s.environment = env;
  s.environmentIntensity = 0.42 * light;
  const key = new THREE.DirectionalLight('#fff', 1.9 * light);
  key.position.set(3, 5, 8);
  s.add(key);
  return s;
};

const rounded = (w, h, r) => {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
const blob = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(8,14,44,.55)'); r.addColorStop(0.55, 'rgba(8,14,44,.2)'); r.addColorStop(1, 'rgba(8,14,44,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();
const shadow = (w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }));

const PW = 2, PH = PW * (2532 / 1170);
/** A phone of no brand. `show(i, k)` lays screen i over the one before it. */
function phone(...screens) {
  const g = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(rounded(PW + 0.1, PH + 0.1, 0.33), { depth: 0.14, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelSegments: 6, curveSegments: 24 });
  body.translate(0, 0, -0.14);
  g.add(new THREE.Mesh(body, new THREE.MeshPhysicalMaterial({ color: '#1B2C6B', metalness: 0.9, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.12 })));
  const face = new THREE.ShapeGeometry(rounded(PW + 0.09, PH + 0.09, 0.325), 24);
  const black = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ color: '#04060F', toneMapped: false }));
  black.position.z = 0.047;
  g.add(black);
  const glass = new THREE.ShapeGeometry(rounded(PW, PH, 0.28), 24);
  const p = glass.attributes.position, uv = glass.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / PW + 0.5, p.getY(i) / PH + 0.5);
  const layers = screens.map((src, i) => {
    const m = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: texture(src), toneMapped: false, transparent: i > 0, opacity: i ? 0 : 1 }));
    m.position.z = 0.05 + i * 0.002;
    m.visible = i === 0;
    g.add(m);
    return m;
  });
  const shine = new THREE.Mesh(glass, new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, clearcoat: 1 }));
  shine.position.z = 0.062;
  g.add(shine);
  for (const [y, h] of [[0.95, 0.32], [0.45, 0.32]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.07), new THREE.MeshStandardMaterial({ color: '#23377F', metalness: 0.9, roughness: 0.3 }));
    b.position.set(PW / 2 + 0.1, y, -0.07);
    g.add(b);
  }
  g.show = (i, k) => { layers[i].material.opacity = k; layers[i].visible = k > 0; };
  return g;
}

const FOOD = '../assets/food/';
/** A porcelain plate with a photo of real food on it, facing the camera. */
function plate(photo, r = 1.6) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.8, 0], [0.86, 0.02], [0.96, 0.1], [1, 0.12], [1.01, 0.105], [0.97, 0.06], [0.85, -0.04], [0.6, -0.07], [0, -0.07]].map(([x, y]) => new THREE.Vector2(x * r, y * r));
  const china = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(60), 96), new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
  china.rotation.x = Math.PI / 2;
  g.add(china);
  const t = texture(photo.includes('/') ? photo : FOOD + photo + '.jpg');
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 96), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  disc.position.z = r * 0.035;
  g.add(disc);
  // The photos are not square: show the middle of each.
  loads.push(new Promise((ok) => { const w = () => { const i = t.image; if (!i?.complete || !i.width) return setTimeout(w, 20); const a = i.width / i.height; if (a > 1) { t.repeat.x = 1 / a; t.offset.x = (1 - 1 / a) / 2; } else { t.repeat.y = a; t.offset.y = (1 - a) / 2; } ok(); }; w(); }));
  g.food = disc;
  return g;
}

/** One arc of the ring, with round ends. Angles are shares of the circle, clockwise from the top. */
function arc(color, from, share, R, w, gap = 0) {
  const a0 = Math.PI / 2 - (from * 2 * Math.PI + gap), a1 = Math.PI / 2 - ((from + share) * 2 * Math.PI - gap);
  const pts = Array.from({ length: 65 }, (_, i) => { const a = mix(a0, a1, i / 64); return new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0); });
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, emissive: color, emissiveIntensity: 0.16 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, w / 2, 24), m));
  for (const p of [pts[0], pts[64]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(w / 2, 24, 16), m); s.position.copy(p); g.add(s); }
  const mid = (a0 + a1) / 2;
  g.dir = [Math.cos(mid), Math.sin(mid)];
  return g;
}
/** k = 0 far away and turned, k = 1 in place. */
const fly = (g, k, far = 7, turn = 3) => {
  g.position.set(g.dir[0] * far * (1 - k), g.dir[1] * far * (1 - k), 5 * (1 - k));
  g.rotation.set(turn * (1 - k), -turn * 0.7 * (1 - k), turn * 0.4 * (1 - k));
};

// ---- scenes
const scenes = [];
/** `cut`: how it comes in. 'ring' opens from the middle behind the three rings of the logo, 'cut' is hard. */
function scene({ from, to, cut = 'cut', at, html, gl, update, bg }) {
  const el = document.createElement('div');
  el.className = 'scene';
  el.innerHTML = `${bg ?? ''}${gl ? `<canvas width="${W}" height="${H}"></canvas>` : ''}${html ?? ''}`;
  stage.append(el);
  const g = gl ? el.querySelector('canvas').getContext('2d') : null;
  const words = [...el.querySelectorAll('.txt')].map((e) => ({ e, on: +e.dataset.on, off: +(e.dataset.off ?? 99), step: +(e.dataset.step ?? 0.14), b: [...e.querySelectorAll('.ln b')] }));
  scenes.push({ from, to, cut, at: at ?? [W / 2, H / 2], el, draw(T) {
    const t = T - from;
    for (const w of words) {
      w.e.style.visibility = t < w.on - 0.01 || t > w.off + 0.3 ? 'hidden' : 'visible';
      w.b.forEach((b, i) => {
        const a = expo(seg(t, w.on + i * w.step, 0.55)), z = seg(t, w.off + i * 0.03, 0.22) ** 2;
        b.style.transform = `translateY(${(1 - a) * 115 - z * 120}%) rotate(${(1 - a) * 5}deg)`;
        b.style.transformOrigin = '100% 100%';
      });
    }
    update?.(t, el);
    if (g) {
      renderer.setClearColor(0, 0);
      renderer.render(gl, camera);
      g.clearRect(0, 0, W, H);
      g.drawImage(renderer.domElement, 0, 0);
    }
  } });
}
const words = (lines, { on = 0, off, step, color = '#0E1A3D', sub, style = '' } = {}) =>
  `<div class="txt" data-on="${on}" ${off != null ? `data-off="${off}"` : ''} ${step != null ? `data-step="${step}"` : ''} style="color:${color};${style}"><div>${lines.map((l) => `<span class="ln"><b>${l}</b></span>`).join('')}${sub ? `<span class="sub">${sub.map((l) => `<span class="ln"><b>${l}</b></span>`).join('')}</span>` : ''}</div></div>`;
const sky = ([base, a, b, c]) => `<div class="sky" style="background:radial-gradient(70% ${pick(45, 90)}% at 8% 6%, ${a}, transparent 100%),radial-gradient(75% ${pick(45, 90)}% at 98% 30%, ${b}, transparent 100%),radial-gradient(80% ${pick(50, 90)}% at 40% 104%, ${c}, transparent 100%),${base}"></div>`;
const flat = (c) => `<div class="fill" style="background:${c}"></div>`;
const FINE = (color, extra = '') => `<div class="fine" style="color:${color}">הדמיה. המספר הוא הערכה עם טווח, ולא תחליף לצוות המטפל.${extra}</div>`;
const $ = (el, q) => el.querySelector(q);
const place = (e, x, y, s = 1, r = 0, o = 1) => { e.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`; e.style.opacity = o; };
/** Where the thing in the picture stands: below the words, or beside them. */
const MID = px(...pick([540, 1090], [560, 540]));
const big = pick(1, 0.92);

// 0–2  The question, from the very first frame.
{
  const guesses = [['30?', 0.5, 250, 1060, -9], ['90?', 0.75, 800, 1230, 7], ['45?', 1, 330, 1450, 5], ['120?', 1.25, 760, 900, -6]].map((g, i) => (V ? g : [g[0], g[1], [250, 590, 270, 600][i], [270, 430, 700, 850][i], g[4]]));
  scene({ from: 0, to: 2,
    bg: `<div class="fill"><img class="cover" src="shots/table-pizza.jpg" style="object-position:${pick('74%', '50%')} 50%"></div><div class="fill" style="background:linear-gradient(${pick('180deg', '270deg')},rgba(8,12,34,.86) 0%,rgba(8,12,34,.5) 34%,rgba(8,12,34,0) 62%)"></div>`,
    html: words(['כמה פחמימות', 'יש כאן?'], { on: -1, color: '#fff', style: pick('font-size:160px', '') }) + guesses.map((g) => `<div class="pill" data-g style="background:${C.yolk};color:${C.ink};font-size:150px;line-height:1;padding:26px 58px 34px;box-shadow:0 30px 60px -10px rgba(0,0,0,.5);direction:ltr">${g[0]}</div>`).join('') + `<div class="fill" data-flash style="background:#fff"></div>`,
    update(t, el) {
      const hit = guesses.reduce((s, g) => s + (t >= g[1] ? Math.exp(-(t - g[1]) * 16) * Math.sin((t - g[1]) * 70) : 0), 0);
      const frozen = t >= 1.5;
      const z = mix(1.34, 1.16, out(seg(t, 0, 1.5))) + (frozen ? 0.09 : 0);
      $(el, 'img').style.transform = `scale(${z}) rotate(${mix(-5, 0, Math.min(t, 1.5) / 1.5)}deg) translate(${hit * 9}px,${hit * 13}px)`;
      $(el, 'img').style.filter = frozen ? 'grayscale(1) contrast(1.15) brightness(.72)' : 'saturate(1.12)';
      $(el, '.txt').style.scale = mix(1.06, 1, expo(seg(t, 0, 0.35))) + (frozen ? 0.04 : 0);
      el.querySelectorAll('[data-g]').forEach((e, i) => {
        const [, at, x, y, r] = guesses[i], k = seg(t, at, 0.22);
        place(e, x, y, k ? mix(2.6, 1, out(k)) : 0, r + (1 - out(k)) * 20, k ? 1 : 0);
        e.style.background = frozen ? '#fff' : C.yolk;
      });
      $(el, '[data-flash]').style.opacity = frozen ? (1 - seg(t, 1.5, 0.18)) * 0.85 : 0;
    } });
}

// 2–4  Four tables, four colours, one unknown.
[['granola', C.mint, C.ink], ['schnitzel', C.yolk, C.ink], ['falafel', C.cobalt, '#fff'], ['greek', C.ink, '#fff']].forEach(([photo, bg, fg], i) => {
  const s = newScene(), p = plate(photo, pick(1.62, 2.1));
  const sh = shadow(pick(4.6, 6), pick(4.6, 6));
  s.add(sh, p);
  const [x, y] = MID, dir = i % 2 ? 1 : -1;
  scene({ from: 2 + i / 2, to: 2.5 + i / 2, bg: flat(bg), gl: s,
    html: words(i < 2 ? ['את האוכל', 'רואים.'] : ['את המספר', 'לא.'], { on: i % 2 ? -1 : 0, step: 0.06, color: fg }) + `<div class="pill" data-q style="background:#fff;color:${C.ink};width:250px;height:250px;font-size:200px;line-height:240px;text-align:center;box-shadow:0 30px 60px -10px rgba(0,0,0,.4)">?</div>`,
    update(t, el) {
      const k = spring(seg(t, 0, 0.5));
      p.position.set(x + dir * (1 - k) * 5, y, 0);
      p.rotation.set(-0.28 + (1 - k) * 0.8, dir * 0.22 * (1 - k) + dir * -0.1, dir * (1 - k) * 2.4 + t * 0.25 * dir);
      sh.position.set(p.position.x + 0.15, y - 0.45, -0.6);
      const q = seg(t, 0.12, 0.2);
      place($(el, '[data-q]'), pick(540, 560) + 0, pick(1090, 540), q ? mix(2.2, 1, out(q)) : 0, -8 * dir, q ? 1 : 0);
    } });
});

// 4–6  How often it is asked.
{
  const s = newScene(0.95);
  const day = [['tall-morning', '07:15'], ['porridge', '10:00'], ['ptitim', '13:10'], ['bourekas', '16:30'], ['spaghetti', '19:40']];
  const ps = day.map(([f]) => { const p = plate(f, 1.2); s.add(p); return p; });
  scene({ from: 4, to: 6, cut: 'ring', at: pick([540, 1090], [560, 540]), bg: sky(SKY.night), gl: s,
    html: words(['עם סוכרת סוג 1', 'זו שאלה של', 'כל ארוחה.'], { on: 0.1, color: '#fff', style: pick('font-size:150px', 'font-size:118px') }) + day.map((d) => `<div class="pill" data-h style="color:#fff;font-size:44px;font-weight:700;direction:ltr">${d[1]}</div>`).join(''),
    update(t, el) {
      const tags = el.querySelectorAll('[data-h]');
      ps.forEach((p, i) => {
        // They pass on a curve, the way a day goes by.
        const a = (i - 2) * 0.62 + mix(1.5, -0.75, out(seg(t, 0, 2.2)));
        const R = pick(3.6, 4.3);
        p.position.set(MID[0] - pick(0, 1) + Math.sin(a) * R * pick(0.95, 0.9), MID[1] - 0.35 + (1 - Math.cos(a)) * 0.5, Math.cos(a) * 3.2 - 2.6);
        p.rotation.set(-0.5, Math.sin(a) * -0.5, a * 0.8);
        const v = p.position.clone().add(new THREE.Vector3(0, -1.72, 0)).project(camera);
        place(tags[i], (v.x + 1) / 2 * W, (1 - v.y) / 2 * H, mix(0.7, 1.15, clamp(Math.cos(a))), 0, clamp(Math.cos(a) * 1.6 - 0.35));
      });
    } });
}

// 6–8  The phone comes down over the plate.
{
  const s = newScene();
  const p = plate('pasta', pick(1.55, 1.9)), sh = shadow(5.4, 4), ph = phone('shots/capture.jpg');
  s.add(sh, p, ph);
  const [x, y] = MID;
  scene({ from: 6, to: 8, cut: 'ring', at: pick([540, 1090], [560, 540]), bg: sky(SKY.noon), gl: s,
    html: words(['מצלמים.'], { on: 0.35 }) + `<div class="fill" data-flash style="background:#fff"></div>`,
    update(t, el) {
      const k = spring(seg(t, 0.25, 1.1)), push = inout(seg(t, 1.15, 0.35));
      p.position.set(x + pick(0.1, 0.5), y - pick(1.75, 1.05), -1);
      p.rotation.set(-0.8, 0, 0.15 + t * 0.06);
      sh.position.set(p.position.x, p.position.y - 0.6, -2);
      ph.position.set(x + mix(3.2, 0.25, k) - push * 0.25, y + mix(6, pick(0.75, 0.5), k) - push * pick(0.75, 0.5), mix(3, 1, k) + push * 3.4);
      ph.rotation.set(mix(-1.4, -0.5, k) + push * 0.5, mix(1.6, -0.34, k) + push * 0.34, mix(-0.9, 0.14, k) - push * 0.14);
      ph.scale.setScalar(pick(0.78, 0.86));
      $(el, '[data-flash]').style.opacity = seg(t, 1.5, 0.06) * (1 - seg(t, 1.72, 0.28) * 0);
    } });
}

// 8–12  The number.
{
  const s = newScene(), R = pick(1.78, 2.15), at = pick(px(540, 890), px(560, 470));
  const g = new THREE.Group(), p = plate('pasta', R * 0.86), sh = shadow(R * 3, R * 3);
  sh.position.set(0.1, -0.35, -0.8);
  // 54 and 8 of 62: the shares of the app's own ring for this plate.
  const arcs = [arc(C.yolk, 0, 54.2 / 62.2, R, 0.3, 0.12), arc(C.yolk2, 54.2 / 62.2, 8 / 62.2, R, 0.3, 0.12)];
  g.add(sh, p, ...arcs);
  s.add(g);
  g.position.set(...at, 0);
  const tags = [['ספגטי', 54, pick(850, 960), pick(640, 250)], ['רוטב עגבניות', 8, pick(235, 215), pick(800, 380)]];
  scene({ from: 8, to: 12, bg: sky(SKY.morning), gl: s,
    html: words(['ורואים מספר.'], { on: 0.5, off: 3.75 }) + tags.map((a) => `<div class="tag" data-tag><span>${a[0]}</span><b>${a[1]}</b></div>`).join('')
      + `<div class="tag" data-num style="border-radius:56px;padding:26px 60px 30px;align-items:center;gap:40px"><b style="font-size:${pick(230, 200)}px;line-height:.95;letter-spacing:-.05em;min-width:${pick(260, 226)}px;text-align:center">0</b><span style="font-size:52px;line-height:1.25;font-weight:900">גרם פחמימות<br><span style="font-weight:500;font-size:44px;color:#4F5D80">הטווח: <bdi dir="ltr">50–75</bdi></span></span></div>` + `<div class="fill" data-flash style="background:#fff"></div>` + FINE('#0E1A3D'),
    update(t, el) {
      $(el, '[data-flash]').style.opacity = 1 - expo(seg(t, 0, 0.45));
      const k = spring(seg(t, 0, 0.8));
      p.scale.setScalar(mix(1.5, 1, k));
      p.rotation.z = mix(-0.7, 0, k) + t * 0.03;
      arcs.forEach((a, i) => fly(a, spring(seg(t, 0.35 + i * 0.25, 0.75))));
      const end = seg(t, 3.72, 0.3) ** 2;
      g.rotation.set(-0.12 + Math.sin(t * 0.9) * 0.05, Math.sin(t * 0.8) * 0.14 + end * 0.9, 0);
      g.position.set(at[0] - end * 9, at[1], 0);
      const n = $(el, '[data-num]'), c = seg(t, 0.75, 0.75);
      n.firstChild.textContent = Math.round(62 * out(c));
      const nk = seg(t, 0.6, 0.5), pop = 1 + 0.07 * Math.exp(-((t - 1.5) ** 2) / 0.006);
      place(n, pick(540, 560) - end * 1500, pick(1370, 872), nk ? spring(nk) * pop : 0, 0, nk ? 1 : 0);
      el.querySelectorAll('[data-tag]').forEach((e, i) => { const q = seg(t, 1.5 + i * 0.25, 0.5); place(e, tags[i][2] - end * 1500, tags[i][3] + Math.sin(t * 2 + i) * 7, q ? spring(q) : 0, 0, q ? 1 : 0); });
    } });
}

// 12–15  Correcting it in words.
{
  const s = newScene(), ph = phone('shots/talk-62.jpg', 'shots/talk-53.jpg'), sh = shadow(4, 6);
  s.add(sh, ph);
  const [x, y] = pick(px(540, 1130), px(560, 560));
  const say = 'שקלתי את הספגטי, 150 גרם';
  scene({ from: 12, to: 15, cut: 'push', bg: flat(C.yolk), gl: s,
    html: words(['לא מדויק?'], { on: 0, off: 1.15 }) + words(['פשוט כותבים.'], { on: 1.25 })
      + `<div class="tag" data-say style="background:${C.cobalt};color:#fff;font-size:${pick(56, 52)}px;border-radius:50px 50px 14px 50px;padding:26px 48px">${say}</div>`
      + `<div class="tag" data-new style="padding:14px 54px 22px;font-size:170px;line-height:1"><b>62</b></div>` + FINE(C.ink),
    update(t, el) {
      const k = spring(seg(t, 0, 0.9));
      ph.position.set(x, y - (1 - k) * 5, 0);
      ph.rotation.set(-0.1, mix(-1.3, pick(-0.3, 0.32), k) + Math.sin(t * 1.1) * 0.06, mix(0.5, pick(0.05, -0.04), k));
      ph.scale.setScalar(pick(1.06, 1.42) * 0.92);
      sh.position.set(x + 0.3, y - 0.5 - (1 - k) * 5, -1.4);
      const send = 1.75;
      ph.show(1, seg(t, send + 0.05, 0.12));
      const b = $(el, '[data-say]'), typed = Math.floor(say.length * seg(t, 0.8, 0.8));
      b.textContent = say.slice(0, typed) || ' ';
      const up = expo(seg(t, 0.7, 0.4)), go = inout(seg(t, send - 0.1, 0.3));
      place(b, pick(540, 560), pick(1290, 760) - go * pick(120, 90), up * mix(1, 0.4, go), -3, up * (1 - go));
      const n = $(el, '[data-new]'), q = seg(t, send + 0.1, 0.5), c = seg(t, send + 0.15, 0.5);
      n.firstChild.textContent = Math.round(mix(62, 53, out(c)));
      place(n, pick(835, 990), pick(800, 330), q ? spring(q) : 0, 6, q ? 1 : 0);
    } });
}

// 15–19  Two phones.
{
  const s = newScene(0.95);
  const kid = phone('shots/child-wait.jpg', 'shots/child-ok.jpg'), par = phone('shots/parent-ask.jpg', 'shots/parent-ok.jpg');
  const dots = Array.from({ length: 3 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.11 - i * 0.022, 24, 16), new THREE.MeshBasicMaterial({ color: [C.yolk, C.mint, C.cobalt][i], toneMapped: false })); s.add(m); return m; });
  s.add(kid, par);
  const [x, y] = pick(px(540, 1130), px(540, 555));
  const gap = pick(1.02, 1.42), size = pick(0.84, 1.18);
  scene({ from: 15, to: 19, cut: 'ring', at: pick([540, 1090], [560, 540]), bg: sky(SKY.night), gl: s,
    html: words(['הילד מצלם.'], { on: 0.1, off: 1.35, color: '#fff', style: pick('', 'font-size:124px') }) + words(['ההורה מאשר.'], { on: 1.5, color: '#fff', style: pick('', 'font-size:124px') }) + FINE('#fff'),
    update(t) {
      const a = spring(seg(t, 0, 0.9)), b = spring(seg(t, 1.3, 0.9)), m = inout(seg(t, 1.3, 0.6));
      kid.position.set(x + gap * m, y - (1 - a) * 6 + 0.1 * Math.sin(t * 1.3), mix(1.4, -0.4, m));
      kid.rotation.set(-0.06, mix(1.4, -0.12, a) - m * 0.3, 0.03 * m);
      kid.scale.setScalar(size * mix(1.12, 1, m));
      par.position.set(x - gap - (1 - b) * 5, y - 0.12 + 0.1 * Math.sin(t * 1.3 + 2), mix(-2, 0.7, b));
      par.rotation.set(-0.06, mix(-1.6, 0.3, b), -0.03);
      par.scale.setScalar(size);
      par.visible = t > 1.3;
      par.show(1, seg(t, 2.5, 0.1));
      kid.show(1, seg(t, 3, 0.12));
      // The approval travels from one phone to the other.
      dots.forEach((d, i) => { const q = seg(t, 2.52 + i * 0.05, 0.45), e = inout(q); d.visible = q > 0 && q < 1; d.position.set(mix(x - gap, x + gap, e), y + 0.3 + Math.sin(e * Math.PI) * 2.1, 2.4); });
      const press = Math.exp(-((t - 2.5) ** 2) / 0.004) * 0.18, got = Math.exp(-((t - 3.05) ** 2) / 0.006) * 0.14;
      par.position.z -= press; kid.scale.multiplyScalar(1 + got * 0.4);
    } });
}

// 19–22  The rule that comes first. The film slows down here.
{
  const s = newScene(0.95), ph = phone('shots/low.jpg');
  s.add(ph);
  const [x, y] = pick(px(540, 1210), px(560, 560));
  scene({ from: 19, to: 22, bg: sky(['#0B1338', '#1C2C86', '#3A2136', '#0E3F5C']), gl: s,
    html: words(['סוכר נמוך?'], { on: 0, off: 1.35, color: '#fff', style: pick('', 'font-size:130px') }) + words(['קודם מטפלים.'], { on: 1.5, color: '#fff', style: pick('', 'font-size:130px') })
      + `<div class="tag" data-a style="background:#fff;color:#C23A17;font-weight:900;font-size:50px;border-radius:44px;align-items:center;gap:26px;padding:28px 46px"><svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 22 20.5H2z"/><path d="M12 10v4.6M12 17.6v.1"/></svg><span>אי אפשר לאשר אינסולין</span></div>` + FINE('#fff'),
    update(t, el) {
      const k = expo(seg(t, 0, 1.2));
      ph.position.set(x, y - (1 - k) * 1.2 + t * 0.03, mix(-3, 0, k) + t * 0.12);
      ph.rotation.set(-0.05, mix(0.5, pick(0.16, 0.24), k) - t * 0.04, 0);
      ph.scale.setScalar(pick(1.12, 1.42));
      const q = seg(t, 1, 0.55);
      place($(el, '[data-a]'), pick(540, 560), pick(1452, 812), q ? mix(0.8, 1, out(q)) : 0, 0, q);
    } });
}

// 22–25  The week, written.
{
  const s = newScene(), ph = phone('shots/diary.jpg'), sh = shadow(4, 6);
  const mats = [C.yolk, C.yolk2].map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 1, emissive: c, emissiveIntensity: 0.14 }));
  const heights = [2.1, 1.4, 2.6, 1.8, 2.3, 1.5, 2];
  const bars = heights.map((h, i) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1, 12, 24), mats[i % 2]); s.add(m); return m; });
  s.add(sh, ph);
  const [x, y] = pick(px(540, 1200), px(560, 560));
  scene({ from: 22, to: 25, cut: 'push', bg: sky(SKY.noon), gl: s,
    html: words(['השבוע שלפני', 'הביקורת'], { on: 0, off: 1.35, style: pick('font-size:150px', 'font-size:120px') }) + words(['כבר כתוב.'], { on: 1.5 }) + FINE('#0E1A3D'),
    update(t) {
      bars.forEach((b, i) => {
        const k = spring(seg(t, 0.15 + (6 - i) * 0.07, 0.8)), h = Math.max(0.01, heights[i] * k * 1.25);
        b.scale.set(1.25, h, 1.25);
        b.position.set(x + (i - 3) * pick(0.62, 0.98), y - pick(1.9, 2.4) + h * 0.7, -1.7);
      });
      const k = spring(seg(t, 0.2, 1));
      ph.position.set(x, y - (1 - k) * 6, 0.4);
      ph.rotation.set(mix(-0.9, -0.08, k), mix(0.8, pick(0.24, 0.3), k) + Math.sin(t) * 0.05 - 0.05, -0.03);
      ph.scale.setScalar(pick(0.9, 1.26));
      sh.position.set(x + 0.2, y - 0.4 - (1 - k) * 6, -0.8);
    } });
}

// 25–30  The ring closes.
{
  const s = newScene(1), R = pick(1.02, 0.92), w = R * 0.447;
  const arcs = [[C.yolk, 0, 0.56], ['#3F62FF', 0.56, 0.26], [C.mint, 0.82, 0.18]].map(([c, f, k]) => arc(c, f, k, R, w, (w + 0.12) / 2 / R));
  const g = new THREE.Group();
  g.add(...arcs);
  s.add(g);
  const bits = Array.from({ length: 26 }, (_, i) => { const m = new THREE.Mesh(i % 2 ? new THREE.TorusGeometry(0.13, 0.045, 12, 32) : new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshPhysicalMaterial({ color: [C.yolk, C.mint, '#3F62FF'][i % 3], roughness: 0.3, clearcoat: 1, emissive: [C.yolk, C.mint, '#3F62FF'][i % 3], emissiveIntensity: 0.2 })); s.add(m); return m; });
  const top = pick(px(540, 500), px(960, 250));
  const L = pick({ name: 920, say: 1130, cta: 1365, dl: 1480 }, { name: 545, say: 680, cta: 830, dl: 925 });
  scene({ from: 25, to: 30, cut: 'ring', at: pick([540, 500], [960, 250]), bg: flat('radial-gradient(90% 60% at 50% 24%, #1D2F7A, #0B1433)'), gl: s,
    html: `<div class="abs" data-name style="color:#fff;font-weight:900;font-size:${pick(190, 168)}px;letter-spacing:-.05em;line-height:1;direction:ltr;white-space:nowrap">CarbSnap</div>
      <div class="abs" data-say style="color:#fff;font-weight:700;font-size:${pick(80, 72)}px;letter-spacing:-.03em;line-height:1.16;text-align:center;white-space:nowrap">פחות חשבון.${pick('<br>', ' ')}יותר בתיאבון.</div>
      <div class="abs" data-cta><div style="background:#C98A00;border-radius:46px;padding-bottom:12px"><div data-key style="background:${C.yolk};color:${C.ink};border-radius:46px;padding:${pick('34px 92px 40px', '26px 84px 32px')};font-weight:900;font-size:${pick(84, 74)}px;line-height:1;letter-spacing:-.03em;white-space:nowrap">הורידו עכשיו</div></div></div>
      <div class="abs" data-dl style="color:#C9D3F2;font-weight:700;font-size:40px;direction:ltr;white-space:nowrap">Download Now</div>
      <div class="fine" style="color:#fff;text-align:center;font-size:23px;${pick('top:auto;bottom:285px', 'bottom:30px')}">אינה מכשיר רפואי. המספר הוא הערכה ואינו תחליף לצוות המטפל.<br><bdi dir="ltr" style="font-size:19px">Photos cropped, CC BY 2.0: old stretch, Jeffrey_Allen, young shanahan, Ralph Daily, Roderick Eime, Rachel Hathaway, thebittenword.com, pastitio, Hajime NAKANO</bdi></div>`,
    update(t, el) {
      arcs.forEach((a, i) => fly(a, spring(seg(t, i * 0.25, 0.8)), 8, 4));
      const whole = seg(t, 0.95, 0.5), bump = Math.exp(-((t - 1) ** 2) / 0.008);
      g.position.set(...top, 0);
      g.scale.setScalar(1 + bump * 0.12);
      g.rotation.set(0.1 * Math.sin(t * 1.2), mix(-0.9, 0, out(seg(t, 0, 1.2))) + Math.sin(t * 1.1) * 0.22 * whole, 0);
      bits.forEach((b, i) => {
        const q = seg(t, 0.98, 1.5), a = i * 2.399, d = (1.6 + (i * 7 % 10) * 0.23) * out(q) * pick(1, 1.5);
        b.visible = q > 0 && q < 1;
        b.position.set(top[0] + Math.cos(a) * d, top[1] + Math.sin(a) * d - q * q * 1.6, 1);
        b.rotation.set(a + t * 4, t * 5, 0);
        b.scale.setScalar(Math.min(1, (1 - q) * 3));
      });
      const X = W / 2;
      const up = (e, y, at) => { const q = expo(seg(t, at, 0.6)); place(e, X, y + (1 - q) * 70, 1, 0, clamp(q * 1.4)); };
      up($(el, '[data-name]'), L.name, 1);
      up($(el, '[data-say]'), L.say, 1.5);
      const q = seg(t, 2, 0.6);
      place($(el, '[data-cta]'), X, L.cta, q ? spring(q) * (1 + 0.025 * Math.max(0, Math.sin((t - 2) * Math.PI * 2))) : 0, 0, q ? 1 : 0);
      const down = Math.exp(-((t - 3.5) ** 2) / 0.006);
      $(el, '[data-key]').style.transform = `translateY(${down * 9}px)`;
      up($(el, '[data-dl]'), L.dl, 2.3);
      $(el, '.fine').style.opacity = 0.75 * seg(t, 1, 0.4);
    } });
}

// ---- the three rings that open a scene
const rings = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
rings.setAttribute('width', W); rings.setAttribute('height', H);
rings.style.cssText = 'position:absolute;top:0;left:0;z-index:50';
rings.innerHTML = [C.yolk, C.cobalt, C.mint].map((c) => `<circle fill="none" stroke="${c}"/>`).join('');
stage.append(rings);
const FAR = Math.hypot(W, H), OPEN = 0.5;

window.frame = (T) => {
  let ring = null;
  scenes.forEach((s, i) => {
    const next = scenes[i + 1];
    const slow = next && next.cut !== 'cut' ? OPEN : 0;
    const on = T >= s.from - 1e-6 && T < s.to + slow - 1e-6;
    s.el.style.display = on ? '' : 'none';
    if (!on) return;
    s.draw(T);
    s.el.style.zIndex = i + 1;
    const k = seg(T, s.from, OPEN);
    s.el.style.clipPath = 'none';
    s.el.style.transform = 'none';
    if (s.cut === 'ring' && k < 1) {
      const r = k ** 2.2 * FAR;
      s.el.style.clipPath = `circle(${r}px at ${s.at[0]}px ${s.at[1]}px)`;
      ring = { r, k, at: s.at };
    }
    if (s.cut === 'push' && k < 1) s.el.style.transform = V ? `translateY(${(1 - expo(k)) * 100}%)` : `translateX(${-(1 - expo(k)) * 100}%)`;
    if (next?.cut === 'push' && T >= s.to) { const e = expo(seg(T, s.to, OPEN)); s.el.style.transform = V ? `translateY(${-e * 40}%)` : `translateX(${e * 40}%)`; }
  });
  rings.style.display = ring ? '' : 'none';
  if (ring) [...rings.children].forEach((c, i) => {
    const w = 46 + ring.k * 210;
    c.setAttribute('cx', ring.at[0]); c.setAttribute('cy', ring.at[1]);
    c.setAttribute('stroke-width', w); c.setAttribute('r', ring.r + w * (i + 0.5));
  });
};
/** A still: the picture at second t, with its own words and the name of the app at the foot. */
window.poster = ({ t, lines, size = 132, dark, photo }) => {
  window.frame(t);
  document.querySelectorAll('.txt, .fine').forEach((e) => { e.style.display = 'none'; });
  document.getElementById('poster')?.remove();
  const el = Object.assign(document.createElement('div'), { id: 'poster', className: 'fill' });
  const color = dark ? '#fff' : '#0E1A3D';
  const LEN = 2 * Math.PI * 38;
  let from = 0;
  const mark = [[C.yolk, 0.56], [dark ? '#4C6BFF' : C.cobalt, 0.26], [C.mint, 0.18]].map(([c, share]) => { const a = from; from += share * LEN; return `<circle cx="50" cy="50" r="38" fill="none" stroke="${c}" stroke-width="17" stroke-linecap="round" stroke-dasharray="${share * LEN - 22} ${LEN}" stroke-dashoffset="${-(a + 11)}" transform="rotate(-90 50 50)"/>`; }).join('');
  el.style.cssText = `z-index:60;color:${color}`;
  el.innerHTML = `<div style="position:absolute;top:150px;left:40px;right:40px;text-align:center;font-weight:900;font-size:${size}px;line-height:1.06;letter-spacing:-.045em">${lines.join('<br>')}</div>
    <div style="position:absolute;bottom:0;left:0;right:0;background:${dark ? C.ink : '#fff'};border-radius:70px 70px 0 0;padding:44px 60px 60px;text-align:center">
      <div dir="ltr" style="display:flex;justify-content:center;align-items:center;gap:24px;font-weight:900;font-size:86px;letter-spacing:-.045em;line-height:1"><svg width="92" height="92" viewBox="0 0 100 100">${mark}</svg>CarbSnap</div>
      <div style="font-weight:700;font-size:46px;margin-top:20px">סופרת את הפחמימות בצלחת, מתוך תמונה.</div>
      <div style="font-weight:500;font-size:27px;margin-top:18px;opacity:.8">הדמיה. המספר הוא הערכה עם טווח. אינה מכשיר רפואי.${photo ? `<br><bdi dir="ltr">Photo cropped: ${photo}, CC BY 2.0</bdi>` : ''}</div>
    </div>`;
  stage.append(el);
};
window.ready = Promise.all([document.fonts.load('900 20px Heebo', 'א'), document.fonts.load('700 20px Heebo', 'א'), document.fonts.load('500 20px Heebo', 'א'), ...loads, ...[...document.images].map((i) => i.decode())]).then(() => true);
