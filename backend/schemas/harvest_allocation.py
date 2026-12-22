from pydantic import BaseModel, ConfigDict, Field

class CommunityHarvestAllocationRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    plant_id: str = Field(min_length=1, max_length=500, pattern=r'^[^/]+$')
    community_id: str = Field(min_length=1, max_length=500, pattern=r'^[^/]+$')
    project_id: str = Field(min_length=1, max_length=500, pattern=r'^[^/]+$')
    crop_name: str = Field(min_length=2, max_length=100)
    quantity_g: int = Field(gt=0, strict=True)
    request_id: str = Field(min_length=8, max_length=100, pattern=r'^[a-zA-Z0-9_-]+$')
