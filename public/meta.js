// Shared look-up tables: cuisine → emoji + colour, and helpers used by the app and the map.
export const CUISINE = {
  American: ['🍔', '#e07a3f'], Chicken: ['🍗', '#e8a33d'], Sandwiches: ['🥪', '#c98b4b'], 'Draft House': ['🍺', '#c9952c'],
  Italian: ['🍝', '#3f9e5a'], Pizza: ['🍕', '#d9482b'], Japanese: ['🍣', '#d6455d'], Sushi: ['🍣', '#d6455d'], Ramen: ['🍜', '#c8553d'],
  Mexican: ['🌮', '#2f9d8f'], 'Tex-Mex': ['🌯', '#e0a52c'], Cajun: ['🦞', '#c23b22'], Seafood: ['🦐', '#2b7bb9'], Greek: ['🥙', '#3b6fb6'],
  Mediterranean: ['🫒', '#6c8a3a'], French: ['🥐', '#7b5ea7'], Cafe: ['☕', '#8a5a3c'], Coffee: ['☕', '#8a5a3c'], Bakery: ['🧁', '#d77fa1'],
  BBQ: ['🍖', '#8f3b1f'], Burgers: ['🍔', '#e07a3f'], Asian: ['🥢', '#c0392b'], Chinese: ['🥡', '#c0392b'], Vietnamese: ['🍜', '#4f9a6b'],
  Thai: ['🍛', '#d48c1f'], Indian: ['🍛', '#d4741f'], Steakhouse: ['🥩', '#8b2e2e'], Breakfast: ['🥞', '#e5b04a'], Desserts: ['🍦', '#e48bb6'],
  'Ice Cream': ['🍦', '#e48bb6'], Vegan: ['🥗', '#4caf50'], Healthy: ['🥗', '#4caf50'], 'Meal Prep': ['🥗', '#4caf50'], Sauces: ['🌶️', '#c62828'],
  Bar: ['🍸', '#6d4c9f'], 'Patio Bar': ['🍹', '#6d4c9f'], 'Sports Bar': ['🏈', '#6d4c9f'], 'Wine Bar': ['🍷', '#7b2d4a'], Brunch: ['🥞', '#e5b04a'], Donuts: ['🍩', '#d77fa1'], Sweets: ['🍬', '#e48bb6'],
  Tacos: ['🌮', '#2f9d8f'], Korean: ['🍲', '#c0392b'], Hawaiian: ['🌺', '#e05d8c'], Lebanese: ['🧆', '#6c8a3a'], 'Middle Eastern': ['🧆', '#6c8a3a'], Halal: ['🥙', '#6c8a3a'], 'Food Truck': ['🚚', '#e07a3f'],
  Southern: ['🍗', '#a0522d'], Smoothies: ['🥤', '#4caf50'], 'Small Bites': ['🍢', '#c98b4b'], Guatemalan: ['🫔', '#2f9d8f'], 'Latin American': ['🫓', '#e67e22'], Australian: ['🦘', '#c98b4b'],
  'Home services': ['🛠️', '#5b7083'], 'Beauty & spa': ['💅', '#d16ba5'], Fitness: ['🏋️', '#2f8a55'], 'Health & wellness': ['🩺', '#1f8fae'], Shopping: ['🛍️', '#b5651d'], 'Real estate & finance': ['🏡', '#6a5acd'],
  'Kids & family fun': ['🎡', '#e8a33d'], 'Travel, parties & events': ['🎈', '#e05d8c'], Pets: ['🐾', '#8a5a3c'], Auto: ['🚗', '#555f6b'], 'Business services': ['💼', '#4a5d73'], Other: ['✨', '#8a7a6d'], Wings: ['🍗', '#e8a33d'], Soul: ['🍛', '#a0522d'], Caribbean: ['🥥', '#16a085'], Latin: ['🫓', '#e67e22'],
};
export const meta = (p) => {
  for (const c of p.cuisines || []) if (CUISINE[c]) return { emoji: CUISINE[c][0], color: CUISINE[c][1] };
  return { emoji: '🍽️', color: '#8a7a6d' };
};
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
export const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const mapsLink = (p) => p.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : p.address ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.address) : null;
