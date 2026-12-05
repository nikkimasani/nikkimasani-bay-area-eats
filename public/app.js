// Bay Area Eats — where to use the Bay Area Houston Food Lovers card.
import { BayMap } from './map.js';
import { GEO } from './geo.js';
import { meta, esc, hash, mapsLink } from './meta.js';
import { openReal } from './real.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('bae_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bae_' + k, JSON.stringify(v)); } catch {} },
};
const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), 2200); };

let ALL = [], PLACES = [], WELL = [], DATA = {}, renderHdr = () => {};
const S = {
  mood: store.get('mood', null), areas: new Set(store.get('areas', [])), party: store.get('party', 2), extras: new Set(store.get('extras', [])),
  favs: new Set(store.get('favs', [])), visits: store.get('visits', []), buy: store.get('buy', '2026-11'), week: store.get('week', {}), days: store.get('days', ['Fri', 'Sat', 'Sun']),
  me: null, b: { kind: 'food', q: '', town: null, cuisine: null, fav: false, sort: 'az' },
};
const save = () => { store.set('mood', S.mood); store.set('areas', [...S.areas]); store.set('party', S.party); store.set('extras', [...S.extras]); store.set('favs', [...S.favs]); store.set('visits', S.visits); store.set('buy', S.buy); store.set('week', S.week); store.set('days', S.days); };

const WATER = new Set(['Kemah', 'Seabrook', 'Galveston', 'Clear Lake Shores', 'Nassau Bay', 'La Porte', 'San Leon', 'Bacliff']);
const feat = (p, re) => (p.features || []).some((f) => re.test(f));
const MOODS = [
  { id: 'seafood', e: '🦞', t: 'Seafood & Cajun', f: (p) => has(p, 'Seafood', 'Cajun') },
  { id: 'texmex', e: '🌮', t: 'Tex-Mex & Latin', f: (p) => has(p, 'Mexican', 'Tex-Mex', 'Latin', 'Tacos', 'Latin American', 'Guatemalan') },
  { id: 'italian', e: '🍕', t: 'Italian & pizza', f: (p) => has(p, 'Italian', 'Pizza') },
  { id: 'asian', e: '🍣', t: 'Asian & Indian', f: (p) => has(p, 'Japanese', 'Sushi', 'Asian', 'Chinese', 'Thai', 'Vietnamese', 'Ramen', 'Indian', 'Korean', 'Hawaiian') },
  { id: 'med', e: '🥙', t: 'Mediterranean', f: (p) => has(p, 'Greek', 'Mediterranean', 'Lebanese', 'Middle Eastern', 'Halal') },
  { id: 'comfort', e: '🍔', t: 'Burgers & comfort', f: (p) => has(p, 'American', 'Burgers', 'Chicken', 'Sandwiches', 'BBQ', 'Soul', 'Wings', 'Southern') },
  { id: 'steak', e: '🥩', t: 'Steakhouse splurge', f: (p) => has(p, 'Steakhouse') || p.price === '$$$' || p.price === '$$$$' },
  { id: 'coffee', e: '☕', t: 'Coffee, brunch & sweets', f: (p) => has(p, 'Cafe', 'Coffee', 'Bakery', 'Desserts', 'Ice Cream', 'Breakfast', 'Brunch', 'Donuts', 'Sweets', 'Smoothies') },
  { id: 'drinks', e: '🍺', t: 'Drinks & draft', f: (p) => has(p, 'Draft House', 'Bar', 'Patio Bar', 'Sports Bar', 'Wine Bar') || feat(p, /full bar/i) },
  { id: 'water', e: '⛵', t: 'By the water', f: (p) => feat(p, /waterfront/i) || (!p.features && WATER.has(p.city)) },
  { id: 'date', e: '🕯️', t: 'Date night', f: (p) => feat(p, /romantic|quiet/i) },
  { id: 'family', e: '👨‍👩‍👧', t: 'Family night', f: (p) => feat(p, /family/i) },
  { id: 'party', e: '🎉', t: 'Lively & loud', f: (p) => feat(p, /loud/i) || has(p, 'Sports Bar', 'Patio Bar') },
  { id: 'deal', e: '💸', t: 'Biggest discount', f: (p) => (p.pct || 0) >= 15 },
  { id: 'crew', e: '👯', t: 'Bring the crew', f: (p) => p.guests == null || p.guests >= 4 },
  { id: 'new', e: '🧭', t: 'Somewhere new', f: (p) => !S.visits.some((v) => v.id === p.id) },
];
const EXTRAS = [
  { id: 'dog', t: '🐕 Dog friendly', f: (p) => feat(p, /dog/i) },
  { id: 'bar', t: '🍸 Full bar', f: (p) => feat(p, /full bar/i) },
  { id: 'cheap', t: '💲 $ only', f: (p) => p.price === '$' },
  { id: 'booze', t: '🍷 Discount covers drinks', f: (p) => !(p.excludes || []).some((x) => /alcohol|drink/i.test(x)) },
  { id: 'togo', t: '🥡 Works for to-go', f: (p) => !(p.excludes || []).some((x) => /to-?go/i.test(x)) },
  { id: 'fav', t: '❤️ Favorites', f: (p) => S.favs.has(p.id) },
  { id: 'unvisited', t: '🆕 Not tried yet', f: (p) => !S.visits.some((v) => v.id === p.id) },
];
const has = (p, ...c) => (p.cuisines || []).some((x) => c.includes(x));

