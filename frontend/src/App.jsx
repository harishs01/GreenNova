import { useEffect, useRef } from "react";

import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate
} from "react-router-dom";

import toast, { Toaster } from "react-hot-toast";

import { auth } from "./config/firebase";

import {
  listenForForegroundMessages
} from "./services/notificationService";

import NotificationActionHandler from "./components/NotificationActionHandler";

import ProtectedRoute from "./components/ProtectedRoute";
import PublicRoute from "./components/PublicRoute";

import Home from "./pages/Home";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";

import GrowerDashboard from "./pages/grower/GrowerDashboard";

import CommunityHome from "./pages/community/CommunityHome";
import CommunityDetails from "./pages/community/CommunityDetails";

import SellerDashboard from "./pages/seller/SellerDashboard";
import ConsumerDashboard from "./pages/dashboard/ConsumerDashboard";

import "./App.css";



// ==========================================
// 1. NOTIFICATION ACTION CONFIGURATION
// ==========================================

const actionsByType = new Map([

  [
    "irrigation",
    [
      ["mark_watered", "Mark as Watered"],
      ["view_plant", "View Plant"]
    ]
  ],

  [
    "rainfall",
    [
      ["view_forecast", "View Forecast"]
    ]
  ],

  [
    "heat",
    [
      ["view_garden", "View Garden"]
    ]
  ]

]);


// ==========================================
// 2. FOREGROUND NOTIFICATION HANDLER
// ==========================================

function ForegroundNotifications() {

  const navigate = useNavigate();

  const navigateRef = useRef(navigate);

  useEffect(() => {

    navigateRef.current = navigate;

  }, [navigate]);


  useEffect(() => {

    let cancelled = false;

    let unsubscribe;

    const displayed = new Set();


    // Clear existing notifications

    const clearToasts = () => {

      displayed.forEach((id) => {

        toast.remove(id);

      });

      displayed.clear();

    };


    // ======================================
    // HANDLE ACCOUNT SWITCHING
    // ======================================

    let currentUid = auth.currentUser?.uid;

    const stopAuth = auth.onAuthStateChanged(
      (user) => {

        if (currentUid !== user?.uid) {

          clearToasts();

        }

        currentUid = user?.uid;

      }
    );


    // ======================================
    // DISPLAY FOREGROUND NOTIFICATION
    // ======================================

    function showMessage(payload) {

      if (cancelled) return;

      const data = payload.data || {};

      const actions = actionsByType.get(
        data.type
      );

      const title =
        data.title ||
        payload.notification?.title ||
        "GreenNova";

      const body =
        data.body ||
        payload.notification?.body ||
        "New notification";


      // Verify notification ownership

      if (
        data.user_id &&
        auth.currentUser?.uid !== data.user_id
      ) {

        return;

      }


      // ====================================
      // NORMAL NOTIFICATIONS
      // ====================================

      if (!actions) {

        const id = toast(
          title + "\n" + body,
          {
            duration: 5000,
            icon: "🔔",
            className: "gn-normal-toast"
          }
        );

        displayed.add(id);

        return;

      }
      


      // Require user ID for actionable alerts

      if (!data.user_id) return;

      let handled = false;


      // ====================================
      // VALIDATE AVAILABLE ACTIONS
      // ====================================

      const available = actions.filter(
        ([action]) => {

          if (data.type !== "irrigation") {

            return true;

          }

          if (!data.plant_id) {

            return false;

          }

          return (
            action !== "mark_watered" ||
            Boolean(data.notification_sent_at)
          );

        }
      );


      // ====================================
      // HANDLE NOTIFICATION BUTTON CLICK
      // ====================================

      function chooseAction(action, id) {

        if (handled || cancelled) return;

        handled = true;

        toast.remove(id);

        displayed.delete(id);


        // Recheck logged-in account

        if (
          auth.currentUser?.uid !== data.user_id
        ) {

          return;

        }


        // Prepare notification parameters

        const params = new URLSearchParams({

          notification_type: data.type,

          notification_action: action,

          user_id: data.user_id

        });


        // Irrigation-specific information

        if (data.type === "irrigation") {

          const fields = [
            "plant_id",
            "timezone",
            "notification_sent_at"
          ];

          for (const field of fields) {

            if (data[field]) {

              params.set(
                field,
                data[field]
              );

            }

          }

        }


        // Weather-specific information

        if (
          data.type === "rainfall" &&
          data.city
        ) {

          params.set(
            "city",
            data.city
          );

        }


        // Forward to existing action handler

        navigateRef.current({

          search: "?" + params.toString()

        });

      }


      // ====================================
      // CUSTOM NOTIFICATION UI
      // ====================================

      const id = toast(

        (t) => (

          <div
            className={
              `gn-notification gn-notification--${data.type}`
            }
          >

            {/* NOTIFICATION HEADER */}

            <div className="gn-notification-header">

              <span className="gn-notification-brand">
                🌱 GreenNova
              </span>

              <button
                type="button"
                className="gn-notification-close"
                aria-label="Dismiss notification"
                onClick={() => {

                  toast.remove(t.id);

                  displayed.delete(t.id);

                }}
              >
                ×
              </button>

            </div>


            {/* NOTIFICATION TITLE */}

            <div className="gn-notification-title">

              {title}

            </div>


            {/* NOTIFICATION MESSAGE */}

            <div className="gn-notification-body">

              {body}

            </div>


            {/* ACTION BUTTONS */}

            {available.length > 0 && (

              <div className="gn-notification-actions">

                {available.map(

                  ([action, label], index) => (

                    <button

                      key={action}

                      type="button"

                      className={
                        index === 0
                          ? "gn-notification-btn gn-notification-primary"
                          : "gn-notification-btn gn-notification-secondary"
                      }

                      onClick={() =>
                        chooseAction(action, t.id)
                      }

                    >

                      {label}

                    </button>

                  )

                )}

              </div>

            )}

          </div>

        ),

        {

          duration: 15000,

          className: "gn-notification-toast",

          ...(payload.messageId
            ? {
                id: "green-" + payload.messageId
              }
            : {})

        }

      );

      displayed.add(id);


      // Limit stored notification references

      if (displayed.size > 100) {

        displayed.delete(
          displayed.values().next().value
        );

      }

    }


    // ======================================
    // INITIALIZE FOREGROUND LISTENER
    // ======================================

    listenForForegroundMessages(showMessage)

      .then((cleanup) => {

        if (cancelled) {

          cleanup?.();

        } else {

          unsubscribe = cleanup;

        }

      })

      .catch((error) => {

        console.error(
          "Foreground listener failed:",
          error
        );

      });


    // ======================================
    // CLEANUP
    // ======================================

    return () => {

      cancelled = true;

      unsubscribe?.();

      stopAuth();

      clearToasts();

    };

  }, []);

  return null;

}


