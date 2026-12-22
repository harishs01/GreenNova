import pytest


pytestmark = pytest.mark.integration

URL = "/seller/harvest/allocate"

HEADERS = {
    "Authorization": "Bearer valid-grower-token"
}


def test_valid_api_allocation(
    api_client, mock_auth, test_plant
):

    response = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "plant_id": test_plant,
            "quantity_g": 20000
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["allocation"]["seller_quantity_g"] == 20000
    assert data["allocation"]["remaining_quantity_g"] == 15000
    assert data["inventory"]["available_quantity_g"] == 20000


@pytest.mark.parametrize(
    "quantity",
    [0, -1000, 2.5, "1000", None, True]
)
def test_invalid_quantity(
    api_client, mock_auth, test_plant, quantity
):

    response = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "plant_id": test_plant,
            "quantity_g": quantity
        }
    )

    assert response.status_code == 422


def test_excess_quantity(
    api_client, mock_auth, test_plant
):

    response = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "plant_id": test_plant,
            "quantity_g": 50000
        }
    )

    assert response.status_code == 400


def test_missing_plant_id(api_client, mock_auth):

    response = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "quantity_g": 1000
        }
    )

    assert response.status_code == 422


def test_nonexistent_plant(api_client, mock_auth):

    response = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "plant_id": "nonexistent_test_plant",
            "quantity_g": 1000
        }
    )

    assert response.status_code == 404


def test_duplicate_request(
    api_client, mock_auth, test_plant
):

    body = {
        "plant_id": test_plant,
        "quantity_g": 20000
    }

    first = api_client.post(
        URL, headers=HEADERS, json=body
    )

    second = api_client.post(
        URL, headers=HEADERS, json=body
    )

    assert first.status_code == 200
    assert second.status_code == 200

    assert second.json()["message"] == (
        "Harvest already allocated"
    )


def test_inventory_endpoint(
    api_client, mock_auth, test_plant
):

    allocation = api_client.post(
        URL,
        headers=HEADERS,
        json={
            "plant_id": test_plant,
            "quantity_g": 20000
        }
    )

    assert allocation.status_code == 200

    response = api_client.get(
        "/seller/inventory",
        headers=HEADERS
    )

    assert response.status_code == 200

    data = response.json()

    assert data["total_batches"] == 1
    assert data["total_available_g"] == 20000
    assert data["total_reserved_g"] == 0
    assert data["total_sold_g"] == 0