// ---------- location helpers ----------
const townC = (city) => { const t = GEO.towns.find((q) => q.n.toLowerCase() === String(city).toLowerCase()) || (String(city).toLowerCase() === 'houston' ? GEO.towns.find((q) => q.n === 'Clear Lake') : null); return t ? t.c : null; };
const pos = (p) => (p.lat != null ? [p.lat, p.lng] : townC(p.city));
const km = (a, b) => { const R = 6371, dLa = ((b[0] - a[0]) * Math.PI) / 180, dLo = ((b[1] - a[1]) * Math.PI) / 180, x = Math.sin(dLa / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const dist = (p) => { if (!S.me) return null; const q = pos(p); return q ? km(S.me, q) * 0.621 : null; };
const locate = () => new Promise((res, rej) => { if (!navigator.geolocation) return rej(new Error('no geolocation')); navigator.geolocation.getCurrentPosition((g) => { S.me = [g.coords.latitude, g.coords.longitude]; res(S.me); }, rej, { enableHighAccuracy: false, timeout: 9000, maximumAge: 300000 }); });

// ---------- cards & detail sheet ----------
const guestTxt = (p) => (p.guests == null ? null : p.guests === 1 ? 'cardholder only' : `up to ${p.guests} guests`);
const kindTxt = (p) => ({ online: '🌐 Online', delivery: '🚚 Delivery', catering: '🎉 Catering' }[p.kind] || (p.kind === 'wellness' && !p.address ? '🚐 Comes to you' : null));
const dealPill = (p) => (p.pct ? `${p.pct}% off` : /free/i.test(p.offer || '') ? 'Freebie' : /bogo|buy one/i.test(p.offer || '') ? 'BOGO' : /\$\d/.test(p.offer || '') ? '$ off' : 'Perk');
function rulePills(p) {
  const out = [];
  if (p.guests === 1) out.push('🙋 Cardholder only'); else if (p.guests) out.push(`👥 Up to ${p.guests}`);
  if ((p.excludes || []).some((x) => /alcohol|drink/.test(x))) out.push('🚫🍷 No alcohol');
  if ((p.excludes || []).includes('to-go')) out.push('🍽️ Dine-in');
  if (p.minimum) out.push(`$${p.minimum} min`);
  return out;
}
function card(p) {
  const m = meta(p), d = dist(p), tried = S.visits.some((v) => v.id === p.id);
  const sub = [p.price && `<b>${esc(p.price)}</b>`, esc((p.cuisines || [])[0] || ''), kindTxt(p) || esc(p.city), d != null && p.lat != null ? `${d.toFixed(1)} mi` : ''].filter(Boolean).join(' · ');
  return `<article class="card" data-id="${esc(p.id)}">
    <div class="top"><div class="em" style="background:${m.color}22">${m.emoji}</div>
      <div style="min-width:0"><div class="nm">${esc(p.name)}</div><div class="sub">${sub}</div></div>
      <button class="fav" data-act="fav" aria-label="Favorite">${S.favs.has(p.id) ? '❤️' : '🤍'}</button></div>
    <div class="offer">${esc(p.offer || 'Card perk — see listing')}</div>
    <div class="pills"><span class="pill deal">${dealPill(p)}</span>${p.featured ? '<span class="pill star">★ Featured</span>' : ''}${tried ? '<span class="pill">✓ Tried</span>' : ''}${rulePills(p).slice(0, 2).map((r) => `<span class="pill warn">${r}</span>`).join('')}</div>
  </article>`;
}
function actions(p, cls = 'acts', withMap = true) {
  const tel = p.phone ? 'tel:' + p.phone.replace(/[^\d+]/g, '') : null, go = mapsLink(p);
  return `<div class="${cls}" data-id="${esc(p.id)}">
    ${go ? `<a href="${go}" target="_blank" rel="noopener"><span>🧭</span>Go</a>` : ''}
    ${tel ? `<a href="${tel}"><span>📞</span>Call</a>` : ''}
    ${withMap && p.lat != null ? '<button data-act="map"><span>🗺️</span>Map</button>' : ''}
    ${p.lat != null ? '<button data-act="real"><span>🛰️</span>3D</button>' : ''}
    <button data-act="card"><span>💳</span>Card</button>
    <button data-act="log"><span>✅</span>I went</button>
    <button data-act="fav" class="fav2"><span>${S.favs.has(p.id) ? '❤️' : '🤍'}</span>Save</button>
    ${p.menu ? `<a href="${esc(p.menu)}" target="_blank" rel="noopener"><span>📋</span>Menu</a>` : ''}
    ${p.reserve ? `<a href="${esc(p.reserve)}" target="_blank" rel="noopener"><span>📅</span>Book</a>` : ''}
    ${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener"><span>🌐</span>Site</a>` : ''}
    <a href="${esc(p.url)}" target="_blank" rel="noopener"><span>📄</span>Listing</a>
  </div>`;
}
function openSheet(html) { $('#panel').innerHTML = `<button class="x" aria-label="Close">✕</button>` + html; $('#sheet').hidden = false; $('#panel').scrollTop = 0; }
function closeSheet() { $('#sheet').hidden = true; if (map.sel) { map.sel = null; map.dirty = true; } }
function openDetail(p, fromMap = false) {
  const m = meta(p), rules = [];
  if (p.guests === 1) rules.push('Discount covers the cardholder only'); else if (p.guests) rules.push(`Discount covers up to ${p.guests} guests on one ticket`);
  if (S.party > (p.guests || 99) && p.kind === 'restaurant') rules.push(`⚠️ You're set to a party of ${S.party}`);
  if (p.minimum) rules.push(`$${p.minimum} minimum purchase`);
  if ((p.excludes || []).length) rules.push('Not valid on: ' + p.excludes.join(', '));
  const facts = [p.price, ...(p.cuisines || []), ...(p.features || []).filter((f) => !/dine in|take ?out|cater/i.test(f))].filter(Boolean);
  openSheet(`<div class="top" style="display:flex;gap:12px;align-items:center"><div class="em" style="background:${m.color}22">${m.emoji}</div>
      <div style="flex:1;min-width:0"><h2>${esc(p.name)}</h2><div class="meta">${esc(kindTxt(p) || p.city)}${p.address ? ' · ' + esc(p.address) : ''}</div></div>
</div>
    <div class="bigoffer">${esc(p.offer || 'Card perk — see the listing')}</div>
    ${rules.length ? `<ul class="rules">${rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    ${p.highlight ? `<p class="meta">✨ ${esc(p.highlight)}</p>` : ''}
    ${facts.length ? `<div class="pills">${facts.map((f) => `<span class="pill">${esc(f)}</span>`).join('')}</div>` : ''}
    ${actions(p, 'acts', !fromMap)}`);
}
document.addEventListener('click', (ev) => {
  if (ev.target.closest('#sheet .x, #sheet .backdrop')) return closeSheet();
  const b = ev.target.closest('[data-act]'), host = ev.target.closest('[data-id]');
  if (b && host) { ev.stopPropagation(); const p = ALL.find((q) => q.id === host.dataset.id); if (!p) return;
    if (b.dataset.act === 'map') { closeSheet(); if (!$('#mapList').hidden) closeMapList(); show('map'); setTimeout(() => map.focus(p.id), 60); }
    else if (b.dataset.act === 'fav') { S.favs.has(p.id) ? S.favs.delete(p.id) : S.favs.add(p.id); save(); document.querySelectorAll(`[data-id="${CSS.escape(p.id)}"] .fav`).forEach((f) => (f.textContent = S.favs.has(p.id) ? '❤️' : '🤍')); document.querySelectorAll(`[data-id="${CSS.escape(p.id)}"] .fav2 span`).forEach((f) => (f.textContent = S.favs.has(p.id) ? '❤️' : '🤍')); }
    else if (b.dataset.act === 'log') { closeSheet(); show('card'); $('#logBox').hidden = false; $('#logPlace').value = p.id; $('#logPlace').dispatchEvent(new Event('change')); $('#logBill').focus(); }
    else if (b.dataset.act === 'spin') $('#pickBtn').click();
    else if (b.dataset.act === 'real') { closeSheet(); real3D(p); }
    else if (b.dataset.act === 'card') { showCard(); }
    return; }
  const c = ev.target.closest('article.card[data-id]'); if (c && !c.classList.contains('hero')) { const p = ALL.find((q) => q.id === c.dataset.id); if (p) openDetail(p); }
});

// ---------- pick ----------
function filtered() {
  let L = PLACES.filter((p) => p.kind === 'restaurant' && p.lat != null && (!S.areas.size || S.areas.has(p.city)));
  for (const x of EXTRAS) if (S.extras.has(x.id)) L = L.filter(x.f);
  if (S.mood) { const m = MOODS.find((q) => q.id === S.mood); if (m) L = L.filter(m.f); }
  return L;
}
function renderPick() {
  $('#moods').innerHTML = MOODS.map((m) => `<button data-m="${m.id}" class="chip ${S.mood === m.id ? 'on' : ''}">${m.e} ${m.t}</button>`).join('');
  const towns = [...new Set(PLACES.filter((p) => p.kind === 'restaurant').map((p) => p.city))].sort();
  $('#areaChips').innerHTML = towns.map((t) => `<button class="chip ${S.areas.has(t) ? 'on' : ''}" data-a="${esc(t)}">${esc(t)}</button>`).join('');
  $('#partyChips').innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<button class="chip ${S.party === n ? 'on' : ''}" data-p="${n}">${n === 6 ? '6+' : n}</button>`).join('');
  $('#extraChips').innerHTML = EXTRAS.map((x) => `<button class="chip ${S.extras.has(x.id) ? 'on' : ''}" data-x="${x.id}">${x.t}</button>`).join('');
  $('#filtSum').textContent = `${S.areas.size ? [...S.areas].join(', ') : 'Anywhere'} · party of ${S.party === 6 ? '6+' : S.party}${S.extras.size ? ` · ${S.extras.size} extra` : ''}`;
  const L = filtered(); const sorted = S.me ? [...L].sort((a, b) => (dist(a) ?? 999) - (dist(b) ?? 999)) : L;
  $('#matchCount').textContent = `${L.length} spot${L.length === 1 ? '' : 's'} match${S.me ? ' — closest first' : ''}`;
  $('#matches').innerHTML = sorted.slice(0, 40).map(card).join('');
}
$('#moods').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; S.mood = S.mood === b.dataset.m ? null : b.dataset.m; save(); renderPick(); $('#pickOut').innerHTML = ''; });
$('#filtBox').addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]'), p = e.target.closest('[data-p]'), x = e.target.closest('[data-x]');
  if (a) S.areas.has(a.dataset.a) ? S.areas.delete(a.dataset.a) : S.areas.add(a.dataset.a);
  else if (p) S.party = +p.dataset.p; else if (x) S.extras.has(x.dataset.x) ? S.extras.delete(x.dataset.x) : S.extras.add(x.dataset.x); else return;
  save(); renderPick();
});
function weightedPick(L, avoid = new Set()) {
  const pool = L.filter((p) => !avoid.has(p.id)); if (!pool.length) return null;
  const recent = new Set(S.visits.slice(-5).map((v) => v.id));
  const w = pool.map((p) => (recent.has(p.id) ? 0.3 : 1) * (S.favs.has(p.id) ? 1.6 : 1) * (1 + (p.pct || 10) / 40) * (S.me && dist(p) != null ? 1 / (1 + dist(p) / 12) : 1));
  let r = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; } return pool[pool.length - 1];
}
$('#pickBtn').addEventListener('click', () => {
  const L = filtered().filter((p) => p.kind === 'restaurant' || p.kind === 'delivery'); const p = weightedPick(L);
  if (!p) { $('#pickOut').innerHTML = '<p class="meta" style="margin-top:12px">Nothing matches — loosen a filter or pick another mood.</p>'; return; }
  const m = meta(p);
  $('#pickOut').innerHTML = `<article class="card hero" data-id="${esc(p.id)}"><div class="top"><div class="em">${m.emoji}</div><div style="min-width:0"><div class="nm">${esc(p.name)}</div><div class="sub">${[p.price, (p.cuisines || [])[0], p.city].filter(Boolean).map(esc).join(' · ')}</div></div><button class="fav" data-act="fav">${S.favs.has(p.id) ? '❤️' : '🤍'}</button></div>
    <div class="offer">${esc(p.offer || '')}</div><div class="pills">${rulePills(p).map((r) => `<span class="pill">${r}</span>`).join('')}</div></article>
    <div class="heroacts" data-id="${esc(p.id)}"><button data-act="spin"><span>🎲</span>Again</button>${mapsLink(p) ? `<a href="${mapsLink(p)}" target="_blank" rel="noopener"><span>🧭</span>Go</a>` : ''}<button data-act="real"><span>🛰️</span>3D</button><button data-act="log"><span>✅</span>I went</button>${p.menu ? `<a href="${esc(p.menu)}" target="_blank" rel="noopener"><span>📋</span>Menu</a>` : p.phone ? `<a href="tel:${p.phone.replace(/[^\d+]/g, '')}"><span>📞</span>Call</a>` : `<a href="${esc(p.url)}" target="_blank" rel="noopener"><span>📄</span>Listing</a>`}</div>`;
});
$('#nearBtn').addEventListener('click', async () => { try { toast('Finding you…'); await locate(); renderPick(); renderBrowse(); toast('Sorted by distance'); } catch { toast('Location is off — allow it in your browser'); } });

