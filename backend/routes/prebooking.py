from typing import Annotated
from fastapi import APIRouter, Depends, Path

from dependencies.auth import require_role, verify_token
from schemas.prebooking import CreatePrebookingOffer, ChangePrebookingOffer, CreatePrebooking, PrebookingAction
from services import prebooking_service as service

router = APIRouter(tags=["Pre-booking"])
Id = Annotated[str, Path(pattern=r"^[a-f0-9]{64}$")]


@router.post("/seller/prebooking-listings", status_code=201)
def create(data: CreatePrebookingOffer, _user=Depends(require_role("grower")), token=Depends(verify_token)):
    return service.publish(token["uid"], data)


@router.get("/seller/prebooking-listings")
def list_mine(_user=Depends(require_role("grower")), token=Depends(verify_token)):
    return service.seller_offers(token["uid"])


@router.patch("/seller/prebooking-listings/{offer_id}")
def update(offer_id: Id, data: ChangePrebookingOffer, _user=Depends(require_role("grower")), token=Depends(verify_token)):
    return service.change_offer(token["uid"], offer_id, data)


@router.get("/prebooking/listings/{address_id}")
def browse(address_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{1,128}$")],
           _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return service.browse(token["uid"], address_id)


@router.post("/prebookings", status_code=201)
def create_booking(data: CreatePrebooking, _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return service.book(token["uid"], data)


@router.get("/prebookings/my")
def my_bookings(_user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return service.bookings(token["uid"])


@router.get("/seller/prebookings")
def incoming(_user=Depends(require_role("grower")), token=Depends(verify_token)):
    return service.bookings(token["uid"], seller_view=True)


@router.patch("/prebookings/{booking_id}/cancel")
def cancel(booking_id: Id, _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return service.change_booking(token["uid"], booking_id, "cancel", consumer=True)


@router.patch("/seller/prebookings/{booking_id}")
def act(booking_id: Id, data: PrebookingAction, _user=Depends(require_role("grower")), token=Depends(verify_token)):
    return service.change_booking(token["uid"], booking_id, data.action, data.quantity_g)
