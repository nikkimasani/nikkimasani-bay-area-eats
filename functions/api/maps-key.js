// Cloudflare Pages Function: same as api/maps-key.js on Vercel (CESIUM_ION_TOKEN or GOOGLE_MAPS_KEY in the Pages env).
export async function onRequestGet({ env }) {
  const g = env.GOOGLE_MAPS_KEY, c = env.CESIUM_ION_TOKEN;
  return Response.json(g ? { ready: true, provider: 'google', key: g } : c ? { ready: true, provider: 'cesium', key: c } : { ready: false }, { headers: { 'cache-control': 'no-store' } });
}
