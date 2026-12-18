
from fastapi import APIRouter, Depends, HTTPException

from dependencies.auth import verify_token
from schemas.notification import FCMTokenRegister
from services.notification_service import (
    register_fcm_token,
    unregister_fcm_token
)
from firebase_config import db


router = APIRouter(
    prefix="/notifications",
    tags=["Notifications"]
)


# REGISTER FCM TOKEN

@router.post("/register-token")
def register_token(
    request: FCMTokenRegister,
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    user_doc = db.collection("users").document(uid).get()

    if not user_doc.exists:
        raise HTTPException(
            status_code=404,
            detail="User profile not found"
        )

    return register_fcm_token(
        uid,
        request.fcm_token
    )


# UNREGISTER FCM TOKEN

@router.post("/unregister-token")
def unregister_token(
    request: FCMTokenRegister,
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    return unregister_fcm_token(
        uid,
        request.fcm_token
    )