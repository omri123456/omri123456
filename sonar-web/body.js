/*
 * body.js: one human figure for the whole app, defined once as simple solids.
 * RADAR draws its flat silhouette; 3D HOLOGRAM turns the same solids into a mesh.
 * The figure is a symbol for "a person at this distance". Its pose is not measured.
 */
(function (root) {
  'use strict';
  // e: ellipsoid cx cy cz rx ry rz · c: tapered capsule ax ay az bx by bz ra rb (metres, feet at y=0)
  const HALF = [
    ['c', 0.195, 1.375, 0, 0.25, 1.1, -0.01, 0.052, 0.041], ['c', 0.25, 1.1, -0.01, 0.285, 0.86, 0.045, 0.039, 0.028],
    ['e', 0.292, 0.785, 0.06, 0.028, 0.072, 0.042],
    ['c', 0.085, 0.86, 0, 0.105, 0.48, 0.01, 0.084, 0.055], ['c', 0.105, 0.48, 0.01, 0.115, 0.09, -0.015, 0.056, 0.036],
    ['c', 0.115, 0.045, -0.03, 0.128, 0.034, 0.13, 0.038, 0.033],
  ];
  const mirror = (p) => (p[0] === 'e' ? ['e', -p[1], ...p.slice(2)] : ['c', -p[1], p[2], p[3], -p[4], ...p.slice(5)]);
  const PRIMS = [
    ['e', 0, 1.625, 0.01, 0.081, 0.115, 0.1], ['c', 0, 1.43, 0, 0, 1.54, 0, 0.056, 0.05],
    ['e', 0, 1.26, 0, 0.172, 0.2, 0.108], ['e', 0, 1.04, 0, 0.138, 0.2, 0.096], ['e', 0, 0.9, -0.005, 0.158, 0.12, 0.11],
    ['c', -0.145, 1.385, 0, 0.145, 1.385, 0, 0.06, 0.06], ...HALF, ...HALF.map(mirror),
  ];
  const HEIGHT = 1.75;

  // Flat silhouette, feet at (x, y), `h` pixels tall, in one colour.
  function draw2D(g, x, y, h, color) {
    const s = h / HEIGHT;
    g.save(); g.translate(x, y); g.scale(s, -s); g.fillStyle = color;
    for (const p of PRIMS) {
      g.beginPath();
      if (p[0] === 'e') g.ellipse(p[1], p[2], p[4], p[5], 0, 0, Math.PI * 2);
      else {
        const [, ax, ay, , bx, by, , ra, rb] = p, a = Math.atan2(by - ay, bx - ax);
        g.arc(ax, ay, ra, a + Math.PI / 2, a - Math.PI / 2); g.arc(bx, by, rb, a - Math.PI / 2, a + Math.PI / 2);
      }
      g.fill();
    }
    g.restore();
  }

  function sdf(x, y, z) {
    let d = 1;
    for (const p of PRIMS) {
      let v;
      if (p[0] === 'e') {
        const X = x - p[1], Y = y - p[2], Z = z - p[3];
        const k0 = Math.hypot(X / p[4], Y / p[5], Z / p[6]), k1 = Math.hypot(X / (p[4] * p[4]), Y / (p[5] * p[5]), Z / (p[6] * p[6]));
        v = k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(p[4], p[5], p[6]);
      } else {
        const bx = p[4] - p[1], by = p[5] - p[2], bz = p[6] - p[3], X = x - p[1], Y = y - p[2], Z = z - p[3];
        const t = Math.max(0, Math.min(1, (X * bx + Y * by + Z * bz) / (bx * bx + by * by + bz * bz)));
        v = Math.hypot(X - bx * t, Y - by * t, Z - bz * t) - (p[7] + (p[8] - p[7]) * t);
      }
      const k = 0.03, h = Math.max(k - Math.abs(d - v), 0) / k; // smooth union
      d = Math.min(d, v) - h * h * k * 0.25;
    }
    return d;
  }

  // Naive surface nets: a smooth mesh of the solids. Returns interleaved
  // position+normal and triangle indices.
  function mesh(cell) {
    const h = cell || 0.02, x0 = -0.38, y0 = -0.04, z0 = -0.18;
    const nx = Math.ceil(0.76 / h) + 1, ny = Math.ceil(1.84 / h) + 1, nz = Math.ceil(0.42 / h) + 1;
    const V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = sdf(x0 + i * h, y0 + j * h, z0 + k * h);
    const at = new Int32Array(nx * ny * nz).fill(-1), verts = [], idx = [];
    const E = [];
    for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) if (!(c & b)) E.push([c, c | b]);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const v = (c) => V[id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of E) {
        const va = v(a), vb = v(b);
        if (va < 0 === vb < 0) continue;
        const t = va / (va - vb);
        sx += (a & 1) + t * ((b & 1) - (a & 1)); sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); sz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1)); n++;
      }
      if (!n) continue;
      const x = x0 + (i + sx / n) * h, y = y0 + (j + sy / n) * h, z = z0 + (k + sz / n) * h, e = h * 0.5;
      const gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const L = Math.hypot(gx, gy, gz) || 1;
      at[id(i, j, k)] = verts.length / 6;
      verts.push(x, y, z, gx / L, gy / L, gz / L);
    }
    const quad = (a, b, c, d, flip) => { if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = V[id(i, j, k)] < 0;
      if (s !== V[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s);
      if (s !== V[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s);
      if (s !== V[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s);
    }
    return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
  }

  const api = { draw2D, sdf, mesh, HEIGHT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Body = api;
  // Loaded as a Worker, it builds the mesh off the main thread.
  if (typeof importScripts === 'function') { const m = mesh(); postMessage(m, [m.verts.buffer, m.idx.buffer]); }
})(typeof self !== 'undefined' ? self : this);
