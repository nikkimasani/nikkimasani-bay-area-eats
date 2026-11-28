// Bay Area Eats — where to use the Bay Area Houston Food Lovers card.
import { BayMap } from './map.js';
import { GEO } from './geo.js';
import { meta, esc, hash, mapsLink } from './meta.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('bae_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bae_' + k, JSON.stringify(v)); } catch {} },
};
const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), 2200); };

let ALL = [], PLACES = [], WELL = [], DATA = {};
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

// ---------- cards ----------
const guestTxt = (p) => (p.guests == null ? null : p.guests === 1 ? 'cardholder only' : `up to ${p.guests} guests`);
function spotCard(p, cls = 'spot') {
  const m = meta(p), d = dist(p), visits = S.visits.filter((v) => v.id === p.id).length, partyWarn = p.kind === 'restaurant' && p.guests && S.party > p.guests;
  const kindTxt = { online: '🌐 Online', delivery: '🚚 Delivery', catering: '🎉 Catering' }[p.kind];
  const where = kindTxt || `${esc(p.city)}${d != null && p.lat != null ? ` · ${d.toFixed(1)} mi` : ''}${p.kind === 'wellness' ? ' · 💆 Living & Wellness' : ''}`;
  const tel = p.phone ? 'tel:' + p.phone.replace(/[^\d+]/g, '') : null;
  return `<article class="${cls}" data-id="${esc(p.id)}">
    <div class="top"><div class="em" style="background:${m.color}22">${m.emoji}</div>
      <div><div class="nm">${esc(p.name)}${p.featured ? '<span class="badge">★ Featured</span>' : ''}</div><div class="ct">${where}${p.price ? ' · ' + esc(p.price) : ''}${visits ? ` · ✓ ${visits}×` : ''}</div></div>
      ${p.pct ? `<span class="pct">${p.pct}%</span>` : '<span class="pct" style="background:var(--accent)">perk</span>'}</div>
    <div class="offer">${esc(p.offer || 'Card discount — see listing')}</div>
    ${p.minimum ? `<div class="ex">$${p.minimum} minimum purchase</div>` : ''}
    ${(p.excludes || []).length ? `<div class="ex">Excludes: ${esc(p.excludes.join(', '))}</div>` : ''}
    ${partyWarn ? `<div class="warnline">Heads up: the discount covers ${guestTxt(p)} — you're ${S.party}.</div>` : ''}
    ${p.highlight ? `<div class="meta">✨ ${esc(p.highlight)}</div>` : ''}
    <div class="tags">${(p.cuisines || []).map((c) => `<span class="tag">${esc(c)}</span>`).join('')}${(p.features || []).map((f) => `<span class="tag">${/dog/i.test(f) ? '🐕' : /bar/i.test(f) ? '🍸' : /patio|outdoor/i.test(f) ? '🌤️' : /kid/i.test(f) ? '🧒' : '•'} ${esc(f)}</span>`).join('')}${p.approx && p.kind === 'restaurant' ? '<span class="tag" title="Map spot is approximate">≈ map pin</span>' : ''}</div>
    <div class="acts">
      ${p.lat != null || p.kind === 'restaurant' ? `<button data-act="map">🗺️ Map</button>` : ''}
      ${mapsLink(p) ? `<a href="${mapsLink(p)}" target="_blank" rel="noopener">🧭 Go</a>` : ''}
      ${tel ? `<a href="${tel}">📞 Call</a>` : ''}
      ${p.menu ? `<a href="${esc(p.menu)}" target="_blank" rel="noopener">📋 Menu</a>` : ''}
      ${p.reserve ? `<a href="${esc(p.reserve)}" target="_blank" rel="noopener">📅 Book</a>` : ''}
      ${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">🌐 Site</a>` : ''}
      <a href="${esc(p.url)}" target="_blank" rel="noopener">📄 Listing</a>
      <button data-act="fav" class="fav ${S.favs.has(p.id) ? 'on' : ''}">${S.favs.has(p.id) ? '❤️' : '🤍'}</button>
      <button data-act="log">✓ Log</button>
    </div></article>`;
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]'); if (!b) return; const card = b.closest('[data-id]'); if (!card) return; const p = ALL.find((q) => q.id === card.dataset.id); if (!p) return;
  const act = b.dataset.act;
  if (act === 'map') { show('map'); setTimeout(() => map.focus(p.id), 60); }
  else if (act === 'fav') { S.favs.has(p.id) ? S.favs.delete(p.id) : S.favs.add(p.id); save(); b.classList.toggle('on'); b.textContent = S.favs.has(p.id) ? '❤️' : '🤍'; }
  else if (act === 'log') { show('card'); $('#logPlace').value = p.id; $('#logBill').focus(); }
});

// ---------- pick ----------
function filtered() {
  let L = PLACES.filter((p) => !S.areas.size || S.areas.has(p.city));
  for (const x of EXTRAS) if (S.extras.has(x.id)) L = L.filter(x.f);
  if (S.mood) { const m = MOODS.find((q) => q.id === S.mood); if (m) L = L.filter(m.f); }
  return L;
}
function renderPick() {
  $('#moods').innerHTML = MOODS.map((m) => `<button data-m="${m.id}" class="${S.mood === m.id ? 'on' : ''}"><b>${m.e}</b>${m.t}</button>`).join('');
  const towns = [...new Set(PLACES.filter((p) => p.kind === 'restaurant').map((p) => p.city))].sort();
  $('#areaChips').innerHTML = towns.map((t) => `<button class="chip ${S.areas.has(t) ? 'on' : ''}" data-a="${esc(t)}">${esc(t)}</button>`).join('');
  $('#partyChips').innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<button class="chip ${S.party === n ? 'on' : ''}" data-p="${n}">${n === 6 ? '6+' : n}</button>`).join('');
  $('#extraChips').innerHTML = EXTRAS.map((x) => `<button class="chip ${S.extras.has(x.id) ? 'on' : ''}" data-x="${x.id}">${x.t}</button>`).join('');
  $('#filtSum').textContent = `${S.areas.size ? [...S.areas].join(', ') : 'Anywhere'} · party of ${S.party === 6 ? '6+' : S.party}${S.extras.size ? ` · ${S.extras.size} extra` : ''}`;
  const L = filtered(); const sorted = S.me ? [...L].sort((a, b) => (dist(a) ?? 999) - (dist(b) ?? 999)) : L;
  $('#matchCount').textContent = `${L.length} card spot${L.length === 1 ? '' : 's'} match`;
  $('#matches').innerHTML = sorted.slice(0, 60).map((p) => spotCard(p)).join('');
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
  $('#pickOut').innerHTML = p ? spotCard(p, 'spot hero') : '<p class="meta" style="margin-top:12px">Nothing matches — loosen a filter or pick another mood.</p>';
});
$('#nearBtn').addEventListener('click', async () => { try { toast('Finding you…'); await locate(); renderPick(); renderBrowse(); toast('Sorted by distance'); } catch { toast('Location is off — allow it in your browser'); } });

