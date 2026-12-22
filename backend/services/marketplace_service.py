import hashlib
from datetime import datetime, timezone

from fastapi import HTTPException
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from schemas.marketplace import CreateListingRequest, UpdateListingRequest
from services import seller_service as seller


def now_utc():
    return datetime.now(timezone.utc).isoformat()


def validate_stock(stock, uid, inventory_id):
    if stock.get("owner_id") != uid:
        raise HTTPException(403, "Access denied")
    if stock.get("owner_type") != "individual":
        raise HTTPException(409, "Only individual stock is supported")
    if stock.get("inventory_id") != inventory_id:
        raise HTTPException(409, "Inventory ID mismatch")

    seller.validate_inventory_balance(stock)
    listed = stock.get("listed_quantity_g", 0)
    if type(listed) is not int or not 0 <= listed <= stock["reserved_quantity_g"]:
        raise HTTPException(409, "Invalid listing reservation")
    return listed


def create_listing(uid: str, data: CreateListingRequest):
    db = seller.db
    listing_id = hashlib.sha256(
        f"{uid}:{data.request_id}".encode("utf-8")
    ).hexdigest()
    listing_ref = db.collection("marketplace_listings").document(listing_id)
    stock_ref = db.collection("inventory_batches").document(data.inventory_id)
    movement_ref = db.collection("inventory_movements").document(
        f"listing_publish_{listing_id}"
    )
    payload = data.model_dump()

    @firestore.transactional
    def execute(tx):
        listing_doc = listing_ref.get(transaction=tx)
        stock_doc = stock_ref.get(transaction=tx)
        movement_doc = movement_ref.get(transaction=tx)

        if listing_doc.exists:
            listing = listing_doc.to_dict()
            if listing.get("owner_id") != uid or listing.get("request_payload") != payload:
                raise HTTPException(409, "Request ID already used with different data")
            return seller_listing(listing)

        if movement_doc.exists:
            raise HTTPException(409, "Listing movement already exists")
        if not stock_doc.exists:
            raise HTTPException(404, "Inventory not found")

        stock = stock_doc.to_dict()
        listed = validate_stock(stock, uid, data.inventory_id)

        q = data.quantity_g
        if q > stock["available_quantity_g"]:
            raise HTTPException(409, "Insufficient available stock")

        now = now_utc()
        listing = {
            "listing_id": listing_id,
            "owner_id": uid,
            "owner_type": "individual",
            "inventory_id": data.inventory_id,
            "crop_name": stock["crop_name"],
            "category": stock.get("category", ""),
            "harvested_at": stock.get("harvested_at"),
            "quantity_g": q,
            "remaining_quantity_g": q,
            "price_per_kg_paise": data.price_per_kg_paise,
            "description": data.description,
            "status": "active",
            "request_payload": payload,
            "created_at": now,
            "updated_at": now,
        }
        stock_updates = {
            "available_quantity_g": stock["available_quantity_g"] - q,
            "reserved_quantity_g": stock["reserved_quantity_g"] + q,
            "listed_quantity_g": listed + q,
            "updated_at": now,
        }
        validate_stock({**stock, **stock_updates}, uid, data.inventory_id)

        tx.update(stock_ref, stock_updates)
        tx.create(listing_ref, listing)
        tx.create(movement_ref, {
            "movement_id": movement_ref.id,
            "inventory_id": data.inventory_id,
            "listing_id": listing_id,
            "owner_id": uid,
            "movement_type": "listing_publish",
            "quantity_g": q,
            "created_at": now,
        })
        return seller_listing(listing)

    return seller.execute_with_retry(execute)


def update_listing(uid: str, listing_id: str, data: UpdateListingRequest):
    db = seller.db
    listing_ref = db.collection("marketplace_listings").document(listing_id)
    movement_ref = db.collection("inventory_movements").document(
        f"listing_cancel_{listing_id}"
    )

    @firestore.transactional
    def execute(tx):
        doc = listing_ref.get(transaction=tx)
        if not doc.exists:
            raise HTTPException(404, "Listing not found")
        listing = doc.to_dict()
        if listing.get("owner_id") != uid:
            raise HTTPException(403, "Access denied")

        if listing.get("owner_type") != "individual":
            raise HTTPException(409, "Use community listing management")

        old = listing["status"]
        new = data.status
        if old == new:
            return seller_listing(listing)
        if old == "cancelled":
            raise HTTPException(409, "Cancelled listings cannot be reopened")
        if old not in ("active", "paused"):
            raise HTTPException(409, "Invalid listing status")

        stock_ref = db.collection("inventory_batches").document(listing["inventory_id"])
        stock_doc = stock_ref.get(transaction=tx)
        movement_doc = movement_ref.get(transaction=tx)
        if not stock_doc.exists:
            raise HTTPException(409, "Listing inventory missing")
        stock = stock_doc.to_dict()
        listed = validate_stock(stock, uid, stock_ref.id)
        q = listing["remaining_quantity_g"]
        if type(q) is not int or not 0 < q <= listing["quantity_g"] or q > listed:
            raise HTTPException(409, "Invalid listing stock")
        if movement_doc.exists:
            raise HTTPException(409, "Cancellation movement already exists")

        now = now_utc()
        updates = {"status": new, "updated_at": now}
        if new == "cancelled":
            stock_updates = {
                "available_quantity_g": stock["available_quantity_g"] + q,
                "reserved_quantity_g": stock["reserved_quantity_g"] - q,
                "listed_quantity_g": listed - q,
                "updated_at": now,
            }
            validate_stock({**stock, **stock_updates}, uid, stock_ref.id)
            updates["remaining_quantity_g"] = 0
            updates["cancelled_at"] = now
            tx.update(stock_ref, stock_updates)
            tx.create(movement_ref, {
                "movement_id": movement_ref.id,
                "inventory_id": stock_ref.id,
                "listing_id": listing_id,
                "owner_id": uid,
                "movement_type": "listing_cancel",
                "quantity_g": q,
                "created_at": now,
            })

        tx.update(listing_ref, updates)
        return seller_listing({**listing, **updates})

    return seller.execute_with_retry(execute)


def seller_listing(listing):
    # Never expose the internal idempotency payload.
    return {k: v for k, v in listing.items() if k != "request_payload"}


def public_listing(listing):
    allowed = (
        "listing_id", "owner_type", "crop_name", "category",
        "community_name", "project_name",
        "harvested_at", "remaining_quantity_g", "price_per_kg_paise",
        "description", "status", "created_at", "updated_at"
    )
    return {k: listing[k] for k in allowed if k in listing}


def get_seller_listings(uid):
    docs = seller.db.collection("marketplace_listings").where(
        filter=FieldFilter("owner_id", "==", uid)
    ).stream()
    listings = [seller_listing(doc.to_dict()) for doc in docs]
    listings.sort(key=lambda item: item["created_at"], reverse=True)
    return {"total_listings": len(listings), "listings": listings}


def get_marketplace():
    docs = seller.db.collection("marketplace_listings").where(
        filter=FieldFilter("status", "==", "active")
    ).stream()
    listings = []
    for doc in docs:
        item = doc.to_dict()
        if item.get("remaining_quantity_g", 0) > 0:
            listings.append(public_listing(item))
    listings.sort(key=lambda item: item["created_at"], reverse=True)
    return {"total_listings": len(listings), "listings": listings}
