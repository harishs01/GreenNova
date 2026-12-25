import hashlib
from datetime import datetime, timezone
import math

from fastapi import HTTPException

from services.address_service import calculate_distance_km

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
            **({"pickup_location": stock["pickup_location"]} if stock.get("pickup_location") else {}),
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
        if listing.get("prebooking_id"):
            raise HTTPException(409, "Manage this reservation in Pre-Bookings")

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
    listings = [seller_listing(item) for item in (doc.to_dict() for doc in docs)
                if not item.get("prebooking_id")]
    listings.sort(key=lambda item: item["created_at"], reverse=True)
    return {"total_listings": len(listings), "listings": listings}


def get_marketplace():
    docs = seller.db.collection("marketplace_listings").where(
        filter=FieldFilter("status", "==", "active")
    ).stream()
    listings = []
    for doc in docs:
        item = doc.to_dict()
        if not item.get("prebooking_id") and item.get("remaining_quantity_g", 0) > 0:
            listings.append(public_listing(item))
    listings.sort(key=lambda item: item["created_at"], reverse=True)
    return {"total_listings": len(listings), "listings": listings}

def get_nearby_marketplace(uid, address_id):

    db = seller.db

    address_doc = (
        db.collection("users")
        .document(uid)
        .collection("addresses")
        .document(address_id)
        .get()
    )

    if not address_doc.exists:
        raise HTTPException(
            status_code=404,
            detail="Delivery address not found."
        )

    address = address_doc.to_dict()

    consumer_lat = address["latitude"]
    consumer_lon = address["longitude"]

    docs = db.collection(
        "marketplace_listings"
    ).where(
        filter=FieldFilter(
            "status",
            "==",
            "active"
        )
    ).stream()

    listings = []

    location_cache = {}

    for doc in docs:

        item = doc.to_dict()

        if item.get("prebooking_id") or item.get("remaining_quantity_g", 0) <= 0:
            continue

        owner_type = item.get("owner_type")

        if owner_type == "community":

            owner_id = item.get("community_id")

        elif owner_type == "individual":

            owner_id = item.get("owner_id")

        else:
            continue

        if not owner_id:
            continue

        location_id = f"{owner_type}_{owner_id}"

        if location_id not in location_cache:

            location_doc = (
                db.collection("seller_delivery_locations")
                .document(location_id)
                .get()
            )

            location_cache[location_id] = (
                location_doc.to_dict()
                if location_doc.exists
                else None
            )

        selling_location = location_cache[location_id]

        if not selling_location:
            continue

        if not selling_location.get("active", False):
            continue

        try:

            # The account switch still pauses every individual listing.
            if owner_type == "individual" and item.get("pickup_location"):
                selling_location = item["pickup_location"]
            seller_lat = float(
                selling_location["latitude"]
            )

            seller_lon = float(
                selling_location["longitude"]
            )

            radius = float(
                selling_location.get(
                    "delivery_radius_km",
                    10
                )
            )

        except (KeyError, TypeError, ValueError):
            continue

        if not (
            math.isfinite(seller_lat)
            and math.isfinite(seller_lon)
            and math.isfinite(radius)
            and -90 <= seller_lat <= 90
            and -180 <= seller_lon <= 180
            and radius > 0
        ):
            continue

        distance = calculate_distance_km(
            consumer_lat,
            consumer_lon,
            seller_lat,
            seller_lon
        )

        if distance > radius:
            continue

        product = public_listing(item)

        product["distance_km"] = round(distance, 2)

        listings.append(product)

    listings.sort(
        key=lambda product: product["distance_km"]
    )

    return {
        "total_listings": len(listings),
        "address_id": address_id,
        "listings": listings
    }