
import math
import logging
import requests

from fastapi import APIRouter, Depends, HTTPException

from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db

from dependencies.auth import require_role

from services.weather_dashboard_service import get_dashboard_weather


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/farming-plans",
    tags=["Farming Plans"]
)


# ==========================================
# FORMAT GARDEN PLAN
# ==========================================

def format_plan(doc):

    data = doc.to_dict()

    return {

        **data["plan"],

        "firebase_plan_id": doc.id,

        "garden_name": data.get(
            "garden_name",
            "My Garden"
        ),

        "garden_type": data.get(
            "garden_type",
            "Unspecified"
        ),

        "created_at": data.get("created_at"),

        "inputs": data.get("inputs", {})

    }


# ==========================================
# GET USER GARDEN DOCUMENTS
# ==========================================

def get_user_documents(uid):

    documents = db.collection("farming_plans").where(

        filter=FieldFilter(
            "user_id",
            "==",
            uid
        )

    ).stream()

    return sorted(

        documents,

        key=lambda doc: doc.to_dict().get(
            "created_at",
            ""
        ),

        reverse=True

    )


# ==========================================
# GET OWNED GARDEN PLAN
# ==========================================

def get_owned_plan(plan_id, uid):

    doc = db.collection(
        "farming_plans"
    ).document(plan_id).get()


    # Check whether the garden exists

    if not doc.exists:

        raise HTTPException(

            status_code=404,

            detail="Garden plan not found"

        )


    data = doc.to_dict()


    # Verify garden ownership

    if data.get("user_id") != uid:

        raise HTTPException(

            status_code=403,

            detail="Access denied"

        )

    return doc


# ==========================================
# GET ALL GARDEN PLANS
# ==========================================

@router.get("")
def get_all_plans(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    documents = get_user_documents(
        current_user["uid"]
    )

    plans = [

        format_plan(doc)

        for doc in documents

    ]

    return {

        "total": len(plans),

        "plans": plans

    }


# ==========================================
# GET LATEST GARDEN PLAN
# ==========================================

@router.get("/latest")
def get_latest_plan(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    documents = get_user_documents(
        current_user["uid"]
    )

    if not documents:

        return {
            "plan": None
        }

    return {

        "plan": format_plan(documents[0])

    }


# ==========================================
# GET SPECIFIC GARDEN PLAN
# ==========================================

@router.get("/{plan_id}")
def get_specific_plan(

    plan_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    doc = get_owned_plan(

        plan_id,

        current_user["uid"]

    )

    return {

        "plan": format_plan(doc)

    }


# ==========================================
# GET LIVE GARDEN WEATHER
# ==========================================

@router.get("/{plan_id}/weather")
def get_garden_weather(

    plan_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    uid = current_user["uid"]


    # STEP 1: Verify garden ownership

    doc = get_owned_plan(
        plan_id,
        uid
    )

    data = doc.to_dict()


    # STEP 2: Retrieve saved garden location

    # STEP 2: Retrieve saved garden location

    plan = data.get("plan") or {}

    weather_analysis = plan.get("weather_analysis") or {}

    inputs = data.get("inputs") or {}

    latitude = weather_analysis.get("latitude")

    longitude = weather_analysis.get("longitude")

    city = (
        weather_analysis.get("city")
        or inputs.get("city")
        or inputs.get("location")
        or "Unknown location"
    )


    # STEP 3: Validate location availability

    if latitude is None or longitude is None:

        raise HTTPException(

            status_code=422,

            detail=(
                "Garden location coordinates are missing. "
                "Please update the garden location."
            )

        )


    # STEP 4: Convert coordinates into numbers

    try:

        latitude = float(latitude)

        longitude = float(longitude)

    except (ValueError, TypeError, OverflowError):

        raise HTTPException(

            status_code=422,

            detail="Invalid garden location coordinates"

        )


    # STEP 5: Validate coordinate ranges

    if (

        not math.isfinite(latitude)

        or not math.isfinite(longitude)

        or not -90 <= latitude <= 90

        or not -180 <= longitude <= 180

    ):

        raise HTTPException(

            status_code=422,

            detail="Garden location coordinates are out of range"

        )


    # STEP 6: Retrieve live weather

    try:

        weather = get_dashboard_weather(

            latitude,

            longitude

        )


    # Handle weather API timeout

    except requests.exceptions.Timeout:

        logger.warning(
            "Weather API timed out for garden %s",
            plan_id
        )

        raise HTTPException(

            status_code=504,

            detail="Weather service timed out. Please try again."

        )


    # Handle weather API connection failure

    except requests.exceptions.ConnectionError:

        logger.warning(
            "Weather API connection failed for garden %s",
            plan_id
        )

        raise HTTPException(

            status_code=503,

            detail="Weather service is temporarily unavailable"

        )


    # Handle other weather API errors

    except requests.exceptions.RequestException:

        logger.exception(
            "Weather API request failed for garden %s",
            plan_id
        )

        raise HTTPException(

            status_code=502,

            detail="Unable to retrieve weather information"

        )


    # Handle unexpected weather processing errors

    except Exception:

        logger.exception(
            "Weather processing failed for garden %s",
            plan_id
        )

        raise HTTPException(

            status_code=500,

            detail="Unable to process weather information"

        )


    # STEP 7: Return garden and weather information

    return {

        "plan_id": plan_id,

        "garden_name": data.get(
            "garden_name",
            "My Garden"
        ),

        "garden_type": data.get(
            "garden_type",
            "Unspecified"
        ),

        "city": city or "Unknown location",

        "weather": weather

    }
