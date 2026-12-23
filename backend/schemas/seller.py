from pydantic import BaseModel, Field, ConfigDict
from typing import Optional


class HarvestAllocationRequest(BaseModel):

    model_config = ConfigDict(extra="forbid")

    pickup_id: str = Field(pattern=r"^[a-f0-9]{64}$")
    delivery_radius_km: float = Field(gt=0, allow_inf_nan=False)

    plant_id: str = Field(
        min_length=1,
        max_length=1500,
        pattern=r"^[^/]+$"
    )

    quantity_g: int = Field(
        gt=0,
        strict=True
    )

    request_id: Optional[str] = Field(
        default=None,
        min_length=8,
        max_length=100,
        pattern=r"^[a-zA-Z0-9_-]+$"
    )