// ---------- real 3D view ----------
const spotsFor3D = () => ALL.filter((q) => q.lat != null).map((q) => ({ id: q.id, lat: q.lat, lng: q.lng, name: q.name, emoji: meta(q).emoji }));
function real3D(p) { openReal({ lat: p.lat, lng: p.lng, title: p.name, emoji: meta(p).emoji, sub: p.offer || '', spots: spotsFor3D(), onPick: (s) => { const q = ALL.find((x) => x.id === s.id); if (q) openDetail(q); } }); }

// ---------- map ----------
const map = window.__map = new BayMap($('#map'), { onSelect: (p) => openDetail(p, true), onKiosk: () => openKiosk() });
const unlocated = () => ALL.filter((p) => p.lat == null && !(p.kind === 'restaurant' && GEO.towns.some((t) => t.n === p.city)));
const groupOf = (p) => (p.kind === 'wellness' ? p.cuisines[0] : { online: 'Online', delivery: 'Delivery', catering: 'Catering' }[p.kind] || 'Shops & products');
function openKiosk(filter = '') {
  const L = unlocated(), cats = [...new Set(L.map(groupOf))].sort(), pick = L.filter((p) => !filter || groupOf(p) === filter);
  openSheet(`<h2>🚐 They come to you</h2><p class="meta" style="margin:2px 0 0">Service businesses, delivery, catering and online shops — no storefront to pin.</p>
    <div class="chips scroll" style="margin:10px -16px 0"><button class="chip ${!filter ? 'on' : ''}" data-kf="">All ${L.length}</button>${cats.map((c) => `<button class="chip ${filter === c ? 'on' : ''}" data-kf="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="kiosklist">${pick.map(card).join('')}</div>`);
}
$('#panel').addEventListener('click', (e) => { const kf = e.target.closest('[data-kf]'); if (kf) openKiosk(kf.dataset.kf); });
$('#zIn').onclick = () => map.zoomAt(1.8, map.W / 2, map.H / 2);
$('#zOut').onclick = () => map.zoomAt(1 / 1.8, map.W / 2, map.H / 2);
$('#zHome').onclick = () => map.home();
function openMapList() {
  const [clat, clng] = map.centerLL(); let L = map.inView(), title = 'In this area';
  if (L.length < 3) { L = PLACES.filter((p) => p.lat != null).filter((p) => map.shown.has(p.id)); title = 'Nearest to the map center'; }
  const d = (p) => km([clat, clng], [p.lat, p.lng]) * 0.621;
  L = [...L].sort((a, b) => d(a) - d(b)).slice(0, 80);
  const town = map.nearestTown(...(() => { const [e, n] = map.unscr(map.W / 2, map.H / 2); return [e, n]; })());
  $('#mlTitle').textContent = title + (town && map.s > 0.07 ? ` · ${town.n}` : '');
  $('#mlSub').textContent = ` ${L.length} spot${L.length === 1 ? '' : 's'} · closest to the center first`;
  $('#mlGrid').innerHTML = L.map((p) => card(p).replace('<div class="offer">', `<div class="sub" style="margin-top:4px">📍 ${d(p).toFixed(1)} mi from map center</div><div class="offer">`)).join('');
  $('#mapList').hidden = false; $('#mapList').scrollTop = 0; $('#listBtn').classList.add('on'); map.stop();
}
function closeMapList() { $('#mapList').hidden = true; $('#listBtn').classList.remove('on'); map.start(); }
$('#listBtn').onclick = () => ($('#mapList').hidden ? openMapList() : closeMapList());
$('#mapBack').onclick = closeMapList;
$('#zReal').onclick = () => { const [lat, lng] = map.centerLL(); openReal({ lat, lng, title: 'Real 3D view', emoji: '🛰️', sub: 'Drag to spin · pinch to zoom', spots: spotsFor3D(), onPick: (s) => { const q = ALL.find((x) => x.id === s.id); if (q) openDetail(q, true); } }); };
$('#zMe').onclick = async () => { try { await locate(); map.focusLatLng(...S.me); } catch { toast('Location is off — allow it in your browser'); } };
$('#zNight').onclick = () => { map.night = map.night === 'auto' ? (map.isNight() ? 'day' : 'night') : map.night === 'day' ? 'night' : 'day'; map.dirty = true; toast(map.night === 'night' ? '🌙 Night mode' : '☀️ Day mode'); };
$('#mapCuisine').addEventListener('change', (e) => { const c = e.target.value; map.setShown((c === '__well' ? WELL : c === '__all' ? ALL : PLACES.filter((p) => !c || (p.cuisines || []).includes(c))).map((p) => p.id)); });
$('#mapTown').addEventListener('change', (e) => { if (e.target.value) map.focusTown(e.target.value); e.target.value = ''; });

// ---------- week ----------
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function renderWeek() {
  $('#dayChips').innerHTML = DAYS.map((d) => `<button class="chip ${S.days.includes(d) ? 'on' : ''}" data-d="${d}">${d}</button>`).join('');
  const rows = DAYS.filter((d) => S.days.includes(d)).map((d) => { const w = S.week[d], p = w && ALL.find((q) => q.id === w.id);
    return `<div class="day" data-day="${d}"><div class="dn">${d}</div><div class="bd" data-wa="open">${p ? `<b>${meta(p).emoji} ${esc(p.name)}</b><span class="meta">${esc(p.city)} · ${dealPill(p)} · ${esc((p.cuisines || [])[0] || '')}</span>` : '<span class="meta">— tap Plan it</span>'}</div>
      ${p ? `<button data-wa="lock" class="${w.lock ? 'on' : ''}" title="Keep">🔒</button><button data-wa="swap" title="Swap">🔄</button>` : ''}</div>`; });
  $('#weekOut').innerHTML = rows.join('') || '<p class="meta">Pick some nights above.</p>';
}
function planDay(d, used) {
  const L = filtered().filter((p) => p.kind === 'restaurant'); const usedP = Object.values(S.week).map((w) => ALL.find((q) => q.id === w.id)).filter(Boolean);
  const cu = new Set(usedP.flatMap((p) => p.cuisines || [])), towns = new Set(usedP.map((p) => p.city));
  const fresh = L.filter((p) => !used.has(p.id) && !(p.cuisines || []).some((c) => cu.has(c)) && !towns.has(p.city));
  const okCu = L.filter((p) => !used.has(p.id) && !(p.cuisines || []).some((c) => cu.has(c)));
  const p = weightedPick(fresh.length ? fresh : okCu.length ? okCu : L, used); if (p) { S.week[d] = { id: p.id, lock: false }; used.add(p.id); }
}
$('#dayChips').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const d = b.dataset.d; S.days = S.days.includes(d) ? S.days.filter((x) => x !== d) : [...S.days, d]; save(); renderWeek(); });
$('#planBtn').onclick = () => { for (const d of S.days) if (!S.week[d]?.lock) delete S.week[d]; const used = new Set(Object.values(S.week).map((w) => w.id)); for (const d of DAYS.filter((x) => S.days.includes(x))) if (!S.week[d]) planDay(d, used); save(); renderWeek(); };
$('#planClear').onclick = () => { S.week = {}; save(); renderWeek(); };
$('#weekOut').addEventListener('click', (e) => { const b = e.target.closest('[data-wa]'); if (!b) return; const d = b.closest('[data-day]').dataset.day, w = S.week[d];
  if (b.dataset.wa === 'lock') w.lock = !w.lock;
  else if (b.dataset.wa === 'swap') { const used = new Set(Object.values(S.week).map((x) => x.id)); delete S.week[d]; planDay(d, used); }
  else if (b.dataset.wa === 'open') { if (w) openDetail(ALL.find((q) => q.id === w.id)); return; }
  save(); renderWeek(); });

