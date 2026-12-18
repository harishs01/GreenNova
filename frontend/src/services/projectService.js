import api from "./api";
import { getAuth } from "firebase/auth";

// ==========================================
// FIREBASE AUTHENTICATION
// ==========================================

const getAuthConfig = async () => {
  const user = getAuth().currentUser;

  if (!user) {
    throw new Error("User is not authenticated");
  }

  const token = await user.getIdToken();

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
};

// ==========================================
// API 13 - CREATE PROJECT
// ==========================================

export const createProject = async (communityId, data) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/projects`,
    data,
    config
  );

  return response.data;
};

// ==========================================
// API 14 - GET ALL PROJECTS
// ==========================================

export const getProjects = async (communityId) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/projects`,
    config
  );

  return response.data;
};

// ==========================================
// API 15 - GET PROJECT DETAILS
// ==========================================

export const getProjectDetails = async (
  communityId,
  projectId
) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/projects/${projectId}`,
    config
  );

  return response.data;
};

// ==========================================
// API 16 - UPDATE PROJECT
// ==========================================

export const updateProject = async (
  communityId,
  projectId,
  data
) => {
  const config = await getAuthConfig();

  const response = await api.patch(
    `/communities/${communityId}/projects/${projectId}`,
    data,
    config
  );

  return response.data;
};

// ==========================================
// API 17 - DELETE PROJECT
// ==========================================

export const deleteProject = async (
  communityId,
  projectId
) => {
  const config = await getAuthConfig();

  const response = await api.delete(
    `/communities/${communityId}/projects/${projectId}`,
    config
  );

  return response.data;
};