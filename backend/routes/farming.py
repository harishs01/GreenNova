from fastapi import APIRouter, Depends, HTTPException
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db
from dependencies.auth import require_role


router = APIRouter(
    prefix="/farming-plans",
    tags=["Farming Plans"]
)


def format_plan(doc):

    data = doc.to_dict()

    return {
        **data["plan"],
        "firebase_plan_id": doc.id,
        "garden_name": data.get("garden_name", "My Garden"),
        "garden_type": data.get("garden_type", "Unspecified"),
        "created_at": data.get("created_at"),
        "inputs": data.get("inputs", {})
    }


def get_user_documents(uid):

    documents = db.collection("farming_plans").where(
        filter=FieldFilter("user_id", "==", uid)
    ).stream()

    return sorted(
        documents,
        key=lambda doc: doc.to_dict().get("created_at", ""),
        reverse=True
    )


# GET ALL GARDEN PLANS

@router.get("")
def get_all_plans(
    current_user: dict = Depends(require_role("grower"))
):

    documents = get_user_documents(current_user["uid"])

    plans = [
        format_plan(doc)
        for doc in documents
    ]

    return {
        "total": len(plans),
        "plans": plans
    }


# GET LATEST GARDEN PLAN

@router.get("/latest")
def get_latest_plan(
    current_user: dict = Depends(require_role("grower"))
):

    documents = get_user_documents(current_user["uid"])

    if not documents:
        return {"plan": None}

    return {
        "plan": format_plan(documents[0])
    }


# GET SPECIFIC GARDEN PLAN

@router.get("/{plan_id}")
def get_specific_plan(
    plan_id: str,
    current_user: dict = Depends(require_role("grower"))
):

    doc = db.collection("farming_plans").document(plan_id).get()

    if not doc.exists:
        raise HTTPException(
            status_code=404,
            detail="Garden plan not found"
        )

    data = doc.to_dict()

    if data.get("user_id") != current_user["uid"]:
        raise HTTPException(
            status_code=403,
            detail="Access denied"
        )

    return {
        "plan": format_plan(doc)
    }