$('#weekToggle').onclick = () => { const b = $('#weekBox'); b.hidden = !b.hidden; $('#weekToggle').classList.toggle('on', !b.hidden); if (!b.hidden) { $('#askBox').hidden = true; $('#askToggle').classList.remove('on'); } };
$('#askToggle').onclick = () => { const b = $('#askBox'); b.hidden = !b.hidden; $('#askToggle').classList.toggle('on', !b.hidden); if (!b.hidden) { $('#weekBox').hidden = true; $('#weekToggle').classList.remove('on'); $('#askTxt').focus(); } };

// ---------- browse ----------
function renderBrowse() {
  const B = S.b, SRC = B.kind === 'food' ? PLACES.filter((p) => p.lat != null || p.kind === 'restaurant') : B.kind === 'wellness' ? WELL : unlocated();
  document.querySelectorAll('#bKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === B.kind));
  const towns = [...new Set(SRC.map((p) => p.city))].sort(), cus = [...new Set(SRC.flatMap((p) => p.cuisines || []))].sort();
  if (B.town && !towns.includes(B.town)) B.town = null; if (B.cuisine && !cus.includes(B.cuisine)) B.cuisine = null;
  $('#bTown').innerHTML = `<option value="">📍 Town</option>` + towns.map((t) => `<option ${B.town === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
  $('#bCuisine').innerHTML = `<option value="">${B.kind === 'food' ? '🍽️ Type' : '✨ Type'}</option>` + cus.map((c) => `<option ${B.cuisine === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  $('#bFav').classList.toggle('on', B.fav);
  const q = B.q.trim().toLowerCase();
  let L = SRC.filter((p) => (!B.town || p.city === B.town) && (!B.cuisine || (p.cuisines || []).includes(B.cuisine)) && (!B.fav || S.favs.has(p.id)) && (!q || [p.name, p.city, p.address, p.offer, ...(p.cuisines || []), ...(p.features || [])].join(' ').toLowerCase().includes(q)));
  const sorts = { az: (a, b) => a.name.localeCompare(b.name), pct: (a, b) => (b.pct || 0) - (a.pct || 0) || a.name.localeCompare(b.name), near: (a, b) => (dist(a) ?? 999) - (dist(b) ?? 999) };
  L.sort(sorts[B.sort]);
  $('#bCount').textContent = `${L.length} of ${SRC.length} ${B.kind === 'food' ? 'restaurants' : B.kind === 'wellness' ? 'wellness partners' : 'partners'}`;
  $('#bList').innerHTML = L.map(card).join('');
}
$('#bKind').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; S.b.kind = b.dataset.k; S.b.town = S.b.cuisine = null; renderBrowse(); });
$('#q').addEventListener('input', (e) => { S.b.q = e.target.value; renderBrowse(); });
$('#bTown').addEventListener('change', (e) => { S.b.town = e.target.value || null; renderBrowse(); });
$('#bCuisine').addEventListener('change', (e) => { S.b.cuisine = e.target.value || null; renderBrowse(); });
$('#bFav').addEventListener('click', () => { S.b.fav = !S.b.fav; renderBrowse(); });
$('#bSort').addEventListener('change', async (e) => { S.b.sort = e.target.value; if (S.b.sort === 'near' && !S.me) { try { await locate(); } catch { toast('Location is off'); } } renderBrowse(); });

// ---------- card ----------
const validThrough = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + 13, 1); return d; }; // bought March → good through April next year
function renderCard() {
  renderHdr();
  $('#buyMonth').value = S.buy; const end = validThrough(S.buy), last = new Date(end.getFullYear(), end.getMonth() + 1, 0), days = Math.ceil((last - new Date()) / 864e5);
  const endTxt = end.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('#cvValid').textContent = 'Valid through ' + endTxt; $('#cvLeft').textContent = days > 0 ? `${days} days left` : 'Expired';
  const start = new Date(+S.buy.slice(0, 4), +S.buy.slice(5, 7), 1);
  $('#renewNote').innerHTML = days <= 45 && days > 0 ? `<div class="renew">⏰ ${days} days left — <a href="https://bayareahoustonfoodlovers.com/the-card/" target="_blank" rel="noopener">renew your card</a> so there's no gap.</div>` : days <= 0 ? '<div class="renew">Your card has expired — <a href="https://bayareahoustonfoodlovers.com/the-card/" target="_blank" rel="noopener">get a new one</a>.</div>' : '';
  $('#validTxt').textContent = `Good from ${start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} through the end of ${endTxt}.`;
  const saved = S.visits.reduce((a, v) => a + v.saved, 0);
  $('#memberStats').innerHTML = `<div><b>${PLACES.filter((p) => p.kind === 'restaurant').length}</b><span>restaurants</span></div><div class="tap" data-perks="1"><b>${WELL.length}</b><span>wellness</span></div><div><b>${new Set(S.visits.map((v) => v.id)).size}</b><span>tried</span></div><div><b>$${saved.toFixed(0)}</b><span>saved</span></div>`;
  renderMemberExtras();
  $('#cvSave').textContent = `$${saved.toFixed(2)} saved`;
  $('#meterBar').style.width = Math.min(100, (saved / 30) * 100) + '%';
  $('#meterTxt').textContent = saved >= 30 ? `🎉 Paid for itself — $${(saved - 30).toFixed(2)} ahead.` : `$${(30 - saved).toFixed(2)} more in savings and the $30 card has paid for itself.`;
  const opts = [...ALL].sort((a, b) => a.name.localeCompare(b.name) || a.city.localeCompare(b.city)).map((p) => `<option value="${esc(p.id)}">${p.kind === 'wellness' ? '💆 ' : ''}${esc(p.name)} — ${esc(p.city)}${p.pct ? ` (${p.pct}%)` : ''}</option>`);
  const keep = $('#logPlace').value; $('#logPlace').innerHTML = opts.join(''); if (keep) $('#logPlace').value = keep;
  if (!$('#logDate').value) $('#logDate').value = new Date().toISOString().slice(0, 10);
  const tried = new Set(S.visits.map((v) => v.id)), rest = ALL.filter((p) => p.kind === 'restaurant' || p.kind === 'wellness');
  $('#stampCount').textContent = `${[...tried].length} of ${rest.length}`;
  const order = [...rest].sort((a, b) => (tried.has(b.id) - tried.has(a.id)) || a.name.localeCompare(b.name));
  $('#stamps').innerHTML = order.slice(0, Math.max(24, tried.size)).map((p) => `<div class="stamp ${tried.has(p.id) ? 'got' : ''}" title="${esc(p.name)}">${meta(p).emoji}<small>${esc(p.name)}</small></div>`).join('');
  $('#visits').innerHTML = S.visits.length ? [...S.visits].map((v, i) => [v, i]).reverse().map(([v, i]) => { const p = ALL.find((q) => q.id === v.id); return `<div class="visit"><span>${esc(v.date)} · <b>${esc(p ? p.name : v.name)}</b></span><span>$${v.bill.toFixed(2)} → saved <b>$${v.saved.toFixed(2)}</b> <button data-del="${i}" aria-label="Delete">✕</button></span></div>`; }).join('') : '<p class="meta">No visits yet. Log one after your next meal.</p>';
}
$('#buyMonth').addEventListener('change', (e) => { if (e.target.value) { S.buy = e.target.value; save(); renderCard(); } });
$('#logBtn').onclick = () => { const p = ALL.find((q) => q.id === $('#logPlace').value), bill = parseFloat($('#logBill').value); if (!p || !(bill > 0)) return toast('Pick a place and enter the bill');
  const saved = p.pct ? Math.round(bill * p.pct) / 100 : Math.round(bill * 100) / 100; S.visits.push({ id: p.id, name: p.name, date: $('#logDate').value, bill, saved }); save(); $('#logBill').value = ''; $('#logBox').hidden = true; renderCard(); toast(`Saved $${saved.toFixed(2)} at ${p.name} 🎉`); };
