
import hashlib

from datetime import datetime, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db

from services.weather_service import get_weather

from services.notification_service import (
    send_notification_to_user
)


RAIN_PROBABILITY_THRESHOLD = 60

HEAT_THRESHOLD = 35.0


# ==========================================
# 1. Check rainfall forecast
# ==========================================

def check_rainfall(weather):

    daily = weather["daily"]

    rainfall = daily["precipitation_sum"][0]

    rain_probability = daily[
        "precipitation_probability_max"
    ][0]

    if rainfall is None or rain_probability is None:

        return False

    return (
        rain_probability >= RAIN_PROBABILITY_THRESHOLD
        and rainfall > 0
    )


# ==========================================
# 2. Check high temperature
# ==========================================

def check_high_temperature(weather):

    temperature = weather["daily"][
        "temperature_2m_max"
    ][0]

    if temperature is None:

        return False

    return temperature >= HEAT_THRESHOLD


# ==========================================
# 3. Generate unique alert ID
# ==========================================

def generate_alert_id(
    user_id,
    latitude,
    longitude,
    forecast_date,
    alert_type="rainfall"
):

    key = (
        f"{user_id}:"
        f"{latitude:.5f}:"
        f"{longitude:.5f}:"
        f"{forecast_date}:{alert_type}"
    )

    return hashlib.sha256(
        key.encode("utf-8")
    ).hexdigest()


# ==========================================
# 4. Generate weather alert messages
# ==========================================

def generate_weather_alerts(weather, city):

    alerts = []


    # Rainfall alert

    if check_rainfall(weather):

        alerts.append({

            "type": "rainfall",

            "title": "🌧️ Rain on the way!",

            "body": (
                f"Rain expected in {city}. "
                "Check plants before watering."
            )

        })


    # High-temperature alert

    if check_high_temperature(weather):

        temperature = weather["daily"][
            "temperature_2m_max"
        ][0]

        alerts.append({

            "type": "heat",

            "title": "☀️ Hot day ahead!",

            "body": (
                f"{city} may reach {temperature:g}°C today. "
                "Check your plants."
            )

        })

    return alerts


# ==========================================
# 5. Process individual weather alert
# ==========================================

# Keep FCM outside retried Firestore transactions.
WEATHER_LOCK_MINUTES = 5


def _alert_state(snapshot):
    if not snapshot.exists:
        return "available"
    record = snapshot.to_dict()
    # Legacy records were written only after a successful send.
    if record.get("sent_at") or record.get("status") != "sending":
        return "already_alerted"
    expiry = record.get("lock_until")
    if expiry and expiry > datetime.now(timezone.utc):
        return "in_progress"
    return "available"


@firestore.transactional
def _claim_weather_alert(transaction, ref, owner, data):
    state = _alert_state(ref.get(transaction=transaction))
    if state != "available":
        return state
    transaction.set(ref, {
        **data,
        "status": "sending",
        "lock_id": owner,
        "lock_until": datetime.now(timezone.utc) + timedelta(minutes=WEATHER_LOCK_MINUTES),
    })
    return "claimed"


@firestore.transactional
def _finish_weather_alert(transaction, ref, owner, success):
    snapshot = ref.get(transaction=transaction)
    if not snapshot.exists:
        return False
    record = snapshot.to_dict()
    if record.get("lock_id") != owner or record.get("status") != "sending":
        return False
    if success:
        transaction.update(ref, {
            "status": "sent",
            "sent_at": firestore.SERVER_TIMESTAMP,
            "lock_id": firestore.DELETE_FIELD,
            "lock_until": firestore.DELETE_FIELD,
        })
    else:
        # No token accepted the message. Let a later scan retry.
        transaction.delete(ref)
    return True


def process_weather_alert(
    user_id, latitude, longitude, city, forecast_date, alert, dry_run
):
    alert_type = alert["type"]
    alert_id = generate_alert_id(
        user_id, latitude, longitude, forecast_date, alert_type
    )
    ref = db.collection("weather_alerts").document(alert_id)
    if dry_run:
        state = _alert_state(ref.get())
        return "alert_required" if state == "available" else state

    data = {
        "type": alert_type,
        "user_id": user_id,
        "city": city,
        "latitude": latitude,
        "longitude": longitude,
        "forecast_date": forecast_date,
    }
    record = {**data, "title": alert["title"], "body": alert["body"]}
    owner = uuid4().hex
    state = _claim_weather_alert(db.transaction(), ref, owner, record)
    if state != "claimed":
        return state

    # On an unexpected error the lease times out. Never delete a newer claim.
    result = send_notification_to_user(
        uid=user_id, title=alert["title"], body=alert["body"],
        data={**data, "alert_id": alert_id},
    )
    success = result.get("success_count", 0) > 0
    if not _finish_weather_alert(db.transaction(), ref, owner, success):
        raise RuntimeError("Weather alert claim changed before completion")
    return "sent" if success else "not_sent"


