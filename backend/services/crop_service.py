
import json
from pathlib import Path

from pyfao56.tools.tables import FAO56Tables


# INITIALIZE FAO-56 DATASET

tables = FAO56Tables()


# EXTENDED CROP DATASET PATH

DATA_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "extended_crop_data.json"
)




# CROP NAME ALIASES

CROP_ALIASES = {

    # Spinach
    "spinach (palak)": "spinach",
    "palak": "spinach",

    # Brinjal
    "brinjal": "eggplant",
    "kathirikai": "eggplant",
    "brinjal (kathirikai)": "eggplant",
    "brinjal (kathirikai) - co 1": "eggplant",
    "aubergine": "eggplant",

    # Capsicum
    "capsicum - california wonder": "sweet peppers bell",
    "california wonder": "sweet peppers bell",
    "bell pepper": "sweet peppers bell",
    "bell peppers": "sweet peppers bell",
    "sweet pepper": "sweet peppers bell",

    # Okra
    "okra (bhindi)": "okra",
    "bhindi": "okra",
    "vendakkai": "okra",
    "okra (vendakkai) - co 1": "okra",
    "lady's finger": "okra",

    # Chilli
    "chilli": "green chilli",
    "green chili": "green chilli",
    "milagai": "green chilli",
    "chilli (milagai) - k 1": "green chilli",

    # Fenugreek
    "fenugreek (methi)": "fenugreek",
    "methi": "fenugreek",

    # Coriander
    "cilantro": "coriander",
    "kothamalli": "coriander",

    # Curry leaves
    "karuveppilai": "curry leaves",
    "curry leaf": "curry leaves",

    # Lemon grass
    "lemongrass": "lemon grass"
}


# GET ALL AVAILABLE FAO CROPS

def get_available_crops():

    return tables.table12["Crop"].tolist()


# NORMALIZE CROP NAME

def normalize_crop_name(crop_name: str):

    crop_name = " ".join(
        crop_name.strip().lower().split()
    )

    return CROP_ALIASES.get(crop_name, crop_name)


# GET CROP COEFFICIENTS

def get_crop_coefficients(crop_name: str):

    crop_name = normalize_crop_name(crop_name)

    result = tables.table12[
        tables.table12["Crop"]
        .str.lower()
        .str.strip() == crop_name
    ]

    if result.empty:
        return None

    return result.to_dict(orient="records")


# GET CROP GROWTH STAGES

def get_crop_growth_stages(crop_name: str):

    crop_name = normalize_crop_name(crop_name)

    result = tables.table11[
        tables.table11["Crop"]
        .str.lower()
        .str.strip() == crop_name
    ]

    if result.empty:
        return None

    return result.to_dict(orient="records")


# IDENTIFY CURRENT GROWTH STAGE

def get_current_growth_stage(
    crop_age: int,
    growth_data: dict
):

    if crop_age < 0:
        raise ValueError("Crop age cannot be negative")

    initial = int(growth_data["Lini"])
    development = int(growth_data["Ldev"])
    mid = int(growth_data["Lmid"])
    late = int(growth_data["Llate"])

    if min(initial, development, mid, late) <= 0:
        raise ValueError("Invalid growth durations")

    if crop_age < initial:

        return "initial"

    elif crop_age < initial + development:

        return "development"

    elif crop_age < initial + development + mid:

        return "mid_season"

    elif crop_age < initial + development + mid + late:

        return "late_season"

    else:

        return "growth_cycle_completed"


# CALCULATE DYNAMIC CROP COEFFICIENT

def get_current_kc(
    crop_age: int,
    growth_data: dict,
    coefficients: dict
):

    if crop_age < 0:
        raise ValueError("Invalid crop age")

    kc_initial = float(coefficients["Kcmini"])
    kc_mid = float(coefficients["Kcmmid"])
    kc_end = float(coefficients["Kcmend"])

    initial = int(growth_data["Lini"])
    development = int(growth_data["Ldev"])
    mid = int(growth_data["Lmid"])
    late = int(growth_data["Llate"])

    if min(initial, development, mid, late) <= 0:

        raise ValueError("Invalid growth durations")

    stage = get_current_growth_stage(
        crop_age,
        growth_data
    )

    # Initial stage

    if stage == "initial":

        kc = kc_initial

    # Development stage

    elif stage == "development":

        days_in_stage = crop_age - initial

        kc = kc_initial + (
            days_in_stage / development
        ) * (kc_mid - kc_initial)

    # Mid-season stage

    elif stage == "mid_season":

        kc = kc_mid

    # Late-season stage

    elif stage == "late_season":

        days_in_stage = crop_age - (
            initial + development + mid
        )

        kc = kc_mid + (
            days_in_stage / late
        ) * (kc_end - kc_mid)

    # Growth cycle completed

    else:

        return None

    return round(kc, 4)


