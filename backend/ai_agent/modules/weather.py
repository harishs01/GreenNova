
import requests

from services.location_service import get_location_by_id


WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"


class WeatherServiceError(RuntimeError):
    pass


# ==========================================
# RETRIEVE LIVE WEATHER
# ==========================================

def get_live_weather(location_id: str) -> dict:

    # Retrieve selected location from Open-Meteo

    location = get_location_by_id(location_id)

    lat = location["latitude"]
    lon = location["longitude"]


    # Prepare weather API parameters

    params = {
        "latitude": lat,
        "longitude": lon,

        "daily": [
            "temperature_2m_max",
            "temperature_2m_min",
            "precipitation_probability_max"
        ],

        "timezone": "auto",

        "forecast_days": 7
    }


    # Retrieve weather forecast

    try:

        response = requests.get(
            WEATHER_API_URL,
            params=params,
            timeout=15
        )

        response.raise_for_status()

        weather_data = response.json()

        daily = weather_data["daily"]

        max_temps = daily["temperature_2m_max"]

        min_temps = daily["temperature_2m_min"]

        rain_probs = daily[
            "precipitation_probability_max"
        ]


        # Calculate average weather conditions

        avg_max_temp = round(
            sum(max_temps) / len(max_temps), 1
        )

        avg_min_temp = round(
            sum(min_temps) / len(min_temps), 1
        )

        avg_rain_prob = round(
            sum(rain_probs) / len(rain_probs), 1
        )

    except (
        requests.RequestException,
        ValueError,
        KeyError,
        TypeError,
        ZeroDivisionError
    ) as e:

        raise WeatherServiceError(
            "Unable to retrieve live weather. "
            "Please try again later."
        ) from e


    # Classify weather conditions

    if avg_max_temp >= 34:

        condition = "Hot / Summer"

    elif avg_rain_prob >= 50:

        condition = "Rainy / Monsoon"

    else:

        condition = "Moderate / Pleasant"


    # Return complete location and weather details

    return {

        "location_id": location["location_id"],

        "city": location["city"],

        "state_id": location["state_id"],

        "state": location["state"],

        "district": location.get("district", ""),

        "country": location["country"],

        "country_code": location["country_code"],

        "latitude": lat,

        "longitude": lon,

        "timezone": (
            weather_data.get("timezone")
            or location.get("timezone")
        ),

        "avg_max_temp_c": avg_max_temp,

        "avg_min_temp_c": avg_min_temp,

        "rain_probability_pct": avg_rain_prob,

        "condition": condition,

        "source": "Open-Meteo Live API",

        "location_source": location["source"]

    }
