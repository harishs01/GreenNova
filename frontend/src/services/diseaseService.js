import api from "./api";
import { auth } from "../config/firebase";


// ==========================================
// GET FIREBASE AUTHENTICATION TOKEN
// ==========================================

const getAuthHeaders = async () => {

    const user = auth.currentUser;

    if (!user) {
        throw new Error("Please login to continue");
    }

    const token = await user.getIdToken();

    return {
        Authorization: `Bearer ${token}`
    };
};


// ==========================================
// ANALYZE PLANT IMAGE
// ==========================================

export const analyzePlantDisease = async (image) => {

    if (!image) {
        throw new Error("Please select a plant image");
    }

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(image.type)) {
        throw new Error("Only JPG, PNG and WEBP images are supported");
    }

    if (image.size > 10 * 1024 * 1024) {
        throw new Error("Image size must be below 10 MB");
    }

    const headers = await getAuthHeaders();

    const formData = new FormData();

    formData.append("image", image);

    const response = await api.post(
        "/disease/analyze",
        formData,
        {
            headers: {
                ...headers,
                "Content-Type": undefined
            },
            timeout: 120000
        }
    );

    return response.data;
};


// ==========================================
// GET DISEASE SCAN HISTORY
// ==========================================

export const getDiseaseHistory = async () => {

    const headers = await getAuthHeaders();

    const response = await api.get(
        "/disease/history",
        {
            headers
        }
    );

    return response.data;
};


// ==========================================
// GET INDIVIDUAL SCAN REPORT
// ==========================================

export const getDiseaseReport = async (scanId) => {

    const headers = await getAuthHeaders();

    const response = await api.get(
        `/disease/history/${encodeURIComponent(scanId)}`,
        {
            headers
        }
    );

    return response.data;
};


// ==========================================
// DELETE SCAN REPORT
// ==========================================

export const deleteDiseaseReport = async (scanId) => {

    const headers = await getAuthHeaders();

    const response = await api.delete(
        `/disease/history/${encodeURIComponent(scanId)}`,
        {
            headers
        }
    );

    return response.data;
};


// ==========================================
// GET SUPPORTED CROPS
// ==========================================

export const getSupportedCrops = async () => {

    const response = await api.get(
        "/disease/supported-crops"
    );

    return response.data;
};