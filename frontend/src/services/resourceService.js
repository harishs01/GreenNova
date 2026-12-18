import api from "./api";
import { getAuth } from "firebase/auth";

const getAuthConfig = async () => {
  const user = getAuth().currentUser;

  if (!user) {
    throw new Error("Please log in first.");
  }

  const token = await user.getIdToken();

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
};

// Create a resource

export const createResource = async (communityId, data) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/resources`,
    data,
    config
  );

  return response.data;
};

// Get community resources

export const getResources = async (communityId) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/resources`,
    config
  );

  return response.data;
};

// Get personal resources

export const getMyResources = async (communityId) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/resources/my`,
    config
  );

  return response.data;
};

// Request a resource

export const requestResource = async (
  communityId,
  resourceId,
  quantity
) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/resources/${resourceId}/requests`,
    { quantity },
    config
  );

  return response.data;
};

// Get resource requests

export const getResourceRequests = async (communityId) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/requests`,
    config
  );

  return response.data;
};

// Update resource request status

export const updateResourceRequest = async (
  communityId,
  requestId,
  status
) => {
  const config = await getAuthConfig();

  const response = await api.patch(
    `/communities/${communityId}/requests/${requestId}`,
    { status },
    config
  );

  return response.data;
};

// Format backend errors

export const getResourceError = (err) => {
  const detail = err.response?.data?.detail;

  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(", ");
  }

  return err.message || "Something went wrong. Please try again.";
};