from typing import Annotated

from fastapi import APIRouter, Depends, Path
from dependencies.auth import require_role, verify_token
from schemas.marketplace import CreateListingRequest, UpdateListingRequest
from services.marketplace_service import (
    create_listing, update_listing, get_marketplace, get_seller_listings
)

router = APIRouter(tags=["Marketplace"])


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
