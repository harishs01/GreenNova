from datetime import date, timedelta

import pytest
from pydantic import ValidationError
from schemas.prebooking import CreatePrebookingOffer, CreatePrebooking, PrebookingAction

pytestmark = pytest.mark.unit


def values():
    future = date.today() + timedelta(days=4)
    return dict(owner_type="individual", plant_id="sample", quantity_g=1000,
                price_per_kg_paise=5000, expected_harvest=future, booking_deadline=future)


@pytest.mark.parametrize("q", [0, -1, 1.2, True, "1000"])
def test_invalid_quantity(q):
    with pytest.raises(ValidationError):
        CreatePrebookingOffer(**{**values(), "quantity_g": q})


def test_source_validation():
    with pytest.raises(ValidationError):
        CreatePrebookingOffer(**{**values(), "community_id": "other"})
    with pytest.raises(ValidationError):
        CreatePrebookingOffer(**{**values(), "owner_type": "community"})
    with pytest.raises(ValidationError):
        CreatePrebookingOffer(**{**values(), "booking_deadline": date.today()+timedelta(days=5)})


def test_ready_needs_quantity():
    with pytest.raises(ValidationError):
        PrebookingAction(action="ready")
    with pytest.raises(ValidationError):
        PrebookingAction(action="accept", quantity_g=1000)


def test_booking_schema():
    assert CreatePrebooking(offer_id="a"*64, quantity_g=500, expected_price_per_kg_paise=5000).quantity_g == 500
    with pytest.raises(ValidationError):
        CreatePrebooking(offer_id="a"*64, quantity_g=500, expected_price_per_kg_paise=5000, consumer_id="other")
