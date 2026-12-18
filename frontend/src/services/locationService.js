
import api from "./api";
import { auth } from "../config/firebase";


// ==========================================
// GET FIREBASE AUTHENTICATION TOKEN
// ==========================================

const getAuthToken = async () => {

  const user = auth.currentUser;

  if (!user) {
    throw new Error("User not authenticated");
  }

  return await user.getIdToken();

};


// ==========================================
// SEARCH WORLDWIDE LOCATIONS
// ==========================================

export const searchLocations = async (
  query,
  countryCode = "",
  limit = 10,
  signal = undefined
) => {

  const searchQuery = query.trim();

  if (searchQuery.length < 2) {
    return [];
  }

  const token = await getAuthToken();

  const params = {
    q: searchQuery,
    limit: limit
  };

  if (countryCode) {
    params.country_code = countryCode.toUpperCase();
  }

  const response = await api.get(

    "/locations/search",

    {
      params,

      headers: {
        Authorization: `Bearer ${token}`
      },

      timeout: 30000,

      signal
    }

  );

  return response.data.locations || [];

};


// ==========================================
// RETRIEVE SELECTED LOCATION DETAILS
// ==========================================

export const getLocationById = async (locationId) => {

  if (!locationId) {
    throw new Error("Location ID is required");
  }

  const token = await getAuthToken();

  const response = await api.get(

    `/locations/cities/${encodeURIComponent(locationId)}`,

    {
      headers: {
        Authorization: `Bearer ${token}`
      },

      timeout: 30000
    }

  );

  return response.data;

};
