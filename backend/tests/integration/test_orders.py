"""Firestore-emulator integration tests; reuse the existing safe fixture."""
import uuid

import pytest
from fastapi import HTTPException

from schemas.orders import CreateOrderRequest
from schemas.marketplace import CreateListingRequest, UpdateListingRequest
from schemas.community_marketplace import CreateCommunityListingRequest

pytestmark = pytest.mark.integration


@pytest.fixture
def order_scenario(seller_module, emulator_db):
    from services import order_service, marketplace_service, community_marketplace_service

    nonce = uuid.uuid4().hex
    uid, buyer, other = (f"seller_{nonce}", f"buyer_{nonce}", f"other_{nonce}")
    inventory_ref = emulator_db.collection("inventory_batches").document(nonce)
    community_ref = emulator_db.collection("communities").document(nonce)
    project_ref = community_ref.collection("projects").document(nonce)
    member_ref = community_ref.collection("members").document(uid)
    inventory_ref.set({
        "inventory_id": nonce, "owner_id": uid, "owner_type": "individual",
        "crop_name": "Tomato", "category": "Vegetable",
        "total_quantity_g": 10000, "available_quantity_g": 10000,
        "reserved_quantity_g": 0, "sold_quantity_g": 0, "damaged_quantity_g": 0,
        "listed_quantity_g": 0,
    })
    community_ref.set({"name": "Test Community"})
    member_ref.set({"uid": uid, "role": "admin"})
    project_ref.set({
        "name": "Test Project", "created_by": uid, "status": "fulfilled",
        "finance_finalized": False, "total_revenue_paise": 0,
        "crops": [{"crop_name": "tomato", "delivered_grams": 10000,
                   "sold_grams": 0, "marketplace_reserved_grams": 0}],
    })
    listing_ids = []

    def listing(community=False, quantity=10000, price=6000):
        data = {"request_id": uuid.uuid4().hex, "quantity_g": quantity,
                "price_per_kg_paise": price}
        if community:
            record = community_marketplace_service.create_community_listing(
                uid, CreateCommunityListingRequest(
                    community_id=nonce, project_id=nonce, crop_name="tomato", **data
                )
            )
        else:
            record = marketplace_service.create_listing(
                uid, CreateListingRequest(inventory_id=nonce, **data)
            )
        listing_ids.append(record["listing_id"])
        return record["listing_id"]

    def checkout(lid, quantity=3000, request_id=None, consumer=None, price=6000):
        data = CreateOrderRequest(
            request_id=request_id or uuid.uuid4().hex,
            items=[{"listing_id": lid, "quantity_g": quantity,
                    "expected_price_per_kg_paise": price}],
        )
        return order_service.place_order(consumer or buyer, data)["orders"][0]

    def listing_data(lid):
        return emulator_db.collection("marketplace_listings").document(lid).get().to_dict()

    yield {
        "db": emulator_db, "service": order_service, "marketplace": marketplace_service,
        "community_marketplace": community_marketplace_service,
        "seller": uid, "buyer": buyer, "other": other, "listing": listing,
        "checkout": checkout, "listing_data": listing_data, "inventory": inventory_ref,
        "project": project_ref,
    }

    from google.cloud.firestore_v1.base_query import FieldFilter
    for collection, field, value in [
        ("orders", "seller_id", uid), ("order_checkouts", "consumer_id", buyer),
        ("order_checkouts", "consumer_id", other), ("inventory_movements", "owner_id", uid),
    ]:
        for doc in emulator_db.collection(collection).where(
            filter=FieldFilter(field, "==", value)
        ).stream():
            doc.reference.delete()
    for lid in listing_ids:
        emulator_db.collection("marketplace_listings").document(lid).delete()
    for collection in ["transactions", "marketplace_movements"]:
        for doc in project_ref.collection(collection).stream():
            doc.reference.delete()
    inventory_ref.delete()
    project_ref.delete()
    member_ref.delete()
    community_ref.delete()


def fails(code, fn, *args, **kwargs):
    with pytest.raises(HTTPException) as error:
        fn(*args, **kwargs)
    assert error.value.status_code == code


