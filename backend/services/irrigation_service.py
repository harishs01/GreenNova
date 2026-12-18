
from datetime import datetime, timedelta, timezone

from services.crop_service import (
    get_watering_interval
)

from services.irrigation_tracking_service import (
    get_days_since_watering,
    get_local_timezone
)


# ==========================================
# 1. CALCULATE CROP WATER REQUIREMENT
# ==========================================

def calculate_crop_water_requirement(
    kc: float,
    et0: float
):

    if kc < 0 or et0 < 0:

        raise ValueError("Invalid Kc or ET0")

    etc = kc * et0

    return round(etc, 2)


# ==========================================
# 2. CALCULATE EFFECTIVE RAINFALL
# ==========================================

def calculate_effective_rainfall(
    rainfall: float
):

    return round(rainfall * 0.8, 2)


# ==========================================
# 3. CALCULATE WATER DEFICIT
# ==========================================

def calculate_water_deficit(
    etc: float,
    effective_rainfall: float
):

    deficit = max(
        0,
        etc - effective_rainfall
    )

    return round(deficit, 2)


# ==========================================
# 4. SCIENTIFIC IRRIGATION RECOMMENDATION
# ==========================================

def get_irrigation_recommendation(
    etc: float,
    rainfall: float,
    rain_probability: float
):

    if etc < 0 or rainfall < 0:

        raise ValueError("Invalid water data")

    if not 0 <= rain_probability <= 100:

        raise ValueError("Invalid rain probability")

    effective_rainfall = calculate_effective_rainfall(
        rainfall
    )

    deficit = calculate_water_deficit(
        etc,
        effective_rainfall
    )

    if rain_probability >= 60 and rainfall > 0:

        if deficit == 0:

            status = "postpone"

            message = (
                "Expected rainfall may cover crop water loss. "
                "Check soil moisture before watering."
            )

        else:

            status = "check_after_rain"

            message = (
                "Rainfall is expected. "
                "Check soil moisture after rainfall."
            )

    elif deficit >= 2:

        status = "check_irrigation"

        message = (
            "High estimated water deficit. "
            "Check soil moisture and irrigate if needed."
        )

    else:

        status = "monitor"

        message = (
            "Low estimated water deficit. "
            "Monitor soil moisture."
        )

    return {

        "crop_water_requirement": etc,

        "expected_rainfall": rainfall,

        "effective_rainfall": effective_rainfall,

        "rain_probability": rain_probability,

        "water_deficit": deficit,

        "status": status,

        "message": message

    }


# ==========================================
# 5. CONVERT FORECAST TIME TO LOCAL TIME
# ==========================================

def parse_forecast_time(
    time_value,
    local_timezone
):

    # Open-Meteo local ISO timestamp

    forecast_time = datetime.fromisoformat(
        time_value
    )

    # If timezone is already present,
    # convert it to the garden timezone

    if forecast_time.tzinfo is not None:

        return forecast_time.astimezone(
            local_timezone
        )


    # Handle daylight saving transitions

    valid_times = {}

    for fold in (0, 1):

        candidate = forecast_time.replace(
            tzinfo=local_timezone,
            fold=fold
        )

        candidate_utc = candidate.astimezone(
            timezone.utc
        )

        round_trip = candidate_utc.astimezone(
            local_timezone
        )

        # Ignore nonexistent local times

        if round_trip.replace(
            tzinfo=None
        ) == forecast_time:

            valid_times[candidate_utc] = candidate


    # Skip nonexistent or ambiguous local times
    # rather than scheduling at an incorrect hour

    if len(valid_times) != 1:

        return None

    return next(iter(valid_times.values()))


# ==========================================
# 6. FIND BEST LOCAL IRRIGATION TIME
# ==========================================

