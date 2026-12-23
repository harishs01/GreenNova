import api from "./api";
import { auth } from "../config/firebase";

async function request(method, url, data, signal) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in again.");
  }

  const token = await user.getIdToken();

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your session has changed.");
  }

  const response = await api.request({
    method,
    url,
    data,
    signal,
    timeout: 20000,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your session has changed.");
  }

  return response.data;
}

export function searchAddresses(query, signal) {
  return request(
    "GET",
    `/addresses/search?q=${encodeURIComponent(query.trim())}`,
    undefined,
    signal
  );
}

export function getAddresses() {
  return request("GET", "/addresses");
}

export function addAddress(data) {
  return request("POST", "/addresses", data);
}

export function editAddress(id, data) {
  return request(
    "PUT",
    `/addresses/${encodeURIComponent(id)}`,
    data
  );
}

export function deleteAddress(id) {
  return request(
    "DELETE",
    `/addresses/${encodeURIComponent(id)}`
  );
}

export function selectAddress(id) {
  return request(
    "PATCH",
    `/addresses/${encodeURIComponent(id)}/select`
  );
}

export function getNearbyProducts(addressId) {
  return request(
    "GET",
    `/marketplace/nearby/${encodeURIComponent(addressId)}`
  );
}