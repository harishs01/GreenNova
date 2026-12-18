
from datetime import datetime, timezone

from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db

from services.irrigation_engine import analyze_plant

from services.irrigation_notification_service import (
    send_irrigation_notification,
    validate_scheduled_slot
)

from services.irrigation_tracking_service import (
    is_notification_due,
    is_schedule_expired,
    get_local_timezone,
    to_utc
)

from services.weather_service import get_weather


# ==========================================
# 1. PREVIEW NOTIFICATION WITHOUT SENDING
# ==========================================

def preview_irrigation_notification(plant_id, plant):

    analysis = analyze_plant(plant_id)

    notification_required = analysis.get(
        "notification_required",
        analysis.get("should_notify", False)
    )

    if not notification_required:

        return {
            "status": "skipped",
            "reason": analysis.get(
                "reason",
                "Notification not required"
            )
        }

    # Resolve garden timezone

    timezone_name = analysis.get("timezone")

    if not timezone_name:

        raise ValueError(
            "Garden timezone is unavailable"
        )

    local_timezone = get_local_timezone(
        timezone_name
    )

    scheduled_time = plant.get(
        "scheduled_notification_at"
    )


    # ======================================
    # CHECK EXISTING SCHEDULE
    # ======================================

    if scheduled_time is not None:

        if not is_schedule_expired(
            scheduled_time,
            timezone_name=timezone_name
        ):

            location = analysis["location"]

            weather = get_weather(
                location["latitude"],
                location["longitude"]
            )

            # Verify weather and garden timezone

            if weather.get("timezone") != timezone_name:

                raise ValueError(
                    "Weather and garden timezone mismatch"
                )

            # Validate existing irrigation slot

            if validate_scheduled_slot(
                weather,
                scheduled_time
            ):

                local_scheduled_time = to_utc(
                    scheduled_time
                ).astimezone(local_timezone)

                # Check whether notification is due

                if is_notification_due(
                    scheduled_time,
                    timezone_name=timezone_name
                ):

                    return {
                        "status": "ready_for_delivery",

                        "scheduled_notification_at":
                            local_scheduled_time.isoformat(),

                        "timezone": timezone_name
                    }

                return {
                    "status": "waiting_for_schedule",

                    "scheduled_notification_at":
                        local_scheduled_time.isoformat(),

                    "timezone": timezone_name
                }


    # ======================================
    # PREVIEW NEW OR REPLACEMENT SCHEDULE
    # ======================================

    notification_time = analysis.get(
        "notification_time"
    )

    if notification_time is None:

        return {
            "status": "no_suitable_slot",

            "reason": "No suitable irrigation slot",

            "timezone": timezone_name
        }

    return {
        "status": "would_schedule",

        "scheduled_notification_at":
            notification_time,

        "timezone": timezone_name,

        "message": analysis.get(
            "notification_message"
        )
    }


# ==========================================
# 2. CLASSIFY LIVE NOTIFICATION RESULT
# ==========================================

def classify_notification_result(result):

    status = result.get("status")

    scheduling_status = result.get(
        "scheduling_status"
    )

    if status == "sent":
        return "notifications_sent"

    if status == "not_sent":
        return "notifications_not_sent"

    if status == "skipped":

        if scheduling_status == "scheduled":
            return "newly_scheduled"

        if scheduling_status in (
            "waiting",
            "already_scheduled"
        ):
            return "waiting_for_schedule"

        if result.get("reason") == (
            "No suitable irrigation slot"
        ):
            return "no_suitable_slot"

        return "skipped"

    raise ValueError(
        f"Unexpected status: {status}"
    )


# ==========================================
# 3. SCAN ALL GROWING PLANTS
# ==========================================

def scan_all_growing_plants(dry_run=True):

    started_at = datetime.now(timezone.utc)

    summary = {

        "dry_run": dry_run,

        "started_at": started_at.isoformat(),

        "total_plants": 0,

        "notifications_required": 0,

        "would_schedule": 0,

        "newly_scheduled": 0,

        "waiting_for_schedule": 0,

        "ready_for_delivery": 0,

        "no_suitable_slot": 0,

        "notifications_sent": 0,

        "notifications_not_sent": 0,

        "skipped": 0,

        "errors": 0,

        "results": []
    }


    # ======================================
    # 4. RETRIEVE GROWING PLANTS
    # ======================================

    plants = db.collection(
        "garden_plants"
    ).where(
        filter=FieldFilter(
            "status",
            "==",
            "growing"
        )
    ).stream()


    # ======================================
    # 5. PROCESS EACH PLANT
    # ======================================

    for plant_doc in plants:

        plant_id = plant_doc.id

        plant = plant_doc.to_dict()

        crop_name = plant.get(
            "crop_name",
            "Unknown crop"
        )

        summary["total_plants"] += 1

        print(f"\nAnalyzing: {crop_name}")

        try:

            # Dry run: preview only

            if dry_run:

                result = preview_irrigation_notification(
                    plant_id,
                    plant
                )

                category = result["status"]


            # Live mode: schedule or send

            else:

                result = send_irrigation_notification(
                    plant_id
                )

                category = classify_notification_result(
                    result
                )


            # Update scan statistics

            summary[category] += 1

            if category in (

                "would_schedule",

                "newly_scheduled",

                "waiting_for_schedule",

                "ready_for_delivery",

                "no_suitable_slot",

                "notifications_sent",

                "notifications_not_sent"

            ):

                summary["notifications_required"] += 1


            # Store individual result

            result["plant_id"] = plant_id

            result["crop_name"] = crop_name

            result["scan_category"] = category

            summary["results"].append(result)

            print("Status:", category)

            if result.get("timezone"):

                print(
                    "Garden timezone:",
                    result["timezone"]
                )

            if result.get("scheduled_notification_at"):

                print(
                    "Scheduled time:",
                    result["scheduled_notification_at"]
                )


        # ==================================
        # 6. HANDLE INDIVIDUAL ERRORS
        # ==================================

        except Exception as error:

            summary["errors"] += 1

            summary["results"].append({

                "plant_id": plant_id,

                "crop_name": crop_name,

                "status": "error",

                "error": str(error)

            })

            print("Error:", error)


    # ======================================
    # 7. CALCULATE SCAN DURATION
    # ======================================

    completed_at = datetime.now(timezone.utc)

    summary["completed_at"] = (
        completed_at.isoformat()
    )

    summary["duration_seconds"] = round(
        (completed_at - started_at).total_seconds(),
        2
    )

    return summary
