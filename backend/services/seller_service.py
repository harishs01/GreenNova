import time
import random
import logging
import hashlib
import re

from datetime import datetime, timezone

from fastapi import HTTPException
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from google.api_core.exceptions import Aborted

from firebase_config import db
from services.pickup_points import snapshot

from services.inventory_service import (
    kg_to_grams,
    create_inventory_batch
)


# ==========================================
# TRANSACTION RETRY CONFIGURATION
# ==========================================

logger = logging.getLogger(__name__)

MAX_TRANSACTION_ATTEMPTS = 5
MAX_OUTER_RETRIES = 4

BASE_RETRY_DELAY = 0.2
MAX_RETRY_DELAY = 3.0


# ==========================================
# SAFE TRANSACTION EXECUTION
# ==========================================

def execute_with_retry(operation):

    for attempt in range(MAX_OUTER_RETRIES):

        transaction = db.transaction(
            max_attempts=MAX_TRANSACTION_ATTEMPTS
        )

        try:
            return operation(transaction)

        except HTTPException:
            raise

        except (Aborted, ValueError) as error:

            is_retryable = (
                isinstance(error, Aborted)
                or (
                    isinstance(error, ValueError)
                    and isinstance(error.__cause__, Aborted)
                )
            )

            if not is_retryable:
                raise

            if attempt == MAX_OUTER_RETRIES - 1:

                logger.error(
                    "Firestore transaction retries exhausted",
                    exc_info=True
                )

                raise HTTPException(
                    status_code=503,
                    detail=(
                        "Seller inventory is temporarily busy. "
                        "Please retry."
                    ),
                    headers={"Retry-After": "2"}
                ) from error

            delay = min(
                MAX_RETRY_DELAY,
                BASE_RETRY_DELAY * (2 ** attempt)
            )

            delay = random.uniform(0, delay)

            logger.warning(
                "Transaction contention. Retry %s/%s in %.2fs",
                attempt + 1,
                MAX_OUTER_RETRIES - 1,
                delay
            )

            time.sleep(delay)


# ==========================================
# VALIDATE INVENTORY BALANCE
# ==========================================

def validate_inventory_balance(inventory):

    fields = [
        "total_quantity_g",
        "available_quantity_g",
        "reserved_quantity_g",
        "sold_quantity_g",
        "damaged_quantity_g"
    ]

    for field in fields:

        value = inventory.get(field)

        if type(value) is not int or value < 0:

            raise HTTPException(
                status_code=409,
                detail="Invalid inventory quantity"
            )

    calculated_total = (
        inventory["available_quantity_g"]
        + inventory["reserved_quantity_g"]
        + inventory["sold_quantity_g"]
        + inventory["damaged_quantity_g"]
    )

    if calculated_total != inventory["total_quantity_g"]:

        raise HTTPException(
            status_code=409,
            detail="Inventory balance mismatch"
        )


# ==========================================
# ALLOCATE HARVEST
# ==========================================

