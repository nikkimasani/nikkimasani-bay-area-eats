// Pulls every card spot from bayareahoustonfoodlovers.com and writes public/places.json.
// Node 20+, no dependencies. Run: node scripts/refresh.mjs   (GitHub Actions runs it daily)
//
// 1. Finds every listing URL three ways (WordPress REST API, WP sitemap, the All Restaurants page and its pages).
// 2. Reads each listing page for the address, card offer, guest limit, exclusions, website and cuisine tags.
// 3. Geocodes new addresses with the free US Census geocoder (falls back to OpenStreetMap Nominatim) and caches them.
// 4. Applies hand fixes from data/overrides.json, then writes public/places.json and data/refresh-report.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { GEO } from '../public/geo.js';

const SITE = 'https://bayareahoustonfoodlovers.com';
const UA = 'BayAreaEats/1.0 (personal card companion; github.com/nikkimasani)';
const OUT = 'public/places.json', CACHE = 'data/geocode-cache.json', OVR = 'data/overrides.json', REPORT = 'data/refresh-report.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
async function get(url, type = 'text', tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: { 'user-agent': UA, accept: type === 'json' ? 'application/json' : 'text/html,*/*' } });
      if (r.status === 404 || r.status === 400) return null; if (!r.ok) throw new Error(r.status); return type === 'json' ? { body: await r.json(), headers: r.headers } : await r.text(); }
    catch (e) { if (i === tries - 1) { console.warn('  ✗', url, e.message); return null; } await sleep(1500 * (i + 1)); }
  }
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', frac12: '½' };
const decode = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z0-9]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const strip = (html) => decode(String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|span)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const slugOf = (u) => (String(u).match(/\/restaurant\/([^/?#]+)/) || [])[1];
const title = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

const TOWNS = ['League City', 'Webster', 'Houston', 'Clear Lake', 'Texas City', 'Deer Park', 'Kemah', 'Seabrook', 'Friendswood', 'La Marque', 'Pearland', 'Galveston', 'Alvin', 'Dickinson', 'La Porte', 'Pasadena', 'Baytown', 'Nassau Bay', 'Santa Fe', 'Hitchcock', 'El Lago', 'Taylor Lake Village', 'Shoreacres', 'Clear Lake Shores', 'San Leon', 'Bacliff', 'Manvel', 'Angleton', 'Lake Jackson', 'Crystal Beach', 'Tiki Island', 'Jamaica Beach', 'South Houston', 'Seabrook', 'Kemah'];
const NOT_CUISINE = new Set(['restaurant', 'restaurants', 'all', 'uncategorized', 'featured', 'new', 'card', 'participating', 'catering', 'online', 'delivery', ...TOWNS.map((t) => t.toLowerCase())]);

// ---------- 1. find listings ----------
async function fromRest() {
  const out = new Map();
  for (let page = 1; page < 30; page++) {
    const r = await get(`${SITE}/wp-json/wp/v2/restaurant?per_page=100&page=${page}&_embed=wp:term`, 'json'); if (!r || !Array.isArray(r.body) || !r.body.length) break;
    for (const it of r.body) {
      const terms = (it._embedded?.['wp:term'] || []).flat().filter(Boolean).map((t) => ({ tax: t.taxonomy, name: decode(t.name) }));
      for (const c of it.class_list || []) { const m = String(c).match(/^([a-z_-]+?)-(.+)$/); if (m && !['post', 'type', 'status', 'format', 'hentry', 'has'].includes(m[1])) terms.push({ tax: m[1], name: title(m[2].replace(/-/g, ' ')), weak: true }); }
      out.set(it.slug, { slug: it.slug, link: it.link, name: decode(it.title?.rendered), html: it.content?.rendered || '', acf: it.acf || it.meta || null, terms });
    }
    const pages = +(r.headers.get('x-wp-totalpages') || 1); console.log(`  REST page ${page}/${pages}: ${r.body.length}`); if (page >= pages) break;
  }
  return out;
}
async function fromSitemap() {
  const urls = new Set();
  const idx = (await get(`${SITE}/wp-sitemap.xml`)) || (await get(`${SITE}/sitemap_index.xml`)) || '';
  const maps = [...idx.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => /restaurant/i.test(u));
  for (const m of maps.length ? maps : [`${SITE}/wp-sitemap-posts-restaurant-1.xml`, `${SITE}/restaurant-sitemap.xml`]) {
    const x = await get(m); if (!x) continue; for (const mm of x.matchAll(/<loc>([^<]+)<\/loc>/g)) if (slugOf(mm[1])) urls.add(mm[1].trim());
  }
  return urls;
}
async function fromDirectory() {
  const urls = new Set(), seen = new Set(), queue = [`${SITE}/all-restaurants/`];
  while (queue.length && seen.size < 60) {
    const u = queue.shift(); if (seen.has(u)) continue; seen.add(u); const h = await get(u); if (!h) continue;
    for (const m of h.matchAll(/href="([^"]*\/restaurant\/[^"#?]+)"/g)) urls.add(new URL(decode(m[1]), SITE).href);
    for (const m of h.matchAll(/href="([^"]*(?:\/all-restaurants\/page\/\d+\/?|\/all-restaurants\/?\?e-page-[a-z0-9]+=\d+)[^"]*)"/gi)) queue.push(new URL(decode(m[1]), SITE).href);
    await sleep(400);
  }
  return urls;
}

// ---------- structured fields the site keeps for every listing (Advanced Custom Fields) ----------
function fromAcf(a) {
  if (!a) return {}; const b = a.business_address && typeof a.business_address === 'object' ? a.business_address : null;
  const street = b && [b.street_number, b.street_name_short || b.street_name].filter(Boolean).join(' ');
  const address = b ? (street ? `${street}, ${b.city || ''}, ${b.state_short || 'TX'} ${b.post_code || ''}`.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim() : (b.address || '').replace(/,\s*USA$/, '')) : null;
  const ok = b && b.lat > 28.5 && b.lat < 30.5 && b.lng < -94 && b.lng > -96;
  const clean = (h) => decode(String(h || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() || null;
  const url = (u) => (typeof u === 'string' && /^https?:/.test(u) ? u : null);
  return { address: address || null, lat: ok ? +(+b.lat).toFixed(6) : null, lng: ok ? +(+b.lng).toFixed(6) : null, city: b?.city || null, phone: a.business_number || null, website: url(a.business_website),
    offer: clean(a.discount_description) || clean(a.discount), price: a.price_range || null, features: Array.isArray(a.features) && a.features.length ? a.features : null, menu: url(a.menu_url), reserve: url(a.reservations_link), highlight: clean(a.monthly_highlight_excerpt) };
}
const WELL_CATS = [
  ['Beauty & spa', /spa\b|salon|hair|nail|brow|lash|esthetic|facial|skin|laser|med ?spa|inject|botox|beauty|wax|tans?\b|tanning|spray tan|barber|massage|cosmetic|tattoo|\bink\b|makeup|glam/i],
  ['Health & wellness', /health|wellness|chiro|dental|dentist|whiten|clinic|therapy|\bpt\b|physical therap|iv\b|nutrition|medical|vision|optom|restorative|longevity|counsel|pharmacy|doctor|md\b|ultrasound|sauna|cryo|float|acupunct/i],
  ['Fitness', /fitness|pilates|yoga|gym|crossfit|sweat|training|muscle|boxing|martial|dance|cycle|barre|swim/i],
  ['Home services', /a\/c|\bair\b|heat|plumb|roof|pest|electric|clean(?!se)|pool|lawn|landscap|handyman|construct|remodel|garage|window|floor|paint|moving|storage|hvac|solar|fence|laundry|palapa|patio|outdoor living|watch|repair/i],
  ['Travel, parties & events', /travel|cruise|vacation|condo|beach house|stay|selfie|photo ?booth|balloon|party|event|\bdj\b|limo|rental|venue|bounce|catering/i],
  ['Shopping', /boutique|jewel|bead|bauble|shop|store|gift|market|bubbly|wine|florist|apparel|clothing|furniture/i],
  ['Real estate & finance', /realt|real estate|realty|mortgage|insurance|loan|financ|tax|bank|broker|title/i],
  ['Kids & family fun', /zoo|sports|camp|kids|play|museum|tour|escape|bowling|golf|fishing|charter|boat/i],
  ['Pets', /\bpets?\b|vet|groom|dog|cat\b|animal/i], ['Auto', /auto|car\b|tire|detail|collision|mechanic|oil/i],
  ['Business services', /strateg|marketing|print|postal|ship|consult|design|photo|women in business|legal|law/i]];
const wellCat = (name, offer = '') => (WELL_CATS.find(([, re]) => re.test(name)) || WELL_CATS.find(([, re]) => re.test(offer)) || ['Other'])[0];
async function fetchType(type) {
  const out = [];
  for (let page = 1; page < 20; page++) { const r = await get(`${SITE}/wp-json/wp/v2/${type}?per_page=100&page=${page}`, 'json'); if (!r || !Array.isArray(r.body) || !r.body.length) break; out.push(...r.body); if (page >= +(r.headers.get('x-wp-totalpages') || 1)) break; }
  return out;
}

// ---------- 2. read a listing ----------
const CU_FIX = { 'tex mex': 'Tex-Mex', bbq: 'BBQ', 'bar-b-que': 'BBQ', barbecue: 'BBQ', 'coffee shop': 'Coffee', 'sports bar': 'Sports Bar' };
const normCuisines = (list) => { const seen = new Set(), out = []; for (const c of list) { const n = CU_FIX[c.toLowerCase()] || c.replace(/\b\w/g, (m) => m.toUpperCase()); if (!seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(n); } } return out.slice(0, 4); };
const ADDR = /\b\d{2,6}[A-Za-z]?(?:\s?½)?\s+[^\n,<]{3,60}?,\s*(?:(?:Suite|Ste\.?|#|Unit|Bldg)\s*[\w-]+,\s*)?[A-Za-z .']{3,30},\s*(?:TX|Texas)\s*\d{5}\b/;
function parseListing(slug, html, rest) {
  const text = strip(rest?.html ? rest.html + '\n' + html : html);
  const og = (p) => decode((html.match(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`, 'i')) || [])[1] || '');
  let name = rest?.name || decode(strip((html.match(/premium-maps-info-title'>([^<]+)</) || [])[1] || '')) || decode(strip((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '')) || og('title').replace(/\s*[-|–].*$/, '');
  // the listing's map widget has the exact Google pin, address, website and phone
  const pin = html.match(/premium-pin[^>]*?data-lng="(-?[\d.]+)"[^>]*?data-lat="(-?[\d.]+)"/) || html.match(/premium-pin[^>]*?data-lat="(-?[\d.]+)"[^>]*?data-lng="(-?[\d.]+)"/);
  let lat = null, lng = null; if (pin) { const a = +pin[1], b = +pin[2]; [lat, lng] = a < 0 ? [b, a] : [a, b]; if (!(lat > 28.5 && lat < 30.5 && lng < -94 && lng > -96)) lat = lng = null; }
  const blk = (cls) => (html.match(new RegExp(`premium-maps-info-${cls}[^>]*>([\\s\\S]*?)</div>`)) || [])[1] || '';
  let address = decode(strip(blk('location'))).replace(/,\s*USA$/, '').trim() || null;
  const wsite = (blk('website').match(/href=['"]([^'"]+)['"]/) || [])[1] || null;
  const tel = (blk('number').match(/tel:([^'"]+)['"]/) || [])[1] || null;
  if (address && !/\d/.test(address) && !/TX/.test(address)) address = null;
  const gm = html.match(/href=['"](https?:\/\/(?:www\.)?google\.[^'"]*\/maps[^'"]*)['"]/i);
  if (!address && gm) { try { const u = new URL(decode(gm[1])); const q = u.searchParams.get('destination') || u.searchParams.get('daddr') || u.searchParams.get('q') || u.searchParams.get('query') || decodeURIComponent((u.pathname.match(/\/(?:place|dir\/[^/]*)\/([^/@]+)/) || [])[1] || '').replace(/\+/g, ' ');
    if (q && /\d/.test(q) && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q)) address = q.trim(); } catch {} }
  if (!address) { const m = text.match(ADDR); if (m) address = m[0].replace(/\s+/g, ' ').trim(); }
  const acf = rest?.acf && typeof rest.acf === 'object' ? rest.acf : null, A = fromAcf(acf);
  if (A.address) address = A.address; if (A.lat != null) { lat = A.lat; lng = A.lng; }
  // city
  const terms = rest?.terms || [];
  const cityTerm = terms.find((t) => /city|location|area|town/i.test(t.tax) && !t.weak) || terms.find((t) => TOWNS.some((x) => x.toLowerCase() === t.name.toLowerCase()));
  let city = cityTerm?.name || (address && (address.match(/,\s*([A-Za-z .']+),\s*(?:TX|Texas)/) || [])[1]?.trim()) || null;
  // cuisines
  let cuisines = [...new Set(terms.filter((t) => /cat|cuisine|type|food|tag/i.test(t.tax) && !NOT_CUISINE.has(t.name.toLowerCase())).map((t) => t.name))];
  if (!cuisines.length) cuisines = [...new Set([...html.matchAll(/rel="tag"[^>]*>([^<]+)</g)].map((m) => decode(m[1]).trim()).filter((n) => !NOT_CUISINE.has(n.toLowerCase())))];
  // offer
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (A.offer) lines.unshift(A.offer);
  const OFFER = /\d+\s?%\s*(off|discount)|%\s*off|discount|\bfree\b|complimentary|buy one|bogo|\$\d+(?:\.\d+)?\s*off|minimum purchase|per transaction|waived/i;
  const offerIdx = lines.findIndex((l) => OFFER.test(l) && l.length < 400 && !/cardholders typically|typically enjoy|pays for itself|black friday|each card at checkout|cyber monday|gift (a )?card|buy now|get the card/i.test(l));
  let offer = offerIdx >= 0 ? lines[offerIdx] : null;
  if (offer && offer.length < 40 && lines[offerIdx + 1] && lines[offerIdx + 1].length < 300) offer += ' ' + lines[offerIdx + 1];
  const scope = (offer || '') + ' ' + lines.slice(Math.max(0, offerIdx), offerIdx + 4).join(' ');
  const pct = +((scope.match(/(\d{1,2})\s?%/) || [])[1] || 0) || null;
  let guests = null; const gq = scope.match(/up to\s*(\d+|one|two|three|four|five|six|eight|ten)\s*(guests|people|persons|diners|in (?:the |your )?party|per (?:ticket|table))/i) || scope.match(/(?:party|groups?) of (?:up to )?(\d+)/i) || scope.match(/max(?:imum)?\s*(?:of\s*)?(\d+)/i);
  if (gq) guests = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10 }[String(gq[1]).toLowerCase()] || +gq[1];
  if (/cardholder['’]?s?['’]? (order|meal|entree|purchase|ticket)|cardholder['’]?s? only/i.test(scope) && !guests) guests = 1;
  if (/no (guest )?limit|entire (party|table|ticket|group)|whole (party|table)/i.test(scope)) guests = null;
  const excludes = [];
  const exText = scope.match(/(?:exclud\w*|not valid (?:on|for|with)|does not (?:include|apply to)|except|not including|cannot be combined|can'?t be combined|no )([^.;]{0,140})/gi)?.join(' ') || '';
  for (const [k, re] of [['alcohol', /alcohol|liquor|beer|wine|drinks|bar tab/i], ['to-go', /to-?go|take-?out|carry-?out/i], ['happy hour', /happy hour/i], ['specials', /specials?\b|daily special/i], ['other offers', /combin|other (offers?|discounts?|promotions?|coupons?)/i], ['delivery', /delivery|third[- ]party/i], ['tax & tip', /\btax|gratuity|tip\b/i], ['crawfish', /crawfish/i], ['crab cakes', /crab ?cakes?/i], ['catering', /catering/i], ['weekends', /weekend|saturday|sunday/i], ['subscriptions', /subscription/i], ['holidays', /holiday/i]])
    if (re.test(exText)) excludes.push(k);
  if (/food only/i.test(scope) && !excludes.includes('alcohol')) excludes.push('drinks');
  if (/dine[- ]?in only/i.test(scope) && !excludes.includes('to-go')) excludes.push('to-go');
  const minimum = +((scope.match(/\$(\d+)\s*minimum|minimum (?:purchase )?(?:of )?\$(\d+)/i) || []).slice(1).find(Boolean) || 0) || null;
  if (/limit (?:1|one) per (?:transaction|ticket|table|visit)/i.test(scope) && guests == null) guests = 1;
  // website
  const ext = [...html.matchAll(/href=['"](https?:\/\/[^'"]+)['"]/g)].map((m) => decode(m[1])).filter((u) => !/bayareahoustonfoodlovers|bahfl|google\.|goo\.gl|facebook\.com\/sharer|twitter|x\.com|wp\.org|wordpress|elementor|gravatar|schema\.org|w\.org|fonts\.|gstatic|youtube|pinterest|linkedin|mailchimp|list-manage|gmpg\.org|knex\.dev|groups\/BayAreaFoodLovers/i.test(u));
  const website = A.website || wsite || ext.find((u) => !/facebook|instagram|tiktok|yelp/i.test(u)) || ext.find((u) => /facebook|instagram/i.test(u)) || null;
  const phone = A.phone || tel?.trim() || (text.match(/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/) || [])[0] || null;
  let kind = 'restaurant';
  if (!address) kind = /catering/i.test(text + name) ? 'catering' : /online|e-?commerce|shop online|code/i.test(scope) ? 'online' : /deliver|meal prep/i.test(text) ? 'delivery' : 'restaurant';
  if (A.city && !city) city = A.city;
  if (!city) city = kind === 'restaurant' ? 'Bay Area' : { catering: 'Catering', online: 'Online', delivery: 'Delivery' }[kind];
  return { id: slug, name: name.trim(), city, address, cuisines: normCuisines(cuisines), pct, guests, excludes, kind, offer: offer ? offer.split(name.trim()).join(' ').replace(/\s*[–-]\s*bayareahoustonfoodlovers\.com.*$/i, '').replace(/\s*Go To Website\s*/gi, ' ').replace(/\s+\S[^|]*?–\s*bayareahoustonfoodlovers\.com.*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 220) : null, lat, lng, website, phone, url: `${SITE}/restaurant/${slug}/`, price: A.price, minimum, features: A.features, menu: A.menu, reserve: A.reserve, highlight: A.highlight };
}

// ---------- 3. geocode ----------
async function geocode(addr, cache) {
  if (cache[addr]) return cache[addr];
  // try as written, then without suite/unit bits ("Ste 106", "#310", ", A,") and with Byp/Hwy spelled out
  const clean = addr.replace(/,\s*(?:suite|ste\.?|unit|bldg|#)\s*[\w-]+/gi, '').replace(/\s+(?:suite|ste\.?|#)\s*[\w-]+/gi, '').replace(/,\s*[A-Z],/g, ',').replace(/\bByp\b/gi, 'Bypass').replace(/\s+,/g, ',');
  for (const a of [...new Set([addr, clean])]) { const g = await geocodeOne(a); if (g) return (cache[addr] = g); }
  cache[addr] = null; return null;
}
async function geocodeOne(addr) {
  let hit = null;
  const c = await get(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(addr)}&benchmark=Public_AR_Current&format=json`, 'json');
  const m = c?.body?.result?.addressMatches?.[0]; if (m) hit = [+m.coordinates.y.toFixed(6), +m.coordinates.x.toFixed(6)];
  if (!hit) { await sleep(1100); const n = await get(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(addr)}`, 'json'); const f = n?.body?.[0]; if (f) hit = [+(+f.lat).toFixed(6), +(+f.lon).toFixed(6)]; }
  // keep only hits inside the greater Bay Area box
  if (hit && !(hit[0] > 28.9 && hit[0] < 30.1 && hit[1] > -95.8 && hit[1] < -94.3)) hit = null;
  return hit;
}

// ---------- run ----------
(async () => {
  await mkdir('data', { recursive: true });
  const prev = await readJson(OUT, { places: [] }), cache = await readJson(CACHE, {}), overrides = await readJson(OVR, {});
  // raw samples so parsing can be checked against the real pages (data/debug/)
  if (process.env.DEBUG_SAMPLES) { await mkdir('data/debug', { recursive: true });
    const d = await get(`${SITE}/all-restaurants/`); if (d) await writeFile('data/debug/all-restaurants.html', d);
    const r = await get(`${SITE}/wp-json/wp/v2/restaurant?per_page=2&_embed=wp:term`, 'json'); if (r) await writeFile('data/debug/rest-sample.json', JSON.stringify({ total: r.headers.get('x-wp-total'), pages: r.headers.get('x-wp-totalpages'), items: r.body }, null, 1));
    for (const t of ['featured-partner', 'wellness-participant', 'bahfl-buzz', 'testimony']) { const x = await get(`${SITE}/wp-json/wp/v2/${t}?per_page=100&_embed=wp:term`, 'json'); if (x) await writeFile(`data/debug/${t}.json`, JSON.stringify({ total: x.headers.get('x-wp-total'), items: x.body.map((i) => ({ slug: i.slug, link: i.link, title: i.title?.rendered, content: i.content?.rendered, class_list: i.class_list, acf: i.acf, terms: (i._embedded?.['wp:term'] || []).flat().map((q) => q && [q.taxonomy, q.name]) })) }, null, 1)); }
    const pg = await get(`${SITE}/wp-json/wp/v2/pages?per_page=100&_fields=slug,link,title,content`, 'json'); if (pg) await writeFile('data/debug/pages.json', JSON.stringify(pg.body.map((i) => ({ slug: i.slug, link: i.link, title: i.title?.rendered, text: strip(i.content?.rendered).slice(0, 6000) })), null, 1));
    for (const slug of ['adriatic-cafe-league-city', 'bbs-tex-orleans-webster', 'a-plate-from-paris-llc']) { const h = await get(`${SITE}/restaurant/${slug}/`); if (h) await writeFile(`data/debug/${slug}.html`, h); } }
  console.log('Finding listings…');
  const rest = await fromRest(); console.log(`  REST: ${rest.size}`);
  const sm = await fromSitemap(); console.log(`  sitemap: ${sm.size}`);
  const dir = await fromDirectory(); console.log(`  directory pages: ${dir.size}`);
  const slugs = new Set([...rest.keys(), ...[...sm, ...dir].map(slugOf).filter(Boolean)]);
  console.log(`Reading ${slugs.size} listings…`);
  const out = [], miss = { address: [], offer: [], geocode: [], cuisine: [] };
  const list = [...slugs]; let i = 0;
  async function worker() { while (i < list.length) { const slug = list[i++]; const html = (await get(`${SITE}/restaurant/${slug}/`)) || '';
    if (!html && !rest.get(slug)) continue; const p = parseListing(slug, html, rest.get(slug)); out.push(p); await sleep(250); } }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log('Geocoding…');
  // a pin that's far from the town in the listing's own address is a bad pin on the site — look the address up instead
  const townAt = (addr) => { const m = (addr || '').match(/,\s*([A-Za-z .']+),\s*(?:TX|Texas)/); const t = m && GEO.towns.find((q) => q.n.toLowerCase() === m[1].trim().toLowerCase()); return t; };
  let repinned = 0;
  for (const p of out) { const t = townAt(p.address); if (t && p.lat != null && Math.hypot((p.lat - t.c[0]) * 110850, (p.lng - t.c[1]) * 96890) > Math.max(16000, t.r * 4)) { console.log(`  pin far from ${t.n}: ${p.name} — re-geocoding`); p.lat = p.lng = null; repinned++; } }
  for (const p of out) {
    Object.assign(p, overrides[p.id] || {});
    if (p.lat == null && p.address && /\d/.test(p.address)) { const g = await geocode(p.address, cache); if (g) [p.lat, p.lng] = g; }
    p.approx = p.lat == null; if (p.lat == null) { p.lat = null; p.lng = null; }
    if (!p.address && p.kind === 'restaurant') miss.address.push(p.id); if (!p.offer) miss.offer.push(p.id); if (p.approx && p.kind === 'restaurant') miss.geocode.push(p.id); if (!p.cuisines.length) miss.cuisine.push(p.id);
  }
  // Living & Wellness partners (no detail page needed — everything is in the structured fields)
  console.log('Wellness partners…');
  for (const it of await fetchType('wellness-participant')) {
    const A = fromAcf(it.acf), name = decode(it.title?.rendered || '').trim(), offer = A.offer || null;
    const pct = +(((offer || '').match(/(\d{1,2})\s?%/) || [])[1] || 0) || null;
    out.push({ id: 'w-' + it.slug, name, city: A.city || (A.address ? 'Bay Area' : 'Service area'), address: A.address, cuisines: [wellCat(name, offer || '')], pct, guests: null, excludes: /exclud/i.test(offer || '') ? [(offer.match(/exclud\w*:?\s*([^|.]+)/i) || [])[1]?.trim()].filter(Boolean) : [],
      kind: 'wellness', offer, website: A.website, phone: A.phone, url: it.link, lat: A.lat, lng: A.lng, approx: A.lat == null });
  }
  // featured partners and the weekly BAHFL Buzz column
  const featured = (await fetchType('featured-partner')).map((it) => ({ name: decode(it.title?.rendered || ''), url: it.link, text: strip(it.content?.rendered || '').slice(0, 240) }));
  for (const f of featured) { const key = f.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10); const m = out.find((p) => p.kind === 'restaurant' && p.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(key)); if (m) { m.featured = true; f.id = m.id; } }
  const np = await get(`${SITE}/wp-json/wp/v2/posts?per_page=8&_fields=title,link,date,excerpt`, 'json');
  const news = (np?.body || []).map((p) => ({ title: decode(p.title?.rendered || ''), url: p.link, date: p.date, text: strip(p.excerpt?.rendered || '').slice(0, 200) }));
  out.sort((a, b) => a.name.localeCompare(b.name) || a.city.localeCompare(b.city));
  await writeFile(CACHE, JSON.stringify(cache, null, 1));
  const report = { ran: new Date().toISOString(), found: { rest: rest.size, sitemap: sm.size, directory: dir.size, total: out.length }, missing: Object.fromEntries(Object.entries(miss).map(([k, v]) => [k, { count: v.length, ids: v }])) };
  await writeFile(REPORT, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report.found), Object.fromEntries(Object.entries(miss).map(([k, v]) => [k, v.length])));
  if (out.length < Math.max(10, (prev.seed ? 0 : prev.places.length) * 0.6)) { console.error(`Only ${out.length} listings (had ${prev.places.length}) — keeping the old file.`); process.exit(1); }
  await writeFile(OUT, JSON.stringify({ source: `${SITE}/all-restaurants/`, refreshed: new Date().toISOString(), seed: false, featured, news, places: out }, null, 1));
  console.log(`Wrote ${out.length} places to ${OUT}`);
})();
