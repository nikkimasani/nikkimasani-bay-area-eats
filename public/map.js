// Bay Area Eats — an isometric diorama of Bay Area Houston with Sims-style locals.
// Zoomed out you see the whole bay with one badge per town. Zoom into a town and it fills in with
// streets, houses, trees and the card restaurants as little storefronts. Locals (with green plumbobs)
// stroll between the spots, cars run the highways and boats drift around the bay.
import { GEO } from './geo.js';
import { meta, rng, hash } from './meta.js';

const [LAT0, LNG0] = GEO.origin;
const M_LAT = 110850, M_LNG = 96890, HK = 0.82, R2 = Math.SQRT1_2;
const en = (lat, lng) => [(lng - LNG0) * M_LNG, (lat - LAT0) * M_LAT];
const iso = (e, n) => [(e + n) * R2, (e - n) * R2 * 0.5];
const isoLL = ([lat, lng]) => iso(...en(lat, lng));
const enPoly = (pts) => pts.map(([a, b]) => en(a, b));
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const r = Math.min(255, ((n >> 16) & 255) * f) | 0, g = Math.min(255, ((n >> 8) & 255) * f) | 0, b = Math.min(255, (n & 255) * f) | 0; return `rgb(${r},${g},${b})`; };
const dec = (z) => { const out = []; let a = 0, b = 0; for (let i = 0; i < z.length; i += 2) { a = i ? a + z[i] : z[i]; b = i ? b + z[i + 1] : z[i + 1]; out.push([a / 1e5, b / 1e5]); } return out; };
const decEN = (z) => dec(z).map(([a, b]) => en(a, b));
const toLL = (e, n) => [n / M_LAT + LAT0, e / M_LNG + LNG0];
const RW = { m: [30, 3.2], t: [24, 2.6], p: [17, 2], s: [13, 1.6], r: [10, 1.1], l: [8, 1], e: [7, 0.7], v: [4, 0.5], w: [3, 0.4] };
const BCOL = { h: '#ece3d3', c: '#e3ddd2', a: '#ddd2c2', i: '#cfd3d6', g: '#d8d2c6', p: '#e2d6c2', o: '#e1dbd0' };
const BROOF = { c: '#d9dcde', a: '#8f8780', i: '#c3c8cc', g: '#9c958c', p: '#9b6a5c', o: '#c9cbcc' };
const HROOF = ['#6f6a66', '#5c5854', '#7a6a5a', '#8b857f', '#4f5459', '#94785e', '#6b5547', '#7f8488'];
const HWALL = ['#efe7da', '#e6d9c3', '#dfe3e2', '#eadbcf', '#e3e5d8', '#f3eee4', '#d9cbb5'];
const NAMES = ['Darnell', 'Rosa', 'Kim', 'Tran', 'Bubba', 'Lupe', 'Jasmine', 'Hank', 'Priya', 'Marcus', 'Becca', 'Luis', 'Nia', 'Cody', 'Mei', 'Tasha', 'Earl', 'Sofia', 'Andre', 'Kayla', 'Omar', 'June', 'Rey', 'Dot'];
const SKIN = ['#f1c7a4', '#d9a27a', '#b07a52', '#8a5636', '#5e3a24', '#f5d6bc'];
const SHIRT = ['#e85d3f', '#3f8fe8', '#f2c14e', '#57b26a', '#a560d8', '#f07fb0', '#3cc1c1', '#ffffff', '#33415c'];
const CAR = ['#e74c3c', '#ecf0f1', '#2c3e50', '#3498db', '#f1c40f', '#95a5a6', '#16a085', '#7f1d1d'];