def test_individual_lifecycle(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    order = s["checkout"](lid)
    assert order["status"] == "pending"
    assert order["amount_paise"] == 18000
    assert s["listing_data"](lid)["remaining_quantity_g"] == 7000
    assert s["listing_data"](lid)["ordered_quantity_g"] == 3000
    assert s["inventory"].get().to_dict()["reserved_quantity_g"] == 10000
    service, oid = s["service"], order["order_id"]
    fails(409, service.update_seller_order, s["seller"], oid, "fulfil")
    service.update_seller_order(s["seller"], oid, "accept")
    result = service.update_seller_order(s["seller"], oid, "fulfil")
    assert result["status"] == "fulfilled"
    assert service.update_seller_order(s["seller"], oid, "fulfil") == result
    stock = s["inventory"].get().to_dict()
    assert (stock["available_quantity_g"], stock["reserved_quantity_g"],
            stock["listed_quantity_g"], stock["sold_quantity_g"]) == (0, 7000, 7000, 3000)
    assert s["listing_data"](lid)["ordered_quantity_g"] == 0
    fails(409, service.cancel_order, s["buyer"], oid)


@pytest.mark.parametrize("action", ["cancel", "reject"])
def test_release_to_listing(order_scenario, action):
    s = order_scenario
    lid = s["listing"]()
    order = s["checkout"](lid, 10000)
    assert s["listing_data"](lid)["remaining_quantity_g"] == 0
    service, oid = s["service"], order["order_id"]
    if action == "cancel":
        service.cancel_order(s["buyer"], oid)
        service.cancel_order(s["buyer"], oid)
    else:
        service.update_seller_order(s["seller"], oid, "reject")
        service.update_seller_order(s["seller"], oid, "reject")
    assert s["listing_data"](lid)["remaining_quantity_g"] == 10000
    assert s["inventory"].get().to_dict()["reserved_quantity_g"] == 10000


def test_cancel_listing_then_cancel_order(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    order = s["checkout"](lid)
    s["marketplace"].update_listing(s["seller"], lid, UpdateListingRequest(status="cancelled"))
    stock = s["inventory"].get().to_dict()
    assert (stock["available_quantity_g"], stock["reserved_quantity_g"]) == (7000, 3000)
    s["service"].cancel_order(s["buyer"], order["order_id"])
    stock = s["inventory"].get().to_dict()
    assert (stock["available_quantity_g"], stock["reserved_quantity_g"],
            stock["listed_quantity_g"]) == (10000, 0, 0)
    assert s["listing_data"](lid)["status"] == "cancelled"


def test_idempotency_and_access(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    order = s["checkout"](lid, request_id="same_checkout")
    assert s["checkout"](lid, request_id="same_checkout") == order
    fails(409, s["checkout"], lid, 2000, request_id="same_checkout")
    fails(409, s["checkout"], lid, 8000)
    fails(409, s["checkout"], lid, 1000, price=1)
    oid, service = order["order_id"], s["service"]
    fails(403, service.get_order, s["other"], oid)
    fails(403, service.cancel_order, s["other"], oid)
    fails(403, service.update_seller_order, s["other"], oid, "accept")
    assert service.list_orders(s["buyer"])["total_orders"] == 1
    assert service.list_orders(s["seller"], True)["total_orders"] == 1
    assert service.list_orders(s["other"])["total_orders"] == 0


def test_mixed_cart_is_atomic(order_scenario):
    s = order_scenario
    personal, collective = s["listing"](), s["listing"](community=True)
    def data(community_qty):
        return CreateOrderRequest(request_id="mixed_checkout", items=[
            {"listing_id": personal, "quantity_g": 2000, "expected_price_per_kg_paise": 6000},
            {"listing_id": collective, "quantity_g": community_qty, "expected_price_per_kg_paise": 6000},
        ])
    fails(409, s["service"].place_order, s["buyer"], data(11000))
    assert s["listing_data"](personal)["remaining_quantity_g"] == 10000
    result = s["service"].place_order(s["buyer"], data(1000))
    assert len(result["orders"]) == 2 and result["total_amount_paise"] == 18000
    assert s["listing_data"](personal)["remaining_quantity_g"] == 8000
    assert s["listing_data"](collective)["remaining_quantity_g"] == 9000


def test_community_finance(order_scenario):
    s = order_scenario
    lid = s["listing"](community=True)
    order = s["checkout"](lid, 10000)
    service, oid = s["service"], order["order_id"]
    assert s["project"].get().to_dict()["crops"][0]["marketplace_reserved_grams"] == 10000
    service.update_seller_order(s["seller"], oid, "accept")
    service.update_seller_order(s["seller"], oid, "fulfil")
    service.update_seller_order(s["seller"], oid, "fulfil")
    project = s["project"].get().to_dict()
    assert project["crops"][0]["marketplace_reserved_grams"] == 0
    assert project["crops"][0]["sold_grams"] == 10000
    assert project["total_revenue_paise"] == 60000
    sales = list(s["project"].collection("transactions").stream())
    assert len(sales) == 1
    assert sales[0].to_dict()["amount_paise"] == 60000
    assert sales[0].to_dict()["type"] == "sale"
    assert s["listing_data"](lid)["status"] == "sold_out"


def test_community_cancel_listing_then_order(order_scenario):
    s = order_scenario
    lid = s["listing"](community=True)
    order = s["checkout"](lid)
    s["community_marketplace"].update_community_listing(
        s["seller"], lid, UpdateListingRequest(status="cancelled"))
    assert s["project"].get().to_dict()["crops"][0]["marketplace_reserved_grams"] == 3000
    s["service"].cancel_order(s["buyer"], order["order_id"])
    project = s["project"].get().to_dict()
    assert project["crops"][0]["marketplace_reserved_grams"] == 0
    assert project["crops"][0]["sold_grams"] == 0
    assert project["total_revenue_paise"] == 0


def test_paused_listing(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    s["marketplace"].update_listing(s["seller"], lid, UpdateListingRequest(status="paused"))
    fails(409, s["checkout"], lid)


def test_routes_auth(order_scenario, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from dependencies import auth as auth_dependency
    from routes import orders

    s = order_scenario
    users = {
        "buyer-token": {"uid": s["buyer"], "role": "consumer"},
        "seller-token": {"uid": s["seller"], "role": "grower"},
    }
    monkeypatch.setattr(auth_dependency, "db", s["db"])
    def verify(token, **kwargs):
        if token not in users:
            raise auth_dependency.auth.InvalidIdTokenError("Invalid test token")
        return {"uid": users[token]["uid"]}
    monkeypatch.setattr(auth_dependency.auth, "verify_id_token", verify)
    refs = [s["db"].collection("users").document(user["uid"]) for user in users.values()]
    for ref, user in zip(refs, users.values()):
        ref.set(user)
    app = FastAPI()
    app.include_router(orders.router)
    lid = s["listing"]()
    body = {"request_id": "api_checkout", "items": [
        {"listing_id": lid, "quantity_g": 1000, "expected_price_per_kg_paise": 6000}
    ]}
    try:
        with TestClient(app) as client:
            buyer = {"Authorization": "Bearer buyer-token"}
            seller = {"Authorization": "Bearer seller-token"}
            assert client.post("/orders", json=body).status_code == 401
            assert client.post("/orders", json=body, headers=seller).status_code == 403
            response = client.post("/orders", json=body, headers=buyer)
            assert response.status_code == 201, response.text
            oid = response.json()["orders"][0]["order_id"]
            assert client.get("/orders/my", headers=buyer).json()["total_orders"] == 1
            assert client.get("/seller/orders", headers=seller).json()["total_orders"] == 1
            assert client.patch(f"/seller/orders/{oid}", json={"action":"accept"}, headers=buyer).status_code == 403
            assert client.patch(f"/seller/orders/{oid}", json={"action":"accept"}, headers=seller).status_code == 200
            assert client.get(f"/orders/{oid}", headers=buyer).json()["status"] == "accepted"
    finally:
        for ref in refs:
            ref.delete()
