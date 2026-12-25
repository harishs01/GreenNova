
from datetime import datetime, timezone, date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db
from dependencies.auth import require_role

from services.irrigation_tracking_service import (
    record_irrigation,
    get_irrigation_history,
    is_watered_today,
    get_local_timezone,
    to_utc
)

from services.irrigation_engine import (
    get_garden_location
)

from services.weather_service import get_weather


router = APIRouter(
    prefix="/garden-plants",
    tags=["Garden Management"]
)


# ==========================================
# REQUEST MODELS
# ==========================================

class PlantCreate(BaseModel):

    plan_id: str = Field(min_length=1)

    crop_name: str = Field(min_length=1)

    quantity: int = Field(
        default=1,
        ge=1,
        le=1000
    )

    planted_at: date


class HarvestRequest(BaseModel):

    actual_yield_kg: float = Field(
        default=0,
        ge=0
    )


# ==========================================
# RESOLVE GARDEN TIMEZONE
# ==========================================

def resolve_garden_timezone(
    plan_id,
    uid,
    timezone_cache=None
):

    cache_key = (uid, plan_id)

    if (
        timezone_cache is not None
        and cache_key in timezone_cache
    ):

        return timezone_cache[cache_key]

    try:

        location = get_garden_location(
            plan_id,
            uid
        )

        timezone_name = location.get(
            "timezone"
        )


        # Older garden plans may not have
        # a stored timezone

        if not timezone_name:

            weather = get_weather(

                location["latitude"],

                location["longitude"]

            )

            timezone_name = weather.get(
                "timezone"
            )

        if not timezone_name:

            raise ValueError(
                "Garden timezone not available"
            )


        # Validate timezone

        get_local_timezone(timezone_name)

    except Exception as exc:

        raise HTTPException(

            status_code=503,

            detail=(
                "Unable to resolve garden timezone"
            )

        ) from exc


    # Avoid repeated lookups for plants
    # belonging to the same garden

    if timezone_cache is not None:

        timezone_cache[cache_key] = timezone_name

    return timezone_name


# ==========================================
# CALCULATE PLANT PROGRESS
# ==========================================

def format_plant(
    doc,
    timezone_name=None,
    timezone_cache=None
):

    data = doc.to_dict()

    if timezone_name is None:

        timezone_name = resolve_garden_timezone(

            data["plan_id"],

            data["user_id"],

            timezone_cache

        )

    local_timezone = get_local_timezone(
        timezone_name
    )

    planted_at = date.fromisoformat(
        data["planted_at"]
    )


    # Use garden local date

    today = datetime.now(
        local_timezone
    ).date()

    growing_days = max(

        1,

        int(data["growing_days"])

    )

    days_completed = max(

        0,

        (today - planted_at).days

    )


    # ======================================
    # HARVESTED PLANTS
    # ======================================

    if data["status"] == "harvested":

        harvested_date = to_utc(

            data["harvested_at"]

        ).astimezone(

            local_timezone

        ).date()

        days_completed = max(

            0,

            (harvested_date - planted_at).days

        )

        progress = 100

        days_remaining = 0


    # ======================================
    # GROWING PLANTS
    # ======================================

    else:

        progress = min(

            100,

            round(

                (days_completed / growing_days) * 100,

                2

            )

        )

        days_remaining = max(

            0,

            growing_days - days_completed

        )


    # ======================================
    # IRRIGATION INFORMATION
    # ======================================

    last_watered_at = data.get(
        "last_watered_at"
    )

    watered_today = is_watered_today(

        last_watered_at,

        timezone_name=timezone_name

    )

    return {

        **data,

        "plant_id": doc.id,

        "timezone": timezone_name,

        "local_date": today.isoformat(),

        "days_completed": days_completed,

        "days_remaining": days_remaining,

        "growth_progress": progress,

        "last_watered_at": last_watered_at,

        "last_notification_at": data.get(
            "last_notification_at"
        ),

        "watering_count": data.get(
            "watering_count", 0
        ),

        "watered_today": watered_today

    }


# ==========================================
# VERIFY PLANT OWNERSHIP
# ==========================================

def get_owned_plant(plant_id, uid):

    doc_ref = db.collection(
        "garden_plants"
    ).document(plant_id)

    doc = doc_ref.get()

    if not doc.exists:

        raise HTTPException(

            status_code=404,

            detail="Plant not found"

        )

    data = doc.to_dict()

    if data.get("user_id") != uid:

        raise HTTPException(

            status_code=403,

            detail="Access denied"

        )

    return doc_ref, data


