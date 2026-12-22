import pytest

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from fastapi import HTTPException


pytestmark = [
    pytest.mark.integration,
    pytest.mark.concurrency
]


def run_parallel_allocations(
    seller_module, uid, plant_id, quantities
):

    barrier = Barrier(len(quantities))

    def allocate(quantity):

        barrier.wait(timeout=15)

        try:

            result = seller_module.allocate_harvest(
                uid,
                plant_id,
                quantity
            )

            return {
                "status": 200,
                "quantity": quantity,
                "result": result
            }

        except HTTPException as error:

            return {
                "status": error.status_code,
                "quantity": quantity
            }

    with ThreadPoolExecutor(
        max_workers=len(quantities)
    ) as executor:

        return list(
            executor.map(allocate, quantities)
        )


def test_simultaneous_different_quantities(
    seller_module, emulator_db,
    test_uid, test_plant
):

    results = run_parallel_allocations(
        seller_module,
        test_uid,
        test_plant,
        [20000, 25000]
    )

    statuses = sorted(
        result["status"] for result in results
    )

    assert statuses == [200, 409]

    winner = next(
        result for result in results
        if result["status"] == 200
    )

    inventory = emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).get().to_dict()

    assert inventory["available_quantity_g"] == (
        winner["quantity"]
    )

    assert inventory["available_quantity_g"] <= 35000


def test_simultaneous_identical_requests(
    seller_module, emulator_db,
    test_uid, test_plant
):

    results = run_parallel_allocations(
        seller_module,
        test_uid,
        test_plant,
        [20000, 20000]
    )

    assert all(
        result["status"] == 200
        for result in results
    )

    inventory = emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).get().to_dict()

    assert inventory["available_quantity_g"] == 20000

    seller_inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert seller_inventory["total_batches"] == 1
    assert seller_inventory["total_available_g"] == 20000


def test_five_parallel_requests(
    seller_module, emulator_db,
    test_uid, test_plant
):

    results = run_parallel_allocations(
        seller_module,
        test_uid,
        test_plant,
        [1000, 2000, 3000, 4000, 5000]
    )

    statuses = [
        result["status"] for result in results
    ]

    assert statuses.count(200) == 1
    assert statuses.count(409) == 4

    winner = next(
        result for result in results
        if result["status"] == 200
    )

    inventory = seller_module.get_seller_inventory(
        test_uid
    )

    assert inventory["total_batches"] == 1

    assert inventory["total_available_g"] == (
        winner["quantity"]
    )


def test_concurrent_stock_balance(
    seller_module, emulator_db,
    test_uid, test_plant
):

    run_parallel_allocations(
        seller_module,
        test_uid,
        test_plant,
        [15000, 20000]
    )

    allocation = emulator_db.collection(
        "harvest_allocations"
    ).document(test_plant).get().to_dict()

    inventory = emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).get().to_dict()

    assert (
        allocation["seller_quantity_g"]
        + allocation["remaining_quantity_g"]
    ) == 35000

    assert inventory["total_quantity_g"] == (
        allocation["seller_quantity_g"]
    )

    assert (
        inventory["available_quantity_g"]
        + inventory["reserved_quantity_g"]
        + inventory["sold_quantity_g"]
        + inventory["damaged_quantity_g"]
    ) == inventory["total_quantity_g"]