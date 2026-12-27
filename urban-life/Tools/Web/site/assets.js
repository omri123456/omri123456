// Loading and decoding. Everything is fetched as bytes, so progress is real and textures are never tainted.
import * as THREE from './lib/three.module.min.js';

export const progress = { done: 0, total: 1, tell: () => {} };

export async function bytes(url, count = true) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  if (!r.body || !count) { const b = await r.arrayBuffer(); if (count) { progress.done += b.byteLength; progress.tell(); } return b; }
  const reader = r.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; progress.done += value.length; progress.tell();
  }
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out.buffer;
}

/** One file of meshes written by Tools/Web: 16-bit positions and uvs inside each mesh's bounds. */
export async function meshes(url, count) {
  const raw = await bytes(url, count), size = new Int32Array(raw, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), base = 4 + size, out = {};
  const spread = (src, n, lo, s) => { const a = new Float32Array(src.length); for (let i = 0; i < a.length; i++) a[i] = lo[i % n] + src[i] / 65535 * s[i % n]; return a; };
  for (const m of head.meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(spread(new Uint16Array(raw, base + m.p, m.v * 3), 3, m.lo, m.size), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(raw, base + m.n, m.v * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(spread(new Uint16Array(raw, base + m.u, m.v * 2), 2, m.ulo, m.usize), 2));
    g.setIndex(new THREE.BufferAttribute(m.wide ? new Uint32Array(raw, base + m.x, m.i) : new Uint16Array(raw, base + m.x, m.i), 1));
    if (m.joints !== undefined) {
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(raw, base + m.joints, m.v * 4), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(raw, base + m.weights, m.v * 4), 4, true));
    }
    if (m.color !== undefined) {
      g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(raw, base + m.color, m.v * 4), 4, true));
      g.setAttribute('finish', new THREE.BufferAttribute(new Uint8Array(raw, base + m.surface, m.v * 4), 4, true));
    }
    m.groups.forEach((s, i) => g.addGroup(s.start, s.count, i));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(...m.lo), new THREE.Vector3(m.lo[0] + m.size[0], m.lo[1] + m.size[1], m.lo[2] + m.size[2]));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    out[m.name] = { geometry: g, slots: m.groups.map(s => s.mat) };
  }
  return { meshes: out, extra: head.extra };
}

const packs = new Map();
/** Textures travel in packs written by Tools/Web/pack.py: a table of names, then the image files. */
function unpack(name, count) {
  if (!packs.has(name)) packs.set(name, bytes(`data/${name}.pack.bin`, count).then(raw => {
    const size = new Uint32Array(raw, 0, 1)[0], table = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size)));
    return file => { const at = table[file]; if (!at) throw new Error(`${file} is not in ${name}`); return new Uint8Array(raw, 4 + size + at[0], at[1]); };
  }));
  return packs.get(name);
}

export async function texture(pack, file, { colour = true, repeat = 1, anisotropy = 4 } = {}, count) {
  const b = new Blob([(await unpack(pack, count))(file)], { type: file.endsWith('.webp') ? 'image/webp' : 'image/jpeg' });
  const t = new THREE.Texture(await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = anisotropy;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
