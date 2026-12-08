from fastapi import Depends, HTTPException
from fastapi.security import (
    HTTPBearer,
    HTTPAuthorizationCredentials
)

from firebase_admin import auth
from firebase_config import db


security = HTTPBearer(auto_error=False)


# AUTHENTICATION

def verify_token(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):

    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication token required",
            headers={"WWW-Authenticate": "Bearer"}
        )

    token = credentials.credentials

    try:

        decoded_token = auth.verify_id_token(
            token,
            check_revoked=True
        )

        return decoded_token

    except (
        auth.InvalidIdTokenError,
        auth.ExpiredIdTokenError,
        auth.RevokedIdTokenError,
        auth.UserDisabledError,
        auth.UserNotFoundError
    ):

        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"}
        )


# GET AUTHENTICATED USER

def get_current_user(
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    user_doc = (
        db.collection("users")
        .document(uid)
        .get()
    )

    if not user_doc.exists:

        raise HTTPException(
            status_code=404,
            detail="User profile not found"
        )

    return user_doc.to_dict()


# AUTHORIZATION

def require_role(*allowed_roles):

    def role_checker(
        current_user: dict = Depends(get_current_user)
    ):

        if current_user.get("role") not in allowed_roles:

            raise HTTPException(
                status_code=403,
                detail="You do not have permission"
            )

        return current_user

    return role_checker