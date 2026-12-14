// Product database: Open Food Facts (free, open, no key, CORS-enabled).
// Text search → legacy /cgi/search.pl (the only full-text endpoint); barcode → /api/v2/product.
const BASE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_ru,product_name_en,brands,quantity,serving_size,serving_quantity,nutriments';

function toItem(p) {
  const n = p.nutriments || {};
  let k = n['energy-kcal_100g'];
  if (!Number.isFinite(k) && Number.isFinite(n.energy_100g)) k = n.energy_100g / 4.184;
  const item = {
    source: 'off', code: p.code,
    name: (p.product_name_ru || p.product_name || p.product_name_en || '').trim(),
    brand: (p.brands || '').split(',')[0].trim(),
    unit: 'г', per: 100,
    k: round(k), p: round(n.proteins_100g), f: round(n.fat_100g), c: round(n.carbohydrates_100g),
    serving: Number(p.serving_quantity) || null,
  };
  return item.name && [item.k, item.p, item.f, item.c].every(Number.isFinite) ? item : null;
}
const round = v => (Number.isFinite(+v) && v !== '' && v != null) ? Math.round(+v * 10) / 10 : NaN;

const cache = new Map();
export async function searchFoods(q, { signal } = {}) {
  q = q.trim();
  if (!q) return [];
  if (cache.has(q)) return cache.get(q);
  let list = [];
  if (/^\d{8,14}$/.test(q)) {
    const r = await fetch(`${BASE}/api/v2/product/${q}?fields=${FIELDS}`, { signal });
    if (r.ok) { const j = await r.json(); if (j.product) { const it = toItem({ ...j.product, code: q }); if (it) list = [it]; } }
  } else {
    const u = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=24&fields=${FIELDS}`;
    const r = await fetch(u, { signal });
    if (!r.ok) throw new Error('База продуктов недоступна (' + r.status + ')');
    const j = await r.json();
    list = (j.products || []).map(toItem).filter(Boolean);
  }
  cache.set(q, list);
  return list;
}
