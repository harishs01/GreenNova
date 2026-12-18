
from datetime import datetime, date
import math

from firebase_config import db

from services.weather_service import get_weather

from services.crop_service import (
    resolve_crop_data,
    estimate_crop_growth
)

from services.irrigation_service import (
    calculate_crop_water_requirement,
    get_irrigation_recommendation,
    get_best_irrigation_time,
    get_weather_based_recommendation,
    check_watering_due
)

from services.irrigation_tracking_service import (
    should_send_irrigation_notification,
    get_local_timezone
)


# ==========================================
# 1. RETRIEVE GARDEN LOCATION
# ==========================================

def get_garden_location(plan_id, user_id):

    plan_doc = db.collection(
        "farming_plans"
    ).document(plan_id).get()

    if not plan_doc.exists:

        raise ValueError("Garden plan not found")

    plan_data = plan_doc.to_dict()

    if plan_data.get("user_id") != user_id:

        raise ValueError(
            "Garden plan ownership mismatch"
        )

    weather_data = (
        (plan_data.get("plan") or {})
        .get("weather_analysis") or {}
    )

    inputs = plan_data.get("inputs") or {}

    latitude = weather_data.get("latitude")

    longitude = weather_data.get("longitude")

    if latitude is None or longitude is None:

        raise ValueError(
            "Garden coordinates not available"
        )

    latitude = float(latitude)

    longitude = float(longitude)

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):

        raise ValueError(
            "Invalid garden coordinates"
        )


    # Retrieve stored garden timezone

    timezone_name = (
        weather_data.get("timezone")
        or inputs.get("timezone")
    )


    return {

        "latitude": latitude,

        "longitude": longitude,

        "location_id": (
            weather_data.get("location_id")
            or inputs.get("location_id")
        ),

        "city": (
            weather_data.get("city")
            or inputs.get("location")
        ),

        "state": (
            weather_data.get("state")
            or inputs.get("state")
        ),

        "country": (
            weather_data.get("country")
            or inputs.get("country")
        ),

        "country_code": (
            weather_data.get("country_code")
            or inputs.get("country_code")
        ),

        "timezone": timezone_name,

        "garden_type": plan_data.get(
            "garden_type"
        )

    }


# ==========================================
# 2. ANALYZE INDIVIDUAL PLANT
# ==========================================

