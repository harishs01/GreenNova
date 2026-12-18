
import {
    getToken,
    onMessage,
    deleteToken
} from "firebase/messaging";

import {
    auth,
    getFirebaseMessaging
} from "../config/firebase";

import api from "./api";


// ==========================================
// 1. REGISTER FCM TOKEN WITH BACKEND
// ==========================================

export const registerFCMToken = async (fcmToken) => {

    const user = auth.currentUser;

    if (!user) {
        throw new Error("User not logged in");
    }

    const idToken = await user.getIdToken();

    const response = await api.post(
        "/notifications/register-token",
        {
            fcm_token: fcmToken
        },
        {
            headers: {
                Authorization: `Bearer ${idToken}`
            }
        }
    );

    console.log("FCM token registered successfully");

    return response.data;
};


// ==========================================
// 2. ENABLE NOTIFICATIONS
// ==========================================

export const enableNotifications = async () => {

    try {

        const user = auth.currentUser;

        if (!user) {
            console.log("Please login first");
            return null;
        }

        const messaging = await getFirebaseMessaging();

        if (!messaging) {
            console.log("Browser does not support FCM");
            return null;
        }

        const permission =
            await Notification.requestPermission();

        if (permission !== "granted") {
            console.log("Notification permission denied");
            return null;
        }

        const registration =
            await navigator.serviceWorker.register(
                "/firebase-messaging-sw.js"
            );

        const token = await getToken(messaging, {
            vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
            serviceWorkerRegistration: registration
        });

        if (!token) {
            console.log("FCM token not generated");
            return null;
        }

        if (auth.currentUser?.uid !== user.uid) {
            return null;
        }

        // Register token in Firestore through backend

        await registerFCMToken(token);

        // Store current browser token locally

        localStorage.setItem("fcm_token", token);

        return token;

    } catch (error) {

        console.error(
            "Notification setup failed:",
            error
        );

        return null;
    }
};


// ==========================================
// 3. LISTEN FOR FOREGROUND NOTIFICATIONS
// ==========================================

export const listenForForegroundMessages = async (
    callback
) => {

    const messaging = await getFirebaseMessaging();

    if (!messaging) {
        return null;
    }

    return onMessage(messaging, (payload) => {

        console.log(
            "Foreground notification received:",
            payload
        );

        callback(payload);

    });
};


// ==========================================
// 4. DISABLE NOTIFICATIONS DURING LOGOUT
// ==========================================

export const disableNotifications = async () => {

    const user = auth.currentUser;

    const fcmToken =
        localStorage.getItem("fcm_token");

    let unregistered = !fcmToken;
    let tokenDeleted = false;


    // REMOVE TOKEN FROM FIRESTORE

    try {

        if (user && fcmToken) {

            const idToken = await user.getIdToken();

            await api.post(
                "/notifications/unregister-token",
                {
                    fcm_token: fcmToken
                },
                {
                    headers: {
                        Authorization: `Bearer ${idToken}`
                    }
                }
            );

            unregistered = true;

            console.log(
                "FCM token removed from Firestore"
            );
        }

    } catch (error) {

        console.error(
            "Token unregistration failed:",
            error
        );

    }


    // DELETE FIREBASE MESSAGING TOKEN

    try {

        const messaging = await getFirebaseMessaging();

        if (messaging) {

            tokenDeleted = await deleteToken(messaging);

            if (tokenDeleted) {

                console.log(
                    "Firebase messaging token deleted"
                );

            }
        }

    } catch (error) {

        console.error(
            "FCM token deletion failed:",
            error
        );

    }


    // CLEAR LOCAL TOKEN AFTER SUCCESSFUL CLEANUP

    if (unregistered || tokenDeleted) {

        localStorage.removeItem("fcm_token");

    } else {

        console.warn(
            "Notification cleanup incomplete"
        );

    }
};
