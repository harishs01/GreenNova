
import api from "./api";
import { auth } from "../config/firebase";


// ==========================================
// GET FIREBASE AUTH TOKEN
// ==========================================

const getAuthToken = async () => {

  const user = auth.currentUser;

  if (!user) {
    throw new Error("User not authenticated");
  }

  return await user.getIdToken();
};


// ==========================================
// 1. ADD SELECTED PLANT TO MY GARDEN
// ==========================================

export const addPlantToGarden = async (values) => {

  const token = await getAuthToken();

  const response = await api.post(
    "/garden-plants",
    {
      plan_id: values.plan_id,

      crop_name: values.crop_name,

      quantity: Number(values.quantity),

      planted_at: values.planted_at,
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data.plant;
};


// ==========================================
// 2. GET ALL GARDEN PLANTS
// ==========================================

export const getGardenPlants = async () => {

  const token = await getAuthToken();

  const response = await api.get(
    "/garden-plants",
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data;
};


// ==========================================
// 3. MARK PLANT AS HARVESTED
// ==========================================

export const harvestPlant = async (
  plantId,
  actualYieldKg = 0
) => {

  const token = await getAuthToken();

  const response = await api.patch(
    `/garden-plants/${encodeURIComponent(plantId)}/harvest`,
    {
      actual_yield_kg: Number(actualYieldKg),
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data.plant;
};


// ==========================================
// 4. REMOVE PLANT FROM GARDEN
// ==========================================

export const removePlant = async (plantId) => {

  const token = await getAuthToken();

  const response = await api.delete(
    `/garden-plants/${encodeURIComponent(plantId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data;
};


// ==========================================
// 5. MARK PLANT AS WATERED
// ==========================================

export const markPlantAsWatered = async (
  plantId,
  expectedUserId
) => {

  if (!plantId) {
    throw new Error("Plant ID is required");
  }

  const user = auth.currentUser;

  if (!user) {
    throw new Error("User not authenticated");
  }

  if (expectedUserId && user.uid !== expectedUserId) {
    throw new Error("Notification ownership mismatch");
  }

  const token = await user.getIdToken();

  // Recheck authentication after retrieving token

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Authentication state changed");
  }

  const response = await api.patch(
    `/garden-plants/${encodeURIComponent(plantId)}/water`,
    null,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data;
};


// ==========================================
// 6. GET PLANT IRRIGATION HISTORY
// ==========================================

export const getPlantIrrigationHistory = async (
  plantId
) => {

  if (!plantId) {
    throw new Error("Plant ID is required");
  }

  const token = await getAuthToken();

  const response = await api.get(
    `/garden-plants/${encodeURIComponent(plantId)}/irrigation`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000,
    }
  );

  return response.data;
};
