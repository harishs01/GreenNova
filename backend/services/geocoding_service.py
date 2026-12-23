
import requests
import math


GEOCODING_API_URL = (
    "https://geocoding-api.open-meteo.com/v1/search"
)


# Common alternative city spellings

CITY_ALIASES = {
    "kancheepuram": "Kanchipuram",
    "kanchipuram": "Kanchipuram",
    "cuddolre": "Cuddalore",
    "madras": "Chennai",
    "trichy": "Tiruchirappalli",
    "trichirapalli": "Tiruchirappalli",
    "kovai": "Coimbatore",
    "tanjore": "Thanjavur",
    "pondicherry": "Puducherry",
    "bangalore": "Bengaluru"
}


class LocationNotFoundError(ValueError):
    pass


class AmbiguousLocationError(ValueError):
    pass


class GeocodingServiceError(RuntimeError):
    pass


def normalize_city_name(city_name: str) -> str:

    if not isinstance(city_name, str):
        raise LocationNotFoundError(
            "Invalid city name"
        )

    city_name = " ".join(city_name.strip().split())

    if len(city_name) < 2:
        raise LocationNotFoundError(
            "Please enter a valid city name"
        )

    return CITY_ALIASES.get(
        city_name.casefold(),
        city_name
    )


def get_city_coordinates(city_name: str) -> dict:

    normalized_city = normalize_city_name(city_name)

    params = {
        "name": normalized_city,
        "count": 20,
        "language": "en",
        "format": "json",
        "countryCode": "IN"
    }

    try:

        response = requests.get(
            GEOCODING_API_URL,
            params=params,
            timeout=10
        )

        response.raise_for_status()

        data = response.json()

    except (requests.RequestException, ValueError) as e:

        raise GeocodingServiceError(
            "Unable to retrieve location information. "
            "Please try again."
        ) from e


    # Accept only Indian locations

    results = [
        item
        for item in data.get("results", [])
        if item.get("country_code") == "IN"
    ]

    if not results:

        raise LocationNotFoundError(
            f"Location '{city_name}' was not found in India."
        )


    # Find exact city name matches

    exact_matches = [
        item
        for item in results
        if item.get("name", "").casefold()
        == normalized_city.casefold()
    ]

    if not exact_matches:

        raise LocationNotFoundError(
            f"Unable to verify location '{city_name}'. "
            "Please check the city spelling."
        )


    # Avoid silently choosing between multiple cities

    if len(exact_matches) > 1:

        raise AmbiguousLocationError(
            f"Multiple locations found for '{city_name}'. "
            "A more specific location is required."
        )


    location = exact_matches[0]

    latitude = float(location["latitude"])
    longitude = float(location["longitude"])


    # Validate coordinates

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):

        raise GeocodingServiceError(
            "Invalid coordinates received"
        )


    return {
        "city": location["name"],
        "latitude": latitude,
        "longitude": longitude,
        "state": location.get("admin1"),
        "district": location.get("admin2"),
        "country": location.get("country"),
        "country_code": location.get("country_code"),
        "timezone": location.get("timezone"),
        "location_id": location.get("id"),
        "source": "Open-Meteo Geocoding API"
    }
