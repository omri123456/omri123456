// Turns the exported city, cars and people into three.js objects.
import * as THREE from './lib/three.module.min.js';
import { meshes, texture } from './assets.js';

// metres per texture repeat: mirrors MaterialFactory.cs
const TILE = { Asphalt: 5, Sidewalk: 3, Concrete: 4, Curb: 2, Grass: 4, Stucco: 4, StuccoWarm: 4, Brick: 2.08, FacadeConcrete: 5, Trim: 2, RoofGravel: 3, Tactile: .6, Bark: .8, PalmTrunk: 1.2, Awning: 1.6, RoadPaint: 2.5, RoadPaintYellow: 2.5, CurtainGlass: 8, PanelDark: 2, PlasticRed: 2, Leaves: .5 };
const CUT = ['Leaves', 'PalmLeaf'], PAINT = ['RoadPaint', 'RoadPaintYellow'], PLAIN = ['Signs', 'Leaves', 'PalmLeaf'], FLAT = ['Window', 'WindowLit', 'Storefront', ...PLAIN, ...PAINT];
const LENS = { SignalRed: [1, .06, .03], SignalAmber: [1, .5, .04], SignalGreen: [.1, 1, .5], SignalWalk: [1, 1, 1], SignalStop: [1, .28, .05] };
const CAR_PAINTS = [[.72, .73, .74], [.03, .032, .036], [.36, .37, .39], [.55, .56, .57], [.045, .1, .24], [.36, .025, .025], [.8, .79, .75], [.09, .14, .11]];
export const PEOPLE = ['Player', 'Ped_A', 'Ped_B', 'Ped_C', 'Ped_D', 'Ped_E', 'Ped_F', 'Ped_G'];
const BONES = 27, HEAD = 4;

export async function cityMaterials(names, anisotropy) {
  const all = {};
  await Promise.all(names.map(async n => {
    if (n === 'LampGlass') { all[n] = new THREE.MeshStandardMaterial({ color: 0xfff4dd, roughness: .4, emissive: 0xffd9a0, emissiveIntensity: .4 }); return; }
    const o = { repeat: 1 / (TILE[n] ?? 1), anisotropy }, alpha = CUT.includes(n) || PAINT.includes(n);
    const data = { ...o, colour: false };
    const [map, normal, mask, glow] = await Promise.all([
      texture('city', `${n}_Albedo.${alpha ? 'webp' : 'jpg'}`, o), FLAT.includes(n) ? null : texture('city', `${n}_Normal.jpg`, data), PLAIN.includes(n) ? null : texture('city', `${n}_Mask.jpg`, data),
      n === 'WindowLit' || n === 'Storefront' ? texture('city', `${n}_Emission.jpg`, o) : null]);
    const m = all[n] = new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: mask ? 1 : .8, metalness: mask ? 1 : 0, roughnessMap: mask, metalnessMap: mask, name: n });
    if (n === 'Asphalt') m.color.setScalar(1.7); // reads as sunlit road without the ambient bounce of a full renderer
    if (glow) { m.emissive.set(0xffffff); m.emissiveMap = glow; m.emissiveIntensity = n === 'Storefront' ? .45 : .3; }
    if (CUT.includes(n)) {
      m.alphaTest = .4; m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide;
      // leaf cards share the normals of their tree: do not flip them on the back
      m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')); };
    }
    if (PAINT.includes(n)) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1; }
  }));
  return all;
}

export class City {
  constructor(scene, file, materials) {
    this.scene = scene; this.file = file; this.materials = materials; this.blocks = [];
    const take = (name, cast) => {
      const m = file.meshes[name]; if (!m) return null;
      const o = new THREE.Mesh(m.geometry, m.slots.map(s => materials[s])); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; scene.add(o); return o;
    };
    for (const b of file.extra.blocks) this.blocks.push({ ...b, street: take(`street_${b.id}`, false), far: take(`far_${b.id}`, true), tall: take(`tall_${b.id}`, true), small: take(`small_${b.id}`, true), detail: null, loading: false });
    this.lamps = this.buildLamps(file.extra.signals);
  }

  buildLamps(signals) {
    const list = [], spot = new THREE.Object3D();
    Object.entries(LENS).forEach(([name, c], k) => {
      const mine = signals.map((s, i) => [s, i]).filter(([s]) => (s[4] === 0) === (k < 3)), g = this.file.meshes[`lens_${name}`].geometry;
      const make = colour => { const m = new THREE.InstancedMesh(g, colour, mine.length); m.frustumCulled = false; this.scene.add(m); return m; };
      const off = make(new THREE.MeshStandardMaterial({ color: new THREE.Color(...c).multiplyScalar(.09), roughness: .4 }));
      const lit = make(new THREE.MeshBasicMaterial({ color: new THREE.Color(...c).multiplyScalar(1.6), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }));
      const places = mine.map(([s], i) => { spot.position.set(s[0], s[1], s[2]); spot.rotation.y = s[3]; spot.updateMatrix(); off.setMatrixAt(i, spot.matrix); return spot.matrix.clone(); });
      list.push({ k, lit, places, index: mine.map(([, i]) => i), last: [] });
    });
    return list;
  }

