
import { useEffect, useRef } from "react";

import {
  useLocation,
  useNavigate
} from "react-router-dom";

import toast from "react-hot-toast";

import { auth } from "../config/firebase";
import { useAuth } from "../context/AuthContext";

import {
  markPlantAsWatered,
  getPlantIrrigationHistory
} from "../services/gardenService";


// ==========================================
// 1. GET GARDEN LOCAL DATE
// ==========================================

function getLocalDate(value, timezoneName) {

  const parts = new Intl.DateTimeFormat("en-CA", {

    timeZone: timezoneName,

    year: "numeric",

    month: "2-digit",

    day: "2-digit"

  }).formatToParts(value);

  const year = parts.find(
    part => part.type === "year"
  ).value;

  const month = parts.find(
    part => part.type === "month"
  ).value;

  const day = parts.find(
    part => part.type === "day"
  ).value;

  return `${year}-${month}-${day}`;

}


// ==========================================
// 2. VALIDATE NOTIFICATION DATE
// ==========================================

function isNotificationValid(
  sentAt,
  timezoneName
) {

  if (!sentAt || !timezoneName) {

    return false;

  }

  const sentDate = new Date(sentAt);

  const now = new Date();

  if (Number.isNaN(sentDate.getTime())) {

    return false;

  }


  // Reject future notification timestamps

  if (sentDate.getTime() > now.getTime()) {

    return false;

  }


  try {

    return (

      getLocalDate(
        sentDate,
        timezoneName
      ) ===

      getLocalDate(
        now,
        timezoneName
      )

    );

  } catch (error) {

    console.error(
      "Notification timezone validation failed:",
      error
    );

    return false;

  }

}


// ==========================================
// 3. NOTIFICATION ACTION HANDLER
// ==========================================

