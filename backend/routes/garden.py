from datetime import datetime, timezone, date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db
from dependencies.auth import require_role


router = APIRouter(
    prefix="/garden-plants",
    tags=["Garden Management"]
)


# REQUEST MODELS

class PlantCreate(BaseModel):

    plan_id: str = Field(min_length=1)
    crop_name: str = Field(min_length=1)
    quantity: int = Field(default=1, ge=1, le=1000)
    planted_at: date


class HarvestRequest(BaseModel):

    actual_yield_kg: float = Field(default=0, ge=0)


# CALCULATE PLANT PROGRESS

def format_plant(doc):

    data = doc.to_dict()

    planted_at = date.fromisoformat(
        data["planted_at"]
    )

    today = datetime.now(timezone.utc).date()

    growing_days = max(
        1,
        int(data["growing_days"])
    )

    days_completed = max(
        0,
        (today - planted_at).days
    )

    if data["status"] == "harvested":

        harvested_date = date.fromisoformat(
            data["harvested_at"][:10]
        )

        days_completed = max(
            0,
            (harvested_date - planted_at).days
        )

        progress = 100
        days_remaining = 0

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

    return {
        **data,
        "plant_id": doc.id,
        "days_completed": days_completed,
        "days_remaining": days_remaining,
        "growth_progress": progress
    }


# VERIFY PLANT OWNERSHIP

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

    if doc.to_dict().get("user_id") != uid:

        raise HTTPException(
            status_code=403,
            detail="Access denied"
        )

    return doc_ref, doc.to_dict()


# ADD SELECTED CROP TO MY GARDEN

@router.post("", status_code=201)
def add_plant(
    plant: PlantCreate,
    current_user: dict = Depends(require_role("grower"))
):

    uid = current_user["uid"]

    today = datetime.now(timezone.utc).date()

    if plant.planted_at > today:

        raise HTTPException(
            status_code=400,
            detail="Planting date cannot be in the future"
        )

    # Retrieve original garden plan

    plan_doc = db.collection(
        "farming_plans"
    ).document(plant.plan_id).get()

    if not plan_doc.exists:

        raise HTTPException(
            status_code=404,
            detail="Garden plan not found"
        )

    plan_data = plan_doc.to_dict()

    # Verify garden plan ownership

    if plan_data.get("user_id") != uid:

        raise HTTPException(
            status_code=403,
            detail="Access denied"
        )

    # Get AI recommended crops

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
            detail="Crop is not available in this garden plan"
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

    # Create independent plant record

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

        "created_at": datetime.now(
            timezone.utc
        ).isoformat()
    }

    _, doc_ref = db.collection(
        "garden_plants"
    ).add(plant_record)

    return {
        "message": "Plant added to your garden",
        "plant": format_plant(doc_ref.get())
    }


# GET ALL PLANTS

@router.get("")
def get_all_plants(
    current_user: dict = Depends(require_role("grower"))
):

    uid = current_user["uid"]

    documents = db.collection(
        "garden_plants"
    ).where(
        filter=FieldFilter("user_id", "==", uid)
    ).stream()

    plants = [
        format_plant(doc)
        for doc in documents
    ]

    plants.sort(
        key=lambda plant: plant.get("created_at", ""),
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


# MARK PLANT AS HARVESTED

@router.patch("/{plant_id}/harvest")
def harvest_plant(
    plant_id: str,
    harvest: HarvestRequest,
    current_user: dict = Depends(require_role("grower"))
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

    doc_ref.update({

        "status": "harvested",

        "harvested_at": datetime.now(
            timezone.utc
        ).isoformat(),

        "actual_yield_kg": harvest.actual_yield_kg

    })

    return {
        "message": "Harvest completed successfully",
        "plant": format_plant(doc_ref.get())
    }


# REMOVE PLANT

@router.delete("/{plant_id}")
def remove_plant(
    plant_id: str,
    current_user: dict = Depends(require_role("grower"))
):

    doc_ref, _ = get_owned_plant(
        plant_id,
        current_user["uid"]
    )

    doc_ref.delete()

    return {
        "message": "Plant removed successfully"
    }