$('#visits').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (!b) return; S.visits.splice(+b.dataset.del, 1); save(); renderCard(); });
$('#exportBtn').onclick = () => { const blob = new Blob([JSON.stringify({ favs: [...S.favs], visits: S.visits, buy: S.buy, week: S.week }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bay-area-eats.json'; a.click(); };
$('#importIn').onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (j.favs) S.favs = new Set(j.favs); if (j.visits) S.visits = j.visits; if (j.buy) S.buy = j.buy; if (j.week) S.week = j.week; save(); renderAll(); toast('Imported'); } catch { toast('That file did not look right'); } };

// ---------- Living & Wellness perks (non-food partners) ----------
const PERK_CATS = ['Beauty & spa', 'Health & wellness', 'Fitness', 'Home services', 'Shopping', 'Travel, parties & events', 'Kids & family fun', 'Pets', 'Auto', 'Real estate & finance', 'Business services', 'Other'];
function renderPerks() {
  const by = {}; for (const p of WELL) (by[p.cuisines[0]] = by[p.cuisines[0]] || []).push(p);
  const best = Math.max(0, ...WELL.map((p) => p.pct || 0)), comes = WELL.filter((p) => !p.address).length;
  $('#perkSub').textContent = `${WELL.length} non-food partners · spas, fitness, home services, shops and more · ${comes} come to you`;
  $('#perkGrid').innerHTML = PERK_CATS.filter((c) => by[c]?.length).map((c) => { const m = meta({ cuisines: [c] }); return `<button class="perk" data-perk="${esc(c)}" style="--c:${m.color}"><span>${c === 'Other' ? '✨' : m.emoji}</span><b>${esc(c === 'Other' ? 'More perks' : c)}</b><em>${by[c].length}</em></button>`; }).join('');
}
function openPerks(cat = '', q = '') {
  const cats = PERK_CATS.filter((c) => WELL.some((p) => p.cuisines[0] === c)), ql = q.trim().toLowerCase();
  const L = WELL.filter((p) => (!cat || p.cuisines[0] === cat) && (!ql || [p.name, p.offer, p.city, p.cuisines[0]].join(' ').toLowerCase().includes(ql))).sort((a, b) => a.name.localeCompare(b.name));
  openSheet(`<h2>💆 ${esc(cat ? (cat === 'Other' ? 'More perks' : cat) : 'Living & Wellness perks')}</h2><p class="meta" style="margin:2px 0 8px">Non-food partners — each sets its own perk. Show your card or use the code in the offer.</p>
    <input class="search" id="perkQ" type="search" placeholder="Search perks…" value="${esc(q)}">
    <div class="chips scroll" style="margin:10px -16px 0"><button class="chip ${!cat ? 'on' : ''}" data-pc="">All ${WELL.length}</button>${cats.map((c) => `<button class="chip ${cat === c ? 'on' : ''}" data-pc="${esc(c)}">${esc(c === 'Other' ? 'More perks' : c)}</button>`).join('')}</div>
    <p class="meta" style="margin:10px 0 0">${L.length} partner${L.length === 1 ? '' : 's'}</p>
    <div class="kiosklist">${L.map(card).join('')}</div>`);
  const qi = $('#perkQ'); qi.addEventListener('input', () => { clearTimeout(qi._t); qi._t = setTimeout(() => { const pos = qi.selectionStart; openPerks(cat, qi.value); const n = $('#perkQ'); n.focus(); n.setSelectionRange(pos, pos); }, 250); });
  $('#panel').querySelectorAll('[data-pc]').forEach((b) => b.addEventListener('click', () => openPerks(b.dataset.pc, $('#perkQ').value)));
}
$('#perkGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-perk]'); if (b) openPerks(b.dataset.perk); });
$('#perksAll').onclick = () => openPerks();
$('#hdr').addEventListener('click', (e) => { if (e.target.closest('[data-perks]')) openPerks(); });