def get_best_irrigation_time(
    weather: dict
):

    hourly = weather["hourly"]

    timezone_name = weather.get("timezone")

    if not timezone_name:

        raise ValueError(
            "Weather timezone not available"
        )

    local_timezone = get_local_timezone(
        timezone_name
    )


    # Use UTC for elapsed-time comparisons

    now_utc = datetime.now(
        timezone.utc
    )

    deadline_utc = now_utc + timedelta(
        hours=24
    )

    candidates = []


    for i in range(len(hourly["time"])):

        forecast_time = parse_forecast_time(

            hourly["time"][i],

            local_timezone

        )

        if forecast_time is None:

            continue

        forecast_utc = forecast_time.astimezone(
            timezone.utc
        )


        # Ignore past forecast hours

        if forecast_utc <= now_utc:

            continue


        # Consider only the next 24 actual hours

        if forecast_utc > deadline_utc:

            continue


        # Check garden's local hour

        hour = forecast_time.hour

        morning = 5 <= hour < 9

        evening = 16 <= hour < 19

        if not (morning or evening):

            continue


        # Retrieve hourly weather conditions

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


        # Skip incomplete forecast data

        if None in (

            temperature,

            rain_probability,

            rainfall,

            wind_speed

        ):

            continue


        # Existing irrigation weather thresholds

        if (

            temperature <= 30

            and rain_probability <= 30

            and rainfall == 0

            and wind_speed <= 15

        ):

            candidates.append({

                "time":
                    forecast_time.isoformat(),

                "time_utc":
                    forecast_utc.isoformat(),

                "timezone":
                    timezone_name,

                "temperature":
                    temperature,

                "rain_probability":
                    rain_probability,

                "wind_speed":
                    wind_speed,

                "period":
                    "morning" if morning else "evening"

            })


    if not candidates:

        return None


    # Select earliest suitable irrigation slot

    candidates.sort(

        key=lambda candidate: datetime.fromisoformat(
            candidate["time_utc"]
        )

    )

    return candidates[0]


# ==========================================
# 7. WEATHER-BASED RECOMMENDATION
# ==========================================

def get_weather_based_recommendation(
    crop_name: str,
    weather: dict,
    rain_exposed: bool = False
):

    daily = weather["daily"]

    temperature = daily[
        "temperature_2m_max"
    ][0]

    rainfall = daily[
        "precipitation_sum"
    ][0]

    rain_probability = daily[
        "precipitation_probability_max"
    ][0]


    if None in (

        temperature,

        rainfall,

        rain_probability

    ):

        return {

            "method": "weather_based",

            "status": "weather_unavailable",

            "message": "Insufficient weather data."

        }


    if (

        rain_exposed

        and rain_probability >= 60

        and rainfall > 0

    ):

        status = "check_after_rain"

        message = (
            f"Rain is expected today. "
            f"Check the soil moisture of {crop_name} "
            f"after rainfall."
        )

    elif temperature >= 35:

        status = "check_irrigation"

        message = (
            f"High temperature is expected today. "
            f"Check the soil moisture of {crop_name} "
            f"and water if needed."
        )

    elif temperature >= 30:

        status = "monitor"

        message = (
            f"Warm weather is expected today. "
            f"Monitor the soil moisture of {crop_name}."
        )

    else:

        status = "monitor"

        message = (
            f"Check the soil moisture of {crop_name} "
            f"before watering."
        )


    return {

        "method": "weather_based",

        "crop_name": crop_name,

        "temperature": temperature,

        "expected_rainfall": rainfall,

        "rain_probability": rain_probability,

        "rain_exposed": rain_exposed,

        "crop_water_requirement": None,

        "water_deficit": None,

        "status": status,

        "message": message

    }


# ==========================================
# 8. CHECK WHETHER WATERING IS DUE
# ==========================================

def check_watering_due(
    crop_name: str,
    last_watered_at,
    timezone_name="Asia/Kolkata"
):

    interval = get_watering_interval(
        crop_name
    )

    days_since = get_days_since_watering(

        last_watered_at,

        timezone_name=timezone_name

    )


    if days_since is None:

        status = "history_unavailable"

    elif days_since == 0:

        status = "already_watered"

    elif interval is None:

        status = "interval_unavailable"

    elif days_since >= interval:

        status = "watering_check_due"

    else:

        status = "not_due"


    return {

        "crop_name": crop_name,

        "watering_interval_days": interval,

        "days_since_watering": days_since,

        "timezone": timezone_name,

        "status": status

    }
