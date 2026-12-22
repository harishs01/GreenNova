import hashlib
from datetime import datetime, timezone
from fastapi import HTTPException
from google.cloud import firestore
from services import seller_service as seller
from schemas.harvest_allocation import CommunityHarvestAllocationRequest


def crop_matches(plant_name, project_name):
    # Match exact crop or explicit variety suffix, never arbitrary substring.
    plant = plant_name.strip().casefold()
    project = project_name.strip().casefold()
    return plant == project or plant.startswith(project + ' - ')


def allocate_community_harvest(uid: str, data: CommunityHarvestAllocationRequest):
    db = seller.db
    plant_ref = db.collection('garden_plants').document(data.plant_id)
    allocation_ref = db.collection('harvest_allocations').document(data.plant_id)
    inventory_ref = db.collection('inventory_batches').document(data.plant_id)
    community_ref = db.collection('communities').document(data.community_id)
    project_ref = community_ref.collection('projects').document(data.project_id)
    member_ref = community_ref.collection('members').document(uid)
    participant_ref = project_ref.collection('participants').document(uid)
    request_ref = allocation_ref.collection('community_requests').document(
        hashlib.sha256(data.request_id.encode()).hexdigest())
    payload = data.model_dump()
    crop_name = data.crop_name.lower()

    @firestore.transactional
    def execute(tx):
        plant_doc, allocation_doc, inventory_doc, community_doc, project_doc, member_doc, participant_doc, request_doc = [
            ref.get(transaction=tx) for ref in (plant_ref, allocation_ref, inventory_ref, community_ref, project_ref, member_ref, participant_ref, request_ref)]
        if not plant_doc.exists or not community_doc.exists or not project_doc.exists:
            raise HTTPException(404, 'Plant, community or project not found')
        plant = plant_doc.to_dict()
        if plant.get('user_id') != uid or not member_doc.exists or not participant_doc.exists:
            raise HTTPException(403, 'Access denied')
        if request_doc.exists:
            record = request_doc.to_dict()
            if record.get('owner_id') != uid or record.get('payload') != payload:
                raise HTTPException(409, 'Request ID already used with different data')
            return {'message': 'Harvest already contributed', 'allocation': allocation_doc.to_dict()}
        if plant.get('status') != 'harvested' or plant.get('community_id') or plant.get('owner_type') == 'community':
            raise HTTPException(409, 'A personal harvested plant is required')
        if not crop_matches(plant.get('crop_name', ''), crop_name):
            raise HTTPException(400, 'Crop does not match project crop')
        project = project_doc.to_dict()
        participant = participant_doc.to_dict()
        if project.get('status') != 'cultivating' or project.get('finance_finalized'):
            raise HTTPException(409, 'Project is not accepting harvest')
        crops = project['crops']
        crop = next((c for c in crops if c['crop_name'] == crop_name), None)
        personal = participant.get('crops', {}).get(crop_name)
        if crop is None or personal is None or personal.get('committed_grams', 0) <= 0:
            raise HTTPException(400, 'No commitment for this crop')
        linked = personal.get('linked_harvest_grams', 0)
        if personal['harvested_grams'] != linked:
            raise HTTPException(409, 'Existing manual harvest requires reconciliation before linking')
        q = data.quantity_g
        if personal['harvested_grams'] + q > personal['committed_grams'] or crop['harvested_grams'] + q > crop['target_grams']:
            raise HTTPException(400, 'Quantity exceeds project commitment or target')
        try:
            total = seller.kg_to_grams(plant.get('actual_yield_kg') or 0)
        except (ValueError, ArithmeticError):
            raise HTTPException(400, 'Invalid harvest quantity')
        now = datetime.now(timezone.utc).isoformat()
        allocation = allocation_doc.to_dict() if allocation_doc.exists else {
            'allocation_id': data.plant_id, 'plant_id': data.plant_id, 'owner_id': uid,
            'owner_type': 'individual', 'crop_name': plant['crop_name'], 'total_harvest_g': total,
            'seller_quantity_g': 0, 'community_quantity_g': 0, 'remaining_quantity_g': total, 'created_at': now}
        individual = allocation.get('seller_quantity_g', 0)
        community = allocation.get('community_quantity_g', 0)
        if allocation.get('owner_id') != uid or allocation.get('plant_id') != data.plant_id or allocation.get('total_harvest_g') != total or any(type(v) is not int or v < 0 for v in (individual, community)) or allocation.get('remaining_quantity_g') != total-individual-community or individual+community > total:
            raise HTTPException(409, 'Invalid allocation balance')
        if inventory_doc.exists:
            inventory = inventory_doc.to_dict()
            seller.validate_inventory_balance(inventory)
            if inventory.get('owner_id') != uid or inventory.get('plant_id') != data.plant_id or inventory.get('owner_type') != 'individual' or inventory['total_quantity_g'] != individual:
                raise HTTPException(409, 'Invalid inventory ownership or balance')
        elif individual or plant.get('seller_allocated'):
            raise HTTPException(409, 'Missing seller inventory')
        if not allocation_doc.exists and (inventory_doc.exists or plant.get('community_allocated')):
            raise HTTPException(409, 'Missing allocation record')
        if q > total-individual-community:
            raise HTTPException(400, 'Quantity exceeds remaining harvest')
        allocation.update(community_quantity_g=community+q, remaining_quantity_g=total-individual-community-q, updated_at=now)
        personal['harvested_grams'] += q
        personal['linked_harvest_grams'] = linked+q
        crop['harvested_grams'] += q
        tx.set(allocation_ref, allocation)
        tx.update(plant_ref, {'community_allocated': True, 'community_quantity_g': community+q, 'remaining_harvest_g': allocation['remaining_quantity_g']})
        tx.update(participant_ref, {'crops': participant['crops']})
        tx.update(project_ref, {'crops': crops, 'updated_at': now})
        tx.create(request_ref, {'owner_id': uid, 'payload': payload, 'created_at': now})
        return {'message': 'Harvest contributed successfully', 'allocation': allocation}

    return seller.execute_with_retry(execute)
