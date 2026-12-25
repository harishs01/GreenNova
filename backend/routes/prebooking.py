from typing import Annotated, Literal
from fastapi import APIRouter, Depends, Path
from schemas.prebooking import ConfirmProduceRequest
from dependencies.auth import require_role, verify_token
from schemas.prebooking import CreatePrebookingOffer, ChangePrebookingOffer, CreatePrebooking, PrebookingAction
from services import prebooking_service as service
from schemas.prebooking import GrowerPrebookingSettings, CreateProduceRequest, ProduceRequestAction
from services import produce_request_service as demand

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


# Consumer-led pre-booking (v2). Existing offer APIs remain for old bookings.


@router.get("/prebooking/growers")
def discover_growers(sort: Literal["nearest", "all"] = "nearest",
                     _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return demand.discover(token["uid"], sort)


@router.get("/seller/prebooking-settings")
def request_settings(_user=Depends(require_role("grower")), token=Depends(verify_token)):
    return demand.settings(token["uid"])


@router.put("/seller/prebooking-settings")
def update_request_settings(data: GrowerPrebookingSettings,
                            _user=Depends(require_role("grower")), token=Depends(verify_token)):
    return demand.change_settings(token["uid"], data)


@router.post("/prebooking/requests", status_code=201)
def send_request(data: CreateProduceRequest,
                 _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return demand.create_request(token["uid"], data)


@router.get("/prebooking/requests/my")
def my_requests(_user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return demand.requests(token["uid"])


@router.get("/seller/prebooking-requests")
def incoming_requests(_user=Depends(require_role("grower")), token=Depends(verify_token)):
    return demand.requests(token["uid"], seller_view=True)


@router.patch("/seller/prebooking-requests/{booking_id}")
def act_on_request(booking_id: Id, data: ProduceRequestAction,
                   _user=Depends(require_role("grower")), token=Depends(verify_token)):
    return demand.change_request(
    token["uid"],
    booking_id,
    data.action,
    plant_id=data.plant_id,
    price_per_kg_paise=data.price_per_kg_paise
)


@router.patch("/prebooking/requests/{booking_id}/cancel")
def cancel_request(booking_id: Id, _user=Depends(require_role("consumer")), token=Depends(verify_token)):
    return demand.change_request(token["uid"], booking_id, "cancel", consumer=True)

@router.patch("/prebooking/requests/{booking_id}/confirm")
def confirm_request(
    booking_id: Id,
    data: ConfirmProduceRequest,
    _user=Depends(require_role("consumer")),
    token=Depends(verify_token)
):

    return demand.change_request(
        token["uid"],
        booking_id,
        "confirm",
        consumer=True,
        price_per_kg_paise=data.expected_price_per_kg_paise
    )