// ---------- map ----------
const map = window.__map = new BayMap($('#map'), { onSelect: (p) => openSheet(p), onKiosk: () => openKiosk() });
const unlocated = () => ALL.filter((p) => p.lat == null && !(p.kind === 'restaurant' && GEO.towns.some((t) => t.n === p.city)));
function openKiosk(filter = '') {
  const L = unlocated(), cats = [...new Set(L.map((p) => p.kind === 'wellness' ? p.cuisines[0] : { online: 'Online', delivery: 'Delivery', catering: 'Catering' }[p.kind] || 'Shops & products'))].sort();
  const pick = L.filter((p) => !filter || (p.kind === 'wellness' ? p.cuisines[0] : { online: 'Online', delivery: 'Delivery', catering: 'Catering' }[p.kind] || 'Shops & products') === filter);
  const el = $('#sheet'); el.hidden = false; $('#mapHint').style.opacity = 0;
  el.innerHTML = `<button class="x" aria-label="Close">✕</button><h3 style="margin-top:0">🚐 Partners that come to you</h3><p class="meta" style="margin-top:-4px">Service businesses, delivery, catering and online shops — no storefront to pin, so they live here.</p>
    <div class="chips scroll" style="margin:8px 0"><button class="chip ${!filter ? 'on' : ''}" data-kf="">All ${L.length}</button>${cats.map((c) => `<button class="chip ${filter === c ? 'on' : ''}" data-kf="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="kiosklist">${pick.map((p) => spotCard(p, 'spot')).join('')}</div>`;
}
function openSheet(p) { const el = $('#sheet'); el.hidden = false; el.innerHTML = `<button class="x" aria-label="Close">✕</button>` + spotCard(p, 'spot').replace('class="spot"', 'class="spot" style="border:0;box-shadow:none;padding:0"'); $('#mapHint').style.opacity = 0; el.querySelector('[data-act=map]')?.remove(); }
$('#sheet').addEventListener('click', (e) => { const kf = e.target.closest('[data-kf]'); if (kf) return openKiosk(kf.dataset.kf); if (e.target.closest('.x')) { $('#sheet').hidden = true; map.sel = null; map.dirty = true; } });
$('#zIn').onclick = () => map.zoomAt(1.8, map.W / 2, map.H / 2);
$('#zOut').onclick = () => map.zoomAt(1 / 1.8, map.W / 2, map.H / 2);
$('#zHome').onclick = () => map.home();
$('#zMe').onclick = async () => { try { await locate(); map.focusLatLng(...S.me); } catch { toast('Location is off — allow it in your browser'); } };
$('#zNight').onclick = () => { map.night = map.night === 'auto' ? (map.isNight() ? 'day' : 'night') : map.night === 'day' ? 'night' : 'day'; map.dirty = true; toast(map.night === 'night' ? '🌙 Night mode' : '☀️ Day mode'); };
$('#mapCuisine').addEventListener('change', (e) => { const c = e.target.value; map.setShown((c === '__well' ? WELL : c === '__all' ? ALL : PLACES.filter((p) => !c || (p.cuisines || []).includes(c))).map((p) => p.id)); });
$('#mapTown').addEventListener('change', (e) => { if (e.target.value) map.focusTown(e.target.value); e.target.value = ''; });

