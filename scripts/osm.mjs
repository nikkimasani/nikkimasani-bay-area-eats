// Real map data for Bay Area Eats from OpenStreetMap (Overpass API), the same way Inner Loop Eats builds downtown:
//  • public/osm/roads.json — every highway, main road and collector across the whole Bay Area (drawn at all zooms)
//  • public/osm/c/<chunk>.json — around every card spot: building footprints with heights, every street, parking lots,
//    parks, ponds/canals and the shoreline. The map loads a chunk only when you zoom in on it.
// Run: node scripts/osm.mjs (Node 20+, no dependencies). Map data © OpenStreetMap contributors, ODbL.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import readline from 'node:readline';
import { GEO } from '../public/geo.js';

const BBOX = [29.05, -95.45, 29.80, -94.55];            // s, w, n, e
const TILE = 0.005, CHUNK = 0.02, RADIUS_M = 650;       // tile ≈ 500 m; chunk ≈ 2 km; detail drawn this far around each spot
const EPS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const M_LAT = 110850, M_LNG = 96890;
// every finished query is saved to data/osm-cache/, so a run that stops early is picked up by the next one
const CACHE_DIR = 'data/osm-cache', MAX_AGE = 25 * 864e5, T_START = Date.now(), BUDGET = 190 * 60e3;
async function cached(key, q) {
  const f = `${CACHE_DIR}/${key}.json`;
  try { const j = JSON.parse(await readFile(f, 'utf8')); if (Date.now() - j.t < MAX_AGE) return j.els; } catch {}
  if (Date.now() - T_START > BUDGET) return null;   // out of time this run — the next run continues
  const raw = await overpass(q); if (!raw) return null; const els = compact(raw); await writeFile(f, JSON.stringify({ t: Date.now(), els })); return els;
}

async function overpass(q) {
  for (let round = 0; round < 2; round++) for (const ep of EPS) {
    if (round) await sleep(10000);
    try { const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'bay-area-eats (personal dining map)' }, signal: AbortSignal.timeout(100000) });
      if (r.ok) return (await r.json()).elements || []; console.error(ep, r.status); } catch (e) { console.error(ep, e.message); }
  }
  return null;
}
// Douglas–Peucker in metres
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (f[0] === l[0] && f[1] === l[1]) {   // closed ring: split at the point farthest from the start, simplify both halves
    let far = 1, fd = -1; for (let i = 1; i < pts.length - 1; i++) { const d = ((pts[i][0] - f[0]) * M_LAT) ** 2 + ((pts[i][1] - f[1]) * M_LNG) ** 2; if (d > fd) { fd = d; far = i; } }
    const a = simplifyOpen(pts.slice(0, far + 1), tol), b = simplifyOpen(pts.slice(far), tol);
    return a.concat(b.slice(1));
  }
  return simplifyOpen(pts, tol);
}
function simplifyOpen(pts, tol) {
  if (pts.length < 3) return pts;
  const P = pts.map(([la, ln]) => [ln * M_LNG, la * M_LAT]), keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let idx = -1, md = tol;
    const [ax, ay] = P[a], [bx, by] = P[b], L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - P[i][1]) - (ax - P[i][0]) * (by - ay)) / L; if (d > md) { md = d; idx = i; } }
    if (idx > 0) { keep[idx] = true; st.push([a, idx], [idx, b]); } }
  return pts.filter((_, i) => keep[i]);
}
// [lat,lng][] → flat ints (1e5), first absolute then deltas
const enc = (pts) => { const out = []; let pa = 0, pb = 0; pts.forEach(([la, ln], i) => { const a = Math.round(la * 1e5), b = Math.round(ln * 1e5); out.push(i ? a - pa : a, i ? b - pb : b); pa = a; pb = b; }); return out; };
const dec = (z) => { const out = []; let a = 0, b = 0; for (let i = 0; i < z.length; i += 2) { a = i ? a + z[i] : z[i]; b = i ? b + z[i + 1] : z[i + 1]; out.push([a / 1e5, b / 1e5]); } return out; };
const geom = (el) => el.g || (el.z ? dec(el.z) : (el.geometry || []).map((g) => [g.lat, g.lon]));
const KEEP = ['building', 'building:part', 'building:levels', 'height', 'highway', 'name', 'ref', 'bridge', 'amenity', 'shop', 'tourism', 'leisure', 'natural', 'waterway', 'landuse'];
const compact = (els) => els.map((e) => { const t = {}; for (const k of KEEP) if (e.tags?.[k] != null) t[k] = e.tags[k]; return { id: e.id, tags: t, z: enc((e.geometry || []).map((g) => [g.lat, g.lon])) }; });

