import pytest

from pydantic import ValidationError
from schemas.seller import HarvestAllocationRequest


pytestmark = pytest.mark.unit


class TestHarvestAllocationSchema:

    # ======================================
    # VALID QUANTITY
    # ======================================

    @pytest.mark.parametrize(
        "quantity",
        [1, 500, 1000, 20000, 35000]
    )
    def test_valid_quantity(self, quantity):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=quantity
        )

        assert request.quantity_g == quantity

        assert request.plant_id == "test_plant_001"

    # ======================================
    # INVALID QUANTITY
    # ======================================

    @pytest.mark.parametrize(
        "quantity",
        [0, -1, -500, -20000]
    )
    def test_invalid_quantity(self, quantity):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(

                plant_id="test_plant_001",

                quantity_g=quantity
            )

    # ======================================
    # INVALID QUANTITY TYPE
    # ======================================

    @pytest.mark.parametrize(
        "quantity",
        [
            2.5,
            1000.0,
            "1000",
            "invalid",
            None,
            True,
            False
        ]
    )
    def test_invalid_quantity_type(
        self, quantity
    ):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(

                plant_id="test_plant_001",

                quantity_g=quantity
            )

    # ======================================
    # INVALID PLANT ID
    # ======================================

    @pytest.mark.parametrize(
        "plant_id",
        [
            "",
            "plants/test",
            "/test",
            "a" * 1501,
            None,
            12345
        ]
    )
    def test_invalid_plant_id(
        self, plant_id
    ):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(

                plant_id=plant_id,

                quantity_g=1000
            )

    # ======================================
    # MISSING REQUIRED FIELDS
    # ======================================

    def test_missing_plant_id(self):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(
                quantity_g=1000
            )

    def test_missing_quantity(self):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(
                plant_id="test_plant_001"
            )

    def test_empty_request(self):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest()

    # ======================================
    # EXTRA FIELD PROTECTION
    # ======================================

    def test_extra_field_rejected(self):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(

                plant_id="test_plant_001",

                quantity_g=1000,

                owner_id="another_user"
            )

    # ======================================
    # LEGACY REQUEST SERIALIZATION
    # ======================================

    def test_request_serialization(self):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=20000
        )

        assert request.model_dump() == {

            "plant_id": "test_plant_001",

            "quantity_g": 20000,

            "request_id": None
        }

    # ======================================
    # VALID REQUEST ID
    # ======================================

    @pytest.mark.parametrize(
        "request_id",
        [
            "request_001",
            "allocation-001",
            "12345678",
            "a" * 100,
            "550e8400-e29b-41d4-a716-446655440000"
        ]
    )
    def test_valid_request_id(
        self, request_id
    ):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=5000,

            request_id=request_id
        )

        assert request.request_id == request_id

    # ======================================
    # INVALID REQUEST ID
    # ======================================

    @pytest.mark.parametrize(
        "request_id",
        [
            "",
            "short",
            "invalid/id",
            "invalid id",
            "request@123",
            "a" * 101,
            12345678,
            True
        ]
    )
    def test_invalid_request_id(
        self, request_id
    ):

        with pytest.raises(ValidationError):

            HarvestAllocationRequest(

                plant_id="test_plant_001",

                quantity_g=5000,

                request_id=request_id
            )

    # ======================================
    # OPTIONAL REQUEST ID
    # ======================================

    def test_optional_request_id(self):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=5000
        )

        assert request.request_id is None

    def test_explicit_null_request_id(self):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=5000,

            request_id=None
        )

        assert request.request_id is None

    # ======================================
    # MULTIPLE ALLOCATION SERIALIZATION
    # ======================================

    def test_request_id_serialization(self):

        request = HarvestAllocationRequest(

            plant_id="test_plant_001",

            quantity_g=5000,

            request_id="request_second"
        )

        assert request.model_dump() == {

            "plant_id": "test_plant_001",

            "quantity_g": 5000,

            "request_id": "request_second"
        }