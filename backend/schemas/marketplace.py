from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

class CreateListingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    inventory_id: str = Field(min_length=1, max_length=500,
                              pattern=r"^[a-zA-Z0-9_-]+$")
    request_id: str = Field(min_length=8, max_length=100,
                            pattern=r"^[a-zA-Z0-9_-]+$")
    quantity_g: int = Field(gt=0, le=100_000_000, strict=True)
    price_per_kg_paise: int = Field(gt=0, le=10_000_000, strict=True)
    description: str = Field(default="", max_length=500)

class UpdateListingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["active", "paused", "cancelled"]
