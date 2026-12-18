import { useEffect, useState, useRef } from "react";

import { Bell, X } from "lucide-react";

import toast from "react-hot-toast";

import { auth } from "../../config/firebase";

import { useAuth } from "../../context/AuthContext";

import {
    enableNotifications
} from "../../services/notificationService";

import "../../styles/grower/notification-permission.css";


export default function NotificationTest() {

    // ==========================================
    // 1. AUTHENTICATION DETAILS
    // ==========================================

    const {
        user,
        profile,
        role,
        loading
    } = useAuth();

    const uid = user?.uid;

    const currentRole = role || profile?.role;


    // ==========================================
    // 2. COMPONENT STATES
    // ==========================================

    const [showPopup, setShowPopup] =
        useState(false);

    const [enabling, setEnabling] =
        useState(false);

    const [registrationFailed, setRegistrationFailed] =
        useState(false);

    const registrationRef = useRef(null);


    // ==========================================
    // 3. AUTOMATIC NOTIFICATION REGISTRATION
    // ==========================================

    useEffect(() => {

        let cancelled = false;

        setShowPopup(false);
        setRegistrationFailed(false);


        // Wait for authentication

        if (loading || !uid) {
            return;
        }


        // Only growers receive garden notifications

        if (currentRole !== "grower") {
            return;
        }


        // Check browser support

        if (
            !("Notification" in window) ||
            !("serviceWorker" in navigator) ||
            !("PushManager" in window)
        ) {

            console.log(
                "Push notifications are not supported."
            );

            return;
        }


        const initializeNotifications = async () => {

            try {

                console.log(
                    "Notification component initialized"
                );

                console.log(
                    "Notification permission:",
                    Notification.permission
                );


                // ==================================
                // PERMISSION ALREADY GRANTED
                // ==================================

                if (
                    Notification.permission === "granted"
                ) {

                    if (auth.currentUser?.uid !== uid) {

                        console.warn(
                            "Firebase authentication is not ready."
                        );

                        if (!cancelled) {

                            setRegistrationFailed(true);
                            setShowPopup(true);

                        }

                        return;
                    }


                    console.log(
                        "Starting automatic FCM registration..."
                    );


                    // Reuse an ongoing registration request

                    if (
                        !registrationRef.current ||
                        registrationRef.current.uid !== uid
                    ) {

                        registrationRef.current = {

                            uid,

                            promise: enableNotifications()

                        };

                    }


                    const request = registrationRef.current;

                    let token;

                    try {

                        token = await request.promise;

                    } finally {

                        if (
                            registrationRef.current === request
                        ) {

                            registrationRef.current = null;

                        }

                    }


                    // Verify account has not changed

                    if (
                        cancelled ||
                        auth.currentUser?.uid !== uid
                    ) {
                        return;
                    }


                    if (token) {

                        console.log(
                            "Automatic FCM registration successful"
                        );

                        sessionStorage.removeItem(
                            "notification_dismissed_" + uid
                        );

                        setRegistrationFailed(false);

                        setShowPopup(false);

                    } else {

                        console.error(
                            "Automatic FCM registration failed"
                        );

                        // Allow manual retry

                        setRegistrationFailed(true);

                        setShowPopup(true);

                    }

                    return;

                }


                // ==================================
                // PERMISSION DENIED
                // ==================================

                if (
                    Notification.permission === "denied"
                ) {

                    console.log(
                        "Notification permission blocked by browser."
                    );

                    setShowPopup(false);

                    return;

                }


                // ==================================
                // FIRST-TIME LOGIN
                // ==================================

                if (
                    Notification.permission === "default"
                ) {

                    const dismissed =
                        sessionStorage.getItem(
                            "notification_dismissed_" + uid
                        );

                    if (!dismissed && !cancelled) {

                        console.log(
                            "Showing notification permission popup"
                        );

                        setShowPopup(true);

                    }

                }

            } catch (error) {

                console.error(
                    "Notification initialization failed:",
                    error
                );

                if (
                    !cancelled &&
                    auth.currentUser?.uid === uid
                ) {

                    setRegistrationFailed(true);

                    setShowPopup(true);

                }

            }

        };


        initializeNotifications();


        // Cleanup when component unmounts

        return () => {

            cancelled = true;

        };

    }, [uid, currentRole, loading]);


    // ==========================================
    // 4. ENABLE NOTIFICATIONS
    // ==========================================

    const handleEnable = async () => {

        if (enabling || !uid) {
            return;
        }


        // Verify current logged-in account

        if (auth.currentUser?.uid !== uid) {

            toast.error(
                "Please wait until login is complete."
            );

            return;

        }


        setEnabling(true);


        try {

            console.log(
                "Enable notifications button clicked"
            );


            // Use the original working notification function

            const token = await enableNotifications();


            // Prevent account switching issues

            if (auth.currentUser?.uid !== uid) {
                return;
            }


            // ======================================
            // REGISTRATION SUCCESSFUL
            // ======================================

            if (token) {

                console.log(
                    "FCM token generated and registered successfully"
                );

                sessionStorage.removeItem(
                    "notification_dismissed_" + uid
                );

                setRegistrationFailed(false);

                setShowPopup(false);

                toast.success(
                    "Notifications enabled successfully!"
                );

                return;

            }


            // ======================================
            // PERMISSION BLOCKED
            // ======================================

            if (
                Notification.permission === "denied"
            ) {

                setShowPopup(false);

                toast.error(
                    "Notifications are blocked. " +
                    "Please allow them in browser settings."
                );

                return;

            }


            // ======================================
            // TOKEN GENERATION OR REGISTRATION FAILED
            // ======================================

            console.error(
                "Unable to generate or register FCM token."
            );

            setRegistrationFailed(true);

            toast.error(
                "Unable to enable notifications. Please try again."
            );


        } catch (error) {

            console.error(
                "Notification setup failed:",
                error
            );

            if (auth.currentUser?.uid === uid) {

                setRegistrationFailed(true);

                toast.error(
                    "Notification registration failed."
                );

            }

        } finally {

            setEnabling(false);

        }

    };


    // ==========================================
    // 5. MAYBE LATER
    // ==========================================

    const handleDismiss = () => {

        if (enabling) {
            return;
        }

        if (uid) {

            sessionStorage.setItem(
                "notification_dismissed_" + uid,
                "true"
            );

        }

        setShowPopup(false);

    };


    // ==========================================
    // 6. HIDE POPUP WHEN NOT REQUIRED
    // ==========================================

    if (
        !showPopup ||
        !uid ||
        loading ||
        currentRole !== "grower"
    ) {

        return null;

    }


    // ==========================================
    // 7. NOTIFICATION PERMISSION POPUP
    // ==========================================

    return (

        <div

            className="gn-permission-overlay"

            onKeyDown={(event) => {

                if (event.key === "Escape") {

                    handleDismiss();

                }

            }}

        >

            <div
                className="gn-permission-card"
                role="dialog"
                aria-labelledby="gn-permission-title"
                aria-describedby="gn-permission-description"
            >


                {/* CLOSE BUTTON */}

                <button
                    type="button"
                    className="gn-permission-close"
                    onClick={handleDismiss}
                    disabled={enabling}
                    aria-label="Close notification popup"
                >

                    <X size={20} />

                </button>


                {/* NOTIFICATION ICON */}

                <div className="gn-permission-icon">

                    <Bell size={32} />

                </div>


                {/* POPUP TITLE */}

                <h2 id="gn-permission-title">

                    {registrationFailed
                        ? "Let's reconnect your notifications"
                        : "Stay connected to your garden"
                    }

                </h2>


                {/* POPUP DESCRIPTION */}

                <p id="gn-permission-description">

                    {registrationFailed
                        ? "We couldn't finish setting up your notifications. Please try again."
                        : "Get timely watering reminders, rainfall alerts and temperature warnings for your plants."
                    }

                </p>


                {/* ENABLE NOTIFICATIONS BUTTON */}

                <button
                    type="button"
                    className="gn-permission-enable"
                    onClick={handleEnable}
                    disabled={enabling}
                    autoFocus
                >

                    <Bell size={18} />

                    {enabling
                        ? "Enabling..."
                        : registrationFailed
                            ? "Try Again"
                            : "Enable Notifications"
                    }

                </button>


                {/* MAYBE LATER BUTTON */}

                <button
                    type="button"
                    className="gn-permission-later"
                    onClick={handleDismiss}
                    disabled={enabling}
                >

                    Maybe Later

                </button>


            </div>

        </div>

    );

}