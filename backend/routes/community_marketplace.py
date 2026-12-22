from typing import Annotated

from fastapi import APIRouter, Depends, Path

from dependencies.auth import require_role, verify_token
from schemas.community_marketplace import CreateCommunityListingRequest
from schemas.marketplace import UpdateListingRequest
from services.community_marketplace_service import (
    create_community_listing, update_community_listing
)

router = APIRouter(prefix="/seller/community-listings", tags=["Community Marketplace"])


@router.post("")
def publish_community_listing(
    request: CreateCommunityListingRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token),
):
    return create_community_listing(token_data["uid"], request)


@router.patch("/{listing_id}")
def change_community_listing_status(
    listing_id: Annotated[str, Path(pattern=r"^[a-f0-9]{64}$")],
    request: UpdateListingRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token),
):
    return update_community_listing(token_data["uid"], listing_id, request)
