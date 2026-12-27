// Urban Life in the browser. The C# game simulation runs as WebAssembly; this file draws what it reports.
import * as THREE from './lib/three.module.min.js';
import { bytes, meshes, progress } from './assets.js';
import { Body, Cars, City, PEOPLE, cityMaterials, person } from './world.js';
import { createInput, SPRINT } from './input.js';

const $ = id => document.getElementById(id);
const HEADER = 32, PER = 4 + 27 * 7, MAX = 40;
const touch = matchMedia('(pointer:coarse)').matches;

// ---- settings ---------------------------------------------------------------------------------------------------
const settings = { sens: 1, alpha: .8, q: 'auto', left: false, invert: false, fps: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem('urban-life') ?? '{}')); } catch { /* defaults */ }
const save = () => { try { localStorage.setItem('urban-life', JSON.stringify(settings)); } catch { /* not kept */ } };

const TIERS = [
  { name: 'נמוכה', ratio: 1, map: 1024, shadow: 24, detail: 14, small: 45, cars: 90, car0: 7, people: 10, person0: 3 },
  { name: 'בינונית', ratio: 1.5, map: 1536, shadow: 36, detail: 45, small: 75, cars: 130, car0: 11, people: 18, person0: 5 },
  { name: 'גבוהה', ratio: 2, map: 2048, shadow: 55, detail: 90, small: 110, cars: 190, car0: 16, people: 32, person0: 8 },
];
let tier = settings.q === 'auto' ? (touch ? ((navigator.hardwareConcurrency ?? 4) >= 6 ? 1 : 0) : 2) : +settings.q, spec = TIERS[tier];

// ---- scene ------------------------------------------------------------------------------------------------------
const canvas = $('view');
let renderer;
function fail(text, e) { if (e) console.error(e); $('status').textContent = text; $('bar').hidden = true; }

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .06, 700);
const sunDir = new THREE.Vector3(-.569, .643, .513).normalize(), horizon = new THREE.Color(.62, .74, .86);
scene.fog = new THREE.Fog(horizon, 70, 520);
const sun = new THREE.DirectionalLight(0xffecd2, 3.4); sun.castShadow = true; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xb9d3f2, 0x9a9080, 1.25));

const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sunDir }, low: { value: horizon } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 sun, low;
    void main(){ vec3 n = normalize(d); float h = max(n.y, 0.);
      vec3 c = mix(low, vec3(.13, .32, .68), 1. - exp(-h * 3.2)); float s = max(dot(n, sun), 0.);
      c += vec3(1., .85, .6) * (pow(s, 900.) * 6. + pow(s, 24.) * .16 + pow(s, 5.) * .07);
      if (n.y < 0.) c = mix(low, vec3(.3, .29, .28), min(1., -n.y * 6.));
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, spec.ratio) * governor.scale);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
function applyTier(t) {
  tier = t; spec = TIERS[t]; governor.scale = 1;
  sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(spec.map, spec.map);
  const c = sun.shadow.camera; c.left = c.bottom = -spec.shadow; c.right = c.top = spec.shadow; c.near = 1; c.far = 260; c.updateProjectionMatrix();
  engine?.SetPedestrians(Math.min(spec.people, ready)); resize();
}
/** Keeps the shadow box on the player, moving in whole texels so edges do not crawl. */
const lx = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, sunDir).normalize(), ly = new THREE.Vector3().crossVectors(sunDir, lx);
function followSun(p) {
  const texel = 2 * spec.shadow / spec.map, a = p.dot(lx), b = p.dot(ly);
  sun.target.position.copy(p).addScaledVector(lx, Math.round(a / texel) * texel - a).addScaledVector(ly, Math.round(b / texel) * texel - b);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 130);
}

// lowers resolution first, then the preset, when frames stay slow
const governor = {
  scale: 1, sum: 0, n: 0, fps: 0, worst: 0, grace: 4, slow: 0,
  tick(dt) {
    this.sum += dt; this.n++; this.worst = Math.max(this.worst, dt);
    if (this.sum < 1) return;
    this.fps = this.n / this.sum;
    if (settings.fps) $('stats').textContent = `${this.fps.toFixed(0)} fps  ${(this.worst * 1000).toFixed(0)} ms  ${(renderer.info.render.triangles / 1000).toFixed(0)}k  ${renderer.info.render.calls} draws`;
    this.sum = this.n = this.worst = 0;
    if (this.grace-- > 0 || settings.q !== 'auto') return;
    this.slow = this.fps < 27 ? this.slow + 1 : 0;
    if (this.slow < 3) return;
    this.slow = 0; this.grace = 3;
    if (this.scale > .7) { this.scale -= .15; resize(); } else if (tier > 0) applyTier(tier - 1);
  },
};

