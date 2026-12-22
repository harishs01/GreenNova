import pytest

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from fastapi import HTTPException


pytestmark = pytest.mark.integration


# ==========================================
# MULTIPLE ALLOCATION
# ==========================================

def test_multiple_allocations(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 5000,
        "request_second"
    )

    assert result["allocation"]["seller_quantity_g"] == 25000
    assert result["allocation"]["remaining_quantity_g"] == 10000
    assert result["inventory"]["available_quantity_g"] == 25000


def test_allocate_full_remaining(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 15000,
        "request_remaining"
    )

    assert result["allocation"]["remaining_quantity_g"] == 0
    assert result["inventory"]["total_quantity_g"] == 35000


def test_exceed_remaining(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 16000,
            "request_excess"
        )

    assert error.value.status_code == 400

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 20000


def test_duplicate_request_id(
    seller_module, test_uid, test_plant
):

    for _ in range(3):

        seller_module.allocate_harvest(
            test_uid, test_plant, 5000,
            "request_duplicate"
        )

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 5000
    assert inventory["total_batches"] == 1


def test_same_quantity_different_ids(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 5000,
        "request_first"
    )

    seller_module.allocate_harvest(
        test_uid, test_plant, 5000,
        "request_second"
    )

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 10000


def test_same_id_different_quantity(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 5000,
        "request_conflict"
    )

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 6000,
            "request_conflict"
        )

    assert error.value.status_code == 409


# ==========================================
# EXISTING STOCK PRESERVATION
# ==========================================

def test_preserve_existing_stock(
    seller_module, emulator_db,
    test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).update({

        "available_quantity_g": 10000,
        "reserved_quantity_g": 3000,
        "sold_quantity_g": 5000,
        "damaged_quantity_g": 2000
    })

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 5000,
        "request_preserve"
    )

    stock = result["inventory"]

    assert stock["total_quantity_g"] == 25000
    assert stock["available_quantity_g"] == 15000
    assert stock["reserved_quantity_g"] == 3000
    assert stock["sold_quantity_g"] == 5000
    assert stock["damaged_quantity_g"] == 2000


def test_reject_invalid_inventory_balance(
    seller_module, emulator_db,
    test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).update({

        "available_quantity_g": 25000
    })

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 1000,
            "request_invalid_balance"
        )

    assert error.value.status_code == 409


# ==========================================
# CONCURRENT MULTIPLE ALLOCATIONS
# ==========================================

def parallel_requests(
    seller_module, uid, plant_id, requests
):

    barrier = Barrier(len(requests))

    def allocate(item):

        quantity, request_id = item

        barrier.wait(timeout=15)

        try:

            seller_module.allocate_harvest(
                uid,
                plant_id,
                quantity,
                request_id
            )

            return 200

        except HTTPException as error:

            return error.status_code

    with ThreadPoolExecutor(
        max_workers=len(requests)
    ) as executor:

        return list(
            executor.map(allocate, requests)
        )


@pytest.mark.concurrency
def test_parallel_valid_allocations(
    seller_module, test_uid, test_plant
):

    results = parallel_requests(
        seller_module,
        test_uid,
        test_plant,
        [
            (5000, "parallel_first"),
            (10000, "parallel_second"),
            (15000, "parallel_third")
        ]
    )

    assert results == [200, 200, 200]

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 30000


@pytest.mark.concurrency
def test_parallel_excess_allocations(
    seller_module, test_uid, test_plant
):

    results = parallel_requests(
        seller_module,
        test_uid,
        test_plant,
        [
            (20000, "parallel_first"),
            (20000, "parallel_second")
        ]
    )

    assert sorted(results) == [200, 400]

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 20000


@pytest.mark.concurrency
def test_parallel_duplicate_request(
    seller_module, test_uid, test_plant
):

    results = parallel_requests(
        seller_module,
        test_uid,
        test_plant,
        [
            (5000, "parallel_duplicate"),
            (5000, "parallel_duplicate"),
            (5000, "parallel_duplicate")
        ]
    )

    assert results == [200, 200, 200]

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_available_g"] == 5000


# ==========================================
# API INTEGRATION
# ==========================================

def test_multiple_allocation_api(
    api_client, mock_auth, test_plant
):

    headers = {
        "Authorization": "Bearer valid-grower-token"
    }

    for request_id, quantity in [
        ("api_request_first", 20000),
        ("api_request_second", 5000)
    ]:

        response = api_client.post(

            "/seller/harvest/allocate",

            headers=headers,

            json={
                "plant_id": test_plant,
                "quantity_g": quantity,
                "request_id": request_id
            }
        )

        assert response.status_code == 200

    data = response.json()

    assert data["allocation"]["seller_quantity_g"] == 25000
    assert data["allocation"]["remaining_quantity_g"] == 10000


@pytest.mark.parametrize(
    "request_id",
    ["", "short", "invalid/id", "a" * 101]
)
def test_invalid_request_id(
    api_client, mock_auth, test_plant, request_id
):

    response = api_client.post(

        "/seller/harvest/allocate",

        headers={
            "Authorization": "Bearer valid-grower-token"
        },

        json={
            "plant_id": test_plant,
            "quantity_g": 1000,
            "request_id": request_id
        }
    )

    assert response.status_code == 422