
from fastapi import (
    APIRouter,
    HTTPException,
    Depends,
    Query
)

from typing import Optional

from dependencies.auth import require_role

from services.location_service import (
    search_locations,
    get_location_by_id,
    LocationNotFoundError,
    LocationServiceError
)


router = APIRouter(
    prefix="/locations",
    tags=["Locations"]
)


# ==========================================
# SEARCH WORLDWIDE LOCATIONS
# ==========================================

@router.get("/search")
def search_garden_locations(

    q: str = Query(
        ...,
        min_length=2,
        max_length=100
    ),

    country_code: Optional[str] = Query(
        None,
        min_length=2,
        max_length=2
    ),

    limit: int = Query(
        10,
        ge=1,
        le=100
    ),

    current_user: dict = Depends(
        require_role("grower")
    )

):

    try:

        locations = search_locations(
            query=q,
            country_code=country_code,
            limit=limit
        )

        return {
            "query": q,
            "total_results": len(locations),
            "locations": locations
        }

    except LocationServiceError as e:

        raise HTTPException(
            status_code=503,
            detail=str(e)
        )

    except LocationNotFoundError as e:

        raise HTTPException(
            status_code=404,
            detail=str(e)
        )


# ==========================================
# RETRIEVE SELECTED LOCATION
# ==========================================

@router.get("/cities/{location_id}")
def get_garden_location(

    location_id: str,

    current_user: dict = Depends(
        require_role("grower")
    )

):

    try:

        return get_location_by_id(
            location_id
        )

    except LocationNotFoundError as e:

        raise HTTPException(
            status_code=404,
            detail=str(e)
        )

    except LocationServiceError as e:

        raise HTTPException(
            status_code=503,
            detail=str(e)
        )