// ---- game -------------------------------------------------------------------------------------------------------
let engine, runtime, pointer, floats, city, cars, looks = [], bodies = [], ready = 0, running = false, last = 0, steps = 0, sounds = [], audio;
const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), feet = new THREE.Vector3();
const input = createInput(canvas, settings);
const memory = () => { const h = runtime.localHeapViewF32(); return floats?.buffer === h.buffer ? floats : (floats = h.subarray(pointer >> 2, (pointer >> 2) + HEADER + (MAX + 1) * PER + city.file.extra.signals.length)); };

function advance(dt) {
  const i = input.read();
  engine.Step(dt, i.x, i.y, i.lookX, i.lookY, i.zoom, i.buttons);
  const f = memory();
  camera.position.set(f[0], f[1], f[2]); camera.quaternion.set(f[3], f[4], f[5], f[6]);
  const wide = innerWidth / innerHeight, fov = wide < 1 ? Math.min(f[7] * 1.18, 85) : f[7];
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  bodies.forEach((b, n) => { if (n <= Math.min(spec.people, ready)) b.pose(f, HEADER + n * PER, camera.position, n ? spec.person0 : 60); else b.root.visible = false; });
  bodies[0].hideHead(f[8] > 0);
  feet.set(f[HEADER], f[HEADER + 1], f[HEADER + 2]);
  sky.position.copy(camera.position); followSun(feet);
  city.update(feet.x, feet.z, spec); cars.update(camera.position, frustum, spec);
  city.signal(f.subarray(HEADER + (MAX + 1) * PER));
  hud(f, i);
  if (f[14] !== steps) { steps = f[14]; footstep(f[15]); }
}

function hud(f, i) {
  const seated = f[10] === 2, set = (id, c, on) => $(id).classList.toggle(c, on);
  if (input.sprint && (f[11] <= 0 || Math.hypot(i.x, i.y) < .3 && f[16] < .4)) input.sprint = false;
  set('sprint', 'on', input.sprint || (i.buttons & SPRINT) > 0); set('crouch', 'on', f[12] > 0);
  for (const id of ['jump', 'sprint', 'crouch']) set(id, 'off', seated);
  set('shoulder', 'off', f[9] > 0); set('use', 'off', f[10] === 0);
  const word = seated ? 'לקום' : 'לשבת', b = $('use').firstElementChild; if (b.textContent !== word) b.textContent = word;
  $('stamina').style.opacity = f[11] > .995 ? 0 : 1; $('stamina').firstElementChild.style.width = `${f[11] * 100}%`;
}

function footstep(speed) {
  if (!audio || !sounds.length) return;
  const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = sounds[Math.random() * sounds.length | 0]; s.playbackRate.value = .93 + Math.random() * .14; g.gain.value = .1 + .4 * Math.min(1, speed / 6);
  s.connect(g).connect(audio.destination); s.start();
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; last = now;
  if (!running || document.hidden || dt <= 0) return;
  try { advance(Math.min(dt, .05)); renderer.render(scene, camera); }
  catch (e) { running = false; $('cover').classList.remove('gone'); fail('המשחק נעצר בגלל תקלה. טען את הדף מחדש.', e); return; }
  governor.tick(dt);
}

// ---- menus ------------------------------------------------------------------------------------------------------
function menus() {
  const icon = { jump: 'Jump', sprint: 'Sprint', crouch: 'Crouch', use: 'Interact', view1: 'Perspective', shoulder: 'Shoulder', open: 'Settings' };
  for (const [id, n] of Object.entries(icon)) $(id).style.backgroundImage = `url(img/${n}.png)`;
  const show = () => { document.body.classList.toggle('left', settings.left); $('hud').style.setProperty('--a', settings.alpha); if (!settings.fps) $('stats').textContent = ''; };
  const sheet = on => { $('sheet').hidden = !on; input.enabled = !on; running = !on; if (on) $('close').focus(); else save(); };
  $('open').onclick = () => sheet(true); $('close').onclick = () => sheet(false);
  addEventListener('keydown', e => { if (e.code === 'Escape' && !$('sheet').hidden) sheet(false); });
  for (const k of ['sens', 'alpha']) { $(k).value = settings[k]; $(k).oninput = e => { settings[k] = +e.target.value; show(); }; }
  for (const k of ['left', 'invert', 'fps']) { $(k).checked = settings[k]; $(k).onchange = e => { settings[k] = e.target.checked; show(); }; }
  for (const r of document.querySelectorAll('[name=q]')) { r.checked = r.value === settings.q; r.onchange = () => { settings.q = r.value; if (r.value !== 'auto') applyTier(+r.value); }; }
  show();
}

