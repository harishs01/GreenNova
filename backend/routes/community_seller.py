from fastapi import APIRouter, Depends

from dependencies.auth import require_role, verify_token

from services.community_seller_service import (
    get_seller_communities,
    get_community_inventory,
    get_member_contributions
)


router = APIRouter(
    prefix="/seller/communities",
    tags=["Community Seller Management"]
)


@router.get("")
def seller_communities(
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    return get_seller_communities(
        token_data["uid"]
    )


@router.get("/{cid}/inventory")
def community_inventory(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    return get_community_inventory(
        token_data["uid"],
        cid
    )


@router.get("/{cid}/contributions")
def member_contributions(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    return get_member_contributions(
        token_data["uid"],
        cid
    )