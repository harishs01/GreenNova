from pydantic import BaseModel, Field, ConfigDict


class AddressRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    label: str = Field(
        min_length=1,
        max_length=40
    )

    house_number: str = Field(
        min_length=1,
        max_length=100
    )

    formatted_address: str = Field(
        min_length=3,
        max_length=500
    )

    landmark: str = Field(
        default="",
        max_length=200
    )

    latitude: float = Field(
        ge=-90,
        le=90,
        allow_inf_nan=False
    )

    longitude: float = Field(
        ge=-180,
        le=180,
        allow_inf_nan=False
    )