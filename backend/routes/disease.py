import logging

from datetime import datetime, timezone

from fastapi import (
    APIRouter,
    UploadFile,
    File,
    Depends,
    HTTPException
)

from firebase_admin import firestore
from starlette.concurrency import run_in_threadpool

from dependencies.auth import require_role

from ai_agent.plant_health_engine import plant_health_engine
from ai_agent.disease_engine import disease_engine


router = APIRouter(
    prefix="/disease",
    tags=["Plant Disease Detection"]
)

logger = logging.getLogger(__name__)

MAX_IMAGE_SIZE = 10 * 1024 * 1024

COLLECTION_NAME = "disease_scans"


# ==========================================
# FIREBASE DATABASE
# ==========================================

def get_db():

    return firestore.client()


# ==========================================
# GET AUTHENTICATED USER ID
# ==========================================

def get_user_id(current_user):

    user_id = (
        current_user.get("uid")
        or current_user.get("user_id")
        or current_user.get("sub")
    )

    if not user_id:

        raise HTTPException(
            status_code=401,
            detail="Invalid authenticated user"
        )

    return user_id


# ==========================================
# ANALYZE PLANT IMAGE
# ==========================================

@router.post("/analyze")
async def analyze_plant(

    image: UploadFile = File(...),

    current_user: dict = Depends(
        require_role("grower")
    )

):

    user_id = get_user_id(current_user)

    allowed_types = {
        "image/jpeg",
        "image/png",
        "image/webp"
    }

    if image.content_type not in allowed_types:

        raise HTTPException(
            status_code=400,
            detail="Only JPG, PNG and WEBP images are supported"
        )

    try:

        image_bytes = await image.read(
            MAX_IMAGE_SIZE + 1
        )

    finally:

        await image.close()

    if not image_bytes:

        raise HTTPException(
            status_code=400,
            detail="Empty image"
        )

    if len(image_bytes) > MAX_IMAGE_SIZE:

        raise HTTPException(
            status_code=413,
            detail="Image size exceeds 10 MB"
        )

    # Run ML inference without blocking
    # the FastAPI event loop.

    try:

        result = await run_in_threadpool(
            plant_health_engine.analyze,
            image_bytes
        )

    except Exception:

        logger.exception("Plant health analysis failed")

        raise HTTPException(
            status_code=500,
            detail="Plant health analysis failed"
        )

    if not result.get("success"):

        raise HTTPException(
            status_code=422,
            detail=result
        )

    # ======================================
    # SAVE REPORT TO FIREBASE
    # ======================================

    scan_data = {

        **result,

        "user_id": user_id,

        "image_name": image.filename,

        "created_at": datetime.now(
            timezone.utc
        ).isoformat()
    }

    try:

        db = get_db()

        doc_ref = db.collection(
            COLLECTION_NAME
        ).document()

        scan_data["scan_id"] = doc_ref.id

        await run_in_threadpool(
            doc_ref.set,
            scan_data
        )

    except Exception:

        logger.exception("Failed to save disease report")

        return {

            **result,

            "saved": False,

            "storage_warning": (
                "Analysis completed but history "
                "could not be saved."
            )
        }

    return {

        **scan_data,

        "saved": True
    }


# ==========================================
# GET ALL SCAN HISTORY
# ==========================================

@router.get("/history")
def get_disease_history(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    user_id = get_user_id(current_user)

    db = get_db()

    docs = db.collection(
        COLLECTION_NAME
    ).where(
        "user_id",
        "==",
        user_id
    ).stream()

    scans = []

    for doc in docs:

        data = doc.to_dict()

        data["scan_id"] = doc.id

        scans.append(data)

    scans.sort(

        key=lambda item: item.get(
            "created_at", ""
        ),

        reverse=True
    )

    return {

        "success": True,

        "total_scans": len(scans),

        "healthy_scans": sum(
            1 for scan in scans
            if scan.get("status") == "healthy"
        ),

        "disease_scans": sum(
            1 for scan in scans
            if scan.get("status") == "possible_disease"
        ),

        "uncertain_scans": sum(
            1 for scan in scans
            if scan.get("status") == "uncertain"
        ),

        "scans": scans
    }


# ==========================================
# GET SINGLE SCAN REPORT
# ==========================================

@router.get("/history/{scan_id}")
def get_scan_report(

    scan_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    user_id = get_user_id(current_user)

    db = get_db()

    doc = db.collection(
        COLLECTION_NAME
    ).document(
        scan_id
    ).get()

    if not doc.exists:

        raise HTTPException(
            status_code=404,
            detail="Scan report not found"
        )

    data = doc.to_dict()

    if data.get("user_id") != user_id:

        raise HTTPException(
            status_code=403,
            detail="Access denied"
        )

    return {

        **data,

        "scan_id": doc.id
    }


# ==========================================
# DELETE SCAN REPORT
# ==========================================

@router.delete("/history/{scan_id}")
def delete_scan_report(

    scan_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    user_id = get_user_id(current_user)

    db = get_db()

    doc_ref = db.collection(
        COLLECTION_NAME
    ).document(scan_id)

    doc = doc_ref.get()

    if not doc.exists:

        raise HTTPException(
            status_code=404,
            detail="Scan report not found"
        )

    data = doc.to_dict()

    if data.get("user_id") != user_id:

        raise HTTPException(
            status_code=403,
            detail="Access denied"
        )

    doc_ref.delete()

    return {

        "success": True,

        "message": "Scan report deleted successfully",

        "scan_id": scan_id
    }


# ==========================================
# SUPPORTED CROPS
# ==========================================

@router.get("/supported-crops")
def get_supported_crops():

    return {

        "success": True,

        "plant_identification": "Pl@ntNet",

        "disease_model": "EfficientNetB0-V3",

        "framework": "PyTorch",

        "supported_crops": (
            disease_engine.get_supported_crops()
        ),

        "total_disease_classes": 15,

        "message": (
            "Automatic plant identification is available "
            "for many species. Disease detection is "
            "limited to trained crop classes."
        )
    }