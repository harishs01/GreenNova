import api from "./api";
import { auth } from "../config/firebase";

async function request(uid, method, url, data) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("User session changed. Please sign in again.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error("User session changed.");
  const response = await api.request({
    method, url, data, timeout: 30000,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (auth.currentUser?.uid !== uid) throw new Error("User session changed.");
  return response.data;
}

export const getSellerListings = (uid) =>
  request(uid, "GET", "/seller/listings");

export const getMarketplaceListings = (uid) =>
  request(uid, "GET", "/marketplace/listings");

export const createListing = (uid, type, payload) => {
  if (!["individual", "community"].includes(type)) throw new Error("Unknown listing type.");
  return request(uid, "POST", type === "community" ? "/seller/community-listings" : "/seller/listings", payload);
};

export const updateListingStatus = (uid, listing, status) => {
  if (!["individual", "community"].includes(listing.owner_type)) throw new Error("Unknown listing type.");
  const path = listing.owner_type === "community" ? "/seller/community-listings" : "/seller/listings";
  return request(uid, "PATCH", `${path}/${encodeURIComponent(listing.listing_id)}`, { status });
};

// A single unresolved publish per account / tab. Keep the same payload and
// request ID after a timeout or reload; do not silently submit a new request.
const pendingKey = (uid) => `greennova:pending-listing:v1:${uid}`;

export function readPendingListing(uid) {
  try {
    const raw = sessionStorage.getItem(pendingKey(uid));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (saved?.uid !== uid || !saved?.source || !saved?.payload?.request_id) return null;
    return saved;
  } catch {
    return null;
  }
}

export function savePendingListing(uid, pending) {
  sessionStorage.setItem(pendingKey(uid), JSON.stringify({ ...pending, uid }));
}

export function clearPendingListing(uid) {
  try { sessionStorage.removeItem(pendingKey(uid)); } catch { /* retry remains idempotent */ }
}

// Convert decimal input to integer grams or paise without float rounding.
export function toMinorUnits(input, decimals, max) {
  const text = String(input).trim();
  const match = text.match(new RegExp(`^(\\d+)(?:\\.(\\d{1,${decimals}}))?$`));
  if (!match || text.length > 20) return null;
  const value = Number(match[1]) * 10 ** decimals +
    Number((match[2] || "").padEnd(decimals, "0"));
  return Number.isSafeInteger(value) && value > 0 && value <= max ? value : null;
}

export const formatKg = (g) => `${(g / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 })} kg`;
export const formatPaise = (p) => (p / 100).toLocaleString("en-IN", {
  style: "currency", currency: "INR",
});
export const potentialValue = (g, p) => Math.floor((g * p + 500) / 1000);
