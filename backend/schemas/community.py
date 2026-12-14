from datetime import date
from decimal import Decimal
from typing import Literal
from pydantic import (
    BaseModel,
    Field,
    field_validator,
    ConfigDict,
    model_validator
)

# ==========================================
# CREATE COMMUNITY
# ==========================================

class CreateCommunityRequest(BaseModel):

    name: str = Field(
        ...,
        min_length=3,
        max_length=100
    )

    description: str = Field(
        default="",
        max_length=500
    )

    location: str = Field(
        ...,
        min_length=2,
        max_length=100
    )

    @field_validator(
        "name",
        "description",
        "location",
        mode="before"
    )
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


# ==========================================
# JOIN COMMUNITY
# ==========================================

class JoinCommunityRequest(BaseModel):

    invite_code: str = Field(
        ...,
        min_length=8,
        max_length=8,
        pattern=r"^[A-Z0-9]{8}$"
    )

    @field_validator("invite_code", mode="before")
    @classmethod
    def normalize_code(cls, value):
        if isinstance(value, str):
            return value.strip().upper()

        return value


# ==========================================
# ADMIN ADD MEMBER
# ==========================================

class AddMemberRequest(BaseModel):

    email: str = Field(
        ...,
        min_length=5,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    )

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()

        return value
from typing import Literal


class CreateResourceRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    category: Literal[
        "seeds", "containers", "soil",
        "fertilizers", "accessories"
    ]
    description: str = Field(default="", max_length=500)
    quantity: int = Field(..., gt=0)
    unit: Literal["piece", "packet", "kg", "litre"]
    price_per_unit: int = Field(..., gt=0, le=100000)


class RequestResourceRequest(BaseModel):
    quantity: int = Field(..., gt=0)


class UpdateResourceRequest(BaseModel):
    status: Literal["accepted", "rejected", "completed"]

# ==========================================
# PHASE 3 - JOINT FARMING
# ==========================================

from datetime import date
from decimal import Decimal
from pydantic import ConfigDict, model_validator


class ProjectCrop(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    crop_name: str = Field(..., min_length=2, max_length=100)

    target_kg: Decimal = Field(
        ..., gt=0, le=100000, decimal_places=3
    )

    expected_price_per_kg: Decimal = Field(
        ..., gt=0, le=100000, decimal_places=2
    )

    delivery_deadline: date

    @field_validator("crop_name")
    @classmethod
    def normalize_crop(cls, value):
        return value.lower()


class CreateProjectRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    name: str = Field(..., min_length=3, max_length=100)

    description: str = Field(default="", max_length=500)

    demand_source: str = Field(..., min_length=2, max_length=150)

    contribution_deadline: date

    crops: list[ProjectCrop] = Field(
        ..., min_length=1, max_length=20
    )

    @model_validator(mode="after")
    def validate_project(self):

        if self.contribution_deadline <= date.today():
            raise ValueError(
                "Contribution deadline must be in the future"
            )

        names = [crop.crop_name for crop in self.crops]

        if len(names) != len(set(names)):
            raise ValueError("Duplicate crops are not allowed")

        for crop in self.crops:

            if crop.delivery_deadline <= self.contribution_deadline:
                raise ValueError(
                    f"Invalid delivery deadline for {crop.crop_name}"
                )

        return self
# ==========================================
# UPDATE JOINT FARMING PROJECT
# ==========================================

class UpdateProjectRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    action: Literal[
        "set_contribution",
        "open_round_2",
        "start_cultivation",
        "update_harvest",
        "confirm_delivery",
        "revise_target",
        "update_delivery_deadline"
    ]

    crop_name: str | None = Field(
        default=None, min_length=2, max_length=100
    )

    quantity_kg: Decimal | None = Field(
        default=None,
        ge=0,
        le=100000,
        decimal_places=3
    )

    member_uid: str | None = None

    delivery_deadline: date | None = None

    @field_validator("crop_name")
    @classmethod
    def normalize_crop(cls, value):
        return value.lower() if value else value

    @model_validator(mode="after")
    def validate_action(self):

        required = {
            "set_contribution": {
                "crop_name", "quantity_kg"
            },
            "update_harvest": {
                "crop_name", "quantity_kg"
            },
            "confirm_delivery": {
                "crop_name", "quantity_kg", "member_uid"
            },
            "revise_target": {
                "crop_name", "quantity_kg"
            },
            "update_delivery_deadline": {
                "crop_name", "delivery_deadline"
            },
            "open_round_2": set(),
            "start_cultivation": set()
        }

        expected = required[self.action]

        fields = {
            "crop_name",
            "quantity_kg",
            "member_uid",
            "delivery_deadline"
        }

        for field in fields:

            value = getattr(self, field)

            if field in expected and value is None:
                raise ValueError(f"{field} is required")

            if field not in expected and value is not None:
                raise ValueError(
                    f"{field} is not allowed for this action"
                )

        if self.action == "revise_target":
            if self.quantity_kg <= 0:
                raise ValueError("Target must be greater than zero")

        return self


# ==========================================================
# PHASE 4 - COMMUNITY PROJECT FINANCE SCHEMAS
# ==========================================================

from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict, field_validator


class RecordProjectSaleRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    crop_name: str = Field(
        ...,
        min_length=2,
        max_length=100
    )

    quantity_kg: Decimal = Field(
        ...,
        gt=0,
        le=100000,
        decimal_places=3
    )

    price_per_kg: Decimal = Field(
        ...,
        gt=0,
        le=100000,
        decimal_places=2
    )

    buyer_name: str = Field(
        default="",
        max_length=150
    )

    reference_id: str = Field(
        ...,
        min_length=8,
        max_length=100,
        pattern=r"^[a-zA-Z0-9_-]+$"
    )

    @field_validator("crop_name")
    @classmethod
    def normalize_crop(cls, value):
        return value.lower()


class UpdateSettlementRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    status: Literal["paid"]
