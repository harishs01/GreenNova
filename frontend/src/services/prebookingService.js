import api from "./api";
import { auth } from "../config/firebase";

async function request(uid, method, url, data) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error("Account changed.");
  const response = await api.request({ method, url, data, timeout: 30000,
    headers: { Authorization: "Bearer " + token } });
  if (auth.currentUser?.uid !== uid) throw new Error("Account changed.");
  return response.data;
}

export const sellerOffers = uid => request(uid, "GET", "/seller/prebooking-listings");
export const publishOffer = (uid, payload) => request(uid, "POST", "/seller/prebooking-listings", payload);
export const updateOffer = (uid, id, payload) => request(uid, "PATCH", "/seller/prebooking-listings/" + id, payload);
export const incomingBookings = uid => request(uid, "GET", "/seller/prebookings");
export const sellerBookingAction = (uid, id, payload) => request(uid, "PATCH", "/seller/prebookings/" + id, payload);
export const browseOffers = (uid, addressId) => request(uid, "GET", "/prebooking/listings/" + encodeURIComponent(addressId));
export const myBookings = uid => request(uid, "GET", "/prebookings/my");
export const createBooking = (uid, payload) => request(uid, "POST", "/prebookings", payload);
export const cancelBooking = (uid, id) => request(uid, "PATCH", "/prebookings/" + id + "/cancel");
