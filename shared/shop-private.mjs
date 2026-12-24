// What the dashboard calls private: the buying cost of products, the packing and
// delivery cost per order, the delivery boys. Kept out of the public shop data
// (supabase/shop-rules-*.sql, which has the same three functions); the dashboard
// reads it with the PIN and puts it back on the shop it already has. PURE.
//
//   { products: { "<product id>": { cost, options: { "<option name>": cost } } },
//     cart: { packagingCost, deliveryCost }, delivery: { riders } }

const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const optionsOf = (p) => (Array.isArray(p?.variants?.options) ? p.variants.options : null);

/** The products with their costs filled in, wherever one does not name its own. */
function withCosts(products, costs) {
  if (!Array.isArray(products) || !isObject(costs)) return products;
  return products.map((p) => {
    const c = isObject(p) && p.id != null && Object.hasOwn(costs, String(p.id)) ? costs[String(p.id)] : null;
    if (!isObject(c)) return p;
    const next = 'cost' in c && !('cost' in p) ? { ...p, cost: c.cost } : { ...p };
    const options = optionsOf(p);
    if (options && isObject(c.options)) {
      next.variants = { ...p.variants, options: options.map((o) => (isObject(o) && !('cost' in o) && Object.hasOwn(c.options, String(o.name))
        ? { ...o, cost: c.options[String(o.name)] } : o)) };
    }
    return next;
  });
}

/** The costs of these products, in the shape above. */
function costsOf(products) {
  const out = {};
  for (const p of Array.isArray(products) ? products : []) {
    if (!isObject(p) || p.id == null) continue;
    const c = p.cost === undefined ? {} : { cost: p.cost };
    const named = (optionsOf(p) || []).filter((o) => isObject(o) && o.name != null && o.cost !== undefined);
    if (named.length) c.options = Object.fromEntries(named.map((o) => [String(o.name), o.cost]));
    if (Object.keys(c).length) out[String(p.id)] = c;
  }
  return out;
}

/** The products as everybody may see them. */
function withoutCosts(products) {
  if (!Array.isArray(products)) return products;
  const strip = ({ cost: _cost, ...rest }) => rest;
  return products.map((p) => {
    if (!isObject(p)) return p;
    const options = optionsOf(p);
    return options ? { ...strip(p), variants: { ...p.variants, options: options.map((o) => (isObject(o) ? strip(o) : o)) } } : strip(p);
  });
}

const PRIVATE = { cart: ['packagingCost', 'deliveryCost'], delivery: ['riders', 'riderPhone'] };
const only = (o, keys, keep) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k) === keep));

/** The private part of a shop. */
export function privateOf(config) {
  const out = { products: costsOf(config?.products) };
  for (const [part, keys] of Object.entries(PRIVATE)) {
    const mine = isObject(config?.[part]) ? only(config[part], keys, true) : {};
    if (Object.keys(mine).length) out[part] = mine;
  }
  return out;
}

/** The shop with its private part filled in, wherever it does not name its own. */
export function withPrivate(config, priv) {
  if (!isObject(config) || !isObject(priv)) return config;
  const next = { ...config, products: withCosts(config.products, priv.products) };
  for (const part of Object.keys(PRIVATE)) if (isObject(priv[part])) next[part] = { ...priv[part], ...config[part] };
  return next;
}

/** The shop as everybody may see it. */
export function withoutPrivate(config) {
  if (!isObject(config)) return config;
  const next = { ...config, products: withoutCosts(config.products) };
  for (const [part, keys] of Object.entries(PRIVATE)) if (isObject(config[part])) next[part] = only(config[part], keys, false);
  return next;
}