def analyze_plant(plant_id):

    plant_doc = db.collection(
        "garden_plants"
    ).document(plant_id).get()

    if not plant_doc.exists:

        raise ValueError("Plant not found")

    plant = plant_doc.to_dict()

    crop_name = plant["crop_name"]


    # ======================================
    # 3. CHECK PLANT STATUS
    # ======================================

    if plant.get("status") != "growing":

        return {

            "plant_id": plant_id,

            "crop_name": crop_name,

            "status": "skipped",

            "should_notify": False,

            "reason": "Plant is not growing"

        }


    # ======================================
    # 4. RETRIEVE GARDEN LOCATION
    # ======================================

    location = get_garden_location(

        plant["plan_id"],

        plant["user_id"]

    )

    timezone_name = location.get("timezone")

    weather = None


    # ======================================
    # 5. RESOLVE GARDEN TIMEZONE
    # ======================================

    # Older garden plans may not contain
    # a stored timezone.

    if not timezone_name:

        weather = get_weather(

            location["latitude"],

            location["longitude"]

        )

        timezone_name = weather.get("timezone")

    if not timezone_name:

        raise ValueError(
            "Garden timezone not available"
        )

    local_timezone = get_local_timezone(
        timezone_name
    )

    location["timezone"] = timezone_name


    # ======================================
    # 6. CHECK NOTIFICATION ELIGIBILITY
    # ======================================

    eligible = should_send_irrigation_notification(

        plant.get("last_watered_at"),

        plant.get("last_notification_at"),

        timezone_name=timezone_name

    )

    if not eligible:

        return {

            "plant_id": plant_id,

            "crop_name": crop_name,

            "location": location,

            "timezone": timezone_name,

            "status": "skipped",

            "should_notify": False,

            "reason": (
                "Already watered or notified today"
            )

        }


    # ======================================
    # 7. RETRIEVE LIVE WEATHER
    # ======================================

    if weather is None:

        weather = get_weather(

            location["latitude"],

            location["longitude"]

        )


    # Verify weather timezone matches
    # the garden's stored timezone.

    weather_timezone_name = weather.get(
        "timezone"
    )

    if not weather_timezone_name:

        raise ValueError(
            "Weather timezone not available"
        )

    if weather_timezone_name != timezone_name:

        raise ValueError(
            "Garden and weather timezone mismatch: "
            f"{timezone_name} != "
            f"{weather_timezone_name}"
        )


    # ======================================
    # 8. CALCULATE CROP AGE
    # ======================================

    local_now = datetime.now(
        local_timezone
    )

    today = local_now.date()

    planted_at = date.fromisoformat(
        plant["planted_at"]
    )

    crop_age = max(

        0,

        (today - planted_at).days

    )


    # ======================================
    # 9. CHECK WATERING HISTORY
    # ======================================

    watering_check = check_watering_due(

        crop_name,

        plant.get("last_watered_at"),

        timezone_name=timezone_name

    )


    # ======================================
    # 10. RESOLVE SCIENTIFIC CROP DATA
    # ======================================

    crop_data = resolve_crop_data(
        crop_name
    )

    rain_exposed = plant.get(
        "rain_exposed"
    ) is True


    # ======================================
    # 11. ESTIMATE GROWTH STAGE AND KC
    # ======================================

    growth_estimation = estimate_crop_growth(

        crop_name,

        crop_age

    )

    growth_stage = growth_estimation[
        "growth_stage"
    ]

    kc = growth_estimation["kc"]

    et0 = weather["daily"][
        "et0_fao_evapotranspiration"
    ][0]


    # ======================================
    # 12. SCIENTIFIC IRRIGATION ESTIMATION
    # ======================================

    scientific_estimate = None

    if (

        growth_estimation["status"] == "estimated"

        and kc is not None

        and et0 is not None

    ):

        etc = calculate_crop_water_requirement(

            kc,

            et0

        )

        rainfall = weather["daily"][
            "precipitation_sum"
        ][0]

        rain_probability = weather["daily"][
            "precipitation_probability_max"
        ][0]


        # Do not assume rain reaches the plant

        if not rain_exposed:

            rainfall = 0

            rain_probability = 0


        if None not in (

            rainfall,

            rain_probability

        ):

            scientific_estimate = (
                get_irrigation_recommendation(

                    etc,

                    rainfall,

                    rain_probability

                )
            )

            scientific_estimate["method"] = (
                crop_data["method"]
            )

            scientific_estimate["provisional"] = True

            scientific_estimate[
                "regionally_validated"
            ] = False


    # ======================================
    # 13. WEATHER-BASED RECOMMENDATION
    # ======================================

    recommendation = (
        get_weather_based_recommendation(

            crop_name,

            weather,

            rain_exposed

        )
    )


    # ======================================
    # 14. FIND SUITABLE IRRIGATION TIME
    # ======================================

    best_time = get_best_irrigation_time(
        weather
    )

    watering_status = watering_check[
        "status"
    ]

    recommendation_status = recommendation[
        "status"
    ]


    # ======================================
    # 15. NOTIFICATION DECISION
    # ======================================

    should_notify = False

    notification_priority = "none"

    notification_time = None

    notification_title = None

    notification_message = None


    # Plant already watered today

    if watering_status == "already_watered":

        should_notify = False


    # Plant is due for a watering check

    elif watering_status == "watering_check_due":

        should_notify = True

        notification_priority = "high"

        notification_title = (
            f"💧 {crop_name} needs attention!"
        )

        notification_message = (
            "Check soil moisture. Water if needed."
        )


    # No previous watering history

    elif watering_status == "history_unavailable":

        should_notify = True

        notification_priority = "high"

        notification_title = (
            f"🌱 How's your {crop_name}?"
        )

        notification_message = (
            "No watering recorded yet. "
            "Check soil moisture."
        )


    # High temperature condition

    elif recommendation_status == "check_irrigation":

        should_notify = True

        notification_priority = "high"

        notification_title = (
            f"☀️ Keep your {crop_name} hydrated!"
        )

        notification_message = (
            "Hot day ahead. Check soil moisture."
        )


    # ======================================
    # 16. SELECT SCHEDULED NOTIFICATION TIME
    # ======================================

    notification_required = should_notify

    scheduling_status = "not_required"

    if notification_required:

        if best_time is not None:

            notification_time = best_time["time"]

            scheduling_status = "slot_available"

        else:

            notification_time = None

            scheduling_status = "no_suitable_slot"

            should_notify = False


    # ======================================
    # 17. RETURN COMPLETE ANALYSIS
    # ======================================

    return {

        "plant_id": plant_id,

        "user_id": plant["user_id"],

        "crop_name": crop_name,

        "location": location,

        "timezone": timezone_name,

        "local_time": local_now.isoformat(),

        "local_date": today.isoformat(),

        "crop_age_days": crop_age,

        "growth_stage": growth_stage,

        "crop_coefficient": kc,

        "reference_et0": et0,

        "crop_data_source": crop_data["source"],

        "growth_estimation": growth_estimation,

        "scientific_estimate": scientific_estimate,

        "method": recommendation["method"],

        "watering_check": watering_check,

        "recommendation": recommendation,

        "best_irrigation_time": best_time,

        "notification_required": notification_required,

        "should_notify": should_notify,

        "scheduling_status": scheduling_status,

        "notification_priority": notification_priority,

        "notification_time": notification_time,

        "notification_title": notification_title,

        "notification_message": notification_message,

        "status": "analysis_completed"

    }
