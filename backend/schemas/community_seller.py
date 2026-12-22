from pydantic import BaseModel, Field


class CommunityStockItem(BaseModel):

    project_id: str
    project_name: str
    project_status: str
    crop_name: str

    target_g: int = Field(ge=0)
    committed_g: int = Field(ge=0)
    harvested_g: int = Field(ge=0)
    delivered_g: int = Field(ge=0)
    sold_g: int = Field(ge=0)
    available_g: int = Field(ge=0)
    reserved_g: int = Field(default=0, ge=0)
    can_publish_listing: bool = False

    expected_price_paise: int = Field(ge=0)

    can_manage_sales: bool


class MemberContributionItem(BaseModel):

    project_id: str
    project_name: str
    crop_name: str

    committed_g: int = Field(ge=0)
    harvested_g: int = Field(ge=0)
    delivered_g: int = Field(ge=0)
    sold_g: int = Field(ge=0)
    undelivered_g: int = Field(ge=0)