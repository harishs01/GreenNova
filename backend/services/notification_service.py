
import hashlib

from firebase_admin import messaging, firestore
import firebase_config


# ==========================================
# 1. REGISTER FCM TOKEN
# ==========================================

def register_fcm_token(uid: str, fcm_token: str):

    token_id = hashlib.sha256(
        fcm_token.encode("utf-8")
    ).hexdigest()

    token_ref = (
        firebase_config.db.collection("users")
        .document(uid)
        .collection("fcm_tokens")
        .document(token_id)
    )

    token_ref.set({

        "token": fcm_token,

        "updated_at": firestore.SERVER_TIMESTAMP

    }, merge=True)

    return {
        "message": "FCM token registered successfully"
    }


# ==========================================
# 2. PREPARE FCM DATA PAYLOAD
# ==========================================

def prepare_notification_data(data=None):

    if not data:
        return {}

    return {
        str(key): str(value)
        for key, value in data.items()
        if value is not None
    }


# ==========================================
# 3. SEND NOTIFICATION
# ==========================================

def send_notification(
    token: str,
    title: str,
    body: str,
    data: dict = None
):

    notification_data = prepare_notification_data(data)

    if notification_data.get("type") in (
        "irrigation",
        "rainfall",
        "heat"
    ):

        notification_data["title"] = title
        notification_data["body"] = body

        message = messaging.Message(

            data=notification_data,

            webpush=messaging.WebpushConfig(
                headers={
                    "Urgency": "high"
                }
            ),

            token=token
        )

    else:

        # Preserve existing normal notifications

        message = messaging.Message(

            notification=messaging.Notification(
                title=title,
                body=body
            ),

            data=notification_data,

            webpush=messaging.WebpushConfig(
                headers={
                    "Urgency": "high"
                },

                notification=messaging.WebpushNotification(
                    title=title,
                    body=body
                )
            ),

            token=token
        )

    return messaging.send(message)

# ==========================================
# 4. SEND NOTIFICATION USING USER UID
# ==========================================

def send_notification_to_user(
    uid: str,
    title: str,
    body: str,
    data: dict = None
):

    token_docs = (
        firebase_config.db
        .collection("users")
        .document(uid)
        .collection("fcm_tokens")
        .stream()
    )

    success_count = 0

    failure_count = 0

    for doc in token_docs:

        token = doc.to_dict().get("token")

        if not token:
            continue

        try:

            send_notification(
                token=token,
                title=title,
                body=body,
                data=data
            )

            success_count += 1

        except messaging.UnregisteredError:

            # Remove expired or unregistered token

            doc.reference.delete()

            failure_count += 1

        except Exception as error:

            print(f"Notification failed: {error}")

            failure_count += 1

    return {

        "success_count": success_count,

        "failure_count": failure_count

    }


# ==========================================
# 5. REMOVE FCM TOKEN DURING LOGOUT
# ==========================================

def unregister_fcm_token(uid: str, fcm_token: str):

    token_id = hashlib.sha256(
        fcm_token.encode("utf-8")
    ).hexdigest()

    token_ref = (
        firebase_config.db
        .collection("users")
        .document(uid)
        .collection("fcm_tokens")
        .document(token_id)
    )

    token_ref.delete()

    return {
        "message": "FCM token removed successfully"
    }