// Coastline ways have land on their left. Join them into chains, clip to the box, and close each open chain by walking
// the box edge counter-clockwise to the next chain that enters; closed rings (islands) are land as they are.
function buildLand(ways, [S, W, N, E]) {
  const key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);
  const byStart = new Map(); for (const w of ways) if (w.length > 1) byStart.set(key(w[0]), w);
  const used = new Set(), chains = [];
  for (const w of ways) { if (used.has(w) || w.length < 2) continue;
    // walk back to the chain's head
    let head = w, guard = 0; const byEnd = new Map(ways.map((x) => [key(x[x.length - 1]), x]));
    while (guard++ < 5000) { const prev = byEnd.get(key(head[0])); if (!prev || prev === w || used.has(prev)) break; head = prev; if (head === w) break; }
    let chain = [], cur = head; guard = 0;
    while (cur && !used.has(cur) && guard++ < 20000) { used.add(cur); chain = chain.length ? chain.concat(cur.slice(1)) : cur.slice(); cur = byStart.get(key(cur[cur.length - 1])); }
    chains.push(chain); }
  const inside = ([la, ln]) => la >= S && la <= N && ln >= W && ln <= E;
  const rings = [], open = [];
  for (const c of chains) {
    const closed = key(c[0]) === key(c[c.length - 1]);
    if (closed && c.every(inside)) { rings.push(c); continue; }
    // split into the runs that are inside the box, with endpoints moved onto the edge
    let run = [];
    const edgePt = (a, b) => { // intersection of segment a→b with the box edge
      let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
      for (const [p, q] of [[-d[0], a[0] - S], [d[0], N - a[0]], [-d[1], a[1] - W], [d[1], E - a[1]]]) { if (p === 0) continue; const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
      const t = inside(a) ? t1 : t0; return [a[0] + d[0] * t, a[1] + d[1] * t]; };
    for (let i = 0; i < c.length; i++) {
      const p = c[i], inP = inside(p);
      if (inP) { if (!run.length && i > 0) run.push(edgePt(c[i - 1], p)); run.push(p); }
      else if (run.length) { run.push(edgePt(c[i - 1], p)); open.push(run); run = []; }
    }
    if (run.length > 1) { if (closed) open.push(run); else open.push(run); }
  }
  // position along the box edge, counter-clockwise starting at the south-west corner: south edge → east → north → west
  const per = 2 * ((E - W) + (N - S));
  const pos = ([la, ln]) => { const ds = Math.abs(la - S), de = Math.abs(ln - E), dn = Math.abs(la - N), dw = Math.abs(ln - W), m = Math.min(ds, de, dn, dw);
    if (m === ds) return ln - W; if (m === de) return (E - W) + (la - S); if (m === dn) return (E - W) + (N - S) + (E - ln); return 2 * (E - W) + (N - S) + (N - la); };
  const corners = [[S, E, E - W], [N, E, (E - W) + (N - S)], [N, W, 2 * (E - W) + (N - S)], [S, W, per]];
  const left = open.filter((r) => r.length > 1).map((r) => ({ r, a: pos(r[0]), b: pos(r[r.length - 1]) }));
  const done = new Set();
  for (const st of left) { if (done.has(st)) continue; let ring = [], cur = st, guard = 0;
    while (cur && guard++ < 500) { done.add(cur); ring = ring.concat(cur.r);
      // walk counter-clockwise from where this chain leaves to the nearest chain entry
      const from = cur.b; let best = null, bd = Infinity; for (const o of left) { if (done.has(o) && o !== st) continue; const d = (o.a - from + per) % per; if (d < bd) { bd = d; best = o; } }
      corners.map(([la, ln, cp]) => [la, ln, (cp - from + per) % per]).filter((c) => c[2] > 1e-9 && c[2] < bd).sort((x, y) => x[2] - y[2]).forEach(([la, ln]) => ring.push([la, ln]));
      // corners must be added in order
      if (best === st) break; cur = best; }
    rings.push(ring); }
  return rings;
}

const ROAD = { motorway: 'm', trunk: 't', primary: 'p', secondary: 's', tertiary: 'r', motorway_link: 'l', trunk_link: 'l', primary_link: 'l', secondary_link: 'l', tertiary_link: 'l', residential: 'e', unclassified: 'e', living_street: 'e', service: 'v', pedestrian: 'w', footway: 'w' };
function kindOf(t) {
  const b = t.building || t['building:part'] || '';
  if (/^(house|detached|semidetached_house|bungalow|terrace|residential|cabin|farm)$/.test(b)) return 'h';
  if (/^(apartments|dormitory|hotel)$/.test(b) || t.tourism === 'hotel') return 'a';
  if (/^(industrial|warehouse|hangar|manufacture|storage_tank|silo)$/.test(b)) return 'i';
  if (/^(garage|garages|shed|carport|roof)$/.test(b)) return 'g';
  if (/^(retail|commercial|supermarket|kiosk|restaurant|office|fast_food)$/.test(b) || t.shop || t.amenity) return 'c';
  if (/^(church|school|civic|public|hospital|university|college|government|fire_station)$/.test(b)) return 'p';
  return 'o';
}
function heightOf(t, k) {
  const h = parseFloat(t.height), lv = parseFloat(t['building:levels']);
  if (h > 0 && h < 400) return Math.round(h); if (lv > 0) return Math.round(lv * 3.3 + 1);
  return { h: 6, a: 11, i: 9, g: 3, c: 7, p: 9, o: 6 }[k];
}