function renderMemberExtras() {
  renderPerks();
  const R = PLACES.filter((p) => p.kind === 'restaurant'), n = R.length || 1, pct = (f) => Math.round((R.filter(f).length / n) * 100);
  const rules = [
    ['👥', 'Guest limits', `${pct((p) => p.guests && p.guests <= 4)}% cap the discount at a set party size — usually up to 4 on one ticket`],
    ['🙋', 'Cardholder only', `${pct((p) => p.guests === 1)}% discount only the cardholder's own order`],
    ['🍷', 'Alcohol', `${pct((p) => (p.excludes || []).some((x) => /alcohol|drink/.test(x)))}% leave drinks out; others say "includes alcohol"`],
    ['🥡', 'To-go', `${pct((p) => (p.excludes || []).includes('to-go'))}% are dine-in only`],
    ['🏷️', 'Specials & combos', `${pct((p) => (p.excludes || []).some((x) => /special|other offers/.test(x)))}% won't stack with specials or other deals`],
    ['🔢', 'Codes', 'A few use a code at the kiosk, in their app or online — it\'s in the offer'],
  ];
  $('#ruleGrid').innerHTML = rules.map(([e, t, d]) => `<div><b>${e}</b><strong>${t}</strong><span>${d}</span></div>`).join('');
  const F = (DATA.featured || []).map((f) => ({ ...f, p: ALL.find((q) => q.id === f.id) }));
  $('#featuredBox').innerHTML = F.length ? `<h3 style="margin-top:18px">Featured partners</h3>` + F.map((f) => `<div class="feat" data-feat="${esc(f.id || '')}" data-url="${esc(f.url)}"><span style="font-size:28px">${f.p ? meta(f.p).emoji : '⭐'}</span><div><b>${esc(f.name)}</b><span class="meta">${esc(f.p?.offer || f.text || '')}${f.p ? ' · ' + esc(f.p.city) : ''}</span></div></div>`).join('') : '';
  $('#newsSec').hidden = !(DATA.news || []).length; $('#newsBox').innerHTML = (DATA.news || []).length ? `<div class="news">` + DATA.news.slice(0, 5).map((n) => `<a href="${esc(n.url)}" target="_blank" rel="noopener"><b>${esc(n.title)}</b><span>${new Date(n.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${esc(n.text)}</span></a>`).join('') + '</div>' : '';
}
$('#featuredBox').addEventListener('click', (e) => { const f = e.target.closest('[data-feat]'); if (!f) return; const p = ALL.find((q) => q.id === f.dataset.feat); if (p) openDetail(p); else window.open(f.dataset.url, '_blank'); });
$('#logOpen').onclick = () => { $('#logBox').hidden = !$('#logBox').hidden; };
$('#logPlace').addEventListener('change', () => { const p = ALL.find((q) => q.id === $('#logPlace').value); $('#logBill').placeholder = p && !p.pct ? 'Amount you saved ($)' : 'Bill before discount ($)'; });

