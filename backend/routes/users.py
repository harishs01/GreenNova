from fastapi import APIRouter, Depends
from firebase_admin import firestore

from firebase_config import db
from schemas.user import UserUpdate

from dependencies.auth import (
    get_current_user,
    require_role
)


router = APIRouter(
    prefix="/users",
    tags=["User Management"]
)


# GET PROFILE

@router.get("/me")
def get_profile(
    current_user: dict = Depends(get_current_user)
):

    return current_user


# UPDATE PROFILE

@router.patch("/me")
def update_profile(
    user: UserUpdate,
    current_user: dict = Depends(get_current_user)
):

    uid = current_user["uid"]

    user_ref = db.collection("users").document(uid)

    user_ref.update({

        "name": user.name,

        "updated_at": firestore.SERVER_TIMESTAMP

    })

    return {

        "message": "Profile updated successfully",

        "user": user_ref.get().to_dict()

    }


# GROWER AUTHORIZATION

@router.get("/grower/dashboard")
def grower_dashboard(
    user: dict = Depends(require_role("grower"))
):

    return {

        "message": "Welcome to Grower Dashboard",

        "user": user

    }


# CONSUMER AUTHORIZATION

@router.get("/consumer/dashboard")
def consumer_dashboard(
    user: dict = Depends(require_role("consumer"))
):

    return {

        "message": "Welcome to Consumer Dashboard",

        "user": user

    }


# COORDINATOR AUTHORIZATION

@router.get("/coordinator/dashboard")
def coordinator_dashboard(
    user: dict = Depends(require_role("coordinator"))
):

    return {

        "message": "Welcome to Coordinator Dashboard",

        "user": user

    }