// ---- start ------------------------------------------------------------------------------------------------------
async function start() {
  $('help').textContent = touch ? 'הצד השמאלי מזיז את הדמות, גרירה בצד ימין מסובבת את המבט.' : 'WASD לתנועה, עכבר למבט, Shift לריצה, רווח לקפיצה, C לכריעה, V להחלפת מצלמה, E לשבת.';
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return fail('הדפדפן הזה לא תומך בגרפיקה תלת־ממדית (WebGL 2). נסה דפדפן אחר.', e); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = true;
  const aniso = Math.min(tier ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
  progress.total = 16.4e6; progress.tell = () => { $('bar').firstElementChild.style.width = `${Math.min(100, progress.done / progress.total * 100)}%`; };
  menus();

  const wasm = import('./engine/dotnet.js').then(({ dotnet }) => dotnet.create());
  const file = await meshes('data/city.bin');
  const names = [...new Set(Object.entries(file.meshes).filter(([n]) => !n.startsWith('lens_')).flatMap(([, m]) => m.slots).concat(['Brick', 'Window', 'WindowLit', 'CurtainGlass', 'Storefront']))];
  const [materials, models, player] = await Promise.all([cityMaterials(names, aniso), Promise.all(['Sedan', 'Suv', 'Pickup'].map(n => meshes(`data/${n}.bin`))), person('Player', true, aniso)]);
  city = new City(scene, file, materials); cars = new Cars(scene, models, file.extra.cars);

  const pm = new THREE.PMREMGenerator(renderer), box = new THREE.Scene(); box.add(sky.clone()); scene.environment = pm.fromScene(box, .02, .1, 700).texture; scene.environmentIntensity = .7; pm.dispose();

  $('status').textContent = 'מפעיל את המשחק…';
  runtime = await wasm;
  engine = (await runtime.getAssemblyExports('WebGame')).UrbanLife.Web.Program;
  const rigs = JSON.parse(new TextDecoder().decode(await bytes('data/rigs.json')));
  pointer = engine.Start(PEOPLE.flatMap(n => rigs[n]));
  looks[0] = player; bodies[0] = new Body(scene, player);
  applyTier(tier); addEventListener('resize', resize);
  advance(1 / 60); renderer.compile(scene, camera); renderer.render(scene, camera);
  window.urbanLife = { engine, bodies, progress, governor, input, renderer, scene, camera, state: () => Array.from(memory().subarray(0, HEADER + 4)), step: advance, get people() { return ready; } };

  $('status').textContent = 'גרסת דפדפן ראשונה: רובע אחד, ברגל.'; $('bar').hidden = true; $('play').hidden = false; $('play').focus();
  $('play').onclick = () => {
    $('cover').classList.add('gone'); $('hud').hidden = false; input.enabled = running = true; last = performance.now();
    $('keys').textContent = touch ? '' : 'לחיצה על המסך לוכדת את העכבר, Esc משחרר'; setTimeout(() => { $('keys').style.opacity = 0; }, 7000);
    try { audio = new (window.AudioContext ?? window.webkitAudioContext)(); audio.resume(); Promise.all([1, 2, 3, 4, 5, 6].map(async i => audio.decodeAudioData(await bytes(`audio/Footstep_${i}.wav`, false)))).then(s => { sounds = s; }).catch(() => {}); } catch { /* silent */ }
  };
  requestAnimationFrame(loop);
  people(aniso);
}

/** Pedestrian models arrive while the player already walks. */
async function people(aniso) {
  try {
    for (const n of PEOPLE.slice(1)) looks.push(await person(n, false, aniso));
    for (let i = 0; i < MAX; i++) bodies.push(new Body(scene, looks[engine.Look(i) + 1]));
    ready = MAX; engine.SetPedestrians(spec.people);
  } catch (e) { console.warn(e); }
}

start().catch(e => fail('הטעינה נכשלה. בדוק את החיבור וטען את הדף מחדש.', e));