// ---------- my card photo (kept on this device only, in IndexedDB) ----------
const idb = (() => { let dbp; const db = () => (dbp = dbp || new Promise((res, rej) => { const r = indexedDB.open('bae', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode), s = t.objectStore('kv'), q = fn(s); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
  return { get: (k) => tx('readonly', (s) => s.get(k)), set: (k, v) => tx('readwrite', (s) => s.put(v, k)), del: (k) => tx('readwrite', (s) => s.delete(k)) }; })();
const CARD = { front: null, back: null, urls: {} };
async function shrink(file) {   // make it a sharp but small JPEG, landscape
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null) || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  let w = img.width, h = img.height; const rot = h > w * 1.15, max = 1600, k = Math.min(1, max / Math.max(w, h));
  const cv = document.createElement('canvas'); cv.width = Math.round((rot ? h : w) * k); cv.height = Math.round((rot ? w : h) * k); const g = cv.getContext('2d');
  if (rot) { g.translate(cv.width, 0); g.rotate(Math.PI / 2); } g.drawImage(img, 0, 0, w * k, h * k);
  return new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.86));
}
async function loadCard() { try { CARD.front = await idb.get('cardFront'); CARD.back = await idb.get('cardBack'); } catch {} renderCardPhoto(); }
function urlFor(side) { const b = CARD[side]; if (!b) return null; if (!CARD.urls[side]) CARD.urls[side] = URL.createObjectURL(b); return CARD.urls[side]; }
function renderCardPhoto() {
  const has = !!CARD.front, vis = $('#cardVis');
  vis.classList.toggle('photo', has); vis.style.backgroundImage = has ? `url(${urlFor('front')})` : '';
  $('#showCard').hidden = !has; $('#addBack').hidden = !has; $('#rmCard').hidden = !has;
  $('#addFront').querySelector('span').textContent = has ? 'Retake' : 'Add my card'; $('#addBack').querySelector('span').textContent = CARD.back ? 'Retake back' : 'Add back';
  $('#cardNote').textContent = has ? 'Tap the card or 💳 Show card at the register. Saved on this phone only.' : 'Snap the front of your physical card once it arrives — it stays on this phone only.';
}
async function saveSide(side, file) {
  if (!file) return; try { const blob = await shrink(file); await idb.set(side === 'front' ? 'cardFront' : 'cardBack', blob); if (CARD.urls[side]) URL.revokeObjectURL(CARD.urls[side]); CARD.urls[side] = null; CARD[side] = blob; renderCardPhoto(); toast(side === 'front' ? 'Card saved 💳' : 'Back saved'); }
  catch { toast("Couldn't save that photo — try again"); }
}
$('#frontIn').onchange = (e) => { saveSide('front', e.target.files[0]); e.target.value = ''; };
$('#backIn').onchange = (e) => { saveSide('back', e.target.files[0]); e.target.value = ''; };
$('#rmCard').onclick = async () => { if (!confirm('Remove your card photos from this phone?')) return; await idb.del('cardFront'); await idb.del('cardBack'); Object.values(CARD.urls).forEach((u) => u && URL.revokeObjectURL(u)); Object.assign(CARD, { front: null, back: null, urls: {} }); renderCardPhoto(); toast('Removed'); };
let wake = null, scSide = 'front';
async function showCard() {
  if (!CARD.front) { show('card'); toast('Add a photo of your card first'); return; }
  scSide = 'front'; $('#scImg').src = urlFor('front'); $('#scFlip').hidden = !CARD.back; $('#scValid').textContent = $('#cvValid').textContent;
  $('#showcard').hidden = false; try { wake = await navigator.wakeLock?.request('screen'); } catch {}
}
function hideCard() { $('#showcard').hidden = true; try { wake?.release(); } catch {} wake = null; }
$('#showCard').onclick = showCard; $('#cardVis').addEventListener('click', () => CARD.front && showCard());
$('#scClose').onclick = hideCard;
$('#scTurn').onclick = async () => {   // turn the photo 180° and keep it that way
  const img = await createImageBitmap(CARD[scSide]); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d');
  g.translate(cv.width, cv.height); g.rotate(Math.PI); g.drawImage(img, 0, 0);
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.9)); await idb.set(scSide === 'front' ? 'cardFront' : 'cardBack', blob);
  if (CARD.urls[scSide]) URL.revokeObjectURL(CARD.urls[scSide]); CARD.urls[scSide] = null; CARD[scSide] = blob; $('#scImg').src = urlFor(scSide); renderCardPhoto();
}; $('#scFlip').onclick = () => { scSide = scSide === 'front' ? 'back' : 'front'; $('#scImg').src = urlFor(scSide); $('#scFlip').textContent = scSide === 'front' ? '↩️ Back' : '↩️ Front'; };
$('#showcard').addEventListener('click', (e) => { if (e.target.id === 'showcard') hideCard(); });

