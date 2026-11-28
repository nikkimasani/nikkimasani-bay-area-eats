// Shared look-up tables: cuisine → emoji + colour, and helpers used by the app and the map.
export const CUISINE = {
  American: ['🍔', '#e07a3f'], Chicken: ['🍗', '#e8a33d'], Sandwiches: ['🥪', '#c98b4b'], 'Draft House': ['🍺', '#c9952c'],
  Italian: ['🍝', '#3f9e5a'], Pizza: ['🍕', '#d9482b'], Japanese: ['🍣', '#d6455d'], Sushi: ['🍣', '#d6455d'], Ramen: ['🍜', '#c8553d'],
  Mexican: ['🌮', '#2f9d8f'], 'Tex-Mex': ['🌯', '#e0a52c'], Cajun: ['🦞', '#c23b22'], Seafood: ['🦐', '#2b7bb9'], Greek: ['🥙', '#3b6fb6'],
  Mediterranean: ['🫒', '#6c8a3a'], French: ['🥐', '#7b5ea7'], Cafe: ['☕', '#8a5a3c'], Coffee: ['☕', '#8a5a3c'], Bakery: ['🧁', '#d77fa1'],
  BBQ: ['🍖', '#8f3b1f'], Burgers: ['🍔', '#e07a3f'], Asian: ['🥢', '#c0392b'], Chinese: ['🥡', '#c0392b'], Vietnamese: ['🍜', '#4f9a6b'],
  Thai: ['🍛', '#d48c1f'], Indian: ['🍛', '#d4741f'], Steakhouse: ['🥩', '#8b2e2e'], Breakfast: ['🥞', '#e5b04a'], Desserts: ['🍦', '#e48bb6'],
  'Ice Cream': ['🍦', '#e48bb6'], Vegan: ['🥗', '#4caf50'], Healthy: ['🥗', '#4caf50'], 'Meal Prep': ['🥗', '#4caf50'], Sauces: ['🌶️', '#c62828'],
  Bar: ['🍸', '#6d4c9f'], Wings: ['🍗', '#e8a33d'], Soul: ['🍛', '#a0522d'], Caribbean: ['🥥', '#16a085'], Latin: ['🫓', '#e67e22'],
};
export const meta = (p) => {
  for (const c of p.cuisines || []) if (CUISINE[c]) return { emoji: CUISINE[c][0], color: CUISINE[c][1] };
  return { emoji: '🍽️', color: '#8a7a6d' };
};
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
export const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const mapsLink = (p) => p.address ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.address) : null;