// ---------- week ----------
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function renderWeek() {
  $('#dayChips').innerHTML = DAYS.map((d) => `<button class="chip ${S.days.includes(d) ? 'on' : ''}" data-d="${d}">${d}</button>`).join('');
  const rows = DAYS.filter((d) => S.days.includes(d)).map((d) => { const w = S.week[d], p = w && ALL.find((q) => q.id === w.id);
    return `<div class="day" data-day="${d}"><div class="dn">${d}</div><div class="bd">${p ? `<b>${meta(p).emoji} ${esc(p.name)}</b><span class="meta">${esc(p.city)} · ${p.pct}% · ${esc((p.cuisines || []).join(', '))}</span>` : '<span class="meta">— tap Plan my week</span>'}</div>
      ${p ? `<button data-wa="lock" class="${w.lock ? 'on' : ''}" title="Keep">🔒</button><button data-wa="swap" title="Swap">🔄</button><button data-wa="open" title="Details">›</button>` : ''}</div>`; });
  $('#weekOut').innerHTML = rows.join('') || '<p class="meta">Pick some days above.</p>';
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
  else if (b.dataset.wa === 'open') { show('map'); setTimeout(() => map.focus(w.id), 60); return; }
  save(); renderWeek(); });

// ---------- browse ----------
function renderBrowse() {
  const B = S.b, SRC = B.kind === 'food' ? PLACES : B.kind === 'wellness' ? WELL : ALL;
  document.querySelectorAll('#bKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === B.kind));
  const towns = [...new Set(SRC.map((p) => p.city))].sort(), cus = [...new Set(SRC.flatMap((p) => p.cuisines || []))].sort();
  $('#bTown').innerHTML = towns.map((t) => `<button class="chip ${B.town === t ? 'on' : ''}" data-bt="${esc(t)}">${esc(t)} <small>${SRC.filter((p) => p.city === t).length}</small></button>`).join('');
  $('#bCuisine').innerHTML = cus.map((c) => `<button class="chip ${B.cuisine === c ? 'on' : ''}" data-bc="${esc(c)}">${(meta({ cuisines: [c] }).emoji)} ${esc(c)}</button>`).join('');
  $('#bMisc').innerHTML = `<button class="chip ${B.fav ? 'on' : ''}" data-bf="1">❤️ Favorites</button>`;
  const q = B.q.trim().toLowerCase();
  let L = SRC.filter((p) => (!B.town || p.city === B.town) && (!B.cuisine || (p.cuisines || []).includes(B.cuisine)) && (!B.fav || S.favs.has(p.id)) && (!q || [p.name, p.city, p.address, p.offer, ...(p.cuisines || []), ...(p.features || [])].join(' ').toLowerCase().includes(q)));
  const sorts = { az: (a, b) => a.name.localeCompare(b.name), pct: (a, b) => (b.pct || 0) - (a.pct || 0) || a.name.localeCompare(b.name), near: (a, b) => (dist(a) ?? 999) - (dist(b) ?? 999), town: (a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name) };
  L.sort(sorts[B.sort]);
  $('#bCount').textContent = `${L.length} of ${SRC.length}`;
  $('#bList').innerHTML = L.map((p) => spotCard(p)).join('');
}
$('#bKind').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; S.b.kind = b.dataset.k; S.b.town = S.b.cuisine = null; renderBrowse(); });
$('#q').addEventListener('input', (e) => { S.b.q = e.target.value; renderBrowse(); });
$('#bSort').addEventListener('change', async (e) => { S.b.sort = e.target.value; if (S.b.sort === 'near' && !S.me) { try { await locate(); } catch { toast('Location is off'); } } renderBrowse(); });
document.querySelector('#v-browse').addEventListener('click', (e) => { const t = e.target.closest('[data-bt]'), c = e.target.closest('[data-bc]'), f = e.target.closest('[data-bf]');
  if (t) S.b.town = S.b.town === t.dataset.bt ? null : t.dataset.bt; else if (c) S.b.cuisine = S.b.cuisine === c.dataset.bc ? null : c.dataset.bc; else if (f) S.b.fav = !S.b.fav; else return; renderBrowse(); });