# ==========================================
# ADD SELECTED CROP TO MY GARDEN
# ==========================================

@router.post("", status_code=201)
def add_plant(

    plant: PlantCreate,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    uid = current_user["uid"]


    # ======================================
    # RETRIEVE ORIGINAL GARDEN PLAN
    # ======================================

    plan_doc = db.collection(
        "farming_plans"
    ).document(plant.plan_id).get()

    if not plan_doc.exists:

        raise HTTPException(

            status_code=404,

            detail="Garden plan not found"

        )

    plan_data = plan_doc.to_dict()


    # Verify ownership

    if plan_data.get("user_id") != uid:

        raise HTTPException(

            status_code=403,

            detail="Access denied"

        )


    # ======================================
    # RESOLVE GARDEN TIMEZONE
    # ======================================

    timezone_name = resolve_garden_timezone(

        plant.plan_id,

        uid

    )

    local_timezone = get_local_timezone(
        timezone_name
    )

    today = datetime.now(
        local_timezone
    ).date()


    # Validate planting date using
    # the garden's local calendar date

    if plant.planted_at > today:

        raise HTTPException(

            status_code=400,

            detail=(
                "Planting date cannot be in the future"
            )

        )


    # ======================================
    # GET AI RECOMMENDED CROPS
    # ======================================

    recommendations = plan_data["plan"].get(

        "crop_recommendations",

        []

    )

    selected_crop = next(

        (

            crop for crop in recommendations

            if crop["crop_name"].strip().lower()

            == plant.crop_name.strip().lower()

        ),

        None

    )

    if selected_crop is None:

        raise HTTPException(

            status_code=400,

            detail=(
                "Crop is not available in this garden plan"
            )

        )

    growing_days = int(
        selected_crop["harvest_days"]
    )

    if growing_days <= 0:

        raise HTTPException(

            status_code=400,

            detail="Invalid crop growing duration"

        )

    expected_harvest = (

        plant.planted_at

        + timedelta(days=growing_days)

    )


    # ======================================
    # CREATE INDEPENDENT PLANT RECORD
    # ======================================

    plant_record = {

        "user_id": uid,

        "plan_id": plant.plan_id,

        "garden_name": plan_data.get(

            "garden_name",

            "My Garden"

        ),

        "garden_type": plan_data.get(

            "garden_type",

            "Unspecified"

        ),

        "timezone": timezone_name,

        "crop_name": selected_crop["crop_name"],

        "category": selected_crop.get(

            "category",

            ""

        ),

        "quantity": plant.quantity,

        "planted_at": plant.planted_at.isoformat(),

        "growing_days": growing_days,

        "expected_harvest_at":
            expected_harvest.isoformat(),

        "crop_details": selected_crop,

        "status": "growing",

        "harvested_at": None,

        "actual_yield_kg": None,


        # Irrigation tracking fields

        "last_watered_at": None,

        "last_notification_at": None,

        "watering_count": 0,


        # Store creation timestamp in UTC

        "created_at": datetime.now(
            timezone.utc
        ).isoformat()

    }

    _, doc_ref = db.collection(
        "garden_plants"
    ).add(plant_record)

    return {

        "message": "Plant added to your garden",

        "plant": format_plant(

            doc_ref.get(),

            timezone_name=timezone_name

        )

    }


# ==========================================
# GET ALL PLANTS
# ==========================================

@router.get("")
def get_all_plants(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    uid = current_user["uid"]

    documents = db.collection(
        "garden_plants"
    ).where(

        filter=FieldFilter(
            "user_id",
            "==",
            uid
        )

    ).stream()


    # Reuse timezone for plants
    # belonging to the same garden

    timezone_cache = {}

    plants = [

        format_plant(

            doc,

            timezone_cache=timezone_cache

        )

        for doc in documents

    ]

    plants.sort(

        key=lambda plant: plant.get(
            "created_at", ""
        ),

        reverse=True

    )

    active_plants = [

        plant for plant in plants

        if plant["status"] == "growing"

    ]

    harvested_plants = [

        plant for plant in plants

        if plant["status"] == "harvested"

    ]

    return {

        "total": len(plants),

        "active_count": len(active_plants),

        "harvested_count": len(harvested_plants),

        "active_plants": active_plants,

        "harvested_plants": harvested_plants

    }


# ==========================================
# MARK PLANT AS HARVESTED
# ==========================================

@router.patch("/{plant_id}/harvest")
def harvest_plant(

    plant_id: str,

    harvest: HarvestRequest,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    doc_ref, data = get_owned_plant(

        plant_id,

        current_user["uid"]

    )

    if data["status"] == "harvested":

        raise HTTPException(

            status_code=409,

            detail="Plant is already harvested"

        )

    timezone_name = resolve_garden_timezone(

        data["plan_id"],

        current_user["uid"]

    )

    doc_ref.update({

        "status": "harvested",

        "harvested_at": datetime.now(
            timezone.utc
        ).isoformat(),

        "actual_yield_kg":
            harvest.actual_yield_kg,

        "timezone": timezone_name,

        # Cancel pending irrigation schedule

        "scheduled_notification_at": None,

        "scheduled_notification_date": None

    })

    return {

        "message": "Harvest completed successfully",

        "plant": format_plant(

            doc_ref.get(),

            timezone_name=timezone_name

        )

    }


# ==========================================
# MARK PLANT AS WATERED
# ==========================================

@router.patch("/{plant_id}/water")
def water_plant(

    plant_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    uid = current_user["uid"]

    doc_ref, data = get_owned_plant(

        plant_id,

        uid

    )


    # Prevent watering harvested plants

    if data["status"] != "growing":

        raise HTTPException(

            status_code=409,

            detail="Only growing plants can be watered"

        )


    # Resolve garden timezone

    timezone_name = resolve_garden_timezone(

        data["plan_id"],

        uid

    )


    # Transactional watering operation
    # Prevent duplicate watering records

    result = record_irrigation(

        doc_ref,

        timezone_name=timezone_name

    )

    status = result.get("status")


    # ======================================
    # HANDLE TRANSACTION RESULT
    # ======================================

    if status == "already_watered":

        return {

            "message": (
                "Plant is already marked as watered today"
            ),

            "plant": format_plant(

                doc_ref.get(),

                timezone_name=timezone_name

            )

        }

    if status == "skipped":

        raise HTTPException(

            status_code=409,

            detail=result.get(

                "message",

                "Unable to water plant"

            )

        )

    if status != "success":

        raise HTTPException(

            status_code=500,

            detail="Unable to record plant watering"

        )

    return {

        "message": (
            "Plant watering recorded successfully"
        ),

        "plant": format_plant(

            doc_ref.get(),

            timezone_name=timezone_name

        )

    }


# ==========================================
# GET PLANT IRRIGATION STATUS
# ==========================================

@router.get("/{plant_id}/irrigation")
def get_plant_irrigation(

    plant_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    uid = current_user["uid"]

    doc_ref, data = get_owned_plant(

        plant_id,

        uid

    )

    timezone_name = resolve_garden_timezone(

        data["plan_id"],

        uid

    )

    local_timezone = get_local_timezone(
        timezone_name
    )

    history = get_irrigation_history(
        doc_ref
    )

    return {

        "plant_id": plant_id,

        "crop_name": data["crop_name"],

        "status": data["status"],

        "timezone": timezone_name,

        "local_date": datetime.now(
            local_timezone
        ).date().isoformat(),

        "watered_today": is_watered_today(

            history["last_watered_at"],

            timezone_name=timezone_name

        ),

        **history

    }


# ==========================================
# REMOVE PLANT
# ==========================================

@router.delete("/{plant_id}")
def remove_plant(

    plant_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    from google.cloud import firestore

    doc_ref = db.collection(
        "garden_plants"
    ).document(plant_id)

    transaction = db.transaction()

    @firestore.transactional
    def execute(transaction):

        doc = doc_ref.get(
            transaction=transaction
        )

        if not doc.exists:

            raise HTTPException(
                status_code=404,
                detail="Plant not found"
            )

        data = doc.to_dict()

        if data.get("user_id") != current_user["uid"]:

            raise HTTPException(
                status_code=403,
                detail="Access denied"
            )

        if data.get("seller_allocated") or data.get("community_allocated"):

            raise HTTPException(
                status_code=409,
                detail="Plant is linked to seller inventory"
            )

        from services.order_service import digest
        offer_id = digest("prebooking", "individual", plant_id)
        offer = db.collection("prebooking_listings").document(offer_id).get(transaction=transaction)
        if offer.exists:
            record = offer.to_dict()
            if record.get("status") != "closed" or record.get("booked_g", 0) > 0:
                raise HTTPException(409, "Close the pre-booking offer and resolve its bookings first")
        transaction.delete(doc_ref)

    execute(transaction)

    return {
        "message": "Plant removed successfully"
    }