export class BayMap {
  constructor(canvas, opts = {}) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.static = document.createElement('canvas'); this.sctx = this.static.getContext('2d');
    this.opts = opts; this.places = []; this.shown = new Set(); this.sel = null; this.night = 'auto';
    this.water = { bay: enPoly(GEO.bay), gulf: enPoly(GEO.gulf), lake: enPoly(GEO.clearLake) };
    this.isWater = (e, n) => { if (this.mask) { const [X, Y] = this.maskXY(e, n); if (X < 0 || Y < 0 || X >= this.mask.w || Y >= this.mask.h) return true; return this.mask.d[(Y * this.mask.w + X) * 4 + 3] < 128; }
      return inPoly(e, n, this.water.bay) || inPoly(e, n, this.water.gulf) || inPoly(e, n, this.water.lake); };
    this.towns = GEO.towns.map((t) => ({ ...t, en: en(...t.c), xy: isoLL(t.c) }));
    this.roads = GEO.roads.map((r) => ({ ...r, en: enPoly(r.pts), xy: r.pts.map(isoLL) }));
    this.marks = GEO.landmarks.map((m) => ({ ...m, en: en(...m.c), xy: isoLL(m.c) }));
    this.osm = { chunks: new Map(), loading: new Set() };
    this.buildScenery();
    this.spawnTraffic();
    this.loadOsm();
    this.cx = 0; this.cy = 0; this.s = 0.01; this.dirty = true; this.hits = []; this.t = 0;
    this.bindInput();
    this.resize();
    new ResizeObserver(() => { this.resize(); }).observe(canvas);
  }

  // ---------- data ----------
  setPlaces(all, shownIds) {
    const byTown = {};
    this.places = all.filter((p) => p.kind === 'restaurant' || p.lat != null).map((p) => {
      let e, n, approx = false;
      if (p.lat != null) [e, n] = en(p.lat, p.lng);
      else {
        const t = this.townFor(p.city); if (!t) return null;
        const k = (byTown[t.n] = (byTown[t.n] || 0) + 1);
        const a = k * 2.399 + (hash(t.n) % 7), d = 160 * Math.sqrt(k);
        e = t.en[0] + Math.cos(a) * d; n = t.en[1] + Math.sin(a) * d; approx = true;
      }
      return { p, e, n, approx, m: meta(p), town: this.nearestTown(e, n) };
    }).filter(Boolean);
    // only spots at the very same coordinates get pulled a few metres apart, so both pins can be tapped
    for (let i = 0; i < this.places.length; i++) { let k = 0; for (let j = 0; j < i; j++) { const a = this.places[i], b = this.places[j]; if ((a.e - b.e) ** 2 + (a.n - b.n) ** 2 < 9) { k++; a.e += Math.cos(k * 2.4) * 9; a.n += Math.sin(k * 2.4) * 9; } } }
    this.setShown(shownIds);
    this.spawnLocals();
  }
  setShown(ids) { this.shown = new Set(ids || this.places.map((x) => x.p.id)); this.dirty = true; }
  townFor(city) { const c = String(city || '').toLowerCase(); return this.towns.find((t) => t.n.toLowerCase() === c) || this.towns.find((t) => c.includes(t.n.toLowerCase())) || (c === 'houston' ? this.towns.find((t) => t.n === 'Clear Lake') : null); }
  nearestTown(e, n) { let best = null, bd = 1e18; for (const t of this.towns) { const d = (t.en[0] - e) ** 2 + (t.en[1] - n) ** 2; if (d < bd) { bd = d; best = t; } } return best; }

  // ---------- real map data (OpenStreetMap, built by scripts/osm.mjs) ----------
  async loadOsm() {
    try { const r = await fetch('osm/roads.json'); if (r.ok) { const j = await r.json();
      this.realRoads = j.roads.map(([c, n, z, br]) => ({ c, n, en: decEN(z), br })).sort((a, b) => RW[a.c][0] - RW[b.c][0]);
      if (j.land?.length) { this.land = j.land.map(decEN); this.buildMask(); }
      this.cars.forEach((c) => { const big = this.realRoads.filter((r) => 'mtp'.includes(r.c) && r.en.length > 4); if (big.length) c.r = big[(Math.random() * big.length) | 0]; });
      this.attrib = j.attribution; } } catch {}
    try { const r = await fetch('osm/index.json'); if (r.ok) { this.osmIndex = await r.json(); this.bTiles = new Set(this.osmIndex.buildingTiles || []); } } catch {}
    this.buildScenery(); this.spawnLocals?.(); this.dirty = true;
  }
  buildMask() {   // land raster, 1 px = 120 m, for fast "is this water?" checks
    const b = GEO.bounds, [e0, n0] = en(b.s, b.w), [e1, n1] = en(b.n, b.e), px = 120, w = Math.ceil((e1 - e0) / px), h = Math.ceil((n1 - n0) / px);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
    g.fillStyle = '#000'; for (const ring of this.land) { g.beginPath(); ring.forEach(([e, n], i) => { const x = (e - e0) / px, y = (n1 - n) / px; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); }
    this.mask = { w, h, d: g.getImageData(0, 0, w, h).data }; this.maskXY = (e, n) => [((e - e0) / px) | 0, ((n1 - n) / px) | 0];
  }
  tileKey(e, n) { const [la, ln] = toLL(e, n), T = this.osmIndex?.tile || 0.005; return Math.floor(la / T) + ',' + Math.floor(ln / T); }
  chunksInView() {
    if (!this.osmIndex) return []; const C = this.osmIndex.chunk, pts = [[0, 0], [this.W, 0], [0, this.H], [this.W, this.H]].map(([x, y]) => toLL(...this.unscr(x, y)));
    const la0 = Math.min(...pts.map((p) => p[0])), la1 = Math.max(...pts.map((p) => p[0])), ln0 = Math.min(...pts.map((p) => p[1])), ln1 = Math.max(...pts.map((p) => p[1])), out = [];
    for (let y = Math.floor(la0 / C); y <= Math.floor(la1 / C); y++) for (let x = Math.floor(ln0 / C); x <= Math.floor(ln1 / C); x++) { const k = y + '_' + x; if (k in this.osmIndex.chunks) out.push(k); }
    return out.length > 60 ? [] : out;
  }
  async loadChunk(k) {
    this.osm.loading.add(k);
    try { const o = await (await fetch(`osm/c/${k}.json`)).json();
      const ring = (z) => { const p = decEN(z); if (p.length > 2 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop(); return p; };
      const ch = { s: o.s.map(([c, n, z]) => ({ c, n, en: decEN(z) })), w: o.w.map((x) => (x[0] === 'line' ? { line: true, pts: decEN(x[1]) } : { pts: ring(x) })), g: o.g.map(ring), l: o.l.map(ring), k: o.k.map(ring), b: [], h: [] };
      for (const [z, h, kd, name] of o.b) { const pts = ring(z); if (pts.length < 3) continue; let A = 0, ce = 0, cn = 0; for (let i = 0; i < pts.length; i++) { const [a, b] = pts[i], [c, d] = pts[(i + 1) % pts.length], f = a * d - c * b; A += f; ce += (a + c) * f; cn += (b + d) * f; }
        A /= 2; if (!A) continue; ch.b.push({ pts, h, k: kd, name, e: ce / (6 * A), n: cn / (6 * A), ccw: A > 0, area: Math.abs(A), hs: hash(ce + ',' + cn) }); }
      this.streetHouses(ch);
      this.osm.chunks.set(k, ch); this.snapPlaces(ch); this.dirty = true;
    } catch {} finally { this.osm.loading.delete(k); }
  }
  // little suburban houses along real residential streets (where we don't have real footprints)
  streetHouses(ch) {
    const R = rng(ch.s.length * 7919 + 13), grid = new Set(), cell = (e, n) => ((e / 26) | 0) + ':' + ((n / 26) | 0);
    for (const b of ch.b) { const r = Math.min(4, Math.ceil(Math.sqrt(b.area) / 26)); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) grid.add(cell(b.e + i * 26, b.n + j * 26)); }
    for (const st of ch.s) { if (st.c !== 'e') continue;
      for (let i = 0; i < st.en.length - 1; i++) { const [a, b] = st.en[i], [c, d] = st.en[i + 1], L = Math.hypot(c - a, d - b); if (L < 20) continue; const ux = (c - a) / L, uy = (d - b) / L;
        for (let t = 14; t < L - 10; t += 30 + R() * 8) for (const side of [-1, 1]) {
          const off = 21 + R() * 4, cx = a + ux * t - uy * off * side, cy = b + uy * t + ux * off * side;
          if (this.isWater(cx, cy) || grid.has(cell(cx, cy)) || R() < 0.12) continue; grid.add(cell(cx, cy));
          const w = 7 + R() * 3, dd = 6 + R() * 2.5, pts = [[-w, -dd], [w, -dd], [w, dd], [-w, dd]].map(([p, q]) => [cx + p * ux - q * -uy * side * 0 - q * uy, cy + p * uy + q * ux]);
          ch.h.push({ pts, h: 4.5 + R() * 2, k: 'h', e: cx, n: cy, ccw: true, hs: (R() * 1e9) | 0, small: true });
          if (R() < 0.45) this.trees.push({ e: cx + ux * 14, n: cy + uy * 14, r: 6 + R() * 5, k: R(), osm: true }); } } }
  }
  snapPlaces(ch) {
    for (const x of this.places) { if (x.bld || x.inBig) continue;
      for (const b of ch.b) { if (b.k === 'g' || Math.abs(b.e - x.e) > 400 || Math.abs(b.n - x.n) > 400 || !inPoly(x.e, x.n, b.pts)) continue;
        if (b.area < 2500 && !b.place) { x.bld = b; b.place = x; } else x.inBig = b;   // its own building lights up; in a mall or strip center only the pin shows
        break; } }
  }

  // ---------- scenery (generated once, deterministic) ----------
  buildScenery() {
    this.houses = []; this.trees = (this.trees || []).filter((t) => t.osm); this.blocks = [];
    for (const t of this.towns) {
      const R = rng(hash(t.n)), step = 150, [ce, cn] = t.en, N = Math.ceil(t.r / step);
      for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
        const e = ce + i * step + 75 + (R() - 0.5) * 24, n = cn + j * step + 75 + (R() - 0.5) * 24, d = Math.hypot(e - ce, n - cn) / t.r;
        if (d > 1 || this.isWater(e, n)) continue;
        if (this.osmIndex) { if (R() < 0.3) this.trees.push({ e, n, r: 10 + R() * 9, k: R() }); continue; }
        const core = d < 0.25;
        if (R() > t.d * (core ? 0.75 : 0.45) * (1 - d * 0.5)) { if (R() < 0.35) this.trees.push({ e, n, r: 10 + R() * 9, k: R() }); continue; }
        const big = core && R() < 0.3, tall = t.n === 'Galveston' && core && R() < 0.2;
        const pal = big ? ['#d7d0c4', '#c9c2b6', '#e2dccf', '#b8c4cc'] : ['#f2e6d0', '#e9d5b5', '#d7e3e8', '#f0d9d2', '#dfe8d0', '#e8e1f0', '#fff4dc'];
        this.houses.push({ e, n, a: big ? 38 + R() * 18 : 18 + R() * 7, b: big ? 30 + R() * 12 : 14 + R() * 5, h: tall ? 30 + R() * 30 : big ? 10 + R() * 7 : 7 + R() * 3, c: pal[(R() * pal.length) | 0], roof: big ? '#9aa1a8' : ['#b5523b', '#7d5a44', '#5d6d7e', '#8c6b4f', '#a24c3a'][(R() * 5) | 0], pitched: !big && !tall });
        if (R() < 0.5) this.trees.push({ e: e + (R() - 0.5) * 80, n: n + (R() - 0.5) * 80, r: 9 + R() * 8, k: R() });
      }
    }
    // countryside trees between towns
    const R = rng(7);
    for (let k = 0; k < 900; k++) {
      const lat = GEO.bounds.s + R() * (GEO.bounds.n - GEO.bounds.s), lng = GEO.bounds.w + R() * (GEO.bounds.e - GEO.bounds.w), [e, n] = en(lat, lng);
      if (!this.isWater(e, n)) this.trees.push({ e, n, r: 12 + R() * 14, k: R() });
    }
    const depth = (o) => o.e - o.n;
    this.houses.sort((a, b) => depth(a) - depth(b)); this.trees.sort((a, b) => depth(a) - depth(b));
  }

  spawnTraffic() {
    const R = rng(42);
    this.cars = []; for (let k = 0; k < 46; k++) { const r = this.roads[(R() * 8) | 0]; this.cars.push({ r, t: R(), v: (0.004 + R() * 0.004) * (R() < 0.5 ? 1 : -1), c: CAR[(R() * CAR.length) | 0] }); }
    const ports = [[29.55, -95.0], [29.5, -94.9], [29.42, -94.85], [29.6, -94.95], [29.35, -94.85], [29.2, -95.0], [29.65, -94.9], [29.56, -95.05]];
    this.boats = ports.map((p, i) => { const [e, n] = en(...p); return { e, n, h: R() * 6.28, home: [e, n], c: i % 3 ? '#ffffff' : '#f6c453', sail: i % 2 === 0 }; });
  }

  spawnLocals() {
    const R = rng(99); this.locals = [];
    const byTown = new Map(); for (const x of this.places) { if (!byTown.has(x.town)) byTown.set(x.town, []); byTown.get(x.town).push(x); }
    this.byTown = byTown;
    for (const [town, spots] of byTown) {
      const count = Math.min(10, 3 + spots.length * 2);
      for (let k = 0; k < count; k++) {
        const s0 = spots[(R() * spots.length) | 0];
        const L = { town, e: s0.e + (R() - 0.5) * 200, n: s0.n + (R() - 0.5) * 200, name: NAMES[(R() * NAMES.length) | 0], skin: SKIN[(R() * SKIN.length) | 0], shirt: SHIRT[(R() * SHIRT.length) | 0], ph: R() * 6.28, wait: R() * 3 };
        this.pickGoal(L, R); this.locals.push(L);
      }
    }
  }
  pickGoal(L, R = Math.random) {
    const spots = this.byTown.get(L.town) || [];
    if (spots.length && R() < 0.7) { const g = spots[(R() * spots.length) | 0]; L.goal = g; L.path = [[g.e + 30, L.n], [g.e + 30, g.n - 30]]; }
    else { const [ce, cn] = L.town.en, a = R() * 6.28, d = R() * L.town.r * 0.7; L.goal = null; const ge = ce + Math.cos(a) * d, gn = cn + Math.sin(a) * d; L.path = [[ge, L.n], [ge, gn]]; }
  }

  // ---------- camera ----------
  resize() {
    const r = this.c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = r.width; this.H = r.height; this.dpr = dpr;
    for (const cv of [this.c, this.static]) { cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr); }
    this.dirty = true;
    if (!this.fitted && this.W > 0) { this.fitted = true; this.fit(); }
  }
  fit() {
    const pts = [[29.76, -95.22], [29.29, -94.76], [29.42, -95.27], [29.75, -94.96], [29.57, -95.40], [29.33, -95.03]].map(isoLL);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    this.cx = (Math.max(...xs) + Math.min(...xs)) / 2; this.cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    this.s = Math.min(this.W / w, this.H / h) * 0.95 || 0.01; this.minS = this.s * 0.7; this.maxS = 3; this.dirty = true;
  }
  home() { const keep = [this.cx, this.cy, this.s]; this.fit(); const to = [this.cx, this.cy, this.s]; [this.cx, this.cy, this.s] = keep; this.flyXY(...to); }
  flyTo(e, n, s, ms) { const [X, Y] = iso(e, n); this.flyXY(X, Y, s, ms); }
  flyXY(X, Y, s, ms = 800) {
    const from = { x: this.cx, y: this.cy, s: this.s }, t0 = performance.now();
    this.fly = (now) => { const k = Math.min(1, (now - t0) / ms), q = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      this.cx = from.x + (X - from.x) * q; this.cy = from.y + (Y - from.y) * q; this.s = Math.exp(Math.log(from.s) + (Math.log(s) - Math.log(from.s)) * q); this.dirty = true; if (k >= 1) this.fly = null; };
  }
  focus(id) { const x = this.places.find((q) => q.p.id === id); if (!x) return; this.sel = x; this.flyTo(x.e, x.n, Math.max(this.s, 0.9)); this.opts.onSelect?.(x.p); }
  focusTown(name) { const t = this.towns.find((q) => q.n === name); if (t) this.flyTo(t.en[0], t.en[1], Math.max(0.18, Math.min(0.45, 900 / t.r * 0.25))); }
  inView(pad = 0) { return this.places.filter((x) => this.shown.has(x.p.id)).filter((x) => { const [sx, sy] = this.scr(x.e, x.n); return sx > -pad && sy > -pad && sx < this.W + pad && sy < this.H + pad; }).map((x) => x.p); }
  centerLL() { const [e, n] = this.unscr(this.W / 2, this.H / 2); return toLL(e, n); }
  focusLatLng(lat, lng) { const [e, n] = en(lat, lng); this.me = { e, n }; this.flyTo(e, n, 0.35); }
  scr(e, n, h = 0) { const [X, Y] = iso(e, n); return [(X - this.cx) * this.s + this.W / 2, (Y - this.cy) * this.s + this.H / 2 - h * this.s * HK]; }
  unscr(sx, sy) { const X = (sx - this.W / 2) / this.s + this.cx, Y = (sy - this.H / 2) / this.s + this.cy; const a = X / R2, b = Y / (R2 * 0.5); return [(a + b) / 2, (a - b) / 2]; }
  zoomAt(f, sx, sy) {
    const ns = Math.max(this.minS, Math.min(this.maxS, this.s * f)); const [X, Y] = [(sx - this.W / 2) / this.s + this.cx, (sy - this.H / 2) / this.s + this.cy];
    this.s = ns; this.cx = X - (sx - this.W / 2) / ns; this.cy = Y - (sy - this.H / 2) / ns; this.dirty = true;
  }
  isNight() { if (this.night !== 'auto') return this.night === 'night'; const h = new Date().getHours() + new Date().getMinutes() / 60; return h >= 18.6 || h < 6.6; }

  // ---------- input ----------
  bindInput() {
    const c = this.c, pts = new Map(); let last = null, moved = 0, pinch = null, lastTap = 0;
    c.addEventListener('pointerdown', (ev) => { c.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, [ev.offsetX, ev.offsetY]); moved = 0; last = [ev.offsetX, ev.offsetY]; this.fly = null;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.s }; } });
    c.addEventListener('pointermove', (ev) => { if (!pts.has(ev.pointerId)) return; pts.set(ev.pointerId, [ev.offsetX, ev.offsetY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.zoomAt((pinch.s * d / pinch.d) / this.s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); moved = 99; return; }
      const dx = ev.offsetX - last[0], dy = ev.offsetY - last[1]; moved += Math.abs(dx) + Math.abs(dy); last = [ev.offsetX, ev.offsetY];
      if (moved > 5) { this.cx -= dx / this.s; this.cy -= dy / this.s; this.dirty = true; } });
    const up = (ev) => { const was = pts.size; pts.delete(ev.pointerId); if (pts.size < 2) pinch = null;
      if (was === 1 && moved <= 6) { const now = performance.now(); if (now - lastTap < 300) { this.zoomAt(2, ev.offsetX, ev.offsetY); lastTap = 0; } else { lastTap = now; this.tap(ev.offsetX, ev.offsetY); } }
      if (pts.size === 1) last = [...pts.values()][0]; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (ev) => { ev.preventDefault(); this.zoomAt(Math.exp(-ev.deltaY * 0.0015), ev.offsetX, ev.offsetY); }, { passive: false });
  }
  tap(x, y) {
    let best = null, bd = 30 * 30;
    for (const h of this.hits) { const d = (h.x - x) ** 2 + (h.y - y) ** 2; if (d < (h.r || 30) ** 2 && d < bd) { bd = d; best = h; } }
    if (!best) { this.bubble = null; return; }
    if (best.type === 'place') { this.sel = best.pl; this.bubble = null; this.opts.onSelect?.(best.pl.p); this.dirty = true; }
    else if (best.type === 'town') { if (best.t) this.focusTown(best.t.n); else { const ts = best.grp.towns, e = ts.reduce((a, t) => a + t.en[0], 0) / ts.length, n = ts.reduce((a, t) => a + t.en[1], 0) / ts.length; this.flyTo(e, n, this.s * 3.2); } }
    else if (best.type === 'local') { const L = best.L; this.bubble = { L, until: performance.now() + 4500 }; }
    else if (best.type === 'kiosk') this.opts.onKiosk?.();
    else if (best.type === 'mark' && best.m.kind === 'kiosk') this.opts.onKiosk?.();
    else if (best.type === 'mark') this.bubble = { mark: best.m, until: performance.now() + 3000 };
  }

  // ---------- loop ----------
  start() { if (this.raf) return; let prev = performance.now(); const loop = (now) => { const dt = Math.min(0.1, (now - prev) / 1000); prev = now; this.step(dt, now); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.raf = null; }

  step(dt, now) {
    this.t += dt; if (this.fly) this.fly(now);
    for (const car of this.cars) car.t = (car.t + car.v * dt + 1) % 1;
    for (const b of this.boats) { b.h += (Math.sin(this.t * 0.3 + b.home[0]) * 0.4) * dt; const ne = b.e + Math.cos(b.h) * 60 * dt, nn = b.n + Math.sin(b.h) * 60 * dt;
      if (this.isWater(ne, nn) && Math.hypot(ne - b.home[0], nn - b.home[1]) < 6000) { b.e = ne; b.n = nn; } else b.h += 2.2; }
    for (const L of this.locals || []) {
      if (L.wait > 0) { L.wait -= dt; continue; }
      const tgt = L.path[0]; if (!tgt) { L.wait = 1.5 + Math.random() * 4; this.pickGoal(L); continue; }
      const de = tgt[0] - L.e, dn = tgt[1] - L.n, d = Math.hypot(de, dn), v = 38 * dt;
      if (d < v) { L.e = tgt[0]; L.n = tgt[1]; L.path.shift(); } else { L.e += (de / d) * v; L.n += (dn / d) * v; L.ph += dt * 9; }
    }
    if (this.dirty) { this.drawStatic(); this.dirty = false; }
    this.drawDynamic(now);
  }

  // ---------- drawing helpers ----------
  poly(g, pts) { g.beginPath(); pts.forEach(([e, n], i) => { const [x, y] = this.scr(e, n); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); }
  line(g, pts) { g.beginPath(); pts.forEach(([e, n], i) => { const [x, y] = this.scr(e, n); i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
  box(g, e, n, a, b, h, col, roof) {
    const p = (de, dn, z) => this.scr(e + de, n + dn, z);
    const s1 = p(-a, -b, 0), s2 = p(a, -b, 0), s3 = p(a, b, 0), t0 = p(-a, b, h), t1 = p(-a, -b, h), t2 = p(a, -b, h), t3 = p(a, b, h);
    g.fillStyle = shade(col, 0.86); g.beginPath(); g.moveTo(...s1); g.lineTo(...s2); g.lineTo(...t2); g.lineTo(...t1); g.fill();
    g.fillStyle = shade(col, 0.7); g.beginPath(); g.moveTo(...s2); g.lineTo(...s3); g.lineTo(...t3); g.lineTo(...t2); g.fill();
    g.fillStyle = roof || col; g.beginPath(); g.moveTo(...t0); g.lineTo(...t1); g.lineTo(...t2); g.lineTo(...t3); g.fill();
    return { t1, t2, t3, s1, s2, s3 };
  }
  visible(e, n, pad = 80) { const [x, y] = this.scr(e, n); return x > -pad && y > -pad && x < this.W + pad && y < this.H + pad; }

  drawStatic() {
    const g = this.sctx, s = this.s, night = this.isNight();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = night ? '#4e6b45' : '#9cc982'; g.fillRect(0, 0, this.W, this.H);
    // farmland patches for texture when zoomed out
    if (s < 0.08) { const R = rng(3); g.globalAlpha = 0.18; for (let k = 0; k < 160; k++) { const lat = 29.1 + R() * 0.7, lng = -95.45 + R() * 0.9, [e, n] = en(lat, lng), w = 700 + R() * 1400; g.fillStyle = R() < 0.5 ? '#c7d98f' : '#7fb06b'; this.poly(g, [[e, n], [e + w, n], [e + w, n + w * 0.7], [e, n + w * 0.7]]); g.fill(); } g.globalAlpha = 1; }
    // town ground + local streets (procedural, until real data is in)
    if (!this.land) for (const t of this.towns) {
      if (!this.visible(t.en[0], t.en[1], t.r * s * 1.2 + 50)) continue;
      const ring = []; for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.283; ring.push([t.en[0] + Math.cos(a) * t.r, t.en[1] + Math.sin(a) * t.r]); }
      g.fillStyle = night ? '#5d7458' : '#c3d7ad'; this.poly(g, ring); g.fill();
      if (s > 0.06 && !this.osmIndex) { g.strokeStyle = night ? '#6f7d75' : '#e9e4d6'; g.lineWidth = Math.max(1, 12 * s); g.beginPath();
        for (let k = -t.r; k <= t.r; k += 300) { const w = Math.sqrt(Math.max(0, t.r * t.r - k * k));
          let [x, y] = this.scr(t.en[0] - w, t.en[1] + k); g.moveTo(x, y); [x, y] = this.scr(t.en[0] + w, t.en[1] + k); g.lineTo(x, y);
          [x, y] = this.scr(t.en[0] + k, t.en[1] - w); g.moveTo(x, y); [x, y] = this.scr(t.en[0] + k, t.en[1] + w); g.lineTo(x, y); }
        g.stroke(); }
    }
    // water — real shoreline when the OpenStreetMap land shapes are loaded, hand-drawn otherwise
    const sand = night ? '#9c9478' : '#e4d6ab', water = night ? '#1f4262' : '#5a9fc4', deep = night ? '#183654' : '#4a8db5', grass = night ? '#46613f' : '#a7c08a';
    if (this.land) {
      // outside the data box it's land to the north and west; inside it, water until the land shapes cover it
      g.fillStyle = grass; g.fillRect(0, 0, this.W, this.H);
      const bb = GEO.bounds; g.fillStyle = water; this.poly(g, [en(bb.s, bb.w), en(bb.s, bb.e), en(bb.n, bb.e), en(bb.n, bb.w)]); g.fill();
      g.fillStyle = deep; this.poly(g, [en(28.3, -96.5), en(28.3, -93.5), en(29.55, -93.5), en(29.55, bb.e), en(bb.s, bb.e), en(bb.s, -96.5)]); g.fill();
      g.lineJoin = 'round'; g.strokeStyle = sand; g.lineWidth = Math.max(2.5, 40 * s); for (const r of this.land) { this.poly(g, r); g.stroke(); }
      g.fillStyle = grass; for (const r of this.land) { this.poly(g, r); g.fill(); }
      // town ground on top of the land
      for (const t of this.towns) { if (!this.visible(t.en[0], t.en[1], t.r * s * 1.2 + 50)) continue; const ring = []; for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.283; ring.push([t.en[0] + Math.cos(a) * t.r, t.en[1] + Math.sin(a) * t.r]); }
        g.save(); g.beginPath(); for (const r of this.land) { r.forEach(([e, n], i) => { const [x, y] = this.scr(e, n); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); } g.clip(); g.fillStyle = night ? '#56664f' : '#c4ccb2'; this.poly(g, ring); g.fill(); g.restore(); }
    } else {
      for (const [k, col] of [['gulf', deep], ['bay', water], ['lake', water]]) { this.poly(g, this.water[k]); g.strokeStyle = sand; g.lineJoin = 'round'; g.lineWidth = Math.max(3, 90 * s); g.stroke(); }
      for (const [k, col] of [['gulf', deep], ['bay', water], ['lake', water]]) { this.poly(g, this.water[k]); g.fillStyle = col; g.fill(); }
    }
    g.strokeStyle = water; g.lineCap = 'round';
    if (!this.land) { g.lineWidth = Math.max(2, 220 * s); this.line(g, enPoly(GEO.channel)); g.stroke(); }
    g.lineWidth = Math.max(1.2, 60 * s); if (!this.land) for (const cr of GEO.creeks) { this.line(g, enPoly(cr)); g.stroke(); }
    // detail chunks: parks, ponds, parking, beaches, local streets
    const vis = s > 0.045 ? this.chunksInView() : [];
    for (const k of vis) if (!this.osm.chunks.has(k) && !this.osm.loading.has(k)) this.loadChunk(k);
    const chs = vis.map((k) => this.osm.chunks.get(k)).filter(Boolean);
    for (const ch of chs) {
      g.fillStyle = night ? '#3c5f3b' : '#93b877'; for (const r of ch.g) { this.poly(g, r); g.fill(); }
      g.fillStyle = sand; for (const r of ch.k) { this.poly(g, r); g.fill(); }
      for (const w of ch.w) { if (w.line) { g.strokeStyle = water; g.lineWidth = Math.max(1, 14 * s); this.line(g, w.pts); g.stroke(); } else { g.fillStyle = water; this.poly(g, w.pts); g.fill(); } }
      g.fillStyle = night ? '#43474a' : '#b9b8b3'; if (s > 0.08) for (const r of ch.l) { this.poly(g, r); g.fill(); }
    }
    if (s > 0.2) { g.strokeStyle = night ? '#5b5f5c' : '#e3ded2'; for (const ch of chs) for (const st of ch.s) { if (st.c === 'w' || st.c === 'v') continue; const [w] = RW[st.c] || RW.e; g.lineWidth = (w + 7) * s; this.line(g, st.en); g.stroke(); } }
    if (s > 0.045) for (const ch of chs) for (const st of ch.s) { const [w, m] = RW[st.c] || RW.e; g.strokeStyle = night ? '#34383b' : st.c === 'w' ? '#e3dccb' : st.c === 'v' ? '#9a9c9c' : '#6f7376'; g.lineWidth = Math.max(m, w * s); this.line(g, st.en); g.stroke(); }
    // roads
    const RD = this.realRoads || this.roads.map((r) => ({ ...r, c: r.w >= 3 ? 'm' : r.w >= 2 ? 't' : r.w >= 1.4 ? 'p' : 's' }));
    for (const r of RD) { if (r.c === 'r' && s < 0.012 || r.c === 'l' && s < 0.03) continue; const [w, m] = RW[r.c]; if (s > 0.15) { g.strokeStyle = night ? '#585c5a' : '#d9d4c8'; g.lineWidth = (w + 8) * s; this.line(g, r.en); g.stroke(); } g.strokeStyle = night ? '#2c3033' : 'mt'.includes(r.c) ? '#4d5154' : '#5d6164'; g.lineWidth = Math.max(m, w * s); this.line(g, r.en); g.stroke(); }
    if (s > 0.3) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = Math.max(0.8, 0.6 * s); for (const r of RD) { if (!'mtps'.includes(r.c)) continue; const half = RW[r.c][0] / 2 - 1.2; for (const side of [-1, 1]) { const off = r.en.map(([e, n], i, A) => { const [a, b] = A[Math.max(0, i - 1)], [c, d] = A[Math.min(A.length - 1, i + 1)], L = Math.hypot(c - a, d - b) || 1; return [e - ((d - b) / L) * half * side, n + ((c - a) / L) * half * side]; }); this.line(g, off); g.stroke(); } } }
    if (s > 0.12) { g.setLineDash([10 * s * 4, 10 * s * 5]); g.strokeStyle = '#f2d25c'; g.lineWidth = Math.max(1, 2.2 * s); for (const r of RD) { if (!'mtps'.includes(r.c)) continue; this.line(g, r.en); g.stroke(); } g.setLineDash([]); }
    // trees + houses + places + landmarks, depth sorted as one list
    const items = [];
    if (s > 0.035) { for (const tr of this.trees) if (this.visible(tr.e, tr.n)) items.push(['tree', tr]); }
    if (s > 0.055) { for (const h of this.houses) if (this.visible(h.e, h.n)) items.push(['house', h]); }
    if (s > 0.07) for (const ch of chs) { for (const b of ch.b) if (this.visible(b.e, b.n)) items.push(['bld', b]); if (s > 0.08) for (const b of ch.h) if (this.visible(b.e, b.n)) items.push(['bld', b]); }
    const bigView = s > 0.07;
    if (bigView) for (const x of this.places) if (!x.bld && !x.inBig && this.visible(x.e, x.n)) items.push(['place', x]);
    for (const m of this.marks) if (this.visible(m.en[0], m.en[1], 200)) items.push(['mark', m]);
    // soft shadows from each building's real height (sun from the south-east, shadows fall north-west)
    if (s > 0.1) { g.fillStyle = night ? 'rgba(0,0,0,.10)' : 'rgba(40,50,60,.20)';
      for (const [k, o] of items) { if (k !== 'bld' && k !== 'house') continue; const h = o.h, de = -h * 0.75, dn = h * 0.55;
        const P = o.pts || [[o.e - o.a, o.n - o.b], [o.e + o.a, o.n - o.b], [o.e + o.a, o.n + o.b], [o.e - o.a, o.n + o.b]];
        g.beginPath(); P.forEach(([e, n], i) => { const [x, y] = this.scr(e + de, n + dn); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill();
        for (let i = 0; i < P.length; i++) { const [a, b] = P[i], [c, d] = P[(i + 1) % P.length]; const p1 = this.scr(a, b), p2 = this.scr(c, d), p3 = this.scr(c + de, d + dn), p4 = this.scr(a + de, b + dn); g.beginPath(); g.moveTo(...p1); g.lineTo(...p2); g.lineTo(...p3); g.lineTo(...p4); g.closePath(); g.fill(); } } }
    items.sort((a, b) => (a[1].e ?? a[1].en[0]) - (a[1].n ?? a[1].en[1]) - ((b[1].e ?? b[1].en[0]) - (b[1].n ?? b[1].en[1])));
    for (const [k, o] of items) {
      if (k === 'tree') { const [x, y] = this.scr(o.e, o.n), r = Math.max(1.5, o.r * s); g.fillStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.ellipse(x + r * 0.3, y, r, r * 0.5, 0, 0, 6.29); g.fill();
        g.fillStyle = night ? '#2b4f30' : o.k < 0.3 ? '#4d7f3c' : o.k < 0.7 ? '#5b8f45' : '#3f6f36'; g.beginPath(); g.arc(x, y - r * 1.1, r, 0, 6.29); g.fill(); if (r > 3) { g.fillStyle = night ? 'rgba(255,255,255,.05)' : 'rgba(255,255,230,.18)'; g.beginPath(); g.arc(x + r * 0.3, y - r * 1.4, r * 0.5, 0, 6.29); g.fill(); } }
      else if (k === 'house') {
        if (o.pitched && s > 0.2) { this.box(g, o.e, o.n, o.a, o.b, o.h, o.c, o.c); const rh = o.b * 0.8, P = (de, dn, z) => this.scr(o.e + de, o.n + dn, z);
          const n1 = P(-o.a, o.b, o.h), n2 = P(o.a, o.b, o.h), s1 = P(-o.a, -o.b, o.h), s2 = P(o.a, -o.b, o.h), r1 = P(-o.a, 0, o.h + rh), r2 = P(o.a, 0, o.h + rh);
          g.fillStyle = shade(o.roof, 1.12); g.beginPath(); g.moveTo(...n1); g.lineTo(...n2); g.lineTo(...r2); g.lineTo(...r1); g.fill();
          g.fillStyle = o.roof; g.beginPath(); g.moveTo(...s1); g.lineTo(...s2); g.lineTo(...r2); g.lineTo(...r1); g.fill();
          g.fillStyle = shade(o.c, 0.72); g.beginPath(); g.moveTo(...s2); g.lineTo(...n2); g.lineTo(...r2); g.fill();
          if (s > 0.6) { g.fillStyle = 'rgba(70,110,140,.55)'; const w1 = P(-o.a * 0.5, -o.b, o.h * 0.35), w2 = P(-o.a * 0.15, -o.b, o.h * 0.75); g.fillRect(w1[0], w2[1], w2[0] - w1[0], w1[1] - w2[1]); } }
        else this.box(g, o.e, o.n, o.a, o.b, o.h, o.c, o.roof);
        if (night && s > 0.15) { g.fillStyle = 'rgba(255,214,120,.85)'; const [wx, wy] = this.scr(o.e, o.n - o.b, o.h * 0.5); g.fillRect(wx - 2, wy - 2, 4, 3); } }
      else if (k === 'place') this.drawPlace(g, o, night);
      else if (k === 'bld') this.drawBld(g, o, night);
      else if (k === 'mark') this.drawMark(g, o, night);
    }
    // street names along the roads (like a real map): main roads from a little way out, every street once you're close
    this.drawStreetNames(g, chs, RD, night);
    // labels
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const placed = [];
    if (s < 0.5) for (const t of this.towns) { if (!this.visible(t.en[0], t.en[1], 100)) continue; const busy = s <= 0.07 && this.byTown?.get(t)?.some((x) => this.shown.has(x.p.id)); if (s < 0.03 && !busy && t.r < 2500) continue; const [x, y0] = this.scr(t.en[0], t.en[1]), y = s <= 0.07 ? y0 + (busy ? 12 : 0) : this.scr(t.en[0], t.en[1] + t.r * 0.95)[1]; const fs = s < 0.03 ? 10 : 12;
      g.font = `700 ${fs}px Inter,system-ui,sans-serif`; const w = g.measureText(t.n).width + 12; if (placed.some((r) => Math.abs(r[0] - x) < (r[2] + w) / 2 && Math.abs(r[1] - y) < 18)) continue; placed.push([x, y, w]); g.fillStyle = night ? 'rgba(20,24,30,.75)' : 'rgba(255,255,255,.85)'; this.round(g, x - w / 2, y - 9, w, 18, 9); g.fill(); g.fillStyle = night ? '#e8e4da' : '#3a3128'; g.fillText(t.n, x, y + 0.5); }
    if (s < 0.05) { g.font = 'italic 600 13px Fraunces,Georgia,serif'; g.fillStyle = night ? '#9cc3e6' : '#2f6f97';
      for (const [txt, ll] of [['Galveston Bay', [29.5, -94.84]], ['Gulf of Mexico', [29.12, -94.8]], ['West Bay', [29.22, -95.03]], ['Trinity Bay', [29.7, -94.75]], ['Clear Lake', [29.565, -95.06]]]) { if (txt === 'Clear Lake' && s < 0.03) continue; const [x, y] = this.scr(...en(...ll)); g.fillText(txt, x, y); } }
    if (!this.realRoads && s >= 0.03 && s < 0.16) { g.font = '700 9px Inter,system-ui,sans-serif'; for (const r of this.roads) { if (r.w < 1.4) continue; const mid = r.en[(r.en.length / 2) | 0]; if (!this.visible(mid[0], mid[1])) continue; const [x, y] = this.scr(...mid); const w = g.measureText(r.n).width + 8; g.fillStyle = r.n.startsWith('I-') ? '#2a5bb8' : '#f4f1e8'; this.round(g, x - w / 2, y - 7, w, 14, 3); g.fill(); g.fillStyle = r.n.startsWith('I-') ? '#fff' : '#333'; g.fillText(r.n, x, y + 0.5); } }
  }
  drawStreetNames(g, chs, RD, night) {
    const s = this.s; if (s < 0.06) return;
    const boxes = [], seen = new Map(), fmt = (n) => n.replace(/^I (\d+)/, 'I-$1').replace(/^TX (\d+)/, 'SH $1').replace(/^FM (\d+)/, 'FM $1').replace(/;.*/, '');
    const list = [];
    for (const r of RD) if (r.n && (s > 0.09 || 'mt'.includes(r.c))) list.push({ n: fmt(r.n), en: r.en, big: true, c: r.c });
    if (s > 0.16) for (const ch of chs) for (const st of ch.s) if (st.n && st.c !== 'v' && st.c !== 'w') list.push({ n: st.n, en: st.en, big: false, c: st.c });
    const font = (big) => `${big ? 700 : 600} ${big ? 11.5 : 10.5}px Inter,system-ui,sans-serif`;
    for (const it of list) {
      // the longest on-screen stretch of this road
      let best = null;
      for (let i = 0; i < it.en.length - 1; i++) { const [x1, y1] = this.scr(...it.en[i]), [x2, y2] = this.scr(...it.en[i + 1]); const L = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        if (mx < 20 || my < 60 || mx > this.W - 20 || my > this.H - 40) continue; if (!best || L > best.L) best = { L, x1, y1, x2, y2, mx, my }; }
      if (!best) continue;
      g.font = font(it.big); const tw = g.measureText(it.n).width; if (best.L < tw + 16) continue;
      // one label per street name per ~280 px
      const prev = seen.get(it.n); if (prev && prev.some(([px, py]) => Math.hypot(px - best.mx, py - best.my) < 280)) continue;
      let ang = Math.atan2(best.y2 - best.y1, best.x2 - best.x1); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;   // never upside-down
      const hw = Math.abs(Math.cos(ang)) * tw / 2 + 8, hh = Math.abs(Math.sin(ang)) * tw / 2 + 8;
      if (boxes.some((b) => Math.abs(b[0] - best.mx) < b[2] + hw && Math.abs(b[1] - best.my) < b[3] + hh)) continue;
      boxes.push([best.mx, best.my, hw, hh]); if (!seen.has(it.n)) seen.set(it.n, []); seen.get(it.n).push([best.mx, best.my]);
      g.save(); g.translate(best.mx, best.my); g.rotate(ang); g.textAlign = 'center'; g.textBaseline = 'middle';
      if (it.big && /^(I-|SH |FM |US |Beltway|BW)/.test(it.n)) { const w = tw + 10; g.fillStyle = it.n.startsWith('I-') ? '#2a5bb8' : '#f4f1e8'; this.round(g, -w / 2, -8, w, 16, 4); g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke(); g.fillStyle = it.n.startsWith('I-') ? '#fff' : '#2a2a2a'; g.fillText(it.n, 0, 0.5); }
      else { g.lineJoin = 'round'; g.strokeStyle = night ? 'rgba(20,24,28,.85)' : 'rgba(255,255,255,.92)'; g.lineWidth = 3.5; g.strokeText(it.n, 0, 0.5); g.fillStyle = night ? '#e6e2d8' : it.big ? '#2b2f33' : '#4a4f55'; g.fillText(it.n, 0, 0.5); }
      g.restore();
    }
  }
  round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  drawBld(g, B, night) {
    const P = B.pts, n = P.length, s = this.s, x = B.place, h = B.h * (B.small ? 1 : 1);
    const wall = x ? '#f4ece0' : B.k === 'h' ? HWALL[B.hs % HWALL.length] : BCOL[B.k] || BCOL.o, roof = x ? x.m.color : B.k === 'h' ? HROOF[B.hs % HROOF.length] : BROOF[B.k] || BROOF.o;
    const base = P.map(([e, q]) => this.scr(e, q, 0)), top = P.map(([e, q]) => this.scr(e, q, h));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, de = P[j][0] - P[i][0], dn = P[j][1] - P[i][1], nx = B.ccw ? dn : -dn, ny = B.ccw ? -de : de;
      if (nx - ny <= 0) continue; g.fillStyle = shade(wall, ny < 0 && -ny > nx ? 0.88 : 0.72); g.beginPath(); g.moveTo(...base[i]); g.lineTo(...base[j]); g.lineTo(...top[j]); g.lineTo(...top[i]); g.closePath(); g.fill(); }
    g.fillStyle = roof; g.beginPath(); top.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill();
    if (s > 0.35 && !B.small) { g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1; g.stroke(); }
    if (x) { // awning + sign on the card spot's real building
      if (s > 0.15) { const [rx, ry] = this.scr(x.e, x.n, h); g.font = `${Math.max(11, Math.min(28, 34 * s))}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(x.m.emoji, rx, ry); }
      if (night) { g.fillStyle = 'rgba(255,214,120,.5)'; g.beginPath(); base.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill(); } }
    else if (night && s > 0.2 && !B.small && B.k !== 'g') { g.fillStyle = 'rgba(255,214,120,.8)'; const [wx, wy] = this.scr(B.e, B.n, h * 0.5); g.fillRect(wx - 2, wy - 1, 4, 3); }
  }
  drawPlace(g, x, night) {
    const on = this.shown.has(x.p.id), col = on ? x.m.color : '#b9b2a8', s = this.s;
    g.globalAlpha = on ? 1 : 0.55;
    const f = this.box(g, x.e, x.n, 40, 32, 16, '#f7efe2', on ? shade(col, 0.95) : '#cfc8bd');
    // striped awning along the south face
    const aw = 7, stripes = 6;
    for (let k = 0; k < stripes; k++) { const a0 = -40 + (80 / stripes) * k, a1 = a0 + 80 / stripes;
      const p1 = this.scr(x.e + a0, x.n - 32, aw + 2), p2 = this.scr(x.e + a1, x.n - 32, aw + 2), p3 = this.scr(x.e + a1, x.n - 46, aw - 2), p4 = this.scr(x.e + a0, x.n - 46, aw - 2);
      g.fillStyle = k % 2 ? '#fff' : col; g.beginPath(); g.moveTo(...p1); g.lineTo(...p2); g.lineTo(...p3); g.lineTo(...p4); g.fill(); }
    // windows + door
    if (s > 0.35) { g.fillStyle = night ? 'rgba(255,214,120,.95)' : 'rgba(80,130,160,.55)'; for (const de of [-28, 12]) { const a = this.scr(x.e + de, x.n - 32, 1.5), b = this.scr(x.e + de + 14, x.n - 32, 6.5); g.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]); } }
    g.globalAlpha = 1;
    if (s > 0.18) { const [rx, ry] = this.scr(x.e, x.n, 16); g.font = `${Math.max(10, Math.min(26, 30 * s))}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(x.m.emoji, rx, ry); }
  }

  drawMark(g, m, night) {
    const [e, n] = m.en, s = this.s;
    if (m.kind === 'rocket') { this.box(g, e, n, 60, 60, 4, '#d8d8d8', '#c9c9c9'); const [x, y] = this.scr(e, n, 4), h = Math.max(14, 110 * s * HK);
      g.fillStyle = '#f5f5f5'; g.fillRect(x - h * 0.08, y - h, h * 0.16, h); g.fillStyle = '#d63b2f'; g.beginPath(); g.moveTo(x - h * 0.08, y - h); g.lineTo(x, y - h * 1.25); g.lineTo(x + h * 0.08, y - h); g.fill(); g.fillStyle = '#3a6fd8'; g.fillRect(x - h * 0.08, y - h * 0.55, h * 0.16, h * 0.05); }
    else if (m.kind === 'obelisk') { const [x, y] = this.scr(e, n), h = Math.max(16, 170 * s * HK); g.fillStyle = '#e4dccb'; g.beginPath(); g.moveTo(x - h * 0.06, y); g.lineTo(x - h * 0.03, y - h); g.lineTo(x + h * 0.03, y - h); g.lineTo(x + h * 0.06, y); g.fill(); g.fillStyle = '#c9a43a'; g.beginPath(); g.arc(x, y - h * 1.04, h * 0.04, 0, 6.29); g.fill(); }
    else if (m.kind === 'lighthouse') { const [x, y] = this.scr(e, n), h = Math.max(12, 35 * s * HK); g.fillStyle = '#333'; g.fillRect(x - h * 0.12, y - h, h * 0.24, h); g.fillStyle = '#fff'; g.fillRect(x - h * 0.12, y - h * 0.7, h * 0.24, h * 0.15); g.fillStyle = night ? '#ffe680' : '#f2c14e'; g.beginPath(); g.arc(x, y - h * 1.05, h * 0.12, 0, 6.29); g.fill(); }
    else if (m.kind === 'bridge') { const [x, y] = this.scr(e, n), h = Math.max(10, 55 * s * HK); g.strokeStyle = '#9aa4ad'; g.lineWidth = Math.max(1, 3 * s); for (const dx of [-h * 0.5, h * 0.5]) { g.beginPath(); g.moveTo(x + dx, y); g.lineTo(x + dx, y - h); g.stroke(); for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x + dx, y - h); g.lineTo(x + dx - k * h * 0.18, y); g.moveTo(x + dx, y - h); g.lineTo(x + dx + k * h * 0.18, y); g.stroke(); } } }
    else if (m.kind === 'kiosk') { this.box(g, e, n, 70, 50, 14, '#ffffff', '#0f7c8c'); const [x, y] = this.scr(e, n, 14), z = Math.max(10, 60 * s * HK);
      g.font = `${Math.max(12, Math.min(30, 40 * s))}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🚐', x, y); }
    else if (m.kind === 'pier') { this.box(g, e, n - 150, 18, 150, 3, '#b48a5a', '#c89a66'); }
    // ferris wheel is animated → drawn in the dynamic layer
  }

  drawDynamic(now) {
    const g = this.ctx, s = this.s, night = this.isNight();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(this.static, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hits = [];
    // water sparkle
    if (s > 0.02) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; const R = rng(5);
      for (let k = 0; k < 70; k++) { const lat = 29.1 + R() * 0.65, lng = -95.1 + R() * 0.55, [e, n] = en(lat, lng); if (!this.isWater(e, n) && R() < 2) continue; const [x, y] = this.scr(e, n), ph = Math.sin(this.t * 1.5 + k); if (ph < 0.3) continue; g.globalAlpha = ph - 0.3; g.beginPath(); g.moveTo(x - 5, y); g.quadraticCurveTo(x, y - 3, x + 5, y); g.stroke(); } g.globalAlpha = 1; }
    // boats
    for (const b of this.boats) { if (!this.visible(b.e, b.n)) continue; const [x, y] = this.scr(b.e, b.n), z = Math.max(3, 40 * s); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(x - Math.cos(b.h) * z, y + Math.sin(b.h) * z * 0.5, z * 0.8, z * 0.25, 0, 0, 6.29); g.fill();
      g.fillStyle = b.c; g.beginPath(); g.ellipse(x, y, z * 0.7, z * 0.3, 0, 0, 6.29); g.fill(); if (b.sail) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y - z * 1.6); g.lineTo(x, y); g.lineTo(x + z * 0.7, y - z * 0.2); g.fill(); g.strokeStyle = '#555'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - z * 1.6); g.stroke(); } }
    // cars
    if (s > 0.02) for (const car of this.cars) { const pts = car.r.en, segs = pts.length - 1, f = car.t * segs, i = Math.min(segs - 1, f | 0), q = f - i;
      const e = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * q, n = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * q; if (!this.visible(e, n)) continue;
      const off = car.v > 0 ? 9 : -9, z = Math.max(2.2, 7 * s); const [x, y] = this.scr(e + off, n - off);
      g.fillStyle = car.c; g.fillRect(x - z, y - z * 0.7, z * 2, z * 1.1); g.fillStyle = 'rgba(30,40,50,.6)'; g.fillRect(x - z * 0.5, y - z * 0.9, z, z * 0.4);
      if (night) { g.fillStyle = 'rgba(255,240,180,.9)'; g.fillRect(x + (car.v > 0 ? z : -z - 2), y - z * 0.4, 2, 2); } }
    // ferris wheel
    const fw = this.marks.find((m) => m.kind === 'ferris'); if (fw && this.visible(fw.en[0], fw.en[1], 100)) { const [x, y] = this.scr(...fw.en), r = Math.max(8, 30 * s * HK);
      g.strokeStyle = '#7d8a96'; g.lineWidth = Math.max(1, 2 * s); g.beginPath(); g.moveTo(x - r * 0.6, y); g.lineTo(x, y - r); g.lineTo(x + r * 0.6, y); g.stroke();
      g.strokeStyle = night ? '#ffd56b' : '#e74c3c'; g.beginPath(); g.arc(x, y - r, r, 0, 6.29); g.stroke();
      for (let k = 0; k < 10; k++) { const a = this.t * 0.4 + (k / 10) * 6.283; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + Math.cos(a) * r, y - r + Math.sin(a) * r); g.stroke(); g.fillStyle = ['#f1c40f', '#3498db', '#2ecc71', '#e67e22'][k % 4]; g.fillRect(x + Math.cos(a) * r - 2, y - r + Math.sin(a) * r, 4, 4); } }
    // night tint (pins and labels stay bright on top)
    if (night) { g.fillStyle = 'rgba(15,25,60,.28)'; g.fillRect(0, 0, this.W, this.H); }
    // locals
    if (s > 0.16 && this.locals) for (const L of this.locals) { if (!this.visible(L.e, L.n, 30)) continue; const [x, y] = this.scr(L.e, L.n), z = Math.max(3, Math.min(9, 7 * s)), bob = Math.abs(Math.sin(L.ph)) * z * 0.25;
      g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x, y, z * 0.7, z * 0.3, 0, 0, 6.29); g.fill();
      g.fillStyle = '#2e3440'; g.fillRect(x - z * 0.35, y - z * 1.2, z * 0.25, z * 1.2 - bob * 0.3); g.fillRect(x + z * 0.1, y - z * 1.2, z * 0.25, z * 1.2 - (z * 0.25 - bob) * 0.3);
      g.fillStyle = L.shirt; this.round(g, x - z * 0.45, y - z * 2.3 - bob, z * 0.9, z * 1.2, z * 0.25); g.fill();
      g.fillStyle = L.skin; g.beginPath(); g.arc(x, y - z * 2.75 - bob, z * 0.42, 0, 6.29); g.fill();
      const py = y - z * 4 - Math.sin(this.t * 2 + L.ph) * z * 0.25, pw = z * 0.38; g.fillStyle = L.goal ? '#3ddc5c' : '#8fe39f'; g.beginPath(); g.moveTo(x, py - pw * 1.6); g.lineTo(x + pw, py); g.lineTo(x, py + pw * 1.6); g.lineTo(x - pw, py); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.moveTo(x, py - pw * 1.6); g.lineTo(x + pw, py); g.lineTo(x, py); g.fill();
      this.hits.push({ type: 'local', L, x, y: y - z * 2, r: 18 }); }
    // pins (zoomed in) or town badges (zoomed out)
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (s > 0.07) {
      const labelBoxes = [], order = [...this.places].sort((a, b) => (this.sel === a ? -1 : this.sel === b ? 1 : 0));
      for (const x of order) { if (!this.shown.has(x.p.id) || !this.visible(x.e, x.n)) continue; const sel = this.sel === x;
        const roofH = x.bld ? x.bld.h : x.inBig ? x.inBig.h : 16, [px, py0] = this.scr(x.e, x.n, roofH), py = py0 - (s > 0.18 ? 30 * Math.min(1, s * 1.5) : 4) - (sel ? 6 + Math.abs(Math.sin(this.t * 4)) * 6 : 0), r = sel ? 15 : 12;
        g.fillStyle = sel ? '#1f6feb' : x.m.color; g.beginPath(); g.arc(px, py - r, r, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(px, py + 2); g.closePath(); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#fff'; g.font = `800 ${sel ? 11 : 10}px Inter,system-ui,sans-serif`; g.fillText(x.p.pct ? x.p.pct + '%' : '★', px, py - r);
        if (s > 0.5 || sel) { g.font = '700 11px Inter,system-ui,sans-serif'; const w = g.measureText(x.p.name).width + 10; if (!sel && labelBoxes.some((b) => Math.abs(b[0] - px) < (b[2] + w) / 2 && Math.abs(b[1] - (py + 15)) < 18)) { this.hits.push({ type: 'place', pl: x, x: px, y: py - r, r: 22 }); continue; } labelBoxes.push([px, py + 15, w]); g.fillStyle = 'rgba(255,255,255,.92)'; this.round(g, px - w / 2, py + 6, w, 17, 8); g.fill(); g.fillStyle = '#2a211a'; g.fillText(x.p.name, px, py + 15); }
        this.hits.push({ type: 'place', pl: x, x: px, y: py - r, r: 22 }); }
    } else {
      const groups = [];
      for (const [t, spots] of this.byTown || []) { const on = spots.filter((x) => this.shown.has(x.p.id)); if (!on.length) continue; const [x, y0] = this.scr(t.en[0], t.en[1]);
        const g0 = groups.find((q) => Math.hypot(q.x - x, q.y0 - y0) < 34); if (g0) { g0.on.push(...on); g0.towns.push(t); } else groups.push({ x, y0, on: [...on], towns: [t] }); }
      for (const q of groups) { const { x, y0, on } = q, y = y0 - 16, best = Math.max(...on.map((z) => z.p.pct || 0)), r = on.length > 9 ? 17 : 15;
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x, y0, 12, 5, 0, 0, 6.29); g.fill();
        g.fillStyle = '#d9481e'; g.beginPath(); g.arc(x, y, r, 0, 6.29); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
        g.fillStyle = '#fff'; g.font = '800 13px Inter,system-ui,sans-serif'; g.fillText(on.length, x, y + 0.5);
        if (best) { g.fillStyle = '#2f9d5a'; this.round(g, x + 8, y - 22, 30, 14, 7); g.fill(); g.fillStyle = '#fff'; g.font = '800 9px Inter,system-ui,sans-serif'; g.fillText(best + '%', x + 23, y - 14.5); }
        this.hits.push({ type: 'town', t: q.towns.length > 1 ? null : q.towns[0], grp: q, x, y, r: 26 }); }
    }
    for (const m of this.marks) if (s > 0.05 && this.visible(m.en[0], m.en[1])) { const [x, y] = this.scr(...m.en); this.hits.push({ type: 'mark', m, x, y: y - 20, r: 26 }); }
    // the "comes to you" stop: every partner without a storefront, reachable from the map at any zoom
    const kio = this.marks.find((m) => m.kind === 'kiosk'); if (kio && this.unlocated) { const [x, y0] = this.scr(...kio.en, 14), y = y0 - (s > 0.07 ? 34 : 10);
      g.font = '800 11px Inter,system-ui,sans-serif'; const label = `🚐 ${this.unlocated} come to you`, w = g.measureText(label).width + 16;
      g.fillStyle = '#0f7c8c'; this.round(g, x - w / 2, y - 11, w, 22, 11); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#fff'; g.fillText(label, x, y + 0.5);
      this.hits.push({ type: 'kiosk', x, y, r: Math.max(26, w / 2) }); }
    // you-are-here
    if (this.me) { const [x, y] = this.scr(this.me.e, this.me.n), pu = 8 + Math.sin(this.t * 3) * 3; g.fillStyle = 'rgba(31,111,235,.2)'; g.beginPath(); g.arc(x, y, pu + 8, 0, 6.29); g.fill(); g.fillStyle = '#1f6feb'; g.beginPath(); g.arc(x, y, 7, 0, 6.29); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    // speech bubble
    const b = this.bubble; if (b && now < b.until) {
      let x, y, txt;
      if (b.L) { [x, y] = this.scr(b.L.e, b.L.n); y -= Math.max(3, Math.min(9, 7 * s)) * 5; txt = b.L.goal ? `${b.L.name}: craving ${b.L.goal.p.cuisines?.[0] || 'food'} — off to ${b.L.goal.p.name} for ${b.L.goal.p.pct}% off!` : `${b.L.name}: just walking off lunch 🚶`; }
      else { [x, y] = this.scr(...b.mark.en); y -= 40; txt = b.mark.n; }
      g.font = '600 12px Inter,system-ui,sans-serif'; const w = Math.min(260, g.measureText(txt).width + 18); const lines = this.wrap(g, txt, w - 14);
      const h = lines.length * 15 + 10, bx = Math.max(6, Math.min(this.W - w - 6, x - w / 2)); g.fillStyle = '#fff'; this.round(g, bx, y - h - 8, w, h, 10); g.fill(); g.beginPath(); g.moveTo(x - 6, y - 9); g.lineTo(x, y - 1); g.lineTo(x + 6, y - 9); g.fill();
      g.fillStyle = '#2a211a'; g.textAlign = 'left'; lines.forEach((ln, i) => g.fillText(ln, bx + 8, y - h - 8 + 12 + i * 15)); g.textAlign = 'center';
    }
  }
  wrap(g, txt, w) { const out = []; let cur = ''; for (const word of txt.split(' ')) { const t = cur ? cur + ' ' + word : word; if (g.measureText(t).width > w && cur) { out.push(cur); cur = word; } else cur = t; } if (cur) out.push(cur); return out; }
}