# ==========================================
# 6. Scan garden locations for weather alerts
# ==========================================

def scan_weather_alerts(
    dry_run=True,
    alert_types=("rainfall", "heat")
):

    summary = {

        "dry_run": dry_run,

        "locations_checked": 0,

        "locations_without_alerts": 0,

        "locations_unavailable": 0,

        "alerts_required": 0,

        "alerts_sent": 0,

        "alerts_not_sent": 0,

        "already_alerted": 0,

        "in_progress": 0,

        "rainfall_alerts": 0,

        "heat_alerts": 0,

        "skipped": 0,

        "errors": 0

    }

    checked_locations = set()

    plan_cache = {}

    plants = db.collection(
        "garden_plants"
    ).where(
        filter=FieldFilter(
            "status", "==", "growing"
        )
    ).stream()


    for plant_doc in plants:

        try:

            plant = plant_doc.to_dict()

            user_id = plant["user_id"]

            plan_id = plant["plan_id"]


            # Avoid repeated Firestore reads

            if plan_id not in plan_cache:

                plan_doc = db.collection(
                    "farming_plans"
                ).document(plan_id).get()

                plan_cache[plan_id] = (
                    plan_doc.to_dict()
                    if plan_doc.exists
                    else None
                )

            plan = plan_cache[plan_id]

            if plan is None:

                summary["locations_unavailable"] += 1

                continue


            # Verify garden ownership

            if plan.get("user_id") != user_id:

                summary["locations_unavailable"] += 1

                continue


            # Retrieve garden location

            location = plan.get(
                "plan", {}
            ).get(
                "weather_analysis", {}
            )

            latitude = location.get("latitude")

            longitude = location.get("longitude")

            if latitude is None or longitude is None:

                summary["locations_unavailable"] += 1

                continue


            latitude = round(float(latitude), 5)

            longitude = round(float(longitude), 5)

            city = location.get("city") or "your area"


            # Identify unique grower-location combination

            location_key = (
                user_id,
                latitude,
                longitude
            )


            # Avoid repeated location checks

            if location_key in checked_locations:

                continue

            checked_locations.add(location_key)

            summary["locations_checked"] += 1


            # Retrieve weather

            weather = get_weather(
                latitude,
                longitude
            )

            local_timezone = ZoneInfo(
                weather["timezone"]
            )

            today = datetime.now(
                local_timezone
            ).date().isoformat()

            forecast_date = weather["daily"]["time"][0]


            # Verify forecast date

            if forecast_date != today:

                summary["skipped"] += 1

                continue


            # Display weather conditions

            daily = weather["daily"]

            print(f"\nChecking location: {city}")

            print(
                "Rain probability:",
                daily["precipitation_probability_max"][0],
                "%"
            )

            print(
                "Expected rainfall:",
                daily["precipitation_sum"][0],
                "mm"
            )

            print(
                "Maximum temperature:",
                daily["temperature_2m_max"][0],
                "°C"
            )


            # Generate rainfall and heat alerts

            alerts = generate_weather_alerts(
                weather,
                city
            )

            alerts = [
                alert for alert in alerts
                if alert["type"] in alert_types
            ]


            # No weather alerts required

            if not alerts:

                summary["locations_without_alerts"] += 1

                summary["skipped"] += 1

                print("Status: no_alert_required")

                continue


            # Process each weather alert independently

            for alert in alerts:

                try:

                    status = process_weather_alert(
                        user_id,
                        latitude,
                        longitude,
                        city,
                        forecast_date,
                        alert,
                        dry_run
                    )


                    # Already notified today

                    if status in ("already_alerted", "in_progress"):

                        summary[status] += 1

                        summary["skipped"] += 1

                        continue


                    # Count required alerts

                    summary["alerts_required"] += 1

                    if alert["type"] == "rainfall":

                        summary["rainfall_alerts"] += 1

                    elif alert["type"] == "heat":

                        summary["heat_alerts"] += 1


                    # Count notification results

                    if status == "sent":

                        summary["alerts_sent"] += 1

                    elif status == "not_sent":

                        summary["alerts_not_sent"] += 1


                except Exception as error:

                    summary["errors"] += 1

                    print(
                        "Alert processing error:",
                        error
                    )


        except Exception as error:

            summary["errors"] += 1

            print(
                "Weather alert error:",
                error
            )


    return summary


# ==========================================
# 7. Backward-compatible rainfall scan
# ==========================================

def scan_rainfall_alerts(dry_run=True):

    return scan_weather_alerts(
        dry_run=dry_run,
        alert_types=("rainfall",)
    )


# ==========================================
# 8. Optional heat-only scan
# ==========================================

def scan_heat_alerts(dry_run=True):

    return scan_weather_alerts(
        dry_run=dry_run,
        alert_types=("heat",)
    )
