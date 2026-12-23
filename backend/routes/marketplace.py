from typing import Annotated

from services.marketplace_service import get_nearby_marketplace
from fastapi import APIRouter, Depends, Path
from dependencies.auth import require_role, verify_token
from schemas.marketplace import CreateListingRequest, UpdateListingRequest
from services.marketplace_service import (
    create_listing, update_listing, get_marketplace, get_seller_listings
)

from routes.delivery import router as delivery_router

router = APIRouter(tags=["Marketplace"])
router.include_router(delivery_router)


@router.post("/seller/listings")
def publish_listing(
    request: CreateListingRequest,
    current_user: dict = Depends(require_role("grower"))
):
    return create_listing(current_user["uid"], request)


@router.get("/seller/listings")
def my_listings(current_user: dict = Depends(require_role("grower"))):
    return get_seller_listings(current_user["uid"])


@router.patch("/seller/listings/{listing_id}")
def change_listing_status(
    listing_id: Annotated[str, Path(pattern=r"^[a-f0-9]{64}$")],
    request: UpdateListingRequest,
    current_user: dict = Depends(require_role("grower"))
):
    return update_listing(current_user["uid"], listing_id, request)


@router.get("/marketplace/listings")
def browse_marketplace(token: dict = Depends(verify_token)):
    return get_marketplace()

@router.get("/marketplace/nearby/{address_id}")
def nearby_marketplace(
    address_id: str = Path(
        pattern=r"^[A-Za-z0-9_-]{1,128}$"
    ),

    current_user: dict = Depends(
        require_role("consumer")
    )
):

    return get_nearby_marketplace(
        current_user["uid"],
        address_id
    )