// ==========================================
// 3. PLACEHOLDER PAGE
// ==========================================

function Placeholder({ title }) {

  return (

    <div className="placeholder-page">

      <h1>{title}</h1>

      <p>This page is under development.</p>

      <Link
        to="/"
        className="primary-button"
      >
        Back to Home
      </Link>

    </div>

  );

}


// ==========================================
// 4. APPLICATION ROUTES
// ==========================================

export default function App() {

  return (

    <BrowserRouter>

      {/* GLOBAL NOTIFICATIONS */}

      <Toaster position="top-right" />

      <ForegroundNotifications />

      <NotificationActionHandler />


      <Routes>

        {/* HOME PAGE */}

        <Route
          path="/"
          element={<Home />}
        />


        {/* LOGIN PAGE */}

        <Route
          path="/login"
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />


        {/* REGISTER PAGE */}

        <Route
          path="/register"
          element={
            <PublicRoute>
              <Register />
            </PublicRoute>
          }
        />


        {/* FORGOT PASSWORD */}

        <Route
          path="/forgot-password"
          element={
            <Placeholder title="Reset your password" />
          }
        />


        {/* GROWER DASHBOARD */}

        <Route
          path="/grower/dashboard"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <GrowerDashboard />
            </ProtectedRoute>
          }
        />


        {/* COMMUNITY HOME */}

        <Route
          path="/community-preview"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <CommunityHome />
            </ProtectedRoute>
          }
        />


        {/* COMMUNITY DETAILS */}

        <Route
          path="/community/:communityId"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <CommunityDetails />
            </ProtectedRoute>
          }
        />


        {/* CONSUMER DASHBOARD */}

        <Route
          path="/consumer/dashboard"
          element={
            <ProtectedRoute allowedRoles={["consumer"]}>
              <ConsumerDashboard />
            </ProtectedRoute>
          }
        />


        {/* COORDINATOR DASHBOARD */}

        <Route
          path="/coordinator/dashboard"
          element={
            <ProtectedRoute allowedRoles={["coordinator"]}>
              <Placeholder title="Coordinator Dashboard" />
            </ProtectedRoute>
          }
        />

        {/* SELLER DASHBOARD */}

        <Route
          path="/seller/dashboard"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <SellerDashboard />
            </ProtectedRoute>
          }
        />


        {/* UNAUTHORIZED PAGE */}

        <Route
          path="/unauthorized"
          element={
            <Placeholder title="403 - Access Denied" />
          }
        />

      </Routes>

    </BrowserRouter>

  );

}
