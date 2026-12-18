
import requests

from time import monotonic
from copy import deepcopy
from threading import Lock
from datetime import datetime
from zoneinfo import ZoneInfo


WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"

# Cache validity: 30 minutes
CACHE_TTL_SECONDS = 30 * 60

weather_cache = {}

cache_lock = Lock()

cache_stats = {
    "api_requests": 0,
    "cache_hits": 0
}


# ==========================================
# Retrieve and cache weather data
# ==========================================

def get_weather(latitude: float, longitude: float):

    cache_key = (
        round(float(latitude), 5),
        round(float(longitude), 5)
    )

    with cache_lock:

        now = monotonic()

        cached_data = weather_cache.get(cache_key)

        # Check whether cached weather is available

        if cached_data:

            cache_age = now - cached_data["cached_at"]

            cached_weather = cached_data["data"]

            local_today = datetime.now(
                ZoneInfo(cached_weather["timezone"])
            ).date().isoformat()

            forecast_date = cached_weather["daily"]["time"][0]

            # Reuse cache only if it is fresh
            # and belongs to the current local date

            if (
                cache_age < CACHE_TTL_SECONDS
                and forecast_date == local_today
            ):

                cache_stats["cache_hits"] += 1

                print(f"Weather cache HIT: {cache_key}")

                return deepcopy(cached_weather)


        # Request fresh weather data

        print(f"Weather cache MISS: {cache_key}")

        params = {

            "latitude": latitude,

            "longitude": longitude,

            # Current weather information

            "current": [
                "temperature_2m",
                "relative_humidity_2m",
                "wind_speed_10m",
                "weather_code",
                "is_day",
                "precipitation"
            ],

            # Hourly weather information

            "hourly": [
                "temperature_2m",
                "relative_humidity_2m",
                "precipitation_probability",
                "precipitation",
                "wind_speed_10m"
            ],

            # Daily weather information

            "daily": [
                "temperature_2m_max",
                "temperature_2m_min",
                "precipitation_sum",
                "precipitation_probability_max",
                "et0_fao_evapotranspiration",
                "sunrise",
                "sunset",
                "weather_code"
            ],

            "timezone": "auto",

            "forecast_days": 3
        }

        cache_stats["api_requests"] += 1

        response = requests.get(
            WEATHER_API_URL,
            params=params,
            timeout=15
        )

        response.raise_for_status()

        weather_data = response.json()


        # Remove expired cache entries

        current_time = monotonic()

        expired_keys = [

            key

            for key, value in weather_cache.items()

            if current_time - value["cached_at"]
            >= CACHE_TTL_SECONDS

        ]

        for key in expired_keys:

            weather_cache.pop(key, None)


        # Store fresh weather data

        weather_cache[cache_key] = {

            "data": weather_data,

            "cached_at": current_time

        }

        return deepcopy(weather_data)


# ==========================================
# Retrieve weather cache statistics
# ==========================================

def get_weather_cache_stats():

    with cache_lock:

        total_requests = (
            cache_stats["api_requests"]
            + cache_stats["cache_hits"]
        )

        hit_rate = 0

        if total_requests > 0:

            hit_rate = round(

                cache_stats["cache_hits"]
                / total_requests * 100,

                2

            )

        return {

            "cached_locations": len(weather_cache),

            "api_requests": cache_stats["api_requests"],

            "cache_hits": cache_stats["cache_hits"],

            "total_requests": total_requests,

            "cache_hit_rate": hit_rate

        }


# ==========================================
# Clear weather cache
# ==========================================

def clear_weather_cache():

    with cache_lock:

        weather_cache.clear()

        cache_stats["api_requests"] = 0

        cache_stats["cache_hits"] = 0
