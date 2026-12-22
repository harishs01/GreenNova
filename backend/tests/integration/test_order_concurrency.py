from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi import HTTPException

# Reuse the order fixture in this directory.
try:
    from .test_orders import order_scenario
except ImportError:
    from test_orders import order_scenario

pytestmark = [pytest.mark.integration, pytest.mark.concurrency]


def parallel(*operations):
    barrier = Barrier(len(operations))
    def run(operation):
        barrier.wait(timeout=15)
        try:
            return 200, operation()
        except HTTPException as error:
            return error.status_code, None
    with ThreadPoolExecutor(max_workers=len(operations)) as pool:
        return list(pool.map(run, operations))


def test_two_consumers_cannot_oversell(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    results = parallel(
        lambda: s["checkout"](lid, 7000, consumer=s["buyer"]),
        lambda: s["checkout"](lid, 7000, consumer=s["other"]),
    )
    assert sorted(code for code, _ in results) == [200, 409]
    listing = s["listing_data"](lid)
    assert listing["remaining_quantity_g"] == 3000
    assert listing["ordered_quantity_g"] == 7000
    assert s["inventory"].get().to_dict()["reserved_quantity_g"] == 10000


def test_duplicate_concurrent_checkout(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    results = parallel(*[
        lambda: s["checkout"](lid, 2000, request_id="concurrent_same")
        for _ in range(2)
    ])
    assert [code for code, _ in results] == [200, 200]
    assert results[0][1]["order_id"] == results[1][1]["order_id"]
    assert s["listing_data"](lid)["ordered_quantity_g"] == 2000


def test_fulfil_vs_cancel(order_scenario):
    s = order_scenario
    lid = s["listing"]()
    order = s["checkout"](lid, 3000)
    service, oid = s["service"], order["order_id"]
    service.update_seller_order(s["seller"], oid, "accept")
    results = parallel(
        lambda: service.update_seller_order(s["seller"], oid, "fulfil"),
        lambda: service.cancel_order(s["buyer"], oid),
    )
    assert sorted(code for code, _ in results) == [200, 409]
    stock = s["inventory"].get().to_dict()
    listing = s["listing_data"](lid)
    assert listing["ordered_quantity_g"] == 0
    assert stock["reserved_quantity_g"] == listing["remaining_quantity_g"]
    assert stock["reserved_quantity_g"] + stock["sold_quantity_g"] == 10000
