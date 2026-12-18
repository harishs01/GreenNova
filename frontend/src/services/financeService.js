import api from "./api";
import { getAuth } from "firebase/auth";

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

// Record collective project sale

export const recordProjectSale = async (
  communityId,
  projectId,
  data
) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/projects/${projectId}/transactions`,
    data,
    config
  );

  return response.data;
};

// Retrieve project finance dashboard

export const getProjectFinance = async (
  communityId,
  projectId
) => {
  const config = await getAuthConfig();

  const response = await api.get(
    `/communities/${communityId}/projects/${projectId}/finance`,
    config
  );

  return response.data;
};

// Finalize project settlements

export const finalizeProjectSettlements = async (
  communityId,
  projectId
) => {
  const config = await getAuthConfig();

  const response = await api.post(
    `/communities/${communityId}/projects/${projectId}/settlements`,
    {},
    config
  );

  return response.data;
};

// Update individual settlement

export const updateSettlement = async (
  communityId,
  projectId,
  settlementId,
  data
) => {
  const config = await getAuthConfig();

  const response = await api.patch(
    `/communities/${communityId}/projects/${projectId}/settlements/${settlementId}`,
    data,
    config
  );

  return response.data;
};