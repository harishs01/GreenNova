from fastapi import APIRouter, Depends

from dependencies.auth import require_role

from schemas.seller import (
    HarvestAllocationRequest
)

from services.seller_service import (
    allocate_harvest,
    get_seller_inventory
)


router = APIRouter(

    prefix="/seller",

    tags=["Seller Management"]
)


@router.post("/harvest/allocate")
def allocate_seller_harvest(

    request: HarvestAllocationRequest,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    return allocate_harvest(

        uid=current_user["uid"],

        plant_id=request.plant_id,

        quantity_g=request.quantity_g,

        pickup_id=request.pickup_id,
        delivery_radius_km=request.delivery_radius_km,
        request_id=request.request_id
    )


@router.get("/inventory")
def seller_inventory(

    current_user: dict = Depends(
        require_role("grower")
    )

):

    return get_seller_inventory(
        current_user["uid"]
    )