import requests

def get_live_weather(city_name: str) -> dict:
    """
    Fetches live coordinates and 7-day weather forecast from Open-Meteo (No API key needed).
    Includes a safe fallback if offline during a demo.
    """
    try:
        # Step 1: Convert city name to Latitude & Longitude
        geo_url = f"https://geocoding-api.open-meteo.com/v1/search?name={city_name}&count=1&language=en&format=json"
        geo_res = requests.get(geo_url, timeout=5).json()
        
        if not geo_res.get("results"):
            raise ValueError(f"City '{city_name}' not found")
            
        loc = geo_res["results"][0]
        lat, lon = loc["latitude"], loc["longitude"]

        # Step 2: Fetch 7-day forecast (Temp & Precipitation)
        weather_url = (
            f"https://api.open-meteo.com/v1/forecast?"
            f"latitude={lat}&longitude={lon}"
            f"&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max"
            f"&timezone=auto"
        )
        w_res = requests.get(weather_url, timeout=5).json()
        daily = w_res["daily"]

        avg_max_temp = round(sum(daily["temperature_2m_max"]) / len(daily["temperature_2m_max"]), 1)
        avg_min_temp = round(sum(daily["temperature_2m_min"]) / len(daily["temperature_2m_min"]), 1)
        avg_rain_prob = round(sum(daily["precipitation_probability_max"]) / len(daily["precipitation_probability_max"]), 1)

        if avg_max_temp >= 34:
            condition = "Hot / Summer"
        elif avg_rain_prob >= 50:
            condition = "Rainy / Monsoon"
        else:
            condition = "Moderate / Pleasant"

        return {
            "city": loc["name"],
            "latitude": lat,
            "longitude": lon,
            "avg_max_temp_c": avg_max_temp,
            "avg_min_temp_c": avg_min_temp,
            "rain_probability_pct": avg_rain_prob,
            "condition": condition,
            "source": "Open-Meteo Live API"
        }

    except Exception as e:
        return {
            "city": city_name,
            "latitude": 13.08,
            "longitude": 80.27,
            "avg_max_temp_c": 31.0,
            "avg_min_temp_c": 24.5,
            "rain_probability_pct": 25.0,
            "condition": "Moderate / Fallback",
            "source": f"Fallback ({str(e)})"
        }

if __name__ == "__main__":
    print(get_live_weather("Chennai"))