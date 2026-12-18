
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
// GENERATE AND SAVE NEW FARMING PLAN
// ==========================================

export const analyzeFarmingSpace = async (values) => {

  const token = await getAuthToken();
  if (!values.location_id) {
    throw new Error("Please select a garden location");
}

  const formData = new FormData();

  formData.append("image", values.image);

  formData.append(
    "garden_name",
    values.garden_name || "My Garden"
  );

  formData.append(
    "garden_type",
    values.garden_type || "Balcony"
  );

  formData.append("length_ft", values.length_ft);

  formData.append("width_ft", values.width_ft);

  formData.append("sunlight_hrs", values.sunlight_hrs);

  formData.append("location_id", values.location_id);

  formData.append("budget_inr", values.budget_inr);

  formData.append(
    "water_availability",
    values.water_availability
  );

  formData.append("experience", values.experience);


  const response = await api.post(

    "/analyze-balcony",

    formData,

    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "multipart/form-data",
      },

      timeout: 180000,
    }

  );

  return response.data;

};


// ==========================================
// RETRIEVE ALL SAVED FARMING PLANS
// ==========================================

export const getAllFarmingPlans = async () => {

  const token = await getAuthToken();

  const response = await api.get(

    "/farming-plans",

    {
      headers: {
        Authorization: `Bearer ${token}`,
      },

      timeout: 30000,
    }

  );

  return response.data.plans;

};


// ==========================================
// RETRIEVE LATEST SAVED FARMING PLAN
// ==========================================

export const getLatestFarmingPlan = async () => {

  const token = await getAuthToken();

  const response = await api.get(

    "/farming-plans/latest",

    {
      headers: {
        Authorization: `Bearer ${token}`,
      },

      timeout: 30000,
    }

  );

  return response.data.plan;

};


// ==========================================
// RETRIEVE SPECIFIC FARMING PLAN BY ID
// ==========================================

export const getFarmingPlanById = async (planId) => {

  const token = await getAuthToken();

  const response = await api.get(

    `/farming-plans/${encodeURIComponent(planId)}`,

    {
      headers: {
        Authorization: `Bearer ${token}`,
      },

      timeout: 30000,
    }

  );

  return response.data.plan;

};


// ==========================================
// RETRIEVE LIVE WEATHER FOR A GARDEN
// ==========================================

export const getGardenWeather = async (planId) => {

  // Validate garden plan ID

  if (!planId) {
    throw new Error("Garden plan ID is required");
  }


  // Retrieve Firebase authentication token

  const token = await getAuthToken();


  // Request live weather from backend

  const response = await api.get(

    `/farming-plans/${encodeURIComponent(planId)}/weather`,

    {
      headers: {
        Authorization: `Bearer ${token}`,
      },

      timeout: 30000,
    }

  );


  // Return complete garden and weather information

  return response.data;

};
