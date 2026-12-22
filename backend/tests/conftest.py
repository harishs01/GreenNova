import pytest


@pytest.fixture
def sample_plant():
    return {
        "plant_id": "test_plant_001",
        "plan_id": "test_plan_001",
        "user_id": "test_grower_001",
        "crop_name": "Curry Leaves",
        "category": "Perennial Herb",
        "garden_name": "Test Garden",
        "garden_type": "Terrace",
        "status": "harvested",
        "actual_yield_kg": 35.0,
        "harvested_at": "2026-12-21T05:00:00+00:00"
    }


@pytest.fixture
def sample_user_id():
    return "test_grower_001"


@pytest.fixture
def sample_timestamp():
    return "2026-12-21T06:00:00+00:00"