"""Consumer-led requests: uses the existing isolated demo emulator fixture."""
from datetime import timedelta

import pytest

from schemas.prebooking import CreateProduceRequest, GrowerPrebookingSettings
from services import produce_request_service as demand
from .test_prebooking import scenario, fails

pytestmark = pytest.mark.integration


def payload(s, **changes):
    return CreateProduceRequest(**{
        "grower_id": s["seller"], "request_id": "demand_test_123",
        "crop_name": "Tomato", "quantity_g": 1000, "price_per_kg_paise": 6000,
        "required_date": demand.today() + timedelta(days=5), **changes,
    })


def test_discover_and_settings(scenario):
    s = scenario
    db, uid = s["db"], s["seller"]
    point = db.collection("seller_delivery_locations").document("individual_" + uid)
    point.update({"latitude": 20.0, "delivery_radius_km": 1})
    db.collection("users").document(uid).update({"email": "private@example.invalid"})
    demand.change_settings(uid, GrowerPrebookingSettings(accepting_requests=True, public_area="Chennai"))
    growers = demand.discover(s["buyer"])["growers"]
    row = next(g for g in growers if g["grower_id"] == uid)
    assert row["distance_km"] > 1 and row["within_delivery_radius"] is False
    assert row["current_crops"] == ["Tomato"]
    assert row["public_area"] == "Chennai"
    assert not {"email", "latitude", "longitude", "formatted_address"} & row.keys()
    assert any(g["grower_id"] == uid for g in demand.discover(s["buyer"], "all")["growers"])
    point.delete()
    row = next(g for g in demand.discover(s["buyer"])["growers"] if g["grower_id"] == uid)
    assert row["distance_km"] is None
    demand.change_settings(uid, GrowerPrebookingSettings(accepting_requests=False))
    assert not any(g["grower_id"] == uid for g in demand.discover(s["buyer"])["growers"])
    fails(409, demand.create_request, s["buyer"], payload(s))


def test_request_accept_ready_checkout(scenario):
    s = scenario
    b = demand.create_request(s["buyer"], payload(s))
    bid = b["booking_id"]
    assert b["status"] == "pending" and b["amount_paise"] == 6000
    assert demand.create_request(s["buyer"], payload(s)) == b
    fails(409, demand.create_request, s["buyer"], payload(s, quantity_g=1200))
    assert not s["p"].bookings(s["buyer"])["bookings"]
    assert demand.requests(s["seller"], True)["bookings"][0] == b
    fails(403, demand.change_request, s["other"], bid, "accept")
    fails(409, s["p"].change_booking, s["seller"], bid, "accept")
    demand.change_request(s["seller"], bid, "accept")
    fails(409, demand.change_request, s["seller"], bid, "ready", s["plant"].id)
    s["plant"].update({"status": "harvested"})
    ready = demand.change_request(s["seller"], bid, "ready", s["plant"].id)
    assert ready["confirmed_quantity_g"] == 1000
    assert demand.change_request(s["seller"], bid, "ready", s["plant"].id) == ready
    assert s["inventory"].get().to_dict()["available_quantity_g"] == 1000
    assert all(row["listing_id"] != ready["checkout_listing_id"]
               for row in s["m"].get_marketplace()["listings"])
    fails(403, s["checkout"], ready, s["other"])
    order = s["checkout"](ready)
    assert order["prebooking_id"] == bid
    assert demand.requests(s["buyer"])["bookings"][0]["status"] == "converted"
    fails(409, demand.change_request, s["buyer"], bid, "cancel", consumer=True)


def test_new_crop_and_cancel(scenario):
    s = scenario
    b = demand.create_request(s["buyer"], payload(s, crop_name="Carrot"))
    bid = b["booking_id"]
    assert demand.change_request(s["seller"], bid, "accept")["status"] == "accepted"
    s["plant"].update({"status": "harvested"})
    fails(409, demand.change_request, s["seller"], bid, "ready", s["plant"].id)
    assert demand.change_request(s["buyer"], bid, "cancel", consumer=True)["status"] == "cancelled"
    fails(409, demand.change_request, s["seller"], bid, "ready", s["plant"].id)


def test_ready_release_and_stock_limit(scenario):
    s = scenario
    first = demand.create_request(s["buyer"], payload(s, quantity_g=1500))
    second = demand.create_request(s["other"], payload(s, quantity_g=1000))
    s["plant"].update({"status": "harvested"})
    for b in (first, second):
        demand.change_request(s["seller"], b["booking_id"], "accept")
    demand.change_request(s["seller"], first["booking_id"], "ready", s["plant"].id)
    fails(409, demand.change_request, s["seller"], second["booking_id"], "ready", s["plant"].id)
    demand.change_request(s["buyer"], first["booking_id"], "cancel", consumer=True)
    demand.change_request(s["buyer"], first["booking_id"], "cancel", consumer=True)
    assert s["inventory"].get().to_dict()["available_quantity_g"] == 2000
    demand.change_request(s["seller"], second["booking_id"], "ready", s["plant"].id)
    assert s["inventory"].get().to_dict()["available_quantity_g"] == 1000


def test_checkout_cancellation_releases_stock(scenario):
    s = scenario
    b = demand.create_request(s["buyer"], payload(s))
    bid = b["booking_id"]
    demand.change_request(s["seller"], bid, "accept")
    s["plant"].update({"status": "harvested"})
    ready = demand.change_request(s["seller"], bid, "ready", s["plant"].id)
    order = s["checkout"](ready)
    assert s["inventory"].get().to_dict()["available_quantity_g"] == 1000
    s["o"].cancel_order(s["buyer"], order["order_id"])
    s["o"].cancel_order(s["buyer"], order["order_id"])
    stock = s["inventory"].get().to_dict()
    assert stock["available_quantity_g"] == 2000 and stock["reserved_quantity_g"] == 0
    assert demand.requests(s["buyer"])["bookings"][0]["status"] == "cancelled"
