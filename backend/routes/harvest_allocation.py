from fastapi import APIRouter, Depends
from dependencies.auth import require_role, verify_token
from schemas.harvest_allocation import CommunityHarvestAllocationRequest
from services.harvest_allocation_service import allocate_community_harvest

router = APIRouter(prefix='/harvest-allocation', tags=['Harvest Allocation'])

@router.post('/community')
def contribute(data: CommunityHarvestAllocationRequest,
               current_user: dict = Depends(require_role('grower')),
               token: dict = Depends(verify_token)):
    return allocate_community_harvest(token['uid'], data)
