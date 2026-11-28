// Real 3D view: Google's photorealistic 3D city around a spot (through a free Cesium ion token or a Google Maps key,
// handed out by /api/maps-key). Drag to spin, pinch or scroll to zoom. three.js and the tiles renderer load only when opened.
let T = null, R = null, keyCache;

async function mapsKey() {
  if (keyCache !== undefined) return keyCache;
  try { const r = await fetch('/api/maps-key', { cache: 'no-store' }); const j = r.ok ? await r.json() : null; keyCache = j?.ready ? j : null; } catch { keyCache = null; }
  return keyCache;
}
export async function realReady() { return !!(await mapsKey()); }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function openReal({ lat, lng, title = '', emoji = '📍', sub = '', spots = [], onPick } = {}) {
  const key = await mapsKey();
  const wrap = document.createElement('div'); wrap.className = 'real';
  wrap.innerHTML = `<canvas></canvas>
    <div class="real-top"><button class="real-btn" data-a="close">✕ Close</button><div class="real-title">${esc(emoji)} ${esc(title)}<small>${esc(sub)}</small></div></div>
    <div class="real-side"><button class="real-btn round" data-a="in" aria-label="Zoom in">＋</button><button class="real-btn round" data-a="out" aria-label="Zoom out">－</button><button class="real-btn round" data-a="spin" aria-label="Auto spin">🔄</button><button class="real-btn round" data-a="top" aria-label="Look down">⬇️</button></div>
    <div class="real-msg">Loading the 3D city…</div>
    <div class="real-attr"></div>`;
  document.body.appendChild(wrap);
  const $ = (q) => wrap.querySelector(q), msg = (t) => { const m = $('.real-msg'); m.textContent = t; m.hidden = !t; };
  const close = () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); try { tiles?.dispose(); renderer?.dispose(); } catch {} wrap.remove(); };
  wrap.addEventListener('click', (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'close') close(); if (a === 'in') cam.dist = Math.max(40, cam.dist / 1.5); if (a === 'out') cam.dist = Math.min(4000, cam.dist * 1.5); if (a === 'spin') { cam.spin = !cam.spin; e.target.closest('button').classList.toggle('on', cam.spin); } if (a === 'top') cam.pitch = cam.pitch > 1.2 ? 0.55 : 1.45; });
  if (!key) { msg('The realistic 3D view needs CESIUM_ION_TOKEN (free) or GOOGLE_MAPS_KEY in the site settings.'); return; }

  let raf = 0, tiles = null, renderer = null;
  try { T = T || (await import('./vendor/three.module.min.js')); R = R || (await import('./vendor/tiles.module.js')); }
  catch { msg("Couldn't load the 3D view on this device."); return; }
  const cv = $('canvas');
  renderer = new T.WebGLRenderer({ canvas: cv, antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new T.Scene(); scene.background = new T.Color('#bcd9ee');
  scene.add(new T.HemisphereLight('#ffffff', '#8a8a8a', 2.2));
  const camera = new T.PerspectiveCamera(50, 1, 2, 60000);
  const rad = Math.PI / 180;
  tiles = new R.TilesRenderer();
  if (key.provider === 'cesium') tiles.registerPlugin(new R.CesiumIonAuthPlugin({ apiToken: key.key, assetId: '2275207', autoRefreshToken: true }));
  else tiles.registerPlugin(new R.GoogleCloudAuthPlugin({ apiToken: key.key, autoRefreshToken: true }));
  tiles.registerPlugin(new R.GLTFExtensionsPlugin({ dracoLoader: new R.DRACOLoader().setDecoderPath(new URL('./vendor/draco/', import.meta.url).href) }));
  tiles.registerPlugin(new R.TileCompressionPlugin()); tiles.registerPlugin(new R.UnloadTilesPlugin());
  tiles.registerPlugin(new R.ReorientationPlugin({ lat: lat * rad, lon: lng * rad, height: 0, up: '+y', recenter: true }));
  tiles.errorTarget = 8; tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
  scene.add(tiles.group);
  let failed = false;
  tiles.addEventListener('load-error', () => { if (failed) return; failed = true; msg(key.provider === 'cesium' ? 'Cesium refused the request — make sure the token has Google Photorealistic 3D Tiles added to its assets.' : 'Google refused the request — check the key allows the Map Tiles API.'); });
  let models = 0; tiles.addEventListener('load-model', () => { if (++models === 8) msg(''); });

  // the spot: a tall pin with its name, plus the other card spots nearby as small pins
  const label = (text, bg) => { const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = '700 44px Inter,system-ui,sans-serif'; const w = Math.min(900, g.measureText(text).width + 60); c.width = w; c.height = 84;
    g.font = '700 44px Inter,system-ui,sans-serif'; g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 84, 42); g.fill(); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, 30, 44); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.renderOrder = 10; s.userData.aspect = w / 84; return s; };
  const pins = new T.Group(); scene.add(pins);
  const main = label(`${emoji} ${title}`, 'rgba(15,124,140,.95)'); main.userData.main = true; pins.add(main);
  const pole = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 1, 8), new T.MeshBasicMaterial({ color: '#0f7c8c', depthTest: false, transparent: true, opacity: 0.8 })); pole.renderOrder = 9; pins.add(pole);
  const M_LAT = 110850, M_LNG = 111320 * Math.cos(lat * rad);
  const others = spots.filter((s) => s.lat != null && Math.hypot((s.lat - lat) * M_LAT, (s.lng - lng) * M_LNG) < 1500 && !(s.lat === lat && s.lng === lng)).slice(0, 25).map((s) => {
    const sp = label(`${s.emoji} ${s.name}`, 'rgba(217,72,30,.92)'); sp.userData.spot = s; sp.visible = false; pins.add(sp); return sp; });
  // place them with the globe itself once the tileset is set up (so north/east are exactly right)
  const placeOthers = () => { tiles.group.updateMatrixWorld(true); const E = tiles.ellipsoid, P = (la, ln) => { const v = new T.Vector3(); E.getCartographicToPosition(la * rad, ln * rad, 0, v); return v.applyMatrix4(tiles.group.matrixWorld); }, c = P(lat, lng);
    for (const o of others) { const p = P(o.userData.spot.lat, o.userData.spot.lng); o.userData.x = p.x - c.x; o.userData.z = p.z - c.z; o.userData.dy = p.y - c.y; o.userData.ok = true; } };
  tiles.addEventListener('load-root-tileset', () => setTimeout(placeOthers, 0));

  // orbit camera around the spot
  const cam = { yaw: 0.6, pitch: 0.55, dist: 260, ground: 0, spin: false };
  const target = new T.Vector3();
  const rc = new T.Raycaster(); let groundTick = 0, groundFound = false;
  const findGround = () => { rc.set(new T.Vector3(0, 2000, 0), new T.Vector3(0, -1, 0)); rc.far = 4000; const hit = rc.intersectObject(tiles.group, true)[0]; if (hit) { cam.ground = hit.point.y; groundFound = true; } };
  const pts = new Map(); let pinch = null, last = null, moved = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; moved = 0; cam.spin = false; $('[data-a=spin]').classList.remove('on');
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: cam.dist }; } });
  cv.addEventListener('pointermove', (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; cam.dist = Math.max(40, Math.min(4000, pinch.dist * pinch.d / Math.hypot(a[0] - b[0], a[1] - b[1]))); moved = 99; return; }
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy);
    cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.12, Math.min(1.5, cam.pitch + dy * 0.004)); });
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pts.size === 1) last = [...pts.values()][0];
    if (moved < 6 && onPick) { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); const hit = ray.intersectObjects(others)[0]; if (hit) { close(); onPick(hit.object.userData.spot); } } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = Math.max(40, Math.min(4000, cam.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

  const resize = () => { const w = wrap.clientWidth, h = wrap.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); tiles.setResolutionFromRenderer(camera, renderer); };
  window.addEventListener('resize', resize); resize();
  let attrTick = 0, prev = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (cam.spin) cam.yaw += dt * 0.25;
    if (!groundFound && (groundTick += dt) > 0.5) { groundTick = 0; findGround(); }
    target.set(0, cam.ground, 0);
    camera.position.set(Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist, cam.ground + Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist);
    camera.lookAt(target); camera.updateMatrixWorld();
    // pins keep a steady size on screen
    const k = cam.dist / 260;
    main.position.set(0, cam.ground + 45 * k, 0); main.scale.set(main.userData.aspect * 9 * k, 9 * k, 1);
    pole.position.set(0, cam.ground + 20 * k, 0); pole.scale.set(k, 40 * k, k);
    for (const o of others) { if (!o.userData.ok) continue; o.position.set(o.userData.x, cam.ground + o.userData.dy + 25 * k, o.userData.z); o.scale.set(o.userData.aspect * 6 * k, 6 * k, 1); o.visible = cam.dist < 1800; }
    tiles.update(); renderer.render(scene, camera);
    if ((attrTick += dt) > 1.5) { attrTick = 0; const a = tiles.getAttributions(); $('.real-attr').innerHTML = a.map((x) => (x.type === 'image' ? `<img src="${esc(x.value)}" alt="Google">` : `<span>${esc(x.value)}</span>`)).join(' '); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
