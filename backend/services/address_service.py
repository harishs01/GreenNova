import re
import os
import math
import requests

from pathlib import Path
from dotenv import load_dotenv
from fastapi import HTTPException


load_dotenv(
    Path(__file__).resolve().parents[1] / ".env"
)


GEOAPIFY_API_KEY = os.getenv("GEOAPIFY_API_KEY")

AUTOCOMPLETE_URL = (
    "https://api.geoapify.com/v1/geocode/autocomplete"
)


def _lookup(query: str):

    if not GEOAPIFY_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Address search is not configured."
        )

    params = {
        "text": query.strip(),
        "filter": "countrycode:in",
        "format": "json",
        "limit": 12,
        "lang": "en",
        "apiKey": GEOAPIFY_API_KEY
    }

    try:
        response = requests.get(
            AUTOCOMPLETE_URL,
            params=params,
            timeout=4
        )

        if response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Too many searches. Please try again shortly."
            )

        response.raise_for_status()

        data = response.json()

    except (requests.RequestException, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Address search is temporarily unavailable."
        )

    results = []

    for item in data.get("results", []):

        latitude = item.get("lat")
        longitude = item.get("lon")

        if latitude is None or longitude is None:
            continue

        if not (
            math.isfinite(latitude)
            and math.isfinite(longitude)
            and -90 <= latitude <= 90
            and -180 <= longitude <= 180
        ):
            continue

        formatted = item.get("formatted")

        if not formatted:
            continue

        results.append({
            "place_id": item.get("place_id"),
            "formatted_address": formatted,
            "street": item.get("street", ""),
            "city": item.get("city", ""),
            "state": item.get("state", ""),
            "postcode": item.get("postcode", ""),
            "latitude": latitude,
            "longitude": longitude,
            "result_type": item.get("result_type", "")
        })

    return results


PIN = re.compile(r"(?<!\d)([1-9]\d{2})\s?(\d{3})(?!\d)")
ALIASES = (
    ("pillayar", "pillaiyar"), ("koil", "kovil"),
    ("kanchipuram", "kancheepuram"), ("theru", "street"), ("st", "street"),
)


def _words(text):
    tokens = re.findall(r"\w+", text.casefold())
    return [dict(ALIASES).get(t, t) for t in tokens]


def _variant(text):
    aliases = dict(ALIASES)
    aliases.update({right: left for left, right in ALIASES})
    aliases["street"] = "theru"
    return re.sub(r"\w+", lambda m: aliases.get(m[0].lower(), m[0]), text)


def search_addresses(query: str):
    text = re.sub(r"\s*,\s*", ", ", query.strip())
    match = PIN.search(text)
    pin = "".join(match.groups()) if match else ""
    if pin:
        text = PIN.sub("", text).strip(" ,-")
    first = text.split(",")[0]
    street = _words(first)
    if "street" in street:
        street = street[:street.index("street")]
    else:
        street = []
    important = {w for w in street if not w.isdigit() and w not in {"no", "koil", "kovil"}}
    def acceptable(row):
        if pin and re.sub(r"\s", "", str(row.get("postcode"))) != pin:
            return False
        if not important:
            return True
        actual = _words(row.get("street") or row["formatted_address"].split(",")[0])
        return important.issubset(actual)

    full = ", ".join(filter(None, [text, pin]))
    queries = [full]
    if pin or "street" in _words(text):
        queries.append(_variant(full))
    results = []
    for candidate in dict.fromkeys(queries):
        results = [r for r in _lookup(candidate) if acceptable(r)][:7]
        if results:
            break

    # A postcode centroid is only a starting view, never a delivery address.
    center = None
    if not results and pin and text:
        try:
            for row in _lookup(pin):
                if re.sub(r"\s", "", str(row["postcode"])) == pin:
                    center = {k: row[k] for k in ("latitude", "longitude")}
                    break
        except HTTPException:
            pass
    return {"total": len(results), "results": results, "center": center}


def calculate_distance_km(lat1, lon1, lat2, lon2):

    earth_radius_km = 6371.0

    lat1 = math.radians(lat1)
    lon1 = math.radians(lon1)

    lat2 = math.radians(lat2)
    lon2 = math.radians(lon2)

    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1

    a = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1)
        * math.cos(lat2)
        * math.sin(delta_lon / 2) ** 2
    )

    a = max(0.0, min(1.0, a))

    return (
        2
        * earth_radius_km
        * math.asin(math.sqrt(a))
    )
