
// ==========================================
// 1. HANDLE NOTIFICATION CLICKS
// ==========================================

self.addEventListener("notificationclick", (event) => {

    const data = event.notification.data || {};

    // Handle only our custom notifications

    if (!data.agriloop) {
        return;
    }

    event.stopImmediatePropagation();

    event.notification.close();

    const action = event.action || "default";

    const targetUrl = new URL(
        "/",
        self.location.origin
    );

    targetUrl.searchParams.set(
        "notification_type",
        data.type || ""
    );

    targetUrl.searchParams.set(
        "notification_action",
        action
    );


    // Forward notification data to React

    const fields = [
        "plant_id",
        "user_id",
        "city",
        "latitude",
        "longitude",
        "forecast_date",

        // Garden timezone information

        "timezone",

        // Notification timestamps

        "notification_sent_at",
        "notification_received_at"
    ];

    for (const field of fields) {

        if (
            data[field] !== undefined &&
            data[field] !== null &&
            data[field] !== ""
        ) {

            targetUrl.searchParams.set(
                field,
                String(data[field])
            );

        }

    }


    // Open or focus the application

    event.waitUntil(

        (async () => {

            const windows = await self.clients.matchAll({

                type: "window",

                includeUncontrolled: true

            });


            // Open existing application window

            for (const client of windows) {

                if (
                    new URL(client.url).origin ===
                    self.location.origin
                ) {

                    const navigatedClient =
                        await client.navigate(
                            targetUrl.href
                        );

                    if (navigatedClient) {

                        return navigatedClient.focus();

                    }

                }

            }


            // Open new window if app is closed

            return self.clients.openWindow(
                targetUrl.href
            );

        })()

    );

});


// ==========================================
// 2. IMPORT FIREBASE SDK
// ==========================================

importScripts(
    "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"
);

importScripts(
    "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"
);


// ==========================================
// 3. INITIALIZE FIREBASE
// ==========================================

firebase.initializeApp({

    apiKey: "AIzaSyCniWJoIt1bT0guGNHmhS0qqQaUaoB1BA4",

    authDomain: "greennova-680c4.firebaseapp.com",

    projectId: "greennova-680c4",

    storageBucket: "greennova-680c4.firebasestorage.app",

    messagingSenderId: "1007560631312",

    appId: "1:1007560631312:web:2541f7fef15faf68d69695"

});


const messaging = firebase.messaging();

console.log("GreenNova Service Worker initialized");


// ==========================================
// 4. GET NOTIFICATION ACTIONS
// ==========================================

function getNotificationActions(type) {

    switch (type) {

        // Irrigation notification

        case "irrigation":

            return [

                {
                    action: "mark_watered",
                    title: "Mark as Watered"
                },

                {
                    action: "view_plant",
                    title: "View Plant"
                }

            ];


        // Rainfall notification

        case "rainfall":

            return [

                {
                    action: "view_forecast",
                    title: "View Forecast"
                }

            ];


        // High-temperature notification

        case "heat":

            return [

                {
                    action: "view_garden",
                    title: "View Garden"
                }

            ];


        // Normal notification

        default:

            return [];

    }

}


// ==========================================
// 5. HANDLE BACKGROUND FCM MESSAGES
// ==========================================

messaging.onBackgroundMessage(async (payload) => {

    console.log(
        "FCM BACKGROUND MESSAGE:",
        payload
    );


    // Prevent duplicate notifications

    if (payload.notification) {

        return;

    }


    // Retrieve FCM data payload

    const data = payload.data || {};

    const title = data.title || "AGRILOOP AI";

    const body = data.body || "";


    // Retrieve notification-specific buttons

    const actions = getNotificationActions(
        data.type
    );


    // Record actual notification received time

    const receivedAt = Date.now();


    // Configure notification

    const options = {

        body: body,

        actions: actions,

        timestamp: receivedAt,

        data: {

            ...data,

            agriloop: true,

            notification_received_at:
                new Date(receivedAt).toISOString()

        }

    };


    // Display custom notification

    await self.registration.showNotification(
        title,
        options
    );

    console.log(
        "Custom notification displayed:",
        data.type
    );

});