// ---------- card ----------
const validThrough = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + 13, 1); return d; }; // bought March → good through April next year
function renderCard() {
  $('#buyMonth').value = S.buy; const end = validThrough(S.buy), last = new Date(end.getFullYear(), end.getMonth() + 1, 0), days = Math.ceil((last - new Date()) / 864e5);
  const endTxt = end.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('#cvValid').textContent = 'Valid through ' + endTxt; $('#cvLeft').textContent = days > 0 ? `${days} days left` : 'Expired';
  const start = new Date(+S.buy.slice(0, 4), +S.buy.slice(5, 7), 1);
  $('#renewNote').innerHTML = days <= 45 && days > 0 ? `<div class="renew">⏰ ${days} days left — <a href="https://bayareahoustonfoodlovers.com/the-card/" target="_blank" rel="noopener">renew your card</a> so there's no gap.</div>` : days <= 0 ? '<div class="renew">Your card has expired — <a href="https://bayareahoustonfoodlovers.com/the-card/" target="_blank" rel="noopener">get a new one</a>.</div>' : '';
  $('#validTxt').textContent = `Good from ${start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} through the end of ${endTxt}.`;
  const saved = S.visits.reduce((a, v) => a + v.saved, 0);
  $('#memberStats').innerHTML = `<div><b>${PLACES.filter((p) => p.kind === 'restaurant').length}</b><span>restaurants</span></div><div><b>${WELL.length}</b><span>wellness</span></div><div><b>${new Set(S.visits.map((v) => v.id)).size}</b><span>tried</span></div><div><b>$${saved.toFixed(0)}</b><span>saved</span></div>`;
  renderMemberExtras();
  $('#cvSave').textContent = `$${saved.toFixed(2)} saved`;
  $('#meterBar').style.width = Math.min(100, (saved / 30) * 100) + '%';
  $('#meterTxt').textContent = saved >= 30 ? `🎉 Paid for itself — $${(saved - 30).toFixed(2)} ahead.` : `$${(30 - saved).toFixed(2)} more in savings and the $30 card has paid for itself.`;
  const opts = [...ALL].sort((a, b) => a.name.localeCompare(b.name) || a.city.localeCompare(b.city)).map((p) => `<option value="${esc(p.id)}">${p.kind === 'wellness' ? '💆 ' : ''}${esc(p.name)} — ${esc(p.city)}${p.pct ? ` (${p.pct}%)` : ''}</option>`);
  const keep = $('#logPlace').value; $('#logPlace').innerHTML = opts.join(''); if (keep) $('#logPlace').value = keep;
  if (!$('#logDate').value) $('#logDate').value = new Date().toISOString().slice(0, 10);
  const tried = new Set(S.visits.map((v) => v.id)), rest = ALL.filter((p) => p.kind === 'restaurant' || p.kind === 'wellness');
  $('#stampCount').textContent = `— ${[...tried].length} of ${rest.length} tried`;
  const order = [...rest].sort((a, b) => (tried.has(b.id) - tried.has(a.id)) || a.name.localeCompare(b.name));
  $('#stamps').innerHTML = order.slice(0, Math.max(24, tried.size)).map((p) => `<div class="stamp ${tried.has(p.id) ? 'got' : ''}" title="${esc(p.name)}">${meta(p).emoji}<small>${esc(p.name)}</small></div>`).join('');
  $('#visits').innerHTML = S.visits.length ? [...S.visits].map((v, i) => [v, i]).reverse().map(([v, i]) => { const p = ALL.find((q) => q.id === v.id); return `<div class="visit"><span>${esc(v.date)} · <b>${esc(p ? p.name : v.name)}</b></span><span>$${v.bill.toFixed(2)} → saved <b>$${v.saved.toFixed(2)}</b> <button data-del="${i}" aria-label="Delete">✕</button></span></div>`; }).join('') : '<p class="meta">No visits yet. Log one after your next meal.</p>';
}
$('#buyMonth').addEventListener('change', (e) => { if (e.target.value) { S.buy = e.target.value; save(); renderCard(); } });
$('#logBtn').onclick = () => { const p = ALL.find((q) => q.id === $('#logPlace').value), bill = parseFloat($('#logBill').value); if (!p || !(bill > 0)) return toast('Pick a place and enter the bill');
  const saved = p.pct ? Math.round(bill * p.pct) / 100 : Math.round(bill * 100) / 100; S.visits.push({ id: p.id, name: p.name, date: $('#logDate').value, bill, saved }); save(); $('#logBill').value = ''; renderCard(); toast(`Saved $${saved.toFixed(2)} at ${p.name} 🎉`); };
