
from services.weather_service import get_weather


# ==========================================
# WEATHER CODE MAPPING
# ==========================================

WEATHER_CONDITIONS = {

    0: "Clear sky",

    1: "Mainly clear",

    2: "Partly cloudy",

    3: "Overcast",

    45: "Foggy",

    48: "Depositing rime fog",

    51: "Light drizzle",

    53: "Moderate drizzle",

    55: "Heavy drizzle",

    56: "Light freezing drizzle",

    57: "Heavy freezing drizzle",

    61: "Slight rain",

    63: "Moderate rain",

    65: "Heavy rain",

    66: "Light freezing rain",

    67: "Heavy freezing rain",

    71: "Slight snowfall",

    73: "Moderate snowfall",

    75: "Heavy snowfall",

    77: "Snow grains",

    80: "Slight rain showers",

    81: "Moderate rain showers",

    82: "Violent rain showers",

    85: "Slight snow showers",

    86: "Heavy snow showers",

    95: "Thunderstorm",

    96: "Thunderstorm with slight hail",

    99: "Thunderstorm with heavy hail"

}


RAIN_WEATHER_CODES = {

    51, 53, 55,

    56, 57,

    61, 63, 65,

    66, 67,

    80, 81, 82

}


# ==========================================
# CONVERT WEATHER CODE INTO CONDITION
# ==========================================

def get_weather_condition(code):

    return WEATHER_CONDITIONS.get(
        code,
        "Unknown"
    )


# ==========================================
# CHECK FORECAST CONSISTENCY
# ==========================================

def check_forecast_consistency(
    weather_code,
    rainfall,
    rain_probability
):

    if rainfall is None:

        return {

            "forecast_status": "unavailable",

            "forecast_note":
                "Precipitation amount is unavailable."

        }

    # Rain-related weather code but zero
    # measurable precipitation

    if (
        weather_code in RAIN_WEATHER_CODES
        and rainfall == 0
    ):

        return {

            "forecast_status": "inconsistent",

            "forecast_note": (
                "The weather condition indicates rain, "
                "but no measurable precipitation "
                "is forecast."
            )

        }

    # Zero probability but positive precipitation

    if (
        rain_probability is not None
        and rain_probability == 0
        and rainfall > 0
    ):

        return {

            "forecast_status": "inconsistent",

            "forecast_note": (
                "The forecast reports precipitation "
                "despite a zero precipitation probability."
            )

        }

    return {

        "forecast_status": "normal",

        "forecast_note": None

    }


# ==========================================
# SAFELY RETRIEVE DAILY WEATHER VALUES
# ==========================================

def get_daily_value(daily, key, index):

    values = daily.get(key) or []

    if 0 <= index < len(values):

        return values[index]

    return None


# ==========================================
# GENERATE WEATHER ADVISORIES
# ==========================================

def generate_weather_advisories(today):

    advisories = []

    rain_probability = today.get(
        "rain_probability_pct"
    )

    rainfall = today.get(
        "rainfall_mm"
    )

    max_temperature = today.get(
        "max_temperature_c"
    )


    # ======================================
    # RAINFALL ADVISORY
    # ======================================

    if (
        rain_probability is not None
        and rainfall is not None
        and rain_probability >= 60
        and rainfall > 0
    ):

        advisories.append({

            "type": "rainfall",

            "title": "Rainfall expected",

            "message": (
                "Rainfall is expected in your garden "
                "location today. Check soil moisture "
                "before watering."
            )

        })


    # ======================================
    # HIGH TEMPERATURE ADVISORY
    # ======================================

    if (
        max_temperature is not None
        and max_temperature >= 35
    ):

        advisories.append({

            "type": "heat",

            "title": "High temperature expected",

            "message": (
                "High temperatures are expected today. "
                "Monitor your plants for heat stress."
            )

        })

    return advisories


# ==========================================
# BUILD LIVE WEATHER DASHBOARD RESPONSE
# ==========================================

def get_dashboard_weather(latitude, longitude):

    weather = get_weather(
        latitude,
        longitude
    )

    current = weather.get("current", {})

    daily = weather.get("daily", {})

    forecast = []


    # ======================================
    # BUILD THREE-DAY FORECAST
    # ======================================

    for index, date in enumerate(
        daily.get("time", [])
    ):

        weather_code = get_daily_value(
            daily,
            "weather_code",
            index
        )

        rainfall = get_daily_value(
            daily,
            "precipitation_sum",
            index
        )

        rain_probability = get_daily_value(
            daily,
            "precipitation_probability_max",
            index
        )


        # Check forecast consistency

        consistency = check_forecast_consistency(
            weather_code,
            rainfall,
            rain_probability
        )


        forecast.append({

            "date": date,

            "max_temperature_c": get_daily_value(
                daily,
                "temperature_2m_max",
                index
            ),

            "min_temperature_c": get_daily_value(
                daily,
                "temperature_2m_min",
                index
            ),

            "rainfall_mm": rainfall,

            "rain_probability_pct":
                rain_probability,

            "et0_mm": get_daily_value(
                daily,
                "et0_fao_evapotranspiration",
                index
            ),

            "sunrise": get_daily_value(
                daily,
                "sunrise",
                index
            ),

            "sunset": get_daily_value(
                daily,
                "sunset",
                index
            ),

            "weather_code": weather_code,

            "condition": get_weather_condition(
                weather_code
            ),

            "forecast_status":
                consistency["forecast_status"],

            "forecast_note":
                consistency["forecast_note"]

        })


    # ======================================
    # TODAY'S FORECAST
    # ======================================

    today = forecast[0] if forecast else {}

    current_code = current.get(
        "weather_code"
    )


    # ======================================
    # FINAL DASHBOARD RESPONSE
    # ======================================

    return {

        "source": "Open-Meteo",

        "timezone": weather.get(
            "timezone"
        ),

        "latitude": latitude,

        "longitude": longitude,

        "weather_time": current.get(
            "time"
        ),

        "current": {

            "temperature_c": current.get(
                "temperature_2m"
            ),

            "humidity_pct": current.get(
                "relative_humidity_2m"
            ),

            "wind_speed_kmh": current.get(
                "wind_speed_10m"
            ),

            "precipitation_mm": current.get(
                "precipitation"
            ),

            "weather_code": current_code,

            "condition": get_weather_condition(
                current_code
            ),

            "is_day": current.get(
                "is_day"
            )

        },

        "today": today,

        "forecast": forecast,

        "advisories": generate_weather_advisories(
            today
        )

    }
