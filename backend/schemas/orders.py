
"""Consumer checkout and seller order actions (grams and integer paise)."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator


class OrderItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    listing_id: str = Field(pattern=r"^[a-f0-9]{64}$")
    quantity_g: int = Field(strict=True, gt=0, le=100_000_000)
    expected_price_per_kg_paise: int = Field(strict=True, gt=0, le=10_000_000)


class DeliveryAddress(BaseModel):
    model_config = ConfigDict(extra="forbid")
    formatted_address: str = Field(min_length=3, max_length=500)
    house_number: str = Field(max_length=100)
    landmark: str = Field(default="", max_length=200)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)


class CreateOrderRequest(BaseModel):
    address_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")
    expected_address: DeliveryAddress
    payment_method: Literal["cod"]
    model_config = ConfigDict(extra="forbid")
    request_id: str = Field(min_length=8, max_length=100,
                            pattern=r"^[a-zA-Z0-9_-]+$")
    items: list[OrderItem] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def unique_listings(self):
        ids = [item.listing_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate listings are not allowed")
        return self


class SellerOrderAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["accept", "reject", "fulfil"]