// ---------- ask ----------
fetch('/api/ask').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.ready) $('#askToggle').hidden = false; }).catch(() => {});
$('#askBtn').onclick = async () => {
  const want = $('#askTxt').value.trim(); if (!want) return; $('#askOut').innerHTML = '<p class="meta">Thinking…</p>';
  const list = PLACES.filter((p) => p.kind === 'restaurant').map((p) => `${p.name} | ${p.city} | ${(p.cuisines || []).join('/')} | ${p.offer}${p.excludes?.length ? ' | excludes ' + p.excludes.join(', ') : ''}`).join('\n');
  const prompt = `You help someone use the Bay Area Houston Food Lovers discount card. Pick the 3 best matches from ONLY this list for what they want. For each: name, town, one line why, and the card deal (mention exclusions that matter).\n\nWhat they want: ${want}\n\nCard spots (name | town | cuisine | deal):\n${list}`;
  try { const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) }); const j = await r.json(); $('#askOut').innerHTML = `<div class="ask-pick">${esc(j.text || j.error || 'No answer')}</div>`; }
  catch { $('#askOut').innerHTML = '<p class="meta">Could not reach Claude right now.</p>'; }
};

// ---------- tabs ----------
function show(v) {
  document.querySelectorAll('section.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  document.body.classList.toggle('mapmode', v === 'map');
  if (v === 'map') { map.resize(); if ($('#mapList').hidden) map.start(); } else map.stop();
  if (v === 'card') renderCard();
  history.replaceState(null, '', '#' + v); window.scrollTo({ top: 0 });
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v); });
$('#themeBtn').onclick = () => { const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'); const nx = cur === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = nx; store.set('theme', nx); };
if (store.get('theme', null)) document.documentElement.dataset.theme = store.get('theme');

function renderAll() { renderPick(); renderWeek(); renderBrowse(); renderCard(); }

// ---------- boot ----------
(async () => {
  try { DATA = await (await fetch('places.json', { cache: 'no-cache' })).json(); } catch { DATA = { places: [] }; }
  ALL = (DATA.places || []).map((p) => ({ ...p, cuisines: p.cuisines?.length ? p.cuisines : ['Restaurant'] }));
  PLACES = ALL.filter((p) => p.kind !== 'wellness'); WELL = ALL.filter((p) => p.kind === 'wellness');
  const rest = ALL.filter((p) => p.kind === 'restaurant'), towns = new Set(rest.map((p) => p.city));
  renderHdr = () => { const saved = S.visits.reduce((x, v) => x + v.saved, 0); $('#hdr').innerHTML = `<div><b>${rest.length}</b><span>restaurants</span></div><div class="tap" data-perks="1"><b>${WELL.length}</b><span>wellness</span></div><div><b>${towns.size}</b><span>towns</span></div><div><b>$${saved.toFixed(0)}</b><span>saved</span></div>`; }; renderHdr();
  $('#refreshed').textContent = DATA.refreshed ? 'updated ' + new Date(DATA.refreshed).toLocaleDateString() : 'starter list';
  const cus = [...new Set(rest.flatMap((p) => p.cuisines))].sort();
  $('#mapCuisine').innerHTML += cus.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#mapTown').innerHTML += [...towns].filter((t) => GEO.towns.some((q) => q.n === t)).sort().map((t) => `<option>${esc(t)}</option>`).join('');
  map.setPlaces(ALL); map.setShown(PLACES.map((p) => p.id)); map.unlocated = unlocated().length;
  renderAll(); loadCard();
  const h = location.hash.slice(1); if (['pick', 'map', 'browse', 'card'].includes(h)) show(h); if (h === 'week') $('#weekToggle').click();
  if (h === 'surprise') $('#pickBtn').click();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
