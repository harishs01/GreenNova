import pytest

from services.inventory_service import (
    kg_to_grams,
    grams_to_kg,
    create_inventory_batch
)


pytestmark = pytest.mark.unit


class TestKgToGrams:

    @pytest.mark.parametrize(
        "kg, expected",
        [
            (1, 1000),
            (35, 35000),
            (20, 20000),
            (0.5, 500),
            (0.001, 1),
            (0, 0),
            (1.2349, 1234),
            ("2.5", 2500),
        ]
    )
    def test_valid_conversion(self, kg, expected):
        assert kg_to_grams(kg) == expected

    @pytest.mark.parametrize(
        "quantity",
        [-1, -0.5, -100]
    )
    def test_negative_quantity(self, quantity):
        with pytest.raises(ValueError):
            kg_to_grams(quantity)

    @pytest.mark.parametrize(
        "quantity",
        [
            float("nan"),
            float("inf"),
            float("-inf")
        ]
    )
    def test_non_finite_quantity(self, quantity):
        with pytest.raises(ValueError):
            kg_to_grams(quantity)


class TestGramsToKg:

    @pytest.mark.parametrize(
        "grams, expected",
        [
            (1000, 1),
            (35000, 35),
            (20000, 20),
            (500, 0.5),
            (1, 0.001),
            (0, 0),
        ]
    )
    def test_valid_conversion(self, grams, expected):
        assert grams_to_kg(grams) == pytest.approx(expected)


class TestInventoryBatch:

    @pytest.fixture
    def inventory(
        self,
        sample_plant,
        sample_user_id,
        sample_timestamp
    ):
        return create_inventory_batch(
            inventory_id="test_inventory_001",
            plant_id="test_plant_001",
            plant=sample_plant,
            uid=sample_user_id,
            quantity_g=20000,
            created_at=sample_timestamp
        )

    def test_inventory_id(self, inventory):
        assert inventory["inventory_id"] == "test_inventory_001"

    def test_plant_id(self, inventory):
        assert inventory["plant_id"] == "test_plant_001"

    def test_owner_id(self, inventory):
        assert inventory["owner_id"] == "test_grower_001"

    def test_owner_type(self, inventory):
        assert inventory["owner_type"] == "individual"

    def test_crop_name(self, inventory):
        assert inventory["crop_name"] == "Curry Leaves"

    def test_total_quantity(self, inventory):
        assert inventory["total_quantity_g"] == 20000

    def test_available_quantity(self, inventory):
        assert inventory["available_quantity_g"] == 20000

    def test_initial_reserved_quantity(self, inventory):
        assert inventory["reserved_quantity_g"] == 0

    def test_initial_sold_quantity(self, inventory):
        assert inventory["sold_quantity_g"] == 0

    def test_initial_damaged_quantity(self, inventory):
        assert inventory["damaged_quantity_g"] == 0

    def test_inventory_status(self, inventory):
        assert inventory["status"] == "available"

    def test_community_id(self, inventory):
        assert inventory["community_id"] is None

    def test_stock_balance(self, inventory):

        calculated_total = (
            inventory["available_quantity_g"]
            + inventory["reserved_quantity_g"]
            + inventory["sold_quantity_g"]
            + inventory["damaged_quantity_g"]
        )

        assert calculated_total == inventory["total_quantity_g"]

    def test_created_timestamp(
        self,
        inventory,
        sample_timestamp
    ):
        assert inventory["created_at"] == sample_timestamp

    def test_updated_timestamp(
        self,
        inventory,
        sample_timestamp
    ):
        assert inventory["updated_at"] == sample_timestamp