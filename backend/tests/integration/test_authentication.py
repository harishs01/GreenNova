import pytest


pytestmark = [
    pytest.mark.integration,
    pytest.mark.security
]

INVENTORY_URL = "/seller/inventory"
ALLOCATION_URL = "/seller/harvest/allocate"


def test_missing_token(api_client):

    response = api_client.get(INVENTORY_URL)

    assert response.status_code == 401


def test_invalid_token(api_client, mock_auth):

    response = api_client.get(
        INVENTORY_URL,
        headers={
            "Authorization": "Bearer invalid-token"
        }
    )

    assert response.status_code == 401


def test_valid_grower(api_client, mock_auth):

    response = api_client.get(
        INVENTORY_URL,
        headers={
            "Authorization": "Bearer valid-grower-token"
        }
    )

    assert response.status_code == 200


def test_consumer_access_denied(api_client, mock_auth):

    response = api_client.get(
        INVENTORY_URL,
        headers={
            "Authorization": "Bearer valid-consumer-token"
        }
    )

    assert response.status_code == 403


def test_consumer_cannot_allocate(
    api_client, mock_auth, test_plant
):

    response = api_client.post(
        ALLOCATION_URL,
        headers={
            "Authorization": "Bearer valid-consumer-token"
        },
        json={
            "plant_id": test_plant,
            "quantity_g": 1000
        }
    )

    assert response.status_code == 403


def test_other_grower_cannot_allocate(
    api_client, mock_auth, test_plant
):

    response = api_client.post(
        ALLOCATION_URL,
        headers={
            "Authorization": "Bearer other-grower-token"
        },
        json={
            "plant_id": test_plant,
            "quantity_g": 1000
        }
    )

    assert response.status_code == 403


def test_inventory_privacy(
    api_client, mock_auth, test_plant
):

    allocation = api_client.post(
        ALLOCATION_URL,
        headers={
            "Authorization": "Bearer valid-grower-token"
        },
        json={
            "plant_id": test_plant,
            "quantity_g": 20000
        }
    )

    assert allocation.status_code == 200

    response = api_client.get(
        INVENTORY_URL,
        headers={
            "Authorization": "Bearer other-grower-token"
        }
    )

    assert response.status_code == 200
    assert response.json()["total_batches"] == 0
    assert response.json()["inventory"] == []