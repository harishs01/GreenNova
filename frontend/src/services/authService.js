
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    sendPasswordResetEmail
} from "firebase/auth";

import { auth } from "../config/firebase";
import api from "./api";
import { disableNotifications } from "./notificationService";


// 1. REGISTER USER

export const registerUser = async (
    name, email, password, role
) => {

    const credential =
        await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

    const token =
        await credential.user.getIdToken();

    const response = await api.post(
        "/auth/register",
        {
            name: name,
            role: role
        },
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    return response.data;
};


// 2. LOGIN USER

export const loginUser = async (email, password) => {

    const credential =
        await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

    const token =
        await credential.user.getIdToken();

    const response = await api.post(
        "/auth/login",
        null,
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    return response.data;
};


// 3. GET USER PROFILE

export const getUserProfile = async () => {

    const user = auth.currentUser;

    if (!user) {
        throw new Error("User not authenticated");
    }

    const token = await user.getIdToken();

    const response = await api.get(
        "/users/me",
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    return response.data;
};


// 4. LOGOUT USER

export const logoutUser = async () => {

    // Remove notification registration before logout

    await disableNotifications();

    // Firebase Authentication logout

    await signOut(auth);

};


// 5. FORGOT PASSWORD

export const resetPassword = async (email) => {

    await sendPasswordResetEmail(auth, email);

};


// 6. UPDATE USER PROFILE

export const updateUserProfile = async (name) => {

    const user = auth.currentUser;

    if (!user) {
        throw new Error("User not authenticated");
    }

    const token = await user.getIdToken();

    const response = await api.patch(
        "/users/me",
        { name },
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    return response.data;
};
