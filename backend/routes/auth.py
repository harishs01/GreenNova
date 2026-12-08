from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import firestore
from google.api_core.exceptions import AlreadyExists

from firebase_config import db
from schemas.user import UserRegister
from dependencies.auth import verify_token


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


# REGISTER USER

@router.post("/register", status_code=201)
def register_user(
    user: UserRegister,
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    user_ref = db.collection("users").document(uid)

    user_data = {

        "uid": uid,

        "name": user.name,

        "email": token_data.get("email"),

        "role": user.role,

        "email_verified": token_data.get(
            "email_verified", False
        ),

        "auth_provider": token_data.get(
            "firebase", {}
        ).get("sign_in_provider"),

        "created_at": firestore.SERVER_TIMESTAMP,

        "last_login_at": firestore.SERVER_TIMESTAMP

    }

    if token_data.get("phone_number"):

        user_data["phone_number"] = (
            token_data["phone_number"]
        )

    try:

        user_ref.create(user_data)

    except AlreadyExists:

        raise HTTPException(
            status_code=409,
            detail="User already registered"
        )

    return {

        "message": "Registration successful",

        "user": user_ref.get().to_dict()

    }


# LOGIN USER

@router.post("/login")
def login_user(
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    user_ref = db.collection("users").document(uid)

    user_doc = user_ref.get()

    if not user_doc.exists:

        raise HTTPException(
            status_code=404,
            detail="User profile not found. Complete registration."
        )

    user_ref.update({

        "last_login_at": firestore.SERVER_TIMESTAMP,

        "email": token_data.get("email"),

        "email_verified": token_data.get(
            "email_verified", False
        ),

        "auth_provider": token_data.get(
            "firebase", {}
        ).get("sign_in_provider")

    })

    return {

        "message": "Login successful",

        "user": user_ref.get().to_dict()

    }