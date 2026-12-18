
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from firebase_admin import firestore

from firebase_config import db

from services.irrigation_engine import (
    analyze_plant,
    get_garden_location
)

from services.irrigation_service import parse_forecast_time

from services.weather_service import (
    get_weather
)

from services.notification_service import (
    send_notification_to_user
)

from services.irrigation_tracking_service import (
    should_send_irrigation_notification,
    save_scheduled_notification,
    clear_scheduled_notification,
    is_notification_due,
    is_schedule_expired,
    get_local_timezone,
    to_utc
)


LOCK_DURATION_MINUTES = 5

def resolve_plant_timezone(plant):
    location = get_garden_location(
        plant["plan_id"], plant["user_id"]
    )
    timezone_name = location.get("timezone")
    if not timezone_name:
        weather = get_weather(
            location["latitude"], location["longitude"]
        )
        timezone_name = weather.get("timezone")
    if not timezone_name:
        raise ValueError("Garden timezone not available")
    get_local_timezone(timezone_name)
    return timezone_name


# ==========================================
# 1. CHECK WHETHER SCHEDULED SLOT IS SUITABLE
# ==========================================

def validate_scheduled_slot(
    weather,
    scheduled_time
):

    local_timezone = get_local_timezone(
        weather["timezone"]
    )

    scheduled_time = scheduled_time.astimezone(
        local_timezone
    )

    hourly = weather["hourly"]

    hour = scheduled_time.hour

    morning = 5 <= hour < 9

    evening = 16 <= hour < 19

    if not (morning or evening):

        return False

    for i in range(len(hourly["time"])):

        forecast_time = parse_forecast_time(
            hourly["time"][i], local_timezone
        )

        if forecast_time is None or to_utc(forecast_time) != to_utc(scheduled_time):

            continue

        temperature = hourly[
            "temperature_2m"
        ][i]

        rain_probability = hourly[
            "precipitation_probability"
        ][i]

        rainfall = hourly[
            "precipitation"
        ][i]

        wind_speed = hourly[
            "wind_speed_10m"
        ][i]

        if None in (
            temperature,
            rain_probability,
            rainfall,
            wind_speed
        ):

            return False

        return (

            temperature <= 30

            and rain_probability <= 30

            and rainfall == 0

            and wind_speed <= 15

        )

    return False


# ==========================================
# 2. ACQUIRE NOTIFICATION LOCK
# ==========================================

@firestore.transactional
def acquire_notification_lock(
    transaction,
    plant_ref,
    lock_id,
    scheduled_time,
    timezone_name
):

    plant_doc = plant_ref.get(
        transaction=transaction
    )

    if not plant_doc.exists:

        return False, "Plant not found"

    plant = plant_doc.to_dict()

    if plant.get("status") != "growing":

        return False, "Plant is not growing"

    if not should_send_irrigation_notification(

        plant.get("last_watered_at"),

        plant.get("last_notification_at"),

        timezone_name

    ):

        return False, (
            "Already watered or notified today"
        )

    # Verify scheduled time has not changed

    if plant.get(
        "scheduled_notification_at"
    ) != scheduled_time:

        return False, "Schedule has changed"

    # Prevent early or expired delivery

    if not is_notification_due(
        scheduled_time,
        timezone_name
    ):

        return False, "Notification is not due"

    now = datetime.now(timezone.utc)

    lock_until = plant.get(
        "notification_lock_until"
    )

    if lock_until and lock_until > now:

        return False, (
            "Another process is handling this notification"
        )

    transaction.update(

        plant_ref,

        {

            "notification_lock_id": lock_id,

            "notification_lock_until": (
                now + timedelta(
                    minutes=LOCK_DURATION_MINUTES
                )
            )

        }

    )

    return True, "Lock acquired"


# ==========================================
# 3. FINALIZE NOTIFICATION
# ==========================================