(async () => {
  const places = JSON.parse(await readFile('public/places.json', 'utf8')).places.filter((p) => p.lat != null && p.kind === 'restaurant');
  console.log(`${places.length} spots with coordinates`); await mkdir(CACHE_DIR, { recursive: true });
  // tiles that need detail
  const tiles = new Set(), dLat = RADIUS_M / M_LAT, dLng = RADIUS_M / M_LNG;
  for (const p of places) for (let la = p.lat - dLat; la <= p.lat + dLat + TILE; la += TILE) for (let ln = p.lng - dLng; ln <= p.lng + dLng + TILE; ln += TILE) {
    const ty = Math.floor(Math.min(la, p.lat + dLat) / TILE), tx = Math.floor(Math.min(ln, p.lng + dLng) / TILE); tiles.add(ty + ',' + tx); }
  console.log(`${tiles.size} detail tiles`);

  const byChunk = new Map(), chunkOf = (la, ln) => Math.floor(la / CHUNK) + '_' + Math.floor(ln / CHUNK);
  for (const k of tiles) { const [ty, tx] = k.split(',').map(Number); const ck = chunkOf((ty + 0.5) * TILE, (tx + 0.5) * TILE); if (!byChunk.has(ck)) byChunk.set(ck, []); byChunk.get(ck).push([ty, tx]); }
  const LOCAL = process.env.OSM_GEOJSONSEQ;
  let big = [], coast = [];
  const els = new Map();
  if (LOCAL) {
    // a local OpenStreetMap extract (osmium export → GeoJSON lines), see .github/workflows/osm.yml — no rate limits
    const townBoxes = GEO.towns.map((t) => { const r = t.r + 900; return [t.c[0] - r / M_LAT, t.c[1] - r / M_LNG, t.c[0] + r / M_LAT, t.c[1] + r / M_LNG]; });
    const inTown = (la, ln) => townBoxes.some((q) => la > q[0] && la < q[2] && ln > q[1] && ln < q[3]);
    let id = 0, lines = 0;
    for await (const line of readline.createInterface({ input: createReadStream(LOCAL) })) {
      const L = line.replace(/^\x1e/, ''); if (!L) continue; lines++; let f; try { f = JSON.parse(L); } catch { continue; }
      const t = f.properties || {}, G = f.geometry; if (!G) continue;
      const parts = G.type === 'LineString' ? [G.coordinates] : G.type === 'Polygon' ? [G.coordinates[0]] : G.type === 'MultiPolygon' ? G.coordinates.map((p) => p[0]) : G.type === 'MultiLineString' ? G.coordinates : [];
      for (const cs of parts) {
        const g = cs.map(([x, y]) => [y, x]); if (g.length < 2) continue; const el = { id: ++id, tags: t, g };
        if (t.natural === 'coastline') { coast.push(el); continue; }
        if (t.highway && /^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link)$/.test(t.highway)) big.push(el);
        const mid = g[(g.length / 2) | 0];
        if (t.building) { if (tiles.has(Math.floor(mid[0] / TILE) + ',' + Math.floor(mid[1] / TILE))) els.set(el.id, el); continue; }
        if (inTown(mid[0], mid[1]) || byChunk.has(chunkOf(mid[0], mid[1]))) els.set(el.id, el);
      }
    }
    console.log(`read ${lines} features: ${big.length} main roads, ${coast.length} coastline, ${els.size} local features`);
  } else {
  // 1. regional roads
  big = await overpass(`[out:json][timeout:180];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link)$"](${BBOX});out tags geom;`);
  if (!big) { console.error('Overpass unavailable; keeping existing map data'); process.exit(0); }
  await sleep(4000);
  coast = (await overpass(`[out:json][timeout:180];(way["natural"="coastline"](${BBOX}););out geom;`)) || [];
  }
  const roads = big.map((el) => { const c = ROAD[el.tags.highway]; const g = simplify(geom(el), c === 'r' ? 12 : 8); return g.length > 1 ? [c, el.tags.ref || el.tags.name || '', enc(g), el.tags.bridge ? 1 : 0] : null; }).filter(Boolean);
  // real shoreline → land shapes (falls back to the hand-drawn bay if the coastline can't be joined)
  let land = [];
  try { land = buildLand(coast.map(geom), BBOX).map((r) => simplify(r, 10)).filter((r) => r.length > 3); } catch (e) { console.error('land assembly failed', e.message); }
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][1] + r[i][1]) * (r[j][0] - r[i][0]); return a / 2; };
  const landFrac = land.reduce((a, r) => a + Math.abs(area(r)), 0) / ((BBOX[2] - BBOX[0]) * (BBOX[3] - BBOX[1]));
  console.log(`coastline ways: ${coast.length}, land rings: ${land.length}, land share ${(landFrac * 100).toFixed(0)}%`);
  if (!(landFrac > 0.3 && landFrac < 0.85)) { console.error('land shapes look wrong; leaving them out'); land = []; }
  await mkdir('public/osm', { recursive: true });
  await writeFile('public/osm/roads.json', JSON.stringify({ updated: new Date().toISOString(), attribution: 'Map data © OpenStreetMap contributors, ODbL', roads, land: land.map(enc) }));
  console.log(`roads: ${roads.length}`);

  // 2. every street, park and pond in each town (so the whole map has real street grids)
  if (!LOCAL) for (const t of GEO.towns) {
    const r = t.r + 900, dla = r / M_LAT, dln = r / M_LNG, b = [t.c[0] - dla, t.c[1] - dln, t.c[0] + dla, t.c[1] + dln].map((v) => +v.toFixed(5)).join(',');
    const got = await cached('town-' + t.n.replace(/\W+/g, '-'), `[out:json][timeout:180];(way["highway"~"^(residential|unclassified|living_street|service|tertiary|tertiary_link|secondary_link|primary_link)$"](${b});way["leisure"~"^(park|golf_course|marina)$"](${b});way["natural"="water"](${b});way["waterway"~"^(canal|river)$"](${b}););out tags geom;`);
    if (got) for (const e of got) els.set(e.id, e); console.log(`town ${t.n}: ${got ? got.length : 'skipped'}`);
  }
  // 3. buildings (with heights), parking and beaches around each card spot
  console.log(`${byChunk.size} detail blocks`);
  let n = 0;
  if (!LOCAL) for (const [ck] of byChunk) {
    const [cy, cx] = ck.split('_').map(Number), b = [cy * CHUNK, cx * CHUNK, (cy + 1) * CHUNK, (cx + 1) * CHUNK].map((v) => +v.toFixed(5)).join(',');
    const got = await cached('detail-' + ck, `[out:json][timeout:90][bbox:${b}];(way["building"];way["amenity"="parking"];way["leisure"~"^(park|golf_course|pitch|marina)$"];way["natural"~"^(water|beach|wood)$"];way["waterway"~"^(canal|river|riverbank|dock)$"];way["highway"~"^(service|pedestrian|footway)$"];);out tags geom;`);
    console.log(`detail ${++n}/${byChunk.size} ${ck}: ${got ? got.length : 'failed'}`); if (got) for (const e of got) els.set(e.id, e);
  }
  const bTiles = new Set(tiles), out = new Map(), O = (ck) => { if (!out.has(ck)) out.set(ck, { b: [], s: [], w: [], g: [], l: [], k: [] }); return out.get(ck); };
  for (const el of els.values()) {
    const t = el.tags || {}, g = geom(el); if (g.length < 2) continue;
    const mid = g[(g.length / 2) | 0], o = O(chunkOf(mid[0], mid[1]));
    if (t.building) { if (!bTiles.has(Math.floor(mid[0] / TILE) + ',' + Math.floor(mid[1] / TILE))) continue; const k = kindOf(t), r = simplify(g, 0.8); if (r.length >= 4) o.b.push([enc(r), heightOf(t, k), k, t.name || '']); }
    else if (t.highway) { const c = ROAD[t.highway]; if (c && !'mtpsrl'.includes(c)) o.s.push([c, t.name || '', enc(simplify(g, 2.5))]); }
    else if (t.amenity === 'parking') o.l.push(enc(simplify(g, 1.5)));
    else if (t.natural === 'beach') o.k.push(enc(simplify(g, 3)));
    else if (t.natural === 'water' || /riverbank|dock/.test(t.waterway || '')) o.w.push(enc(simplify(g, 2)));
    else if (t.waterway) o.w.push(['line', enc(simplify(g, 2))]);
    else o.g.push(enc(simplify(g, 3)));
  }
  await rm('public/osm/c', { recursive: true, force: true }); await mkdir('public/osm/c', { recursive: true });
  const index = {};
  for (const [ck, o] of out) { await writeFile(`public/osm/c/${ck}.json`, JSON.stringify(o)); index[ck] = o.b.length; }
  await writeFile('public/osm/index.json', JSON.stringify({ updated: new Date().toISOString(), tile: TILE, chunk: CHUNK, chunks: index, buildingTiles: [...tiles] }));
  console.log(`wrote ${Object.keys(index).length} chunks`);
})();
