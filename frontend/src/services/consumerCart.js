const MAX_QTY = 100_000_000;
const MAX_PRICE = 10_000_000;
const key = (uid) => `greennova:consumer-cart:v1:${uid}`;

export function validListings(raw) {
  if (!Array.isArray(raw)) throw new Error("Unexpected marketplace response.");
  const unique = new Map();
  for (const item of raw) {
    if (typeof item?.listing_id !== "string" || !item.listing_id ||
        typeof item.crop_name !== "string" || item.status !== "active" ||
        !["individual", "community"].includes(item.owner_type) ||
        !Number.isSafeInteger(item.remaining_quantity_g) || item.remaining_quantity_g <= 0 ||
        item.remaining_quantity_g > MAX_QTY ||
        !Number.isSafeInteger(item.price_per_kg_paise) || item.price_per_kg_paise <= 0 ||
        item.price_per_kg_paise > MAX_PRICE) continue;
    unique.set(item.listing_id, item);
  }
  return [...unique.values()];
}

export function readCart(uid) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(uid)) || "[]");
    if (!Array.isArray(raw)) return [];
    const clean = new Map();
    for (const line of raw) {
      if (typeof line?.listingId === "string" && line.listingId &&
          Number.isSafeInteger(line.quantityG) && line.quantityG > 0 && line.quantityG <= MAX_QTY) {
        clean.set(line.listingId, { listingId: line.listingId, quantityG: line.quantityG });
      }
    }
    return [...clean.values()];
  } catch {
    return [];
  }
}

export function persistCart(uid, cart) {
  try { localStorage.setItem(key(uid), JSON.stringify(cart)); return true; }
  catch { return false; }
}

export function setCartQuantity(cart, listing, quantityG) {
  if (!listing || !Number.isSafeInteger(quantityG) || quantityG < 0 ||
      quantityG > MAX_QTY || quantityG > listing.remaining_quantity_g ||
      listing.status !== "active") return cart;
  if (quantityG === 0) return cart.filter(line => line.listingId !== listing.listing_id);
  const existing = cart.some(line => line.listingId === listing.listing_id);
  if (existing) return cart.map(line => line.listingId === listing.listing_id
    ? { listingId: line.listingId, quantityG } : line);
  return [...cart, { listingId: listing.listing_id, quantityG }];
}

export function cartDetails(cart, listings) {
  const byId = new Map(listings.map(listing => [listing.listing_id, listing]));
  const lines = cart.map(line => {
    const listing = byId.get(line.listingId);
    const valid = Boolean(listing && line.quantityG <= listing.remaining_quantity_g);
    const amount = valid ? Math.floor((line.quantityG * listing.price_per_kg_paise + 500) / 1000) : 0;
    return { ...line, listing, valid, amount };
  });
  return {
    lines,
    invalidCount: lines.filter(line => !line.valid).length,
    subtotalPaise: lines.reduce((sum, line) => sum + line.amount, 0),
  };
}

export function sellerName(listing) {
  return listing.owner_type === "community"
    ? listing.community_name || "Community farm"
    : "Individual grower";
}
