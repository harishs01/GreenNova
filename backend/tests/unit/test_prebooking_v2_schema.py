from datetime import date

import pytest
from pydantic import ValidationError

from schemas.prebooking import CreateProduceRequest, ProduceRequestAction


@pytest.mark.parametrize("quantity", [0, -1, True, "1000", 1.5])
def test_invalid_quantity(quantity):
    with pytest.raises(ValidationError):
        CreateProduceRequest(grower_id="grower_1", request_id="request_123",
                             crop_name="Tomato", quantity_g=quantity,
                             price_per_kg_paise=5000, required_date=date.today())


def test_ready_requires_plant():
    with pytest.raises(ValidationError):
        ProduceRequestAction(action="ready")
    with pytest.raises(ValidationError):
        ProduceRequestAction(action="accept", plant_id="plant_1")
    assert ProduceRequestAction(action="ready", plant_id="plant_1").plant_id == "plant_1"
