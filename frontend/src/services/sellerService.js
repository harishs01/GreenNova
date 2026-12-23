
import api from "./api";
import { auth } from "../config/firebase";

async function request(method, url, data) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please log in first.");
  }

  const uid = user.uid;
  const token = await user.getIdToken();

  if (auth.currentUser?.uid !== uid) {
    throw new Error("User session changed.");
  }

  const response = await api.request({
    method,
    url,
    data,
    timeout: 30000,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (auth.currentUser?.uid !== uid) {
    throw new Error("User session changed.");
  }

  return response.data;
}

export const getSellerInventory = () =>
  request("GET", "/seller/inventory");

export const allocateSellerHarvest = (
  plantId,
  quantityGrams,
  requestId,
  pickupId,
  radius
) =>
  request("POST", "/seller/harvest/allocate", {
    plant_id: plantId,
    quantity_g: quantityGrams,
    request_id: requestId,
    pickup_id: pickupId,
    delivery_radius_km: radius,
  });

export const allocateCommunityHarvest = ({
  plantId,
  communityId,
  projectId,
  cropName,
  quantityGrams,
  requestId,
}) =>
  request("POST", "/harvest-allocation/community", {
    plant_id: plantId,
    community_id: communityId,
    project_id: projectId,
    crop_name: cropName,
    quantity_g: quantityGrams,
    request_id: requestId,
  });

export const getSellerCommunities = () =>
  request("GET", "/seller/communities");

export const getCommunityInventory = (cid) =>
  request(
    "GET",
    `/seller/communities/${encodeURIComponent(cid)}/inventory`
  );

export const getMemberContributions = (cid) =>
  request(
    "GET",
    `/seller/communities/${encodeURIComponent(cid)}/contributions`
  );

export const sellerError = (error) => {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(", ");
  }

  return error.message || "Something went wrong.";
};
export const getPickupPoints = () => request("GET", "/seller/delivery/points");

