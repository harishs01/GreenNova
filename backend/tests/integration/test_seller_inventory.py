import pytest


pytestmark = pytest.mark.integration


def test_empty_inventory(
    seller_module, test_uid
):

    result = seller_module.get_seller_inventory(
        test_uid
    )

    assert result["total_batches"] == 0
    assert result["total_available_g"] == 0
    assert result["inventory"] == []


def test_inventory_after_allocation(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.get_seller_inventory(
        test_uid
    )

    assert result["total_batches"] == 1
    assert result["total_available_g"] == 20000


def test_inventory_owner(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.get_seller_inventory(
        test_uid
    )

    assert result["inventory"][0]["owner_id"] == test_uid


def test_inventory_isolation(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.get_seller_inventory(
        "another_grower"
    )

    assert result["total_batches"] == 0
    assert result["inventory"] == []


def test_inventory_initial_stock(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.get_seller_inventory(
        test_uid
    )

    assert result["total_reserved_g"] == 0
    assert result["total_sold_g"] == 0
    assert result["total_available_g"] == 20000