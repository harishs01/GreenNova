"""Future harvest offers and bookings. All quantities and prices are integers."""
from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CreatePrebookingOffer(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    owner_type: Literal["individual", "community"]
    plant_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,500}$")
    community_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,500}$")
    project_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,500}$")
    crop_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    quantity_g: int = Field(strict=True, gt=0, le=100_000_000)
    price_per_kg_paise: int = Field(strict=True, gt=0, le=10_000_000)
    expected_harvest: date
    booking_deadline: date

    @model_validator(mode="after")
    def validate_source(self):
        if self.owner_type == "individual":
            if not self.plant_id or any([self.community_id, self.project_id, self.crop_name]):
                raise ValueError("Select one personal plant")
        elif self.plant_id or not all([self.community_id, self.project_id, self.crop_name]):
            raise ValueError("Select a community project and crop")
        if self.booking_deadline > self.expected_harvest:
            raise ValueError("Booking deadline cannot be later than harvest")
        return self


class ChangePrebookingOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Optional[Literal["open", "paused", "closed"]] = None
    expected_harvest: Optional[date] = None
    booking_deadline: Optional[date] = None


class CreatePrebooking(BaseModel):
    model_config = ConfigDict(extra="forbid")
    offer_id: str = Field(pattern=r"^[a-f0-9]{64}$")
    quantity_g: int = Field(strict=True, gt=0, le=100_000_000)
    expected_price_per_kg_paise: int = Field(strict=True, gt=0, le=10_000_000)


class PrebookingAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["accept", "reject", "ready"]
    quantity_g: Optional[int] = Field(default=None, strict=True, gt=0, le=100_000_000)

    @model_validator(mode="after")
    def validate_quantity(self):
        if (self.action == "ready") != (self.quantity_g is not None):
            raise ValueError("Confirmed quantity is required only for ready")
        return self


class GrowerPrebookingSettings(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    accepting_requests: bool = Field(strict=True)
    public_area: str = Field(default="", max_length=80)


class CreateProduceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    grower_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")
    request_id: str = Field(pattern=r"^[A-Za-z0-9_-]{8,100}$")
    crop_name: str = Field(min_length=2, max_length=100)
    quantity_g: int = Field(strict=True, gt=0, le=100_000_000)
    
    required_date: date
    notes: str = Field(default="", max_length=500)


class ProduceRequestAction(BaseModel):

    model_config = ConfigDict(extra="forbid")

    action: Literal["quote", "reject", "ready"]

    price_per_kg_paise: Optional[int] = Field(
        default=None,
        strict=True,
        gt=0,
        le=10_000_000
    )

    plant_id: Optional[str] = Field(
        default=None,
        pattern=r"^[A-Za-z0-9_-]{1,500}$"
    )

    @model_validator(mode="after")
    def validate_action(self):

        if (self.action == "quote") != (
            self.price_per_kg_paise is not None
        ):
            raise ValueError("Grower must provide a price when quoting")

        if (self.action == "ready") != (
            self.plant_id is not None
        ):
            raise ValueError("Select harvested stock when marking ready")

        return self
class ConfirmProduceRequest(BaseModel):

    model_config = ConfigDict(extra="forbid")

    expected_price_per_kg_paise: int = Field(
        strict=True,
        gt=0,
        le=10_000_000
    )