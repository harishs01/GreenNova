import pytest
from fastapi import HTTPException
from services.community_stock import community_stock_balance, ensure_no_marketplace_reservations

pytestmark = pytest.mark.unit

def test_legacy_stock():
    assert community_stock_balance({"delivered_grams": 5000, "sold_grams": 1000}) == (5000, 1000, 0, 4000)

@pytest.mark.parametrize("crop", [
    {"delivered_grams": 1000, "sold_grams": 800, "marketplace_reserved_grams": 300},
    {"delivered_grams": 1000, "marketplace_reserved_grams": -1},
    {"delivered_grams": 1000, "marketplace_reserved_grams": True},
    {"delivered_grams": 1000, "sold_grams": "1"},
])
def test_invalid_stock(crop):
    with pytest.raises(HTTPException) as exc:
        community_stock_balance(crop)
    assert exc.value.status_code == 409

def test_no_reservation_guard():
    ensure_no_marketplace_reservations({"crops":[{"delivered_grams": 1000}]})
    with pytest.raises(HTTPException) as exc:
        ensure_no_marketplace_reservations({"crops":[{"delivered_grams": 1000, "marketplace_reserved_grams": 1}]})
    assert exc.value.status_code == 409
