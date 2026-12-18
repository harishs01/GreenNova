
import json
import logging
import argparse

from datetime import datetime, timezone
from time import perf_counter

from apscheduler.schedulers.blocking import BlockingScheduler

from firebase_config import db

from services.irrigation_scan_service import (
    scan_all_growing_plants
)

from services.irrigation_notification_service import (
    send_notification_to_user
)

from services.weather_alert_service import (
    scan_weather_alerts
)

from services.weather_service import (
    get_weather_cache_stats
)


# ==========================================
# Scheduler configuration
# ==========================================

SCAN_INTERVAL_MINUTES = 5

DRY_RUN = False

TIMEZONE = "UTC"


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s"
)

logger = logging.getLogger(__name__)


# ==========================================
# TEST MODE - Immediate notification
# ==========================================

def send_test_notification(plant_id):

    print("\n" + "=" * 60)
    print("AGRILOOP AI - TEST NOTIFICATION")
    print("=" * 60)

    try:

        plant_doc = db.collection(
            "garden_plants"
        ).document(plant_id).get()

        if not plant_doc.exists:

            print("ERROR: Plant not found.")
            return

        plant = plant_doc.to_dict()

        user_id = plant.get("user_id")

        crop_name = plant.get(
            "crop_name",
            "Your plant"
        )

        if not user_id:

            print("ERROR: User ID not found.")
            return

        print("Plant:", crop_name)
        print("Sending test notification...")

        result = send_notification_to_user(

            uid=user_id,

            title=f"💧 GreenNova Test - {crop_name}",

            body=(
                "This is a test irrigation reminder. "
                "Your GreenNova notification system "
                "is being tested."
            ),

            data={

                "type": "test",

                "plant_id": plant_id,

                "crop_name": crop_name,

                "user_id": user_id,

                "notification_sent_at":
                    datetime.now(
                        timezone.utc
                    ).isoformat()

            }

        )

        print("\nNOTIFICATION RESULT")

        print(
            json.dumps(
                result,
                indent=4,
                default=str,
                ensure_ascii=False
            )
        )

        if result.get("success_count", 0) > 0:

            print("\nFCM accepted the test notification!")

        else:

            print("\nNotification sending failed.")
            print("Check FCM token and permissions.")

    except Exception:

        logger.exception(
            "Test notification failed"
        )

    print("=" * 60)


# ==========================================
# Run all notification services
# ==========================================

def run_notification_scan():

    start_time = perf_counter()

    print("\n" + "=" * 60)

    print("AGRILOOP AI - NOTIFICATION SCAN")

    print(
        "Started at (UTC):",
        datetime.now(timezone.utc).isoformat()
    )

    print("Scheduler timezone:", TIMEZONE)

    print("Dry run:", DRY_RUN)

    print("=" * 60)


    # ======================================
    # 1. Irrigation notifications
    # ======================================

    try:

        print("\n--- IRRIGATION SCAN ---")

        irrigation_result = scan_all_growing_plants(
            dry_run=DRY_RUN
        )

        print("\nIRRIGATION SUMMARY")

        print(
            json.dumps(
                irrigation_result,
                indent=4,
                default=str,
                ensure_ascii=False
            )
        )

    except Exception:

        logger.exception(
            "Irrigation scan failed"
        )


    # ======================================
    # 2. Rainfall and heat alerts
    # ======================================

    try:

        print("\n--- WEATHER ALERT SCAN ---")

        weather_result = scan_weather_alerts(
            dry_run=DRY_RUN
        )

        print("\nWEATHER ALERT SUMMARY")

        print(
            json.dumps(
                weather_result,
                indent=4,
                default=str,
                ensure_ascii=False
            )
        )

    except Exception:

        logger.exception(
            "Weather alert scan failed"
        )


    # ======================================
    # 3. Weather cache statistics
    # ======================================

    try:

        print("\n--- WEATHER CACHE STATISTICS ---")

        print(
            json.dumps(
                get_weather_cache_stats(),
                indent=4
            )
        )

    except Exception:

        logger.exception(
            "Weather cache statistics failed"
        )


    # ======================================
    # 4. Total execution time
    # ======================================

    elapsed_time = round(
        perf_counter() - start_time,
        2
    )

    print(
        f"\nTotal execution time: {elapsed_time} seconds"
    )

    print("=" * 60)


# ==========================================
# Start normal scheduler
# ==========================================

def start_scheduler():

    scheduler = BlockingScheduler(
        timezone=TIMEZONE
    )

    scheduler.add_job(

        run_notification_scan,

        trigger="interval",

        minutes=SCAN_INTERVAL_MINUTES,

        id="agriloop_notification_scan",

        max_instances=1,

        coalesce=True,

        misfire_grace_time=300,

        next_run_time=datetime.now(
            timezone.utc
        )

    )

    print("\nAGRILOOP AI Scheduler Started")

    print(
        f"Scan interval: {SCAN_INTERVAL_MINUTES} minute(s)"
    )

    print("Scheduler timezone:", TIMEZONE)

    print("Dry run:", DRY_RUN)

    try:

        scheduler.start()

    except (KeyboardInterrupt, SystemExit):

        print("\nScheduler stopped successfully.")


# ==========================================
# Main entry point
# ==========================================

if __name__ == "__main__":

    parser = argparse.ArgumentParser(
        description="GreenNova Notification Scheduler"
    )

    parser.add_argument(
        "--test",
        metavar="PLANT_ID",
        help="Send an immediate test notification"
    )

    args = parser.parse_args()

    if args.test:

        send_test_notification(args.test)

    else:

        start_scheduler()
