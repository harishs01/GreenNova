import api from "./api";
import { getAuth } from "firebase/auth";

// Get Firebase authentication token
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

// Create Community
export const createCommunity = async (data) => {
  const config = await getAuthConfig();

  const response = await api.post(
    "/communities",
    data,
    config
  );

  return response.data;
};

// Join Community
export const joinCommunity = async (inviteCode) => {
  const config = await getAuthConfig();

  const response = await api.post(
    "/communities/join",
    { invite_code: inviteCode },
    config
  );

  return response.data;
};

// Get My Communities
export const getMyCommunities = async () => {
  const config = await getAuthConfig();

  const response = await api.get(
    "/communities/my",
    config
  );

  return response.data;
};

// Get Community Details
export const getCommunityDetails = async (communityId) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}`,
    config
  );

  return response.data;
};

// Add Member
export const addCommunityMember = async (communityId, email) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/members`,
    { email },
    config
  );

  return response.data;
};

// Remove Member
export const removeCommunityMember = async (communityId, uid) => {
  const config = await getAuthConfig();

  const response = await api.delete(
    `/communities/${communityId}/members/${uid}`,
    config
  );

  return response.data;
};