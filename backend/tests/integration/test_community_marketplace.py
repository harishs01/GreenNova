import uuid
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier

import pytest
from fastapi import HTTPException, FastAPI
from fastapi.testclient import TestClient
from google.cloud.firestore_v1.base_query import FieldFilter

from schemas.community_marketplace import CreateCommunityListingRequest
from schemas.marketplace import UpdateListingRequest
from schemas.community import RecordProjectSaleRequest
from services import community_marketplace_service as market
from services import marketplace_service as individual
from services import community_seller_service as inventory
from services.community_stock import community_stock_balance
from routes import community

pytestmark = pytest.mark.integration


@pytest.fixture
def project(seller_module, emulator_db, test_uid, monkeypatch):
    monkeypatch.setattr(community, "db", emulator_db)
    monkeypatch.setattr(inventory, "db", emulator_db)
    cid, pid = uuid.uuid4().hex, uuid.uuid4().hex
    ref = emulator_db.collection("communities").document(cid)
    admin = f"{test_uid}_admin"
    ref.set({"name": "Test Community", "admin_id": admin, "member_count": 3})
    for uid, role in ((test_uid, "member"), (admin, "admin"), ("other_" + test_uid, "member")):
        ref.collection("members").document(uid).set({"uid": uid, "role": role})
    project_ref = ref.collection("projects").document(pid)
    project_ref.set({
        "name": "Tomato Project", "created_by": test_uid, "status": "fulfilled",
        "finance_finalized": False, "total_revenue_paise": 0,
        "demand_source": "Test buyer",
        "crops": [{"crop_name": "tomato", "target_grams": 10000,
                   "committed_grams": 10000, "harvested_grams": 10000,
                   "delivered_grams": 10000, "sold_grams": 0,
                   "expected_price_paise": 6000}],
    })
    try:
        yield cid, pid, project_ref, admin
    finally:
        for doc in emulator_db.collection("marketplace_listings").where(
            filter=FieldFilter("owner_id", "==", test_uid)
        ).stream():
            if doc.to_dict().get("project_id") == pid:
                doc.reference.delete()
        for sub in ("marketplace_movements", "transactions", "participants", "settlements"):
            for doc in project_ref.collection(sub).stream():
                doc.reference.delete()
        project_ref.delete()
        for doc in ref.collection("members").stream():
            doc.reference.delete()
        ref.delete()


def payload(project, quantity=4000, **kwargs):
    values = dict(community_id=project[0], project_id=project[1],
                  crop_name="Tomato", quantity_g=quantity,
                  price_per_kg_paise=6000, request_id=uuid.uuid4().hex)
    values.update(kwargs)
    return CreateCommunityListingRequest(**values)


def balance(project):
    crop = project[2].get().to_dict()["crops"][0]
    return community_stock_balance(crop)


def manual_sale(project, uid, quantity):
    return community.record_project_sale(
        project[0], project[1],
        RecordProjectSaleRequest(crop_name="tomato", quantity_kg=Decimal(quantity) / 1000,
            price_per_kg=Decimal("60"), reference_id=uuid.uuid4().hex),
        current_user={"uid": uid, "role": "grower"}, token_data={"uid": uid}
    )


def update(uid, listing, status):
    return market.update_community_listing(uid, listing["listing_id"],
                                           UpdateListingRequest(status=status))


def test_publish_and_replay(project, test_uid):
    data = payload(project)
    first = market.create_community_listing(test_uid, data)
    assert first == market.create_community_listing(test_uid, data)
    assert first["owner_type"] == "community"
    assert balance(project) == (10000, 0, 4000, 6000)
    assert project[2].get().to_dict()["total_revenue_paise"] == 0
    with pytest.raises(HTTPException) as exc:
        market.create_community_listing(test_uid, data.model_copy(update={"quantity_g": 3000}))
    assert exc.value.status_code == 409


def test_manual_sales_share_stock(project, test_uid):
    manual_sale(project, test_uid, 2000)
    listing = market.create_community_listing(test_uid, payload(project, 5000))
    assert balance(project) == (10000, 2000, 5000, 3000)
    with pytest.raises(HTTPException) as exc:
        manual_sale(project, test_uid, 4000)
    assert exc.value.status_code == 400

    manual_sale(project, test_uid, 3000)
    assert balance(project) == (10000, 5000, 5000, 0)
    update(test_uid, listing, "cancelled")
    manual_sale(project, test_uid, 5000)
    assert balance(project) == (10000, 10000, 0, 0)
    assert project[2].get().to_dict()["total_revenue_paise"] == 60000


