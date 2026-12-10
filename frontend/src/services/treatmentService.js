import api from "./api";
import { auth } from "../config/firebase";


// ==========================================
// FIREBASE AUTHENTICATION
// ==========================================

async function getAuthHeaders() {

    const user = auth.currentUser;

    if (!user) {
        throw new Error("Please login to continue.");
    }

    const token = await user.getIdToken();

    return {
        Authorization: `Bearer ${token}`
    };
}


// ==========================================
// GENERATE AI TREATMENT
// ==========================================

export async function generateTreatment(
    scanId,
    forceRefresh = false
) {

    if (!scanId) {
        throw new Error("Disease scan ID is missing.");
    }

    const headers = await getAuthHeaders();

    const response = await api.post(

        `/treatment/generate/${encodeURIComponent(scanId)}`,

        null,

        {
            headers,

            params: {
                force_refresh: forceRefresh
            },

            timeout: 180000
        }

    );

    return response.data;
}


// ==========================================
// REGENERATE AI TREATMENT
// ==========================================

export async function regenerateTreatment(scanId) {

    return generateTreatment(scanId, true);

}


// ==========================================
// GET TREATMENT HISTORY
// ==========================================

export async function getTreatmentHistory() {

    const headers = await getAuthHeaders();

    const response = await api.get(

        "/treatment/history",

        {
            headers
        }

    );

    return response.data;
}


// ==========================================
// GET INDIVIDUAL TREATMENT REPORT
// ==========================================

export async function getTreatmentReport(reportId) {

    if (!reportId) {
        throw new Error("Treatment report ID is missing.");
    }

    const headers = await getAuthHeaders();

    const response = await api.get(

        `/treatment/history/${encodeURIComponent(reportId)}`,

        {
            headers
        }

    );

    return response.data;
}


// ==========================================
// DELETE TREATMENT REPORT
// ==========================================

export async function deleteTreatmentReport(reportId) {

    if (!reportId) {
        throw new Error("Treatment report ID is missing.");
    }

    const headers = await getAuthHeaders();

    const response = await api.delete(

        `/treatment/history/${encodeURIComponent(reportId)}`,

        {
            headers
        }

    );

    return response.data;
}