@firestore.transactional
def finalize_notification(
    transaction,
    plant_ref,
    lock_id,
    success,
    scheduled_time
):

    plant_doc = plant_ref.get(
        transaction=transaction
    )

    if not plant_doc.exists:

        return False

    plant = plant_doc.to_dict()

    if plant.get(
        "notification_lock_id"
    ) != lock_id:

        return False

    updates = {

        "notification_lock_id":
            firestore.DELETE_FIELD,

        "notification_lock_until":
            firestore.DELETE_FIELD

    }

    if success:

        updates["last_notification_at"] = (
            firestore.SERVER_TIMESTAMP
        )

        # Clear only the schedule we processed

        if plant.get(
            "scheduled_notification_at"
        ) == scheduled_time:

            updates[
                "scheduled_notification_at"
            ] = firestore.DELETE_FIELD

            updates[
                "scheduled_notification_date"
            ] = firestore.DELETE_FIELD

    transaction.update(
        plant_ref,
        updates
    )

    return True


# ==========================================
# 4. PROCESS IRRIGATION NOTIFICATION
# ==========================================

def send_irrigation_notification(plant_id):

    plant_ref = db.collection(
        "garden_plants"
    ).document(plant_id)

    plant_doc = plant_ref.get()

    if not plant_doc.exists:

        raise ValueError("Plant not found")

    plant = plant_doc.to_dict()

    scheduled_time = plant.get(
        "scheduled_notification_at"
    )


    if plant.get("status") != "growing":
        if scheduled_time is not None:
            clear_scheduled_notification(plant_ref, scheduled_time)
        return {"status": "skipped", "plant_id": plant_id,
                "reason": "Plant is not growing"}

    timezone_name = resolve_plant_timezone(plant)

    # ======================================
    # 5. CHECK PLANT ELIGIBILITY
    # ======================================

    eligible = (

        plant.get("status") == "growing"

        and should_send_irrigation_notification(

            plant.get("last_watered_at"),

            plant.get("last_notification_at"),

            timezone_name

        )

    )

    if not eligible:

        if scheduled_time is not None:

            clear_scheduled_notification(
                plant_ref,
                scheduled_time
            )

        return {

            "status": "skipped",

            "plant_id": plant_id,

            "reason": (
                "Plant is not growing, "
                "already watered or notified today"
            )

        }


    # ======================================
    # 6. REMOVE EXPIRED SCHEDULE
    # ======================================

    if is_schedule_expired(
        scheduled_time,
        timezone_name
    ):

        cleared = clear_scheduled_notification(
            plant_ref,
            scheduled_time
        )

        if not cleared:

            return {

                "status": "skipped",

                "plant_id": plant_id,

                "reason": "Schedule changed"

            }

        scheduled_time = None


    # ======================================
    # 7. ANALYZE CURRENT PLANT CONDITIONS
    # ======================================

    analysis = analyze_plant(
        plant_id
    )

    if analysis.get("timezone") != timezone_name:
        raise ValueError("Garden timezone changed during analysis")

    notification_required = analysis.get(
        "notification_required",
        analysis.get("should_notify", False)
    )

    if not notification_required:

        if scheduled_time is not None:

            clear_scheduled_notification(
                plant_ref,
                scheduled_time
            )

        return {

            "status": "skipped",

            "plant_id": plant_id,

            "reason": analysis.get(
                "reason",
                "Notification not required"
            )

        }


    # ======================================
    # 8. REVALIDATE EXISTING SCHEDULE
    # ======================================

    if scheduled_time is not None:

        location = analysis["location"]

        weather = get_weather(

            location["latitude"],

            location["longitude"]

        )

        if weather.get("timezone") != timezone_name:
            raise ValueError("Garden and weather timezone mismatch")

        if not validate_scheduled_slot(
            weather,
            scheduled_time
        ):

            cleared = clear_scheduled_notification(
                plant_ref,
                scheduled_time
            )

            if not cleared:

                return {

                    "status": "skipped",

                    "plant_id": plant_id,

                    "reason": "Schedule changed"

                }

            scheduled_time = None


    # ======================================
    # 9. CREATE NEW SCHEDULE IF REQUIRED
    # ======================================

    if scheduled_time is None:

        notification_time = analysis.get(
            "notification_time"
        )

        if notification_time is None:

            return {

                "status": "skipped",

                "plant_id": plant_id,

                "reason": "No suitable irrigation slot"

            }

        schedule_result = save_scheduled_notification(

            plant_ref,

            notification_time,

            timezone_name

        )

        if schedule_result["status"] == "skipped":

            return {

                "plant_id": plant_id,

                **schedule_result

            }

        return {

            "status": "skipped",

            "scheduling_status":
                schedule_result["status"],

            "plant_id": plant_id,

            "reason": "Waiting for scheduled time",

            "scheduled_notification_at":
                schedule_result[
                    "scheduled_notification_at"
                ]

        }


    # ======================================
    # 10. WAIT UNTIL SCHEDULED TIME
    # ======================================

    if not is_notification_due(
        scheduled_time,
        timezone_name
    ):

        return {

            "status": "skipped",

            "scheduling_status": "waiting",

            "plant_id": plant_id,

            "reason": "Scheduled time has not arrived",

            "scheduled_notification_at":
                scheduled_time.astimezone(
                    get_local_timezone(timezone_name)
                ).isoformat()

        }


    # ======================================
    # 11. ACQUIRE NOTIFICATION LOCK
    # ======================================

    lock_id = str(uuid4())

    acquired, reason = acquire_notification_lock(

        db.transaction(),

        plant_ref,

        lock_id,

        scheduled_time,

        timezone_name

    )

    if not acquired:

        return {

            "status": "skipped",

            "plant_id": plant_id,

            "reason": reason

        }

    success = False

    result = None


    try:

        # ==================================
        # 12. FINAL ELIGIBILITY CHECK
        # ==================================

        plant_doc = plant_ref.get()

        if not plant_doc.exists:

            raise ValueError("Plant not found")

        plant = plant_doc.to_dict()

        lock_until = plant.get(
            "notification_lock_until"
        )

        if (

            plant.get("status") != "growing"

            or plant.get(
                "notification_lock_id"
            ) != lock_id

            or lock_until is None

            or lock_until <= datetime.now(
                timezone.utc
            )

            or plant.get(
                "scheduled_notification_at"
            ) != scheduled_time

            or not is_notification_due(
                scheduled_time,
                timezone_name
            )

            or not should_send_irrigation_notification(

                plant.get("last_watered_at"),

                plant.get("last_notification_at"),

                timezone_name

            )

        ):

            return {

                "status": "skipped",

                "plant_id": plant_id,

                "reason": "Plant is no longer eligible"

            }


        # ==================================
        # 13. PREPARE NOTIFICATION
        # ==================================

        user_id = plant["user_id"]

        crop_name = plant["crop_name"]

        title = analysis.get(
            "notification_title"
        ) or (
            f"💧 {crop_name} needs attention!"
        )

        body = analysis.get(
            "notification_message"
        ) or (
            "Check soil moisture. Water if needed."
        )


        # ==================================
        # 14. SEND INTERACTIVE FCM MESSAGE
        # ==================================

        result = send_notification_to_user(

            uid=user_id,

            title=title,

            body=body,

            data={

                "type": "irrigation",

                "plant_id": plant_id,

                "crop_name": crop_name,

                "user_id": user_id,
                "timezone": timezone_name,
                "notification_sent_at": datetime.now(timezone.utc).isoformat()

            }

        )

        success = result.get(
            "success_count",
            0
        ) > 0


    finally:

        # ==================================
        # 15. RELEASE LOCK
        # ==================================

        notification_finalized = finalize_notification(

            db.transaction(),

            plant_ref,

            lock_id,

            success,

            scheduled_time

        )


    # ======================================
    # 16. RETURN FINAL RESULT
    # ======================================

    return {

        "status": "sent" if success else "not_sent",

        "plant_id": plant_id,

        "crop_name": crop_name,

        "scheduled_notification_at":
            scheduled_time.astimezone(
                get_local_timezone(timezone_name)
            ).isoformat(),

        "timezone": timezone_name,

        "notification_title": title,

        "notification_body": body,

        "notification_recorded": (
            success and notification_finalized
        ),

        "lock_released": notification_finalized,

        "fcm_result": result

    }
