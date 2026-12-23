from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Path
)

from firebase_admin import firestore

from firebase_config import db

from dependencies.auth import require_role

from schemas.address import AddressRequest

from services.address_service import search_addresses


router = APIRouter(
    prefix="/addresses",
    tags=["Consumer Addresses"]
)


def user_reference(uid):
    return db.collection("users").document(uid)


def address_collection(uid):
    return user_reference(uid).collection("addresses")


# ==========================================
# SEARCH ADDRESS
# ==========================================

@router.get("/search")
def autocomplete_address(
    q: str = Query(
        ...,
        min_length=3,
        max_length=200
    ),
    current_user: dict = Depends(
        require_role("consumer")
    )
):
    if len(q.strip()) < 3:
        raise HTTPException(
            status_code=422,
            detail="Enter at least three characters."
        )

    return search_addresses(q)


# ==========================================
# GET ALL SAVED ADDRESSES
# ==========================================

@router.get("")
def get_addresses(
    current_user: dict = Depends(
        require_role("consumer")
    )
):
    uid = current_user["uid"]

    user_doc = user_reference(uid).get()

    user_data = user_doc.to_dict() or {}

    selected_id = user_data.get("selected_address_id")

    addresses = []

    for doc in address_collection(uid).stream():

        addresses.append({
            **doc.to_dict(),
            "id": doc.id,
            "selected": doc.id == selected_id
        })

    addresses.sort(
        key=lambda address: not address["selected"]
    )

    return {
        "addresses": addresses,
        "selected_address_id": selected_id
    }


# ==========================================
# ADD NEW ADDRESS
# ==========================================

@router.post("", status_code=201)
def create_address(
    data: AddressRequest,

    current_user: dict = Depends(
        require_role("consumer")
    )
):
    uid = current_user["uid"]

    address_ref = address_collection(uid).document()

    batch = db.batch()

    batch.set(
        address_ref,
        {
            **data.model_dump(),
            "created_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP
        }
    )

    batch.set(
        user_reference(uid),
        {
            "selected_address_id": address_ref.id
        },
        merge=True
    )

    batch.commit()

    return {
        "message": "Address saved successfully.",
        "address_id": address_ref.id
    }


# ==========================================
# EDIT SAVED ADDRESS
# ==========================================

@router.put("/{address_id}")
def update_address(
    data: AddressRequest,

    address_id: str = Path(
        pattern=r"^[A-Za-z0-9_-]{1,128}$"
    ),

    current_user: dict = Depends(
        require_role("consumer")
    )
):
    uid = current_user["uid"]

    address_ref = address_collection(uid).document(
        address_id
    )

    @firestore.transactional
    def execute(transaction):

        snapshot = address_ref.get(
            transaction=transaction
        )

        if not snapshot.exists:
            raise HTTPException(
                status_code=404,
                detail="Address not found."
            )

        transaction.update(
            address_ref,
            {
                **data.model_dump(),
                "updated_at": firestore.SERVER_TIMESTAMP
            }
        )

        transaction.set(
            user_reference(uid),
            {"selected_address_id": address_id},
            merge=True
        )

    execute(db.transaction())

    return {
        "message": "Address updated successfully."
    }


# ==========================================
# SELECT DELIVERY ADDRESS
# ==========================================

@router.patch("/{address_id}/select")
def select_address(
    address_id: str = Path(
        pattern=r"^[A-Za-z0-9_-]{1,128}$"
    ),

    current_user: dict = Depends(
        require_role("consumer")
    )
):
    uid = current_user["uid"]

    address_ref = address_collection(uid).document(
        address_id
    )

    @firestore.transactional
    def execute(transaction):

        snapshot = address_ref.get(
            transaction=transaction
        )

        if not snapshot.exists:
            raise HTTPException(
                status_code=404,
                detail="Address not found."
            )

        transaction.set(
            user_reference(uid),
            {"selected_address_id": address_id},
            merge=True
        )

    execute(db.transaction())

    return {
        "message": "Delivery address changed.",
        "selected_address_id": address_id
    }


# ==========================================
# DELETE ADDRESS
# ==========================================

@router.delete("/{address_id}")
def delete_address(
    address_id: str = Path(
        pattern=r"^[A-Za-z0-9_-]{1,128}$"
    ),

    current_user: dict = Depends(
        require_role("consumer")
    )
):
    uid = current_user["uid"]

    address_ref = address_collection(uid).document(
        address_id
    )

    user_ref = user_reference(uid)

    @firestore.transactional
    def execute(transaction):

        address_doc = address_ref.get(
            transaction=transaction
        )

        user_doc = user_ref.get(
            transaction=transaction
        )

        if not address_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Address not found."
            )

        user_data = user_doc.to_dict() or {}

        transaction.delete(address_ref)

        if user_data.get("selected_address_id") == address_id:

            transaction.set(
                user_ref,
                {"selected_address_id": None},
                merge=True
            )

    execute(db.transaction())

    return {
        "message": "Address deleted successfully."
    }