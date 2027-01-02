/*
 * 3D HOLOGRAM mode (WebGL 2, no library). The figure stands for the detected
 * target and moves on one line, toward or away from the phone, by the measured
 * distance. The room is a drawing, not a map: nothing sideways is measured.
 */
(function () {
  'use strict';
  const STOPS = 32;
  // ---- small matrix kit (column major)
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };
  const look = (e, c) => { let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l; let xx = zz, xz = -zx; l = Math.hypot(xx, xz); xx /= l; xz /= l; const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
    return new Float32Array([xx, yx, zx, 0, 0, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]); };

  const H = '#version 300 es\nprecision highp float;\n';
  const SHADERS = {
    floor: [H + `layout(location=0) in vec3 p; uniform mat4 vp; out vec3 w; void main(){ w=p; gl_Position=vp*vec4(p,1.); }`,
      H + `in vec3 w; out vec4 o; uniform float t,on,wave,r,a; uniform vec3 base,tint; uniform float lev[${STOPS}];
      float ln(float x,float wd){ float d=fwidth(x); return 1.-smoothstep(wd*.5,wd*.5+d*1.3,abs(x)); }
      void main(){ float d=length(w.xz); vec2 g=abs(fract(w.xz*2.+.5)-.5)/2.; float grid=max(ln(g.x,.002),ln(g.y,.002))*.13;
        float ring=0.; for(int i=1;i<=5;i++) ring=max(ring,ln(d-float(i),.008)); ring*=.5;
        float fade=smoothstep(5.6,1.5,d)*smoothstep(1.2,-.4,w.z)*smoothstep(3.1,1.6,abs(w.x)); 
        vec3 c=base*(grid+ring)*fade;
        float k=clamp(d/5.,0.,.999)*float(${STOPS}); int i0=int(k); float e=mix(lev[i0],lev[min(i0+1,${STOPS - 1})],fract(k)); c+=base*e*.3*fade*on;
        if(wave>0.) for(int i=0;i<3;i++){ float u=fract(t*.32+float(i)/3.); float q=d-u*5.4; c+=base*exp(-q*q*220.)*(1.-u)*.4*on*fade; }
        float q=d-r; c+=tint*a*(exp(-q*q*900.)*.6+exp(-q*q*40.)*.07)*fade;
        float b=length(w.xz-vec2(0.,-r)); c+=tint*a*(exp(-b*b*7.)*.5+ln(b-.42,.012)*.8+ln(b-.36,.004)*.5);
        o=vec4(c,1.); }`],
    curtain: [H + `layout(location=0) in vec3 p; uniform mat4 vp; uniform vec3 off,scl; out vec2 u; void main(){ u=p.xy; gl_Position=vp*vec4(p*scl+off,1.); }`,
      H + `in vec2 u; out vec4 o; uniform vec3 base; uniform float a; void main(){ float g=max(step(.93,fract(u.x*14.)),step(.93,fract(u.y*14.))); float e=smoothstep(1.,.75,abs(u.x))*smoothstep(1.,.2,u.y); float foot=exp(-u.y*u.y*600.); o=vec4(base*a*(e*(.07+.16*g)+foot*.7*smoothstep(1.,.7,abs(u.x))),1.); }`],
    line: [H + `layout(location=0) in vec3 p; uniform mat4 vp; uniform vec3 off,scl; out vec3 w; void main(){ w=p*scl+off; gl_Position=vp*vec4(w,1.); }`,
      H + `in vec3 w; out vec4 o; uniform vec3 base; uniform float a; void main(){ o=vec4(base*a*smoothstep(8.,1.,length(w)),1.); }`],
    body: [H + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 vp; uniform vec3 eye; uniform float r,grow,br,gl,t; out vec3 N,V; out float y;
      void main(){ vec3 q=p; float chest=exp(-pow((p.y-1.27)/.15,2.))*smoothstep(.26,.12,abs(p.x)); q+=n*(grow+br*chest); q.x+=gl*.05*sin(p.y*70.+t*40.); vec3 w=q+vec3(0.,.0,-r); N=n; V=eye-w; y=p.y; gl_Position=vp*vec4(w,1.); }`,
      H + `in vec3 N,V; in float y; out vec4 o; uniform vec3 tint; uniform float a,t,halo,scan,still; 
      void main(){ vec3 v=normalize(V); float f=abs(dot(normalize(N),v)); 
        if(halo>0.){ o=vec4(tint*a*halo*pow(f,1.6),1.); return; }
        float rim=pow(1.-f,2.4), line=mix(.72+.28*sin(y*260.-t*5.),.86,still); float b=y-scan, band=exp(-b*b*900.)+.22*exp(-abs(b)*9.)*step(b,0.);
        float key=.5+.5*dot(normalize(N),normalize(vec3(.5,.7,.6)));
        vec3 c=tint*(.1+.2*key+1.35*rim)*line+vec3(.75,1.,1.)*(rim*rim*.55+band*.55); o=vec4(c*a,1.); }`],
  };

  class HologramView {
    constructor(el, model) {
      this.el = el; this.m = model; this.vis = new Anim.TargetVisual(); this.canvas = el.querySelector('canvas');
      this.yaw = 0; this.pitch = 0; this.zoom = 1; this.focus = 0; this.camR = 2.2; this.lev = new Float32Array(STOPS); this.scan = 0; this.lastDraw = 0;
      const q = (s) => el.querySelector(s);
      this.ui = { tag: q('.holo-tag'), dist: q('.holo-tag b'), sub: q('.holo-tag small'), title: q('.st-title'), line: q('.st-sub'), hud: q('.hud'), sig: q('[data-k=signal]'), conf: q('[data-k=conf]') };
      this.marks = [1, 2, 3, 4].map((r) => { const s = document.createElement('span'); s.className = 'mark'; s.textContent = r + ' m'; q('.labels').append(s); return s; });
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
      this.canvas.addEventListener('webglcontextrestored', () => { this.init(); Anim.wake(); });
      new ResizeObserver(() => this.resize()).observe(this.canvas);
      this.controls();
    }
    controls() {
      const c = this.canvas, pts = new Map(); let d0 = 0;
      c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); d0 = 0; try { c.setPointerCapture(e.pointerId); } catch (_) {} });
      c.addEventListener('pointermove', (e) => {
        const p = pts.get(e.pointerId); if (!p) return;
        if (pts.size === 1) { this.yaw = Math.max(-1.35, Math.min(1.35, this.yaw - (e.clientX - p[0]) * 0.006)); this.pitch = Math.max(-0.28, Math.min(0.75, this.pitch + (e.clientY - p[1]) * 0.005)); }
        p[0] = e.clientX; p[1] = e.clientY;
        if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) this.zoom = Math.max(0.65, Math.min(1.6, (this.zoom * d0) / d)); d0 = d; }
        Anim.wake();
      });
      for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, (e) => { pts.delete(e.pointerId); d0 = 0; });
      this.el.querySelector('.recenter').onclick = () => { this.yaw = this.pitch = 0; this.zoom = 1; Anim.wake(); };
    }
    enter() { if (!this.gl && !this.failed) this.init(); this.resize(); }
    leave() {}
    init() {
      const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
      if (!gl) return this.fail();
      if (gl.isContextLost()) return;
      this.prog = {}; this.geo = {};
      try {
        for (const k in SHADERS) {
          const p = gl.createProgram();
          SHADERS[k].forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(k + ': ' + gl.getShaderInfoLog(s)); });
          gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(k + ': ' + gl.getProgramInfoLog(p));
          const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
          for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
          this.prog[k] = { p, u };
        }
      } catch (e) { console.error(e); return this.fail(); }
      this.gl = gl;
      const geo = (name, verts, mode, stride, idx) => {
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride * 4, 0);
        if (stride === 6) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); }
        if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
        gl.bindVertexArray(null); this.geo[name] = { vao, mode, n: idx ? idx.length : verts.length / stride, idx: !!idx };
      };
      const F = (a) => new Float32Array(a);
      geo('floor', F([-3.2, 0, 1.2, 3.2, 0, 1.2, -3.2, 0, -5.8, 3.2, 0, -5.8]), gl.TRIANGLE_STRIP, 3);
      geo('curtain', F([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), gl.TRIANGLE_STRIP, 3);
      const L = [], X = 2.6, Y = 2.5, Z = -5.2; // illustrative room edges
      for (const x of [-X, X]) { L.push(x, 0, 0.6, x, 0, Z, x, Y, 0.6, x, Y, Z); for (let z = 0; z >= -5.2; z -= 1.3) L.push(x, 0, z, x, Y, z); }
      L.push(-X, 0, Z, X, 0, Z, -X, Y, Z, X, Y, Z); for (let x = -1.3; x <= 1.3; x += 1.3) L.push(x, 0, Z, x, Y, Z);
      geo('room', F(L), gl.LINES, 3);
      const band = []; for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2; band.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 1, Math.sin(a)); }
      geo('band', F(band), gl.TRIANGLE_STRIP, 3);
      const B = []; const v = (i) => [i & 1 ? 1 : -1, i & 2 ? 1 : 0, i & 4 ? 1 : -1]; for (const [a, b, c, d] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 4, 5], [2, 3, 6, 7], [0, 2, 4, 6], [1, 3, 5, 7]]) B.push(...v(a), ...v(b), ...v(c), ...v(b), ...v(d), ...v(c));
      geo('box', F(B), gl.TRIANGLES, 3);
      this.setMesh = (m) => geo('body', m.verts, gl.TRIANGLES, 6, m.idx);
      if (this.mesh) this.setMesh(this.mesh);
      else if (!this.meshing) {
        this.meshing = true; const got = (m) => { this.mesh = m; if (this.gl) this.setMesh(m); this.el.classList.remove('building'); Anim.wake(); }; this.el.classList.add('building');
        try { const w = new Worker('body.js?v=e3bbbf9'); w.onmessage = (e) => { got(e.data); w.terminate(); }; w.onerror = () => { w.terminate(); got(Body.mesh(0.024)); }; } catch (_) { got(Body.mesh(0.024)); }
      }
    }
    fail() { this.failed = true; this.el.classList.add('failed'); }
    resize() { const c = this.canvas, h = getComputedStyle(this.el).getPropertyValue('--cyan').trim(); if (/^#\w{6}$/.test(h)) this.accent = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); if (!c.clientWidth) return; const r = Anim.dpr; this.w = c.clientWidth; this.h = c.clientHeight; const W = Math.round(this.w * r), Hh = Math.round(this.h * r); if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; } this.inset = this.ui.hud.offsetHeight + 24; Anim.wake(); }

    draw(t, dt) {
      const s = this.m.s, run = s.run === 'live' || s.run === 'demo', on = run && s.signal.ok, v = this.vis.update(s, dt); this.hud(s);
      const gl = this.gl, busy = run || v.alpha > 0.01; if (!gl || gl.isContextLost() || !this.w) return busy;
      const calm = Anim.reduced, damp = Anim.damp;
      // camera: wide over the room while scanning, closer once a target is held
      this.focus = damp(this.focus, s.target ? 1 : v.alpha > 0.3 ? 0.7 : 0, 1.6, dt); if (v.r != null) this.camR = damp(this.camR, v.r, 2.2, dt);
      const f = this.focus, R = this.camR, tz = -(2.1 * (1 - f) + R * f), ty = 0.75 * (1 - f) + 0.95 * f, portrait = Math.min(1, this.w / this.h / 0.75);
      const dist = ((5.6 * (1 - f) + (3.15 + 0.6 * R) * f) * this.zoom) / Math.max(0.62, portrait) ** 0.45, yaw = 0.42 + this.yaw + (calm || !run ? 0 : 0.1 * Math.sin(t * 0.22)), pit = 0.33 * (1 - f) + 0.2 * f + this.pitch;
      const eye = [Math.sin(yaw) * Math.cos(pit) * dist, Math.max(0.12, ty + Math.sin(pit) * dist), tz + Math.cos(yaw) * Math.cos(pit) * dist];
      const P = persp(0.84, this.w / this.h, 0.05, 30); P[9] = -(this.inset / this.h) * 0.7; // leave room for the readout below
      const vp = mul(P, look(eye, [0, ty, tz]));
      const C = this.accent || [0.13, 0.83, 0.93], tint = s.status === 'detecting' ? [1, 0.68, 0.25] : s.target ? C : [1, 0.4, 0.42];
      if (on) { const p = this.m.power, i = s.info; for (let q = 0; q < STOPS; q++) { const a = Math.floor((q / STOPS) * p.length), b = Math.floor(((q + 1) / STOPS) * p.length); let mx = 0; for (let j = a; j < b; j++) if (i.binRange[j] >= i.minRange && p[j] > mx) mx = p[j]; this.lev[q] = damp(this.lev[q], Math.max(0, Math.min(1, (10 * Math.log10(mx / s.motionFloor + 1e-9) - 7) / 22)), 10, dt); } }

      gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0.012, 0.028, 0.062, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
      const use = (k, u) => { const p = this.prog[k]; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.vp, false, vp); for (const n in u) { const l = p.u[n]; if (!l) continue; const x = u[n]; if (typeof x === 'number') gl.uniform1f(l, x); else if (x.length === 3) gl.uniform3fv(l, x); else gl.uniform1fv(l, x); } };
      const put = (g) => { const o = this.geo[g]; gl.bindVertexArray(o.vao); if (o.idx) gl.drawElements(o.mode, o.n, gl.UNSIGNED_SHORT, 0); else gl.drawArrays(o.mode, 0, o.n); };
      const al = v.alpha, r = v.r == null ? 2 : v.r;
      use('floor', { t: t % 1000, on: on ? 1 : 0, wave: on && !calm ? 1 : 0, r, a: al, base: C, tint, lev: this.lev }); put('floor');
      use('line', { base: [0.23, 0.51, 1], a: 0.34, off: [0, 0, 0], scl: [1, 1, 1] }); put('room');
      // empty room: a scanning curtain moves through it
      if (on && f < 0.6) { const u = calm ? 0.5 : (t * 0.22) % 1; use('curtain', { base: C, a: (1 - f / 0.6) * Math.sin(Math.PI * u), off: [0, 0, -u * 5.2], scl: [2.6, 2.5, 1] }); put('curtain'); }
      use('line', { base: on ? C : [0.4, 0.5, 0.6], a: on ? 0.5 : 0.25, off: [0, 0, 0], scl: [0.04, 0.012, 0.08] }); put('box');
      if (on && !calm) for (let i = 0; i < 2; i++) { const u = (t * 0.32 + i / 2) % 1; use('line', { base: C, a: 0.16 * (1 - u), off: [0, 0, 0], scl: [u * 2.4, 0.3 * (1 - u) + 0.02, u * 2.4] }); put('band'); }
      if (al > 0.01 && this.geo.body && !(s.target && s.target.motion === 'machine')) { // a machine-like source gets its ring, not a body
        this.scan = calm ? 0.95 : 0.9 + 0.95 * Math.sin(t * 1.1);
        const br = s.breath && s.target && s.target.state === 'breathing' && !calm ? 0.011 * Math.sin((t * s.breath.rate * 2 * Math.PI) / 60) : 0;
        const U = { eye, r, br, t: t % 1000, tint, scan: this.scan, still: calm ? 1 : 0, gl: s.target || calm ? 0 : 1 - al };
        gl.enable(gl.CULL_FACE);
        for (const [g, h] of [[0.075, 0.07], [0.04, 0.12]]) { use('body', { ...U, a: al, grow: g, halo: h }); put('body'); }
        gl.enable(gl.DEPTH_TEST); gl.colorMask(false, false, false, false); use('body', { ...U, a: 1, grow: 0, halo: 0 }); put('body');
        gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); use('body', { ...U, a: al, grow: 0, halo: 0 }); put('body');
        gl.disable(gl.CULL_FACE);
        const e = calm ? 1 : Anim.easeOut(v.lock); // rings close in on lock, then rise slowly
        for (let i = 0; i < 3; i++) { const u = calm ? i / 3 : (t * 0.16 + i / 3) % 1, rr = 0.44 + 0.5 * (1 - e); use('line', { base: tint, a: 0.75 * al * Math.sin(Math.PI * u), off: [0, u * 1.9, -r], scl: [rr, 0.012, rr] }); put('band'); }
        gl.disable(gl.DEPTH_TEST);
      }
      gl.bindVertexArray(null); this.labels(s, vp, r, al, f);
      return busy || Math.abs(f - (s.target ? 1 : 0)) > 0.01;
    }
    project(vp, x, y, z) { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return w <= 0.1 ? null : [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * 0.5 + 0.5) * this.w, (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * 0.5) * this.h]; }
    labels(s, vp, r, al, f) {
      const bottom = this.h - this.inset + 6;
      this.marks.forEach((el, i) => { const m = i + 1, p = this.project(vp, Math.sin(0.62) * m, 0, -Math.cos(0.62) * m), ok = p && p[0] > 16 && p[0] < this.w - 16 && p[1] < bottom - 12 && p[1] > 60; el.style.opacity = ok ? 0.85 : 0; if (ok) el.style.transform = `translate(-50%,-50%) translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`; });
      const T = this.ui.tag, p = al > 0.02 && this.project(vp, 0, 1.86, -r); T.style.opacity = p ? Math.min(1, al * 1.3) : 0;
      if (p) { const side = p[1] < 74 ? 112 : 0, x = Math.max(74, Math.min(this.w - 74, p[0] - side)), y = Math.max(76, p[1] + side * 0.4); T.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; Fmt.set(this.ui.dist, s.target ? Fmt.dist(s.target) : s.status === 'phone' ? 'Phone is moving' : 'Signal lost'); Fmt.set(this.ui.sub, s.target ? `${Math.round(s.target.conf * 100)}% confidence` : s.last ? 'last seen ' + Fmt.dist(s.last).replace('U', 'u') : ''); }
    }
    hud(s) { const u = this.ui, [a, b, tone] = Fmt.status(s); Fmt.set(u.title, a); Fmt.set(u.line, b); Fmt.tone(u.hud, tone); Fmt.stat(u.sig, Fmt.signal(s)); Fmt.stat(u.conf, Fmt.conf(s)); }
  }
  window.HologramView = HologramView;
})();
