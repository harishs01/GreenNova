import pytest

from fastapi import HTTPException


pytestmark = pytest.mark.integration


def test_valid_allocation(
    seller_module, test_uid, test_plant
):

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    assert result["allocation"]["seller_quantity_g"] == 20000
    assert result["allocation"]["remaining_quantity_g"] == 15000
    assert result["inventory"]["available_quantity_g"] == 20000


def test_full_allocation(
    seller_module, test_uid, test_plant
):

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 35000
    )

    assert result["allocation"]["remaining_quantity_g"] == 0
    assert result["inventory"]["available_quantity_g"] == 35000


def test_excess_quantity(
    seller_module, test_uid, test_plant
):

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 40000
        )

    assert error.value.status_code == 400


def test_zero_quantity(
    seller_module, test_uid, test_plant
):

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 0
        )

    assert error.value.status_code == 400


def test_negative_quantity(
    seller_module, test_uid, test_plant
):

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, -1000
        )

    assert error.value.status_code == 400


def test_plant_not_found(
    seller_module, test_uid
):

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, "nonexistent_plant", 1000
        )

    assert error.value.status_code == 404


def test_other_user_plant(
    seller_module, test_plant
):

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            "unauthorized_grower", test_plant, 1000
        )

    assert error.value.status_code == 403


def test_growing_plant(
    seller_module, emulator_db,
    test_uid, test_plant
):

    emulator_db.collection(
        "garden_plants"
    ).document(test_plant).update({
        "status": "growing"
    })

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 1000
        )

    assert error.value.status_code == 409


def test_community_plant(
    seller_module, emulator_db,
    test_uid, test_plant
):

    emulator_db.collection(
        "garden_plants"
    ).document(test_plant).update({
        "community_id": "test_community"
    })

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 1000
        )

    assert error.value.status_code == 409


def test_duplicate_same_quantity(
    seller_module, emulator_db,
    test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    result = seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    assert result["message"] == "Harvest already allocated"

    inventory = emulator_db.collection(
        "inventory_batches"
    ).document(test_plant).get().to_dict()

    assert inventory["available_quantity_g"] == 20000


def test_duplicate_different_quantity(
    seller_module, test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    with pytest.raises(HTTPException) as error:

        seller_module.allocate_harvest(
            test_uid, test_plant, 10000
        )

    assert error.value.status_code == 409


def test_firestore_records(
    seller_module, emulator_db,
    test_uid, test_plant
):

    seller_module.allocate_harvest(
        test_uid, test_plant, 20000
    )

    for collection in [
        "harvest_allocations",
        "inventory_batches"
    ]:

        document = emulator_db.collection(
            collection
        ).document(test_plant).get()

        assert document.exists

    movement = emulator_db.collection(
        "inventory_movements"
    ).document(f"allocation_{test_plant}").get()

    assert movement.exists

    plant = emulator_db.collection(
        "garden_plants"
    ).document(test_plant).get().to_dict()

    assert plant["seller_allocated"] is True
    assert plant["seller_quantity_g"] == 20000
    assert plant["remaining_harvest_g"] == 15000