def test_pause_resume_cancel(project, test_uid):
    listing = market.create_community_listing(test_uid, payload(project))
    lid = listing["listing_id"]

    def visible():
        return any(x["listing_id"] == lid for x in individual.get_marketplace()["listings"])

    assert visible()
    assert update(test_uid, listing, "paused")["status"] == "paused"
    assert not visible()
    assert balance(project) == (10000, 0, 4000, 6000)
    assert update(test_uid, listing, "active")["status"] == "active"
    assert visible()
    assert update(test_uid, listing, "cancelled")["remaining_quantity_g"] == 0
    update(test_uid, listing, "cancelled")
    assert not visible()
    assert balance(project) == (10000, 0, 0, 10000)
    with pytest.raises(HTTPException) as exc:
        update(test_uid, listing, "active")
    assert exc.value.status_code == 409


def test_invalid_manager_and_nonmember(project, test_uid):
    for uid in (project[3], "other_" + test_uid, "nonmember_" + test_uid):
        with pytest.raises(HTTPException) as exc:
            market.create_community_listing(uid, payload(project))
        assert exc.value.status_code == 403
    assert balance(project) == (10000, 0, 0, 10000)


@pytest.mark.parametrize("state,finalized", [("cultivating", False), ("fulfilled", True), ("completed", True)])
def test_project_not_sellable(project, test_uid, state, finalized):
    project[2].update({"status": state, "finance_finalized": finalized})
    with pytest.raises(HTTPException) as exc:
        market.create_community_listing(test_uid, payload(project))
    assert exc.value.status_code == 409


def test_stock_limit(project, test_uid):
    with pytest.raises(HTTPException) as exc:
        market.create_community_listing(test_uid, payload(project, 10001))
    assert exc.value.status_code == 409


def test_inventory_and_catalog(project, test_uid):
    listing = market.create_community_listing(test_uid, payload(project))
    result = inventory.get_community_inventory(test_uid, project[0])
    assert result["total_reserved_g"] == 4000
    assert result["total_available_g"] == 6000
    assert result["inventory"][0]["can_publish_listing"]
    item = next(x for x in individual.get_marketplace()["listings"]
                if x["listing_id"] == listing["listing_id"])
    assert item["community_name"] == "Test Community"
    assert item["owner_type"] == "community"
    assert "owner_id" not in item and "request_payload" not in item
    assert any(x["listing_id"] == listing["listing_id"]
               for x in individual.get_seller_listings(test_uid)["listings"])
    with pytest.raises(HTTPException) as exc:
        individual.update_listing(test_uid, listing["listing_id"],
                                  UpdateListingRequest(status="cancelled"))
    assert exc.value.status_code == 409


def test_settlement_and_member_removal_locked(project, test_uid):
    listing = market.create_community_listing(test_uid, payload(project))
    update(test_uid, listing, "paused")
    with pytest.raises(HTTPException) as exc:
        community.finalize_project_settlements(project[0], project[1],
            current_user={"role": "grower"}, token_data={"uid": test_uid})
    assert exc.value.status_code == 409
    assert "listing" in exc.value.detail

    admin = project[3]
    with pytest.raises(HTTPException) as exc:
        community.remove_member(project[0], test_uid,
            current_user={"role": "grower"}, token_data={"uid": admin})
    assert exc.value.status_code == 409
    update(test_uid, listing, "cancelled")
    result = community.remove_member(project[0], test_uid,
        current_user={"role": "grower"}, token_data={"uid": admin})
    assert result["uid"] == test_uid


def test_parallel_publish(project, test_uid):
    barrier = Barrier(2)
    def publish(data):
        barrier.wait(timeout=15)
        try:
            market.create_community_listing(test_uid, data)
            return 200
        except HTTPException as e:
            return e.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(publish, [payload(project, 6000), payload(project, 6000)]))
    assert sorted(statuses) == [200, 409]
    assert balance(project) == (10000, 0, 6000, 4000)


def test_api(project, test_uid, mock_auth, emulator_db, monkeypatch):
    from routes import community_marketplace as routes
    from dependencies import auth as auth_dependency
    monkeypatch.setattr(auth_dependency, "db", emulator_db)
    app = FastAPI()
    app.include_router(routes.router)
    grower = {"Authorization": "Bearer valid-grower-token"}
    consumer = {"Authorization": "Bearer valid-consumer-token"}
    other = {"Authorization": "Bearer other-grower-token"}
    with TestClient(app) as client:
        data = payload(project).model_dump()
        url = "/seller/community-listings"
        assert client.post(url, json=data).status_code == 401
        assert client.post(url, json=data, headers=consumer).status_code == 403
        response = client.post(url, json=data, headers=grower)
        assert response.status_code == 200
        lid = response.json()["listing_id"]
        assert client.patch(f"{url}/{lid}", headers=other,
            json={"status": "cancelled"}).status_code == 403
        assert client.patch(f"{url}/{lid}", headers=grower,
            json={"status": "cancelled"}).status_code == 200