  /** @param state one number per signal: 0 red, 1 amber, 2 green, 3 walk, 4 stop */
  signal(state) {
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const l of this.lamps) {
      let changed = false;
      l.index.forEach((s, i) => { const on = state[s] === l.k; if (on !== l.last[i]) { l.last[i] = on; l.lit.setMatrixAt(i, on ? l.places[i] : none); changed = true; } });
      if (changed) l.lit.instanceMatrix.needsUpdate = true;
    }
  }

  update(x, z, spec) {
    let next = null;
    for (const b of this.blocks) {
      const [x0, z0, x1, z1] = b.cell, d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); b.distance = d;
      if (b.small) b.small.visible = d < spec.small;
      const near = b.near && d < spec.detail;
      if (near && !b.detail && !b.loading && (!next || d < next.distance)) next = b;
      if (b.detail) { b.detail.visible = near; b.far.visible = !near; }
      if (b.tall) b.tall.castShadow = d < spec.shadow; if (b.small) b.small.castShadow = d < spec.shadow;
    }
    if (next && !this.busy) this.load(next);
  }

  async load(b) {
    b.loading = this.busy = true;
    try {
      const m = (await meshes(`data/near_${b.id}.bin`, false)).meshes.near;
      const o = b.detail = new THREE.Mesh(m.geometry, m.slots.map(s => this.materials[s])); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.visible = false; this.scene.add(o);
    } catch (e) { console.warn(e); b.near = false; } // the simpler buildings stay
    this.busy = false;
  }
}

export class Cars {
  constructor(scene, files, places) {
    const mat = new THREE.MeshStandardMaterial({ envMapIntensity: 1.3 });
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; attribute vec4 finish; varying vec3 vTint; varying vec3 vFinish;')
        .replace('#include <color_vertex>', '#include <color_vertex>\nvFinish = finish.xyz; vTint = pow(tint.rgb, vec3(2.2));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying vec3 vFinish;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vTint, vColor.rgb, step(.5, vFinish.z));')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;');
    };
    this.cars = places.map(p => { const o = new THREE.Object3D(); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3]; o.updateMatrix(); return { m: o.matrix, model: p[4], paint: new THREE.Color(...CAR_PAINTS[p[5]]), at: new THREE.Sphere(new THREE.Vector3(p[0], .8, p[2]), 7) }; });
    this.sets = files.map(f => [0, 1, 2].map(l => {
      const o = new THREE.InstancedMesh(f.meshes[`lod${l}`].geometry, mat, places.length); o.setColorAt(0, new THREE.Color()); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; scene.add(o); return o;
    }));
  }

  update(eye, frustum, spec) {
    for (const s of this.sets) for (const o of s) o.count = 0;
    for (const c of this.cars) {
      const d = c.at.center.distanceTo(eye);
      if (d > spec.cars || !frustum.intersectsSphere(c.at)) continue;
      const o = this.sets[c.model][d < spec.car0 ? 0 : d < spec.car0 * 2.6 ? 1 : 2];
      o.setMatrixAt(o.count, c.m); o.setColorAt(o.count++, c.paint);
    }
    for (const s of this.sets) for (const o of s) { o.visible = o.count > 0; if (o.visible) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; } }
  }
}

/** Geometry and materials of one person, shared by everyone who looks like them. */
export async function person(name, count, anisotropy) {
  const f = await meshes(`data/${name}.bin`, count), mats = {}, normals = { Outfit: name !== 'Ped_C', Shoes: name === 'Ped_B' || name === 'Ped_C' };
  await Promise.all([...new Set(Object.values(f.meshes).flatMap(m => m.slots))].map(async s => {
    const alpha = ['Hair', 'Brows', 'Lashes', 'Eyes'].includes(s);
    const map = await texture(name, `${name}_${s}_Albedo.${alpha ? 'webp' : 'jpg'}`, { anisotropy }, count);
    const m = mats[s] = new THREE.MeshStandardMaterial({ map, roughness: { Eyes: .15, Skin: .62, Shoes: .65, Hair: .7 }[s] ?? .88 });
    if (normals[s]) m.normalMap = await texture(name, `${name}_${s}_Normal.jpg`, { colour: false }, count);
    if (alpha) { m.alphaTest = s === 'Hair' ? .4 : s === 'Eyes' ? .1 : .25; m.side = THREE.DoubleSide; }
  }));
  return { lods: [0, 1, 2].map(l => { const m = f.meshes[`lod${l}`]; return { geometry: m.geometry, materials: m.slots.map(s => mats[s]) }; }), rig: f.extra.rig };
}

export class Body {
  constructor(scene, look) {
    this.root = new THREE.Group(); this.bones = [];
    const inverse = [];
    for (let i = 0; i < BONES; i++) {
      const b = new THREE.Bone(); this.root.add(b); this.bones.push(b);
      inverse.push(new THREE.Matrix4().makeTranslation(-look.rig[i * 6], -look.rig[i * 6 + 1], look.rig[i * 6 + 2]));
    }
    const skeleton = new THREE.Skeleton(this.bones, inverse);
    this.lods = look.lods.map(l => {
      const m = new THREE.SkinnedMesh(l.geometry, l.materials); this.root.add(m); m.bind(skeleton, new THREE.Matrix4());
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6); m.castShadow = m.receiveShadow = true; m.visible = false; return m;
    });
    scene.add(this.root);
  }

  /** Copies one character out of the engine's buffer. */
  pose(f, at, eye, detail) {
    const r = this.root; r.position.set(f[at], f[at + 1], f[at + 2]); r.rotation.y = f[at + 3];
    for (let i = 0, n = at + 4; i < BONES; i++, n += 7) { const b = this.bones[i]; b.position.set(f[n], f[n + 1], f[n + 2]); b.quaternion.set(f[n + 3], f[n + 4], f[n + 5], f[n + 6]); }
    const d = r.position.distanceTo(eye), lod = d < detail ? 0 : d < detail * 3.5 ? 1 : 2;
    this.lods.forEach((m, i) => { m.visible = i === lod; });
    r.visible = d < 150;
  }

  hideHead(on) { this.bones[HEAD].scale.setScalar(on ? .0001 : 1); }
}
