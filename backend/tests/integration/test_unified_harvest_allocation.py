import uuid
import pytest
from fastapi import HTTPException
from schemas.harvest_allocation import CommunityHarvestAllocationRequest

pytestmark = pytest.mark.integration

@pytest.fixture
def linked_project(emulator_db, test_uid, test_plant, seller_module):
    from services.harvest_allocation_service import allocate_community_harvest
    cid, pid = uuid.uuid4().hex, uuid.uuid4().hex
    community = emulator_db.collection('communities').document(cid)
    project = community.collection('projects').document(pid)
    member = community.collection('members').document(test_uid)
    participant = project.collection('participants').document(test_uid)
    community.set({'name': 'Test community'})
    member.set({'uid': test_uid, 'role': 'admin'})
    project.set({'status': 'cultivating', 'crops': [{'crop_name': 'tomato', 'target_grams': 30000, 'harvested_grams': 0}]})
    participant.set({'crops': {'tomato': {'committed_grams': 30000, 'harvested_grams': 0, 'delivered_grams': 0, 'sold_grams': 0}}})
    def contribute(quantity=10000, request_id=None, **changes):
        payload = dict(plant_id=test_plant, community_id=cid, project_id=pid, crop_name='tomato', quantity_g=quantity, request_id=request_id or uuid.uuid4().hex)
        payload.update(changes)
        return allocate_community_harvest(test_uid, CommunityHarvestAllocationRequest(**payload))
    yield contribute, project, participant
    allocation = emulator_db.collection('harvest_allocations').document(test_plant)
    for name in ('requests', 'community_requests'):
        for doc in allocation.collection(name).stream():
            doc.reference.delete()
    for ref in (participant, project, member, community):
        ref.delete()

def test_community_first(linked_project, seller_module, test_uid, test_plant):
    contribute, project, participant = linked_project
    result = contribute()
    assert result['allocation']['remaining_quantity_g'] == 25000
    assert participant.get().to_dict()['crops']['tomato']['harvested_grams'] == 10000
    result = seller_module.allocate_harvest(test_uid, test_plant, 20000, uuid.uuid4().hex)
    assert result['allocation']['remaining_quantity_g'] == 5000
    assert result['inventory']['total_quantity_g'] == 20000

def test_individual_first(linked_project, seller_module, test_uid, test_plant):
    seller_module.allocate_harvest(test_uid, test_plant, 20000)
    contribute, _, _ = linked_project
    assert contribute()['allocation']['remaining_quantity_g'] == 5000
    with pytest.raises(HTTPException) as exc:
        contribute(6000)
    assert exc.value.status_code == 400

def test_idempotency(linked_project):
    contribute, project, _ = linked_project
    key = uuid.uuid4().hex
    contribute(request_id=key)
    contribute(request_id=key)
    assert project.get().to_dict()['crops'][0]['harvested_grams'] == 10000
    with pytest.raises(HTTPException) as exc:
        contribute(11000, request_id=key)
    assert exc.value.status_code == 409

def test_manual_harvest_conflict(linked_project):
    contribute, _, participant = linked_project
    participant.update({'crops.tomato.harvested_grams': 1000})
    with pytest.raises(HTTPException) as exc:
        contribute()
    assert exc.value.status_code == 409

def test_wrong_crop(linked_project):
    contribute, _, _ = linked_project
    with pytest.raises(HTTPException) as exc:
        contribute(crop_name='spinach')
    assert exc.value.status_code == 400

def test_concurrent_allocations(linked_project, seller_module, test_uid, test_plant):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    contribute, _, _ = linked_project
    barrier = Barrier(2)
    def run(fn):
        barrier.wait()
        try:
            fn()
            return 200
        except HTTPException as exc:
            return exc.status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        a = pool.submit(run, lambda: contribute(20000))
        b = pool.submit(run, lambda: seller_module.allocate_harvest(test_uid, test_plant, 20000, uuid.uuid4().hex))
        assert sorted([a.result(), b.result()]) == [200, 400]
