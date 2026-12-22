import os
import uuid
import pytest

from google.cloud import firestore
from google.auth.credentials import AnonymousCredentials


# ==========================================
# FIRESTORE EMULATOR
# ==========================================

@pytest.fixture(scope="session")
def emulator_db():

    if os.environ.get(
        "FIRESTORE_EMULATOR_HOST"
    ) != "127.0.0.1:8080":

        pytest.fail(
            "Firestore Emulator is not configured!"
        )

    return firestore.Client(
        project="demo-greennova",
        credentials=AnonymousCredentials()
    )


# ==========================================
# TEST USER
# ==========================================

@pytest.fixture
def test_uid():

    return f"test_grower_{uuid.uuid4().hex}"


# ==========================================
# TEST HARVEST
# ==========================================

@pytest.fixture
def test_plant(emulator_db, test_uid):

    plant_id = uuid.uuid4().hex

    data = {

        "user_id": test_uid,

        "plan_id": "test_plan",

        "crop_name": "Tomato",

        "category": "Vegetable",

        "garden_name": "Test Garden",

        "garden_type": "Terrace",

        "status": "harvested",

        "quantity": 5,

        "actual_yield_kg": 35.0,

        "harvested_at":
            "2026-12-21T05:00:00+00:00"
    }

    emulator_db.collection(
        "garden_plants"
    ).document(plant_id).set(data)

    try:

        yield plant_id

    finally:

        # ==================================
        # CLEAN MULTIPLE ALLOCATION REQUESTS
        # ==================================

        allocation_ref = emulator_db.collection(
            "harvest_allocations"
        ).document(plant_id)

        for request_doc in allocation_ref.collection(
            "requests"
        ).stream():

            request_doc.reference.delete()

        # ==================================
        # CLEAN MAIN DOCUMENTS
        # ==================================

        for collection in [
            "garden_plants",
            "harvest_allocations",
            "inventory_batches"
        ]:

            emulator_db.collection(
                collection
            ).document(plant_id).delete()

        # ==================================
        # CLEAN LEGACY INVENTORY MOVEMENT
        # ==================================

        emulator_db.collection(
            "inventory_movements"
        ).document(
            f"allocation_{plant_id}"
        ).delete()


# ==========================================
# SELLER SERVICE FIXTURE
# ==========================================

@pytest.fixture
def seller_module(emulator_db, monkeypatch):

    from services import seller_service

    monkeypatch.setattr(
        seller_service,
        "db",
        emulator_db
    )

    return seller_service


# ==========================================
# FASTAPI TEST CLIENT
# ==========================================

@pytest.fixture
def api_client(
    seller_module,
    emulator_db,
    monkeypatch
):

    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from routes import seller
    from dependencies import auth as auth_dependency

    monkeypatch.setattr(
        auth_dependency,
        "db",
        emulator_db
    )

    app = FastAPI()

    app.include_router(seller.router)

    with TestClient(app) as client:

        yield client


# ==========================================
# MOCK FIREBASE AUTHENTICATION
# ==========================================

@pytest.fixture
def mock_auth(
    monkeypatch,
    emulator_db,
    test_uid
):

    from dependencies import auth as auth_dependency

    users = {

        "valid-grower-token": {

            "uid": test_uid,

            "role": "grower"
        },

        "valid-consumer-token": {

            "uid": f"{test_uid}_consumer",

            "role": "consumer"
        },

        "other-grower-token": {

            "uid": f"{test_uid}_other",

            "role": "grower"
        }
    }

    for user in users.values():

        emulator_db.collection(
            "users"
        ).document(
            user["uid"]
        ).set(user)

    def fake_verify_id_token(token, **kwargs):

        if token not in users:

            raise auth_dependency.auth.InvalidIdTokenError(
                "Invalid test token"
            )

        return {
            "uid": users[token]["uid"]
        }

    monkeypatch.setattr(
        auth_dependency.auth,
        "verify_id_token",
        fake_verify_id_token
    )

    try:

        yield users

    finally:

        for user in users.values():

            emulator_db.collection(
                "users"
            ).document(
                user["uid"]
            ).delete()