$('#visits').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (!b) return; S.visits.splice(+b.dataset.del, 1); save(); renderCard(); });
$('#exportBtn').onclick = () => { const blob = new Blob([JSON.stringify({ favs: [...S.favs], visits: S.visits, buy: S.buy, week: S.week }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bay-area-eats.json'; a.click(); };
$('#importIn').onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (j.favs) S.favs = new Set(j.favs); if (j.visits) S.visits = j.visits; if (j.buy) S.buy = j.buy; if (j.week) S.week = j.week; save(); renderAll(); toast('Imported'); } catch { toast('That file did not look right'); } };

function renderMemberExtras() {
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
  $('#featuredBox').innerHTML = F.length ? `<h3>Featured partners</h3>` + F.map((f) => `<div class="feat" data-feat="${esc(f.id || '')}" data-url="${esc(f.url)}"><span style="font-size:28px">${f.p ? meta(f.p).emoji : '⭐'}</span><div><b>${esc(f.name)}</b><span class="meta">${esc(f.p?.offer || f.text || '')}${f.p ? ' · ' + esc(f.p.city) : ''}</span></div></div>`).join('') : '';
  $('#newsBox').innerHTML = (DATA.news || []).length ? `<h3>The BAHFL Buzz</h3><div class="news">` + DATA.news.slice(0, 5).map((n) => `<a href="${esc(n.url)}" target="_blank" rel="noopener"><b>${esc(n.title)}</b><span>${new Date(n.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${esc(n.text)}</span></a>`).join('') + '</div>' : '';
}
$('#featuredBox').addEventListener('click', (e) => { const f = e.target.closest('[data-feat]'); if (!f) return; if (f.dataset.feat) { show('map'); setTimeout(() => map.focus(f.dataset.feat), 60); } else window.open(f.dataset.url, '_blank'); });
$('#logPlace').addEventListener('change', () => { const p = ALL.find((q) => q.id === $('#logPlace').value); $('#logBill').placeholder = p && !p.pct ? 'Amount you saved ($)' : 'Bill before discount ($)'; });

// ---------- ask ----------
fetch('/api/ask').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.ready) $('#askTab').hidden = false; }).catch(() => {});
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
  if (v === 'map') { map.resize(); map.start(); } else map.stop();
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
  $('#hdr').innerHTML = `<span><b>${rest.length}</b> restaurants</span><span><b>${WELL.length}</b> wellness</span><span><b>${towns.size}</b> towns</span><span>up to <b>${Math.max(0, ...rest.map((p) => p.pct || 0))}%</b> off food</span><span>💳 <b>$30</b>/yr</span>`;
  if (DATA.seed) { const n = $('#seedNote'); n.hidden = false; n.textContent = `Showing the first ${ALL.length} listings. The full card list (300+ spots) fills in after the first daily refresh.`; }
  $('#refreshed').textContent = DATA.refreshed ? 'updated ' + new Date(DATA.refreshed).toLocaleDateString() : 'starter list';
  const cus = [...new Set(rest.flatMap((p) => p.cuisines))].sort();
  $('#mapCuisine').innerHTML += cus.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#mapTown').innerHTML += [...towns].filter((t) => GEO.towns.some((q) => q.n === t)).sort().map((t) => `<option>${esc(t)}</option>`).join('');
  map.setPlaces(ALL); map.setShown(PLACES.map((p) => p.id)); map.unlocated = unlocated().length;
  renderAll();
  const h = location.hash.slice(1); if (['pick', 'map', 'week', 'browse', 'card', 'ask'].includes(h)) show(h);
  if (h === 'surprise') $('#pickBtn').click();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