# LOAD EXTENDED RESEARCH DATASET

def load_extended_crop_data():

    if not DATA_PATH.exists():

        return {}

    with open(
        DATA_PATH,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(file)


# CROP DATA RESOLVER

def resolve_crop_data(crop_name: str):

    normalized_name = normalize_crop_name(
        crop_name
    )

    # LEVEL 1: FAO-56 DATASET

    coefficients = get_crop_coefficients(
        normalized_name
    )

    growth_stages = get_crop_growth_stages(
        normalized_name
    )

    if coefficients and growth_stages:

        return {

            "crop_name": crop_name,

            "normalized_name": normalized_name,

            "method": "fao56",

            "source": "FAO-56",

            "coefficients": coefficients,

            "growth_stages": growth_stages,

            "supports_etc": True

        }

    # LEVEL 2: EXTENDED RESEARCH DATASET

    extended_data = load_extended_crop_data()

    crop_data = extended_data.get(
        normalized_name
    )

    if crop_data and crop_data.get("verified"):

        if (
            crop_data.get("coefficients")
            and crop_data.get("growth_stages")
            and crop_data.get("source")
        ):

            return {

                "crop_name": crop_name,

                "normalized_name": normalized_name,

                "method": "research_based",

                "source": crop_data["source"],

                "coefficients": crop_data["coefficients"],

                "growth_stages": crop_data["growth_stages"],

                "supports_etc": True

            }

    # LEVEL 3: WEATHER-BASED FALLBACK

    return {

        "crop_name": crop_name,

        "normalized_name": normalized_name,

        "method": "weather_based",

        "source": "Weather and cultivation guidelines",

        "coefficients": None,

        "growth_stages": None,

        "supports_etc": False

    }

CROP_WATERING_INTERVALS = {
    "green chilli": 2,
    "coriander": 1,
    "fenugreek": 1,
    "curry leaves": 3,
    "spinach": 2
}


def get_watering_interval(crop_name: str):

    normalized_name = normalize_crop_name(
        crop_name
    )

    return CROP_WATERING_INTERVALS.get(
        normalized_name
    )

def estimate_crop_growth(crop_name: str, crop_age: int):

    crop_data = resolve_crop_data(crop_name)

    if not crop_data["supports_etc"]:

        return {
            "status": "unavailable",
            "growth_stage": None,
            "kc": None,
            "reason": "Scientific crop data unavailable"
        }

    coefficients = crop_data["coefficients"][0]

    profiles = crop_data["growth_stages"]

    estimates = []

    for profile in profiles:

        stage = get_current_growth_stage(
            crop_age,
            profile
        )

        kc = get_current_kc(
            crop_age,
            profile,
            coefficients
        )

        estimates.append({
            "region": profile.get("Region"),
            "planting_season": profile.get("Plant Date"),
            "total_days": sum(
                int(profile[key])
                for key in ["Lini", "Ldev", "Lmid", "Llate"]
            ),
            "growth_stage": stage,
            "kc": kc
        })

    stages = {
        item["growth_stage"]
        for item in estimates
    }

    kc_values = {
        item["kc"]
        for item in estimates
    }

    if len(stages) == 1 and len(kc_values) == 1:

        return {
            "status": "estimated",
            "growth_stage": estimates[0]["growth_stage"],
            "kc": estimates[0]["kc"],
            "method": "reference_profile_agreement",
            "source": crop_data["source"],
            "regionally_validated": False,
            "profiles": estimates
        }

    return {
        "status": "uncertain",
        "growth_stage": None,
        "kc": None,
        "reason": "Available growth profiles disagree",
        "regionally_validated": False,
        "profiles": estimates
    }