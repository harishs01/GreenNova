import pytest
from pydantic import ValidationError
from schemas.orders import CreateOrderRequest, SellerOrderAction

pytestmark = pytest.mark.unit


def item(**kwargs):
    return {"listing_id": "a" * 64, "quantity_g": 1000,
            "expected_price_per_kg_paise": 6000, **kwargs}


def test_valid_checkout():
    data = CreateOrderRequest(request_id="checkout_001", items=[item()])
    assert data.items[0].quantity_g == 1000


@pytest.mark.parametrize("quantity", [0, -1, 1.5, "1000", True, None, 100_000_001])
def test_invalid_quantity(quantity):
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=[item(quantity_g=quantity)])


@pytest.mark.parametrize("price", [0, -1, 1.5, "6000", True, 10_000_001])
def test_invalid_price(price):
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=[item(expected_price_per_kg_paise=price)])


@pytest.mark.parametrize("listing_id", ["", "../x", "b" * 63, "g" * 64])
def test_invalid_id(listing_id):
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=[item(listing_id=listing_id)])


@pytest.mark.parametrize("items", [[], [item(), item()], [item(listing_id=f"{i:064x}") for i in range(21)]])
def test_invalid_cart(items):
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=items)


def test_client_cannot_set_total_or_owner():
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=[item()],
                           total_amount_paise=1, consumer_id="other")
    with pytest.raises(ValidationError):
        CreateOrderRequest(request_id="checkout_001", items=[item(seller_id="fake")])


@pytest.mark.parametrize("action", ["accept", "reject", "fulfil"])
def test_actions(action):
    assert SellerOrderAction(action=action).action == action


@pytest.mark.parametrize("action", ["cancel", "paid", "fulfilled", "pending"])
def test_invalid_action(action):
    with pytest.raises(ValidationError):
        SellerOrderAction(action=action)
