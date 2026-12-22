import uuid
import pytest

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient


pytestmark = pytest.mark.integration


@pytest.fixture
def community_module(emulator_db, monkeypatch):

    from services import community_seller_service

    monkeypatch.setattr(
        community_seller_service,
        "db",
        emulator_db
    )

    return community_seller_service


@pytest.fixture
def community_data(emulator_db, test_uid):

    cid = uuid.uuid4().hex
    pid = uuid.uuid4().hex

    community_ref = emulator_db.collection(
        "communities"
    ).document(cid)

    member_ref = community_ref.collection(
        "members"
    ).document(test_uid)

    project_ref = community_ref.collection(
        "projects"
    ).document(pid)

    participant_ref = project_ref.collection(
        "participants"
    ).document(test_uid)

    community_ref.set({
        "community_id": cid,
        "name": "Test Green Community",
        "location": "Chennai",
        "admin_id": test_uid,
        "member_count": 1
    })

    member_ref.set({
        "uid": test_uid,
        "role": "admin",
        "name": "Test Grower"
    })

    project_ref.set({
        "project_id": pid,
        "name": "Tomato Project",
        "created_by": test_uid,
        "status": "cultivating",
        "crops": [{
            "crop_name": "tomato",
            "target_grams": 50000,
            "committed_grams": 50000,
            "harvested_grams": 40000,
            "delivered_grams": 30000,
            "sold_grams": 10000,
            "expected_price_paise": 5000
        }]
    })

    participant_ref.set({
        "uid": test_uid,
        "name": "Test Grower",
        "crops": {
            "tomato": {
                "committed_grams": 50000,
                "harvested_grams": 40000,
                "delivered_grams": 30000,
                "sold_grams": 10000
            }
        }
    })

    yield {
        "cid": cid,
        "pid": pid,
        "community_ref": community_ref,
        "project_ref": project_ref,
        "participant_ref": participant_ref
    }

    participant_ref.delete()
    project_ref.delete()
    member_ref.delete()
    community_ref.delete()


@pytest.fixture
def community_client(
    community_module,
    emulator_db,
    monkeypatch
):

    from routes import community_seller
    from dependencies import auth as auth_dependency

    monkeypatch.setattr(
        auth_dependency,
        "db",
        emulator_db
    )

    app = FastAPI()
    app.include_router(community_seller.router)

    with TestClient(app) as client:
        yield client


# ==========================================
# COMMUNITY DISCOVERY
# ==========================================

def test_get_communities(
    community_module, community_data, test_uid
):

    result = community_module.get_seller_communities(
        test_uid
    )

    assert any(
        item["community_id"] == community_data["cid"]
        for item in result["communities"]
    )


def test_empty_communities(
    community_module
):

    result = community_module.get_seller_communities(
        uuid.uuid4().hex
    )

    assert result["total_communities"] == 0


# ==========================================
# INVENTORY TESTS
# ==========================================

def test_inventory_balance(
    community_module, community_data, test_uid
):

    result = community_module.get_community_inventory(
        test_uid, community_data["cid"]
    )

    assert result["total_delivered_g"] == 30000
    assert result["total_sold_g"] == 10000
    assert result["total_available_g"] == 20000


def test_creator_permission(
    community_module, community_data, test_uid
):

    result = community_module.get_community_inventory(
        test_uid, community_data["cid"]
    )

    assert result["inventory"][0]["can_manage_sales"]


def test_non_creator_permission(
    community_module, community_data, test_uid
):

    community_data["project_ref"].update({
        "created_by": "another_creator"
    })

    result = community_module.get_community_inventory(
        test_uid, community_data["cid"]
    )

    assert not result["inventory"][0]["can_manage_sales"]


def test_invalid_stock(
    community_module, community_data, test_uid
):

    ref = community_data["project_ref"]

    crops = ref.get().to_dict()["crops"]
    crops[0]["sold_grams"] = 35000

    ref.update({"crops": crops})

    with pytest.raises(HTTPException) as error:

        community_module.get_community_inventory(
            test_uid, community_data["cid"]
        )

    assert error.value.status_code == 409


# ==========================================
# CONTRIBUTION TESTS
# ==========================================

def test_member_contributions(
    community_module, community_data, test_uid
):

    result = community_module.get_member_contributions(
        test_uid, community_data["cid"]
    )

    assert result["total_committed_g"] == 50000
    assert result["total_harvested_g"] == 40000
    assert result["total_delivered_g"] == 30000
    assert result["total_sold_g"] == 10000
    assert result["total_undelivered_g"] == 10000


def test_no_participation(
    community_module, community_data, test_uid
):

    community_data["participant_ref"].delete()

    result = community_module.get_member_contributions(
        test_uid, community_data["cid"]
    )

    assert result["contributions"] == []


def test_invalid_contribution(
    community_module, community_data, test_uid
):

    ref = community_data["participant_ref"]

    crops = ref.get().to_dict()["crops"]
    crops["tomato"]["delivered_grams"] = 45000

    ref.update({"crops": crops})

    with pytest.raises(HTTPException) as error:

        community_module.get_member_contributions(
            test_uid, community_data["cid"]
        )

    assert error.value.status_code == 409


# ==========================================
# SECURITY TESTS
# ==========================================

@pytest.mark.parametrize(
    "method",
    [
        "get_community_inventory",
        "get_member_contributions"
    ]
)
def test_non_member_denied(
    community_module, community_data, method
):

    operation = getattr(community_module, method)

    with pytest.raises(HTTPException) as error:

        operation(
            "unauthorized_user",
            community_data["cid"]
        )

    assert error.value.status_code == 403


def test_missing_community(
    community_module, test_uid
):

    with pytest.raises(HTTPException) as error:

        community_module.get_community_inventory(
            test_uid, uuid.uuid4().hex
        )

    assert error.value.status_code == 404


# ==========================================
# HTTP API TESTS
# ==========================================

def test_community_api(
    community_client, community_data, mock_auth
):

    response = community_client.get(
        "/seller/communities",
        headers={
            "Authorization": "Bearer valid-grower-token"
        }
    )

    assert response.status_code == 200


def test_inventory_api(
    community_client, community_data, mock_auth
):

    cid = community_data["cid"]

    response = community_client.get(
        f"/seller/communities/{cid}/inventory",
        headers={
            "Authorization": "Bearer valid-grower-token"
        }
    )

    assert response.status_code == 200

    assert response.json()["total_available_g"] == 20000


def test_contribution_api(
    community_client, community_data, mock_auth
):

    cid = community_data["cid"]

    response = community_client.get(
        f"/seller/communities/{cid}/contributions",
        headers={
            "Authorization": "Bearer valid-grower-token"
        }
    )

    assert response.status_code == 200


def test_missing_token(community_client):

    response = community_client.get(
        "/seller/communities"
    )

    assert response.status_code == 401


def test_consumer_denied(
    community_client, mock_auth
):

    response = community_client.get(
        "/seller/communities",
        headers={
            "Authorization": "Bearer valid-consumer-token"
        }
    )

    assert response.status_code == 403


def test_other_grower_denied(
    community_client, community_data, mock_auth
):

    cid = community_data["cid"]

    response = community_client.get(
        f"/seller/communities/{cid}/inventory",
        headers={
            "Authorization": "Bearer other-grower-token"
        }
    )

    assert response.status_code == 403