def allocate_harvest(
    uid,
    plant_id,
    quantity_g,
    request_id=None,
    pickup_id=None,
    delivery_radius_km=None
):

    if type(quantity_g) is not int or quantity_g <= 0:

        raise HTTPException(
            status_code=400,
            detail="Selling quantity must be positive"
        )

    if request_id is not None:

        if (
            not isinstance(request_id, str)
            or not re.fullmatch(
                r"[a-zA-Z0-9_-]{8,100}",
                request_id
            )
        ):

            raise HTTPException(
                status_code=400,
                detail="Invalid request ID"
            )

    plant_ref = db.collection(
        "garden_plants"
    ).document(plant_id)

    allocation_ref = db.collection(
        "harvest_allocations"
    ).document(plant_id)

    inventory_ref = db.collection(
        "inventory_batches"
    ).document(plant_id)

    legacy_movement_ref = db.collection(
        "inventory_movements"
    ).document(f"allocation_{plant_id}")

    if request_id:

        movement_hash = hashlib.sha256(
            request_id.encode("utf-8")
        ).hexdigest()

        movement_ref = allocation_ref.collection(
            "requests"
        ).document(movement_hash)

    else:

        movement_ref = legacy_movement_ref

    @firestore.transactional
    def execute(transaction):

        # ==================================
        # READ ALL DOCUMENTS
        # ==================================

        plant_doc = plant_ref.get(
            transaction=transaction
        )

        allocation_doc = allocation_ref.get(
            transaction=transaction
        )

        inventory_doc = inventory_ref.get(
            transaction=transaction
        )

        movement_doc = movement_ref.get(
            transaction=transaction
        )

        legacy_movement_doc = (
            legacy_movement_ref.get(
                transaction=transaction
            )
            if request_id
            else movement_doc
        )

        # ==================================
        # VERIFY PLANT
        # ==================================

        if not plant_doc.exists:

            raise HTTPException(
                status_code=404,
                detail="Plant not found"
            )

        plant = plant_doc.to_dict()

        if plant.get("user_id") != uid:

            raise HTTPException(
                status_code=403,
                detail="Access denied"
            )

        if plant.get("status") != "harvested":

            raise HTTPException(
                status_code=409,
                detail="Plant must be harvested first"
            )

        if (
            plant.get("community_id")
            or plant.get("owner_type") == "community"
        ):

            raise HTTPException(
                status_code=409,
                detail=(
                    "Community harvest cannot be allocated here"
                )
            )

        # ==================================
        # CONVERT HARVEST QUANTITY
        # ==================================

        try:

            total_harvest_g = kg_to_grams(
                plant.get("actual_yield_kg") or 0
            )

        except (ValueError, ArithmeticError):

            raise HTTPException(
                status_code=400,
                detail="Invalid actual harvest quantity"
            )

        # ==================================
        # CHECK RECORD CONSISTENCY
        # ==================================

        if inventory_doc.exists and not allocation_doc.exists:

            raise HTTPException(
                status_code=409,
                detail="Allocation and inventory mismatch"
            )

        allocation = (
            allocation_doc.to_dict()
            if allocation_doc.exists
            else None
        )

        inventory = (
            inventory_doc.to_dict()
            if inventory_doc.exists
            else None
        )

        allocated_g = 0
        community_g = 0

        if allocation is not None:

            if (
                allocation.get("owner_id") != uid
                or allocation.get("plant_id") != plant_id
                or (inventory is not None and inventory.get("owner_id") != uid)
                or (inventory is not None and inventory.get("plant_id") != plant_id)
                or (inventory is not None and inventory.get("owner_type") != "individual")
            ):

                raise HTTPException(
                    status_code=409,
                    detail="Invalid inventory ownership"
                )

            if inventory is not None:
                validate_inventory_balance(inventory)

            allocated_g = allocation.get(
                "seller_quantity_g", 0
            )

            community_g = allocation.get(
                "community_quantity_g", 0
            )

            if (
                type(allocated_g) is not int
                or type(community_g) is not int
                or allocated_g < 0
                or community_g < 0
                or allocated_g != (inventory["total_quantity_g"] if inventory is not None else 0)
                or (inventory is None and (plant.get("seller_allocated") or community_g == 0))
                or allocated_g + community_g > total_harvest_g
                or allocation.get("total_harvest_g")
                != total_harvest_g
                or allocation.get("remaining_quantity_g")
                != total_harvest_g - allocated_g - community_g
            ):

                raise HTTPException(
                    status_code=409,
                    detail="Harvest allocation balance mismatch"
                )

        elif (
            plant.get("seller_allocated")
            or plant.get("community_allocated")
            or movement_doc.exists
            or legacy_movement_doc.exists
        ):

            raise HTTPException(
                status_code=409,
                detail="Missing allocation records"
            )

        # ==================================
        # IDEMPOTENCY CHECK
        # ==================================

        if movement_doc.exists:

            if inventory is None:
                raise HTTPException(409, "Missing seller inventory")

            movement = movement_doc.to_dict()

            if (
                movement.get("owner_id") != uid
                or movement.get("inventory_id") != inventory_ref.id
                or movement.get("quantity_g") != quantity_g
                or movement.get("request_id") != request_id
                or movement.get("pickup_id") != pickup_id
                or movement.get("delivery_radius_km") != delivery_radius_km
            ):

                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Request ID already used "
                        "with different allocation data"
                    )
                )

            return {
                "message": "Harvest already allocated",
                "allocation": allocation,
                "inventory": inventory
            }

        # ==================================
        # LEGACY CLIENT COMPATIBILITY
        # ==================================

        if inventory is not None and not request_id:

            raise HTTPException(
                status_code=409,
                detail=(
                    "Request ID is required "
                    "for additional allocation"
                )
            )

        # ==================================
        # Lock the pickup point to the plant batch across partial allocations.
        pickup = (inventory or {}).get("pickup_location")
        if pickup:
            if (pickup["address_id"] != pickup_id or
                    pickup["delivery_radius_km"] != delivery_radius_km):
                raise HTTPException(409, "This batch already has a different pickup point or radius.")
        else:
            pickup = snapshot(db, transaction, uid, pickup_id, delivery_radius_km)

        # CHECK REMAINING HARVEST
        # ==================================

        remaining_g = (
            total_harvest_g
            - allocated_g
            - community_g
        )

        if quantity_g > remaining_g:

            raise HTTPException(
                status_code=400,
                detail=(
                    "Selling quantity exceeds "
                    "remaining harvest"
                )
            )

        now = datetime.now(
            timezone.utc
        ).isoformat()

        new_allocated_g = allocated_g + quantity_g

        new_remaining_g = (
            total_harvest_g
            - new_allocated_g
            - community_g
        )

        # ==================================
        # FIRST ALLOCATION
        # ==================================

        if inventory is None:

            allocation = {
                **(allocation or {}),

                "allocation_id": allocation_ref.id,
                "plant_id": plant_id,
                "owner_id": uid,
                "owner_type": "individual",
                "crop_name": plant["crop_name"],

                "total_harvest_g": total_harvest_g,

                "seller_quantity_g": new_allocated_g,

                "remaining_quantity_g": new_remaining_g,

                "community_quantity_g": community_g,

                "created_at": now,
                "updated_at": now
            }

            inventory = create_inventory_batch(

                inventory_id=inventory_ref.id,

                plant_id=plant_id,

                plant=plant,

                uid=uid,

                quantity_g=quantity_g,

                created_at=now
            )

            inventory["pickup_location"] = pickup

            transaction.set(
                allocation_ref,
                allocation
            )

            transaction.create(
                inventory_ref,
                inventory
            )

        # ==================================
        # ADDITIONAL ALLOCATION
        # ==================================

        else:

            allocation_updates = {

                "seller_quantity_g": new_allocated_g,

                "remaining_quantity_g": new_remaining_g,

                "updated_at": now
            }

            inventory_updates = {
                "pickup_location": pickup,

                "total_quantity_g":
                    inventory["total_quantity_g"]
                    + quantity_g,

                "available_quantity_g":
                    inventory["available_quantity_g"]
                    + quantity_g,

                "status": "available",

                "updated_at": now
            }

            allocation.update(allocation_updates)

            inventory.update(inventory_updates)

            validate_inventory_balance(inventory)

            transaction.update(
                allocation_ref,
                allocation_updates
            )

            transaction.update(
                inventory_ref,
                inventory_updates
            )

        # ==================================
        # RECORD INVENTORY MOVEMENT
        # ==================================

        movement = {

            "movement_id": movement_ref.id,

            "inventory_id": inventory_ref.id,

            "plant_id": plant_id,

            "owner_id": uid,

            "request_id": request_id,

            "movement_type": "harvest_allocation",
            "pickup_id": pickup_id,
            "delivery_radius_km": delivery_radius_km,

            "quantity_g": quantity_g,

            "created_at": now
        }

        transaction.create(
            movement_ref,
            movement
        )

        # ==================================
        # UPDATE HARVEST RECORD
        # ==================================

        transaction.update(

            plant_ref,

            {

                "seller_allocated": True,

                "seller_quantity_g": new_allocated_g,

                "remaining_harvest_g": new_remaining_g,

                "seller_inventory_id": inventory_ref.id
            }
        )

        return {

            "message":
                "Harvest added to seller inventory",

            "added_quantity_g": quantity_g,

            "allocation": allocation,

            "inventory": inventory
        }

    return execute_with_retry(execute)


# ==========================================
# GET INDIVIDUAL SELLER INVENTORY
# ==========================================

def get_seller_inventory(uid):

    documents = db.collection(
        "inventory_batches"
    ).where(

        filter=FieldFilter(
            "owner_id",
            "==",
            uid
        )

    ).stream()

    inventory = []

    for doc in documents:

        data = doc.to_dict()

        if data.get("owner_type") == "individual":

            inventory.append(data)

    inventory.sort(

        key=lambda item: item.get(
            "created_at", ""
        ),

        reverse=True
    )

    return {

        "total_batches": len(inventory),

        "total_available_g": sum(
            item.get("available_quantity_g", 0)
            for item in inventory
        ),

        "total_reserved_g": sum(
            item.get("reserved_quantity_g", 0)
            for item in inventory
        ),

        "total_sold_g": sum(
            item.get("sold_quantity_g", 0)
            for item in inventory
        ),

        "inventory": inventory
    }