export default function NotificationActionHandler() {

  const location = useLocation();

  const navigate = useNavigate();

  const {

    user,

    loading,

    role,

    isAuthenticated

  } = useAuth();

  const processedAction = useRef(null);


  useEffect(() => {

    const params = new URLSearchParams(
      location.search
    );

    const notificationType = params.get(
      "notification_type"
    );

    const notificationAction = params.get(
      "notification_action"
    );

    const plantId = params.get("plant_id");

    const notificationUserId = params.get(
      "user_id"
    );


    // Original backend notification timestamp

    const sentAt = params.get(
      "notification_sent_at"
    );

    const notificationTimezone = params.get(
      "timezone"
    );

    const city = params.get("city");


    if (!notificationType || !notificationAction) {

      return;

    }

    if (loading) return;


    const actionKey =
      location.key + location.search;

    if (processedAction.current === actionKey) {

      return;

    }

    processedAction.current = actionKey;


    const clearNotificationParams = () => {

      navigate(location.pathname, {

        replace: true

      });

    };


    // ==========================================
    // DASHBOARD NAVIGATION
    // ==========================================

    const openDashboard = (

      section = "overview",

      extra = {}

    ) => {

      const destination = new URLSearchParams({

        section

      });

      Object.entries(extra).forEach(
        ([key, value]) => {

          if (
            value !== null &&
            value !== undefined
          ) {

            destination.set(
              key,
              String(value)
            );

          }

        }
      );

      navigate(

        `/grower/dashboard?${destination.toString()}`,

        { replace: true }

      );

    };


    // ==========================================
    // AUTHENTICATION VALIDATION
    // ==========================================

    if (!isAuthenticated || !user) {

      toast.error(
        "Please login and open your garden."
      );

      navigate("/login", {

        replace: true

      });

      return;

    }

    if (role !== "grower") {

      toast.error(
        "This notification is only for growers."
      );

      clearNotificationParams();

      return;

    }

    if (

      !notificationUserId ||

      user.uid !== notificationUserId

    ) {

      toast.error(
        "This notification belongs to another account."
      );

      clearNotificationParams();

      return;

    }


    // ==========================================
    // HANDLE NOTIFICATION ACTIONS
    // ==========================================

    const handleAction = async () => {

      try {


        // ======================================
        // MARK AS WATERED
        // ======================================

        if (

          notificationType === "irrigation" &&

          notificationAction === "mark_watered"

        ) {

          if (!plantId || /[\/\\\x00-\x1f\x7f]/.test(plantId) || plantId === "." || plantId === "..") {

            toast.error("Plant ID is missing or invalid.");

            clearNotificationParams();

            return;

          }


          // Older notifications may not contain
          // the original backend timestamp

          if (!sentAt) {

            toast.error(
              "This notification is outdated. " +
              "Please check your plant."
            );

            openDashboard("garden", {

              focus_plant: plantId

            });

            return;

          }


          // Remove action parameters before
          // performing asynchronous operations

          clearNotificationParams();


          // Retrieve actual plant timezone
          // from the authenticated backend

          const history =
            await getPlantIrrigationHistory(
              plantId
            );

          const timezoneName = history.timezone;


          if (!timezoneName) {

            toast.error(
              "Garden timezone is unavailable."
            );

            openDashboard("garden", {

              focus_plant: plantId

            });

            return;

          }


          // Check whether the notification
          // belongs to the current garden timezone

          if (

            notificationTimezone &&

            notificationTimezone !== timezoneName

          ) {

            toast.error(
              "Garden location information has changed."
            );

            openDashboard("garden", {

              focus_plant: plantId

            });

            return;

          }


          // Prevent watering harvested plants

          if (history.status !== "growing") {

            toast.error(
              "Only growing plants can be watered."
            );

            openDashboard("garden");

            return;

          }


          // Validate original notification date

          if (

            !isNotificationValid(
              sentAt,
              timezoneName
            )

          ) {

            toast.error(
              "This watering notification has expired."
            );

            openDashboard("garden", {

              focus_plant: plantId

            });

            return;

          }


          // Avoid unnecessary watering requests

          if (history.watered_today) {

            toast.success(
              "Plant is already marked as watered today."
            );

            openDashboard("garden", {

              focus_plant: plantId,

              refresh_garden: Date.now()

            });

            return;

          }


          // A URL can be edited or replayed. Require a user decision
          // after loading plant details from the authenticated API.
          if (auth.currentUser?.uid !== notificationUserId) {
            toast.error("Account changed. Open your garden again.");
            return;
          }

          const plantName = history.crop_name || history.plant?.crop_name;
          const label = plantName ? String(plantName) : "this plant";
          const confirmed = window.confirm(
            `Have you watered ${label} today?\nPlant ID: ${plantId}\n\nOK records watering and stops today's reminders. Cancel leaves the record unchanged.`
          );

          if (!confirmed) {
            openDashboard("garden", { focus_plant: plantId });
            return;
          }

          if (auth.currentUser?.uid !== notificationUserId ||
              !isNotificationValid(sentAt, timezoneName)) {
            toast.error("Account or date changed. Check your garden.");
            return;
          }

          // Record irrigation

          const result = await markPlantAsWatered(

            plantId,

            notificationUserId

          );

          if (result.status === "skipped" || result.success === false) {
            toast.error(result.message || "Watering was not recorded.");
            openDashboard("garden", { focus_plant: plantId });
            return;
          }

          toast.success(

            result.message ||

            "Plant watering recorded successfully."

          );

          openDashboard("garden", {

            focus_plant: plantId,

            refresh_garden: Date.now()

          });

          return;

        }


        // ======================================
        // VIEW PLANT
        // ======================================

        if (

          notificationType === "irrigation" &&

          (

            notificationAction === "view_plant" ||

            notificationAction === "default"

          )

        ) {

          openDashboard("garden", {

            focus_plant: plantId

          });

          return;

        }


        // ======================================
        // VIEW FORECAST
        // ======================================

        if (

          notificationType === "rainfall" &&

          (

            notificationAction === "view_forecast" ||

            notificationAction === "default"

          )

        ) {

          openDashboard("weather", {

            city

          });

          return;

        }


        // ======================================
        // VIEW GARDEN
        // ======================================

        if (

          notificationType === "heat" &&

          (

            notificationAction === "view_garden" ||

            notificationAction === "default"

          )

        ) {

          openDashboard("garden");

          return;

        }


        toast.error(
          "Unsupported notification action."
        );

        clearNotificationParams();


      } catch (error) {

        console.error(

          "Notification action failed:",

          error

        );

        const detail =
          error.response?.data?.detail;

        toast.error(

          typeof detail === "string"

            ? detail

            : error.message ||

              "Unable to complete notification action."

        );

        clearNotificationParams();

      }

    };

    handleAction();

  }, [

    location.key,

    location.search,

    location.pathname,

    loading,

    user,

    role,

    isAuthenticated,

    navigate

  ]);

  return null;

}
