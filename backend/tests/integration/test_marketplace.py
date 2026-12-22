import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import ValidationError

from schemas.marketplace import CreateListingRequest, UpdateListingRequest
from services import marketplace_service as marketplace

pytestmark = pytest.mark.integration


@pytest.fixture
def stock(seller_module, test_uid, test_plant, emulator_db):
    seller_module.allocate_harvest(test_uid, test_plant, 10000)
    yield test_plant
    # Delete only the current test user's marketplace documents.
    for name in ("marketplace_listings", "inventory_movements"):
        docs = emulator_db.collection(name).where(
            filter=FieldFilter("owner_id", "==", test_uid)
        ).stream()
        for doc in docs:
            doc.reference.delete()


def request(stock, quantity=4000, **kwargs):
    return CreateListingRequest(
        inventory_id=stock, quantity_g=quantity,
        price_per_kg_paise=6000, request_id=uuid.uuid4().hex,
        **kwargs
    )


def assert_balance(emulator_db, stock, available, reserved, listed):
    item = emulator_db.collection("inventory_batches").document(stock).get().to_dict()
    assert item["available_quantity_g"] == available
    assert item["reserved_quantity_g"] == reserved
    assert item.get("listed_quantity_g", 0) == listed
    assert item["sold_quantity_g"] == 0
    assert item["damaged_quantity_g"] == 0
    assert item["total_quantity_g"] == available + reserved


def test_publish_and_replay(stock, test_uid, emulator_db):
    data = request(stock)
    first = marketplace.create_listing(test_uid, data)
    second = marketplace.create_listing(test_uid, data)
    assert first == second
    assert first["crop_name"] == "Tomato"
    assert first["status"] == "active"
    assert_balance(emulator_db, stock, 6000, 4000, 4000)

    changed = data.model_copy(update={"quantity_g": 3000})
    with pytest.raises(HTTPException) as exc:
        marketplace.create_listing(test_uid, changed)
    assert exc.value.status_code == 409


def test_insufficient_stock(stock, test_uid, emulator_db):
    with pytest.raises(HTTPException) as exc:
        marketplace.create_listing(test_uid, request(stock, 10001))
    assert exc.value.status_code == 409
    assert_balance(emulator_db, stock, 10000, 0, 0)


def test_other_owner(stock, test_uid, emulator_db):
    with pytest.raises(HTTPException) as exc:
        marketplace.create_listing("another_user", request(stock))
    assert exc.value.status_code == 403

    item = marketplace.create_listing(test_uid, request(stock))
    with pytest.raises(HTTPException) as exc:
        marketplace.update_listing("another_user", item["listing_id"],
                                   UpdateListingRequest(status="cancelled"))
    assert exc.value.status_code == 403
    assert_balance(emulator_db, stock, 6000, 4000, 4000)


def test_pause_resume_cancel(stock, test_uid, emulator_db):
    item = marketplace.create_listing(test_uid, request(stock))
    lid = item["listing_id"]

    def status(new):
        return marketplace.update_listing(test_uid, lid, UpdateListingRequest(status=new))

    def visible():
        return any(x["listing_id"] == lid for x in marketplace.get_marketplace()["listings"])

    assert visible()
    assert status("paused")["status"] == "paused"
    assert not visible()
    assert_balance(emulator_db, stock, 6000, 4000, 4000)
    assert status("active")["status"] == "active"
    assert visible()
    assert status("cancelled")["remaining_quantity_g"] == 0
    assert status("cancelled")["status"] == "cancelled"
    assert not visible()
    assert_balance(emulator_db, stock, 10000, 0, 0)

    with pytest.raises(HTTPException) as exc:
        status("active")
    assert exc.value.status_code == 409


def test_multiple_listings(stock, test_uid, emulator_db):
    a = marketplace.create_listing(test_uid, request(stock, 3000))
    b = marketplace.create_listing(test_uid, request(stock, 4000))
    assert a["listing_id"] != b["listing_id"]
    assert_balance(emulator_db, stock, 3000, 7000, 7000)
    marketplace.update_listing(test_uid, a["listing_id"],
                               UpdateListingRequest(status="cancelled"))
    assert_balance(emulator_db, stock, 6000, 4000, 4000)


def test_parallel_oversell(stock, test_uid, emulator_db):
    barrier = Barrier(2)
    def publish(data):
        barrier.wait(timeout=15)
        try:
            marketplace.create_listing(test_uid, data)
            return 200
        except HTTPException as error:
            return error.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(publish, [request(stock, 6000), request(stock, 6000)]))
    assert sorted(statuses) == [200, 409]
    assert_balance(emulator_db, stock, 4000, 6000, 6000)


def test_allocation_after_listing(stock, test_uid, emulator_db, seller_module):
    marketplace.create_listing(test_uid, request(stock))
    seller_module.allocate_harvest(test_uid, stock, 1000, request_id=uuid.uuid4().hex)
    item = emulator_db.collection("inventory_batches").document(stock).get().to_dict()
    assert item["total_quantity_g"] == 11000
    assert item["available_quantity_g"] == 7000
    assert item["reserved_quantity_g"] == item["listed_quantity_g"] == 4000


@pytest.mark.parametrize("quantity", [0, -1, 2.5, "1000", True])
def test_schema(stock, quantity):
    with pytest.raises(ValidationError):
        request(stock, quantity)


def test_api(stock, test_uid, mock_auth, emulator_db, monkeypatch):
    from dependencies import auth as auth_dependency
    monkeypatch.setattr(auth_dependency, "db", emulator_db)
    from routes import marketplace as routes
    app = FastAPI()
    app.include_router(routes.router)
    grower = {"Authorization": "Bearer valid-grower-token"}
    consumer = {"Authorization": "Bearer valid-consumer-token"}
    other = {"Authorization": "Bearer other-grower-token"}

    with TestClient(app) as client:
        data = request(stock).model_dump()
        assert client.post("/seller/listings", json=data).status_code == 401
        assert client.post("/seller/listings", json=data, headers=consumer).status_code == 403
        response = client.post("/seller/listings", json=data, headers=grower)
        assert response.status_code == 200
        lid = response.json()["listing_id"]
        assert client.get("/seller/listings", headers=grower).json()["total_listings"] == 1
        assert client.get("/seller/listings", headers=other).json()["total_listings"] == 0
        catalog = client.get("/marketplace/listings", headers=consumer)
        assert catalog.status_code == 200
        item = next(x for x in catalog.json()["listings"] if x["listing_id"] == lid)
        assert "owner_id" not in item and "inventory_id" not in item
        assert "request_payload" not in item
        assert client.patch(f"/seller/listings/{lid}", headers=other,
                            json={"status": "cancelled"}).status_code == 403
        assert client.patch(f"/seller/listings/{lid}", headers=grower,
                            json={"status": "cancelled"}).status_code == 200
