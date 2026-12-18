
import math
import requests


GEOCODING_API_URL = (
    "https://geocoding-api.open-meteo.com/v1"
)


# ==========================================
# CUSTOM EXCEPTIONS
# ==========================================

class LocationNotFoundError(ValueError):
    pass


class LocationServiceError(RuntimeError):
    pass


# ==========================================
# CALL OPEN-METEO GEOCODING API
# ==========================================

def request_geocoding(endpoint, params):

    try:

        response = requests.get(
            f"{GEOCODING_API_URL}/{endpoint}",
            params=params,
            timeout=10
        )

        if response.status_code == 404:
            raise LocationNotFoundError(
                "Location not found."
            )

        response.raise_for_status()

        return response.json()

    except (requests.RequestException, ValueError) as e:

        if isinstance(e, LocationNotFoundError):
            raise

        raise LocationServiceError(
            "Unable to retrieve location information."
        ) from e


# ==========================================
# FORMAT LOCATION RESPONSE
# ==========================================

def format_location(location):

    latitude = float(location["latitude"])
    longitude = float(location["longitude"])

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):
        raise LocationServiceError(
            "Invalid location coordinates."
        )

    return {
        "location_id": str(location["id"]),
        "city": location["name"],
        "state_id": str(
            location.get("admin1_id") or ""
        ),
        "state": location.get("admin1", ""),
        "district": location.get("admin2", ""),
        "country": location.get("country", ""),
        "country_code": location.get(
            "country_code", ""
        ),
        "latitude": latitude,
        "longitude": longitude,
        "timezone": location.get("timezone"),
        "source": "Open-Meteo Geocoding API"
    }


# ==========================================
# SEARCH LOCATIONS
# ==========================================

def search_locations(
    query: str,
    country_code: str = None,
    limit: int = 10
):

    query = query.strip()

    if len(query) < 2:
        return []

    params = {
        "name": query,
        "count": max(1, min(limit, 100)),
        "language": "en",
        "format": "json"
    }

    if country_code:
        params["countryCode"] = (
            country_code.strip().upper()
        )

    data = request_geocoding(
        "search",
        params
    )

    results = data.get("results") or []

    locations = []

    for location in results:

        try:

            locations.append(
                format_location(location)
            )

        except (
            KeyError,
            ValueError,
            TypeError,
            LocationServiceError
        ):
            continue

    return locations


# ==========================================
# RETRIEVE LOCATION USING UNIQUE ID
# ==========================================

def get_location_by_id(location_id: str):

    location_id = str(location_id).strip()

    if not location_id.isdigit():

        raise LocationNotFoundError(
            "Invalid Open-Meteo location ID."
        )

    data = request_geocoding(
        "get",
        {"id": location_id}
    )

    if not data or "id" not in data:

        raise LocationNotFoundError(
            "Selected location was not found."
        )

    try:

        return format_location(data)

    except (KeyError, ValueError, TypeError) as e:

        raise LocationServiceError(
            "Incomplete location information."
        ) from e
