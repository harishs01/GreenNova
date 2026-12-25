import hashlib

from fastapi import HTTPException
from google.cloud import firestore

from schemas.community_marketplace import CreateCommunityListingRequest
from schemas.marketplace import UpdateListingRequest
from services import seller_service as seller
from services.community_stock import community_stock_balance
from services.marketplace_service import now_utc, seller_listing


def find_crop(project, crop_name):
    crops = project.get("crops", [])
    matching = [crop for crop in crops if crop.get("crop_name") == crop_name]
    if not matching:
        raise HTTPException(404, "Crop not found in project")
    if len(matching) != 1:
        raise HTTPException(409, "Duplicate project crop")
    return crops, matching[0]


def require_project_manager(tx, community_ref, project_ref, uid):
    community_doc = community_ref.get(transaction=tx)
    project_doc = project_ref.get(transaction=tx)
    member_doc = community_ref.collection("members").document(uid).get(transaction=tx)

    if not community_doc.exists or not project_doc.exists:
        raise HTTPException(404, "Community or project not found")
    if not member_doc.exists:
        raise HTTPException(403, "You are not a community member")

    project = project_doc.to_dict()
    if project.get("created_by") != uid:
        raise HTTPException(403, "Only project creator can manage marketplace listings")

    return community_doc.to_dict(), project


def require_sellable_project(project):
    if project.get("finance_finalized") or project.get("status") != "fulfilled":
        raise HTTPException(409, "Project must be fulfilled and finance must remain open")


def create_community_listing(uid: str, data: CreateCommunityListingRequest):
    db = seller.db
    listing_id = hashlib.sha256(
        f"community:{uid}:{data.request_id}".encode("utf-8")
    ).hexdigest()
    listing_ref = db.collection("marketplace_listings").document(listing_id)
    community_ref = db.collection("communities").document(data.community_id)
    project_ref = community_ref.collection("projects").document(data.project_id)
    movement_ref = project_ref.collection("marketplace_movements").document(
        f"publish_{listing_id}"
    )
    payload = data.model_dump()

    @firestore.transactional
    def execute(tx):
        community, project = require_project_manager(tx, community_ref, project_ref, uid)
        listing_doc = listing_ref.get(transaction=tx)
        movement_doc = movement_ref.get(transaction=tx)

        if listing_doc.exists:
            listing = listing_doc.to_dict()
            if (listing.get("owner_type") != "community"
                or listing.get("owner_id") != uid
                or listing.get("request_payload") != payload):
                raise HTTPException(409, "Request ID already used with different data")
            return seller_listing(listing)
        if movement_doc.exists:
            raise HTTPException(409, "Listing movement already exists")

        require_sellable_project(project)
        crops, crop = find_crop(project, data.crop_name)
        _, _, reserved, available = community_stock_balance(crop)
        if data.quantity_g > available:
            raise HTTPException(409, "Insufficient unlisted community stock")

        now = now_utc()
        crop["marketplace_reserved_grams"] = reserved + data.quantity_g
        community_stock_balance(crop)
        listing = {
            "listing_id": listing_id,
            "owner_id": uid,
            "owner_type": "community",
            "community_id": data.community_id,
            "community_name": community.get("name", ""),
            "project_id": data.project_id,
            "project_name": project.get("name", ""),
            "crop_name": crop["crop_name"],
            "category": crop.get("category", ""),
            "harvested_at": None,
            "quantity_g": data.quantity_g,
            "remaining_quantity_g": data.quantity_g,
            "price_per_kg_paise": data.price_per_kg_paise,
            "description": data.description,
            "status": "active",
            "request_payload": payload,
            "created_at": now,
            "updated_at": now,
        }
        tx.update(project_ref, {"crops": crops, "updated_at": firestore.SERVER_TIMESTAMP})
        tx.create(listing_ref, listing)
        tx.create(movement_ref, {
            "movement_id": movement_ref.id,
            "movement_type": "listing_publish",
            "listing_id": listing_id,
            "crop_name": crop["crop_name"],
            "quantity_g": data.quantity_g,
            "owner_id": uid,
            "created_at": now,
        })
        return seller_listing(listing)

    return seller.execute_with_retry(execute)


def update_community_listing(uid: str, listing_id: str, data: UpdateListingRequest):
    db = seller.db
    listing_ref = db.collection("marketplace_listings").document(listing_id)

    @firestore.transactional
    def execute(tx):
        doc = listing_ref.get(transaction=tx)
        if not doc.exists:
            raise HTTPException(404, "Listing not found")
        listing = doc.to_dict()
        if listing.get("owner_type") != "community":
            raise HTTPException(409, "Use individual listing management")
        if listing.get("owner_id") != uid:
            raise HTTPException(403, "Access denied")
        if listing.get("prebooking_id"):
            raise HTTPException(409, "Manage this reservation in Pre-Bookings")

        community_ref = db.collection("communities").document(listing["community_id"])
        project_ref = community_ref.collection("projects").document(listing["project_id"])
        _, project = require_project_manager(tx, community_ref, project_ref, uid)
        old, new = listing["status"], data.status
        if old == new:
            return seller_listing(listing)
        if old == "cancelled":
            raise HTTPException(409, "Cancelled listings cannot be reopened")
        if old not in ("active", "paused"):
            raise HTTPException(409, "Invalid listing status")

        if new != "cancelled":
            require_sellable_project(project)

        crops, crop = find_crop(project, listing["crop_name"])
        _, _, reserved, _ = community_stock_balance(crop)
        q = listing["remaining_quantity_g"]
        if type(q) is not int or not 0 < q <= listing["quantity_g"] or q > reserved:
            raise HTTPException(409, "Invalid community listing reservation")

        now = now_utc()
        updates = {"status": new, "updated_at": now}
        if new == "cancelled":
            movement_ref = project_ref.collection("marketplace_movements").document(
                f"cancel_{listing_id}"
            )
            if movement_ref.get(transaction=tx).exists:
                raise HTTPException(409, "Cancellation movement already exists")
            crop["marketplace_reserved_grams"] = reserved - q
            community_stock_balance(crop)
            updates.update(remaining_quantity_g=0, cancelled_at=now)
            tx.update(project_ref, {"crops": crops, "updated_at": firestore.SERVER_TIMESTAMP})
            tx.create(movement_ref, {
                "movement_id": movement_ref.id,
                "movement_type": "listing_cancel",
                "listing_id": listing_id,
                "crop_name": crop["crop_name"],
                "quantity_g": q,
                "owner_id": uid,
                "created_at": now,
            })

        tx.update(listing_ref, updates)
        return seller_listing({**listing, **updates})

    return seller.execute_with_retry(execute)
