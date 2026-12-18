import json
import logging

from datetime import datetime, timezone
from time import perf_counter

from apscheduler.schedulers.blocking import (
    BlockingScheduler
)

from services.irrigation_scan_service import (
    scan_all_growing_plants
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

    print("\n--- WEATHER CACHE STATISTICS ---")

    print(
        json.dumps(
            get_weather_cache_stats(),
            indent=4
        )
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
# Start scheduler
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


if __name__ == "__main__":

    start_scheduler()