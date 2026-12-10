import logging

from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import firestore

from dependencies.auth import require_role
from ai_agent.treatment_agent import treatment_agent


router = APIRouter(
    prefix="/treatment",
    tags=["AI Plant Treatment"]
)

logger = logging.getLogger(__name__)


def get_user_id(current_user):

    uid = (
        current_user.get("uid")
        or current_user.get("user_id")
        or current_user.get("sub")
    )

    if not uid:
        raise HTTPException(
            status_code=401,
            detail="Invalid user identity."
        )

    return uid


def get_owned_scan(db, scan_id, user_id):

    snapshot = (
        db.collection("disease_scans")
        .document(scan_id)
        .get()
    )

    if not snapshot.exists:

        raise HTTPException(
            status_code=404,
            detail="Disease scan not found."
        )

    scan = snapshot.to_dict()

    if scan.get("user_id") != user_id:

        raise HTTPException(
            status_code=403,
            detail="Access denied."
        )

    return scan


# ==========================================
# GENERATE TREATMENT FROM DISEASE SCAN
# ==========================================

@router.post("/generate/{scan_id}")
def generate_treatment(
    scan_id: str,
    force: bool = False,
    current_user: dict = Depends(
        require_role("grower")
    )
):

    db = firestore.client()

    user_id = get_user_id(current_user)

    scan = get_owned_scan(
        db,
        scan_id,
        user_id
    )

    report_ref = (
        db.collection("treatment_reports")
        .document(scan_id)
    )

    # Return previously generated report
    # Avoid unnecessary Gemini API calls

    existing = report_ref.get()

    if existing.exists:

        report = existing.to_dict()

        if report.get("user_id") != user_id:

            raise HTTPException(
                status_code=403,
                detail="Access denied."
            )

        if not force and report.get("report_version") == 2 and report.get("success"):
            return {**report, "cached": True, "saved": True}

    # Reject unsupported or failed disease scans

    if scan.get("status") in [
        "unsupported_crop",
        "disease_analysis_failed"
    ]:

        raise HTTPException(
            status_code=422,
            detail=(
                "Treatment is unavailable "
                "for this disease scan."
            )
        )

    disease_analysis = (
        scan.get("disease_analysis") or {}
    )

    crop_name = (
        scan.get("predicted_crop")
        or disease_analysis.get("predicted_crop")
        or disease_analysis.get("crop")
    )

    disease_name = (
        scan.get("disease")
        or scan.get("candidate_disease")
        or disease_analysis.get("candidate_disease")
    )

    confidence = (
        scan.get("disease_confidence")
        or disease_analysis.get("confidence")
        or 0
    )

    if not crop_name or not disease_name:

        raise HTTPException(
            status_code=422,
            detail="Missing disease prediction."
        )

    # Only use server-stored scan information

    try:

        confidence = float(confidence)

        # Preserve uncertainty from plant health engine
        # even when raw disease confidence is high

        effective_confidence = confidence

        if (
            scan.get("status") == "uncertain"
            or scan.get("crop_match") is False
            or scan.get("leaf_detected") is not True
        ):

            effective_confidence = min(
                confidence,
                84.99
            )

        result = treatment_agent.generate_plan(

            crop_name=crop_name,

            disease_name=disease_name,

            confidence=effective_confidence,

            plant_details={

                "plant_name": scan.get(
                    "plant_name"
                ),

                "scientific_name": scan.get(
                    "scientific_name"
                ),

                "identification_confidence": scan.get(
                    "identification_confidence"
                ),

                "scan_status": scan.get(
                    "status"
                ),

                "growing_environment": "urban garden",

                "location": "India"

            }

        )

    except Exception:

        logger.exception(
            "Treatment generation failed"
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "Treatment generation is temporarily "
                "unavailable. Please try again."
            )
        )

    report = {

        **result,

        "report_id": scan_id,

        "scan_id": scan_id,

        "user_id": user_id,

        "plant_name": scan.get("plant_name"),

        "prediction_confidence": confidence,

        "effective_treatment_confidence": (
            effective_confidence
        ),

        "scan_status": scan.get("status")

    }

    # Save report in Firebase

    try:

        report_ref.set(report)

    except Exception:

        logger.exception(
            "Treatment report storage failed"
        )

        return {

            **report,

            "saved": False,

            "cached": False,

            "storage_warning": (
                "Report generated but could not "
                "be saved."
            )

        }

    return {

        **report,

        "saved": True,

        "cached": False

    }


# ==========================================
# GET TREATMENT HISTORY
# ==========================================

@router.get("/history")
def get_treatment_history(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    db = firestore.client()

    user_id = get_user_id(current_user)

    documents = (

        db.collection("treatment_reports")

        .where(
            filter=firestore.FieldFilter(
                "user_id",
                "==",
                user_id
            )
        )

        .stream()

    )

    reports = []

    for document in documents:

        reports.append({

            **document.to_dict(),

            "report_id": document.id

        })

    reports.sort(

        key=lambda item: item.get(
            "generated_at", ""
        ),

        reverse=True

    )

    return {

        "success": True,

        "total_reports": len(reports),

        "reports": reports

    }


# ==========================================
# GET INDIVIDUAL TREATMENT REPORT
# ==========================================

@router.get("/history/{report_id}")
def get_treatment_report(

    report_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    db = firestore.client()

    user_id = get_user_id(current_user)

    document = (

        db.collection("treatment_reports")

        .document(report_id)

        .get()

    )

    if not document.exists:

        raise HTTPException(
            status_code=404,
            detail="Treatment report not found."
        )

    report = document.to_dict()

    if report.get("user_id") != user_id:

        raise HTTPException(
            status_code=403,
            detail="Access denied."
        )

    return {

        **report,

        "report_id": document.id

    }


# ==========================================
# DELETE TREATMENT REPORT
# ==========================================

@router.delete("/history/{report_id}")
def delete_treatment_report(

    report_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    db = firestore.client()

    user_id = get_user_id(current_user)

    reference = (

        db.collection("treatment_reports")

        .document(report_id)

    )

    document = reference.get()

    if not document.exists:

        raise HTTPException(
            status_code=404,
            detail="Treatment report not found."
        )

    report = document.to_dict()

    if report.get("user_id") != user_id:

        raise HTTPException(
            status_code=403,
            detail="Access denied."
        )

    reference.delete()

    return {

        "success": True,

        "message": "Treatment report deleted."

    }
