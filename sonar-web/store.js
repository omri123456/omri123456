/*
 * store.js: everything saved stays in this browser (IndexedDB). No network code.
 * If the browser refuses storage, it works in memory and says so.
 */
(function (root) {
  'use strict';
  const STORES = ['sessions', 'rooms', 'results', 'kv'];
  class Store {
    constructor() { this.mem = Object.fromEntries(STORES.map((s) => [s, new Map()])); this.db = null; this.persistent = false; }
    async open(name) {
      try {
        this.db = await new Promise((ok, no) => { const r = indexedDB.open(name || 'home-sonar', 1); r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); });
        this.db.onversionchange = () => this.db.close(); this.persistent = true;
        for (const s of STORES) for (const x of await this.tx(s, 'readonly', (o) => o.getAll())) this.mem[s].set(x.id, x);
      } catch (_) { this.db = null; }
      return this;
    }
    tx(s, mode, f) { return new Promise((ok, no) => { const t = this.db.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage failed')); }); }
    // Reads come from memory; writes go to both, so the screens never wait.
    all(s) { return [...this.mem[s].values()]; }
    get(s, id) { return this.mem[s].get(id) || null; }
    async put(s, x) { this.mem[s].set(x.id, x); if (this.db) await this.tx(s, 'readwrite', (o) => o.put(x)); return x; }
    async del(s, id) { this.mem[s].delete(id); if (this.db) await this.tx(s, 'readwrite', (o) => o.delete(id)); }
    async wipe() { for (const s of STORES) { this.mem[s].clear(); if (this.db) await this.tx(s, 'readwrite', (o) => o.clear()); } }
    kv(k) { const x = this.mem.kv.get(k); return x ? x.v : null; }
    setKv(k, v) { return this.put('kv', { id: k, v }); }
    static id() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  }
  root.SonarStore = Store;
})(typeof self !== 'undefined' ? self : this);
