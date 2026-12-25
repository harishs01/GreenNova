"""Consumer-led future produce requests; quantities in grams, prices in paise."""
import math
from datetime import date

from fastapi import HTTPException
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services import seller_service as seller
from services.address_service import calculate_distance_km
from services.inventory_service import kg_to_grams
from services.marketplace_service import now_utc
from services.order_service import (
    digest, amount_paise, read_required, conflict, listing_balance, delivery_distance,
)
from services.prebooking_service import today, actual_stock, stock_change

FLOW = "consumer_request"


def profile_name(profile, fallback):
    return str(profile.get("name") or profile.get("full_name") or fallback)[:100]


def personal_plant(plant):
    return not plant.get("community_id") and plant.get("owner_type") != "community"


def coordinates(data):
    try:
        lat, lon = float(data["latitude"]), float(data["longitude"])
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            return lat, lon
    except (KeyError, TypeError, ValueError, OverflowError):
        pass
    return None


def selected_address(db, uid, tx=None, required=False):
    user = db.collection("users").document(uid)
    profile = read_required(user, tx, "Consumer profile missing", 404)
    aid = profile.get("selected_address_id")
    address = None
    if isinstance(aid, str) and aid and "/" not in aid:
        doc = user.collection("addresses").document(aid).get(transaction=tx)
        if doc.exists:
            address = doc.to_dict()
    if required and (address is None or coordinates(address) is None):
        conflict("Select a valid delivery address first")
    return profile, aid, address


def distance_info(address, settings):
    a, b = coordinates(address or {}), coordinates(settings or {})
    if a is None or b is None or settings.get("active") is not True:
        return None, None
    km = calculate_distance_km(*a, *b)
    if not math.isfinite(km):
        return None, None
    try:
        radius = float(settings.get("delivery_radius_km", 10))
        covered = 0 < radius < math.inf and km <= radius
    except (TypeError, ValueError, OverflowError):
        covered = None
    return km, covered


def settings(uid):
    profile = read_required(seller.db.collection("users").document(uid), None,
                            "Grower profile missing", 404)
    return {"accepting_requests": profile.get("prebooking_accepting", True) is True,
            "public_area": profile.get("prebooking_public_area", "") or ""}


def change_settings(uid, data):
    ref = seller.db.collection("users").document(uid)

    @firestore.transactional
    def execute(tx):
        profile = read_required(ref, tx, "Grower profile missing", 404)
        if profile.get("role") != "grower":
            raise HTTPException(403, "Grower account required")
        tx.update(ref, {"prebooking_accepting": data.accepting_requests,
                        "prebooking_public_area": data.public_area})
        return data.model_dump()

    return seller.execute_with_retry(execute)


def discover(uid, sort="nearest"):
    db = seller.db

    _, _, address = selected_address(db, uid)

    profiles = {}

    for doc in db.collection("users").where(
        filter=FieldFilter("role", "==", "grower")
    ).stream():

        profile = doc.to_dict()

        if doc.id == uid:
            continue

        if profile.get("prebooking_accepting", True) is not True:
            continue

        profiles[doc.id] = profile

    grower_ids = list(profiles.keys())

    crops = {gid: set() for gid in grower_ids}
    harvested = {gid: 0 for gid in grower_ids}
    completed = {gid: 0 for gid in grower_ids}

    locations = {}

    # Fetch grower information in batches.
    batch_size = 10

    for index in range(0, len(grower_ids), batch_size):

        batch = grower_ids[index:index + batch_size]

        if coordinates(address or {}) is not None:

            location_refs = [
                db.collection("seller_delivery_locations")
                .document("individual_" + gid)
                for gid in batch
            ]

            for doc in db.get_all(location_refs):

                if doc is not None and doc.exists:
                    locations[doc.id] = doc.to_dict()

        for doc in db.collection("garden_plants").where(
            filter=FieldFilter("user_id", "in", batch)
        ).stream():

            plant = doc.to_dict()
            gid = plant.get("user_id")

            if gid not in profiles or not personal_plant(plant):
                continue

            if plant.get("status") == "growing":

                if plant.get("crop_name"):
                    crops[gid].add(str(plant["crop_name"]))

            elif plant.get("status") == "harvested":

                try:
                    harvested[gid] += kg_to_grams(
                        plant.get("actual_yield_kg") or 0
                    )
                except (ValueError, TypeError, ArithmeticError):
                    continue

        for doc in db.collection("orders").where(
            filter=FieldFilter("seller_id", "in", batch)
        ).stream():

            order = doc.to_dict()
            gid = order.get("seller_id")

            if (
                gid in profiles
                and order.get("status") == "fulfilled"
                and order.get("owner_type") == "individual"
            ):
                completed[gid] += 1

    rows = []

    for gid, profile in profiles.items():

        km, covered = distance_info(
            address,
            locations.get("individual_" + gid, {})
        )

        rows.append((
            km,
            {
                "grower_id": gid,
                "name": profile_name(profile, "Grower"),
                "public_area": profile.get(
                    "prebooking_public_area", ""
                ) or "",
                "distance_km": round(km) if km is not None else None,
                "within_delivery_radius": covered,
                "current_crops": sorted(
                    crops[gid],
                    key=str.casefold
                ),
                "total_harvested_g": harvested[gid],
                "completed_orders": completed[gid]
            }
        ))

    if sort == "nearest":

        rows.sort(key=lambda entry: (
            entry[0] is None,
            entry[0] or 0,
            entry[1]["name"].casefold(),
            entry[1]["grower_id"]
        ))

    else:

        rows.sort(key=lambda entry: (
            entry[1]["name"].casefold(),
            entry[1]["grower_id"]
        ))

    return {
        "growers": [item for _, item in rows],
        "total_growers": len(rows),
        "has_delivery_address": (
            coordinates(address or {}) is not None
        )
    }

def public_request(item):
    allowed = (
        "booking_id", "flow", "owner_type", "seller_id", "seller_name", "consumer_name",
        "crop_name", "quantity_g", "confirmed_quantity_g", "price_per_kg_paise",
        "amount_paise", "required_date", "expected_harvest", "notes", "status",
        "plant_id", "checkout_listing_id", "order_id", "created_at", "updated_at",
        "distance_km", "within_delivery_radius",
    )
    return {key: item[key] for key in allowed if key in item}


def create_request(uid, data):
    db = seller.db
    bid = digest("consumer-produce-request", uid, data.request_id)
    ref = db.collection("prebookings").document(bid)
    payload = data.model_dump(mode="json")

    @firestore.transactional
    def execute(tx):
        prior = ref.get(transaction=tx)
        if prior.exists:
            item = prior.to_dict()
            if item.get("flow") != FLOW or item.get("consumer_id") != uid or item.get("request_payload") != payload:
                conflict("Request ID already used with different data")
            return public_request(item)
        if uid == data.grower_id:
            raise HTTPException(400, "Cannot request produce from yourself")
        if data.required_date < today():
            raise HTTPException(400, "Required date must be today or later")
        profile, aid, address = selected_address(db, uid, tx, required=True)
        if profile.get("role") != "consumer":
            raise HTTPException(403, "Consumer account required")
        grower = read_required(db.collection("users").document(data.grower_id), tx, "Grower not found", 404)
        if grower.get("role") != "grower":
            raise HTTPException(400, "Select a grower")
        if grower.get("prebooking_accepting", True) is not True:
            conflict("This grower is not accepting new requests")
        point = db.collection("seller_delivery_locations").document("individual_" + data.grower_id).get(transaction=tx)
        km, covered = distance_info(address, point.to_dict() if point.exists else {})
        now = now_utc()
        item = {"booking_id": bid, "flow": FLOW, "owner_type": "individual",
                "consumer_id": uid, "seller_id": data.grower_id,
                "consumer_name": profile_name(profile, "Consumer"),
                "seller_name": profile_name(grower, "Grower"),
                "crop_name": data.crop_name, "quantity_g": data.quantity_g,
                "price_per_kg_paise": None,
                "amount_paise": None,
                "required_date": data.required_date.isoformat(), "expected_harvest": data.required_date.isoformat(),
                "notes": data.notes, "address_id": aid, "confirmed_quantity_g": 0,
                "status": "pending", "created_at": now, "updated_at": now,
                "distance_km": round(km) if km is not None else None,
                "within_delivery_radius": covered, "request_payload": payload}
        tx.create(ref, item)
        return public_request(item)

    return seller.execute_with_retry(execute)


def requests(uid, seller_view=False):
    field = "seller_id" if seller_view else "consumer_id"
    rows = [public_request(d.to_dict()) for d in seller.db.collection("prebookings").where(
        filter=FieldFilter(field, "==", uid)).stream() if d.to_dict().get("flow") == FLOW]
    return {"bookings": sorted(rows, key=lambda row: row["created_at"], reverse=True)}


def crop_matches(requested, actual):
    requested, actual = requested.strip().casefold(), actual.strip().casefold()
    # Generic crop names match the corresponding variety, not unrelated crops.
    return (requested == actual or actual.startswith(requested + " - ")
            or (" - " not in requested and "(" not in requested
                and actual.startswith(requested + " (")))

def change_request(
    uid,
    bid,
    action,
    plant_id=None,
    consumer=False,
    price_per_kg_paise=None
):

    db = seller.db
    ref = db.collection("prebookings").document(bid)

    targets = {
        "quote": "quoted",
        "confirm": "accepted",
        "reject": "rejected",
        "ready": "ready",
        "cancel": "cancelled"
    }

    allowed = {
        "quote": {"pending"},
        "confirm": {"quoted"},
        "reject": {"pending", "quoted", "accepted", "ready"},
        "ready": {"accepted"},
        "cancel": {"pending", "quoted", "accepted", "ready"}
    }

    @firestore.transactional
    def execute(tx):

        item = read_required(
            ref, tx, "Pre-booking request not found", 404
        )

        if item.get("flow") != FLOW:
            conflict("Use the original pre-booking endpoints")

        if item["consumer_id" if consumer else "seller_id"] != uid:
            raise HTTPException(403, "Access denied")

        if action not in targets or consumer != (
            action in {"confirm", "cancel"}
        ):
            raise HTTPException(400, "Invalid request action")

        if action in {"quote", "confirm"}:
            if (
                type(price_per_kg_paise) is not int
                or not 0 < price_per_kg_paise <= 10_000_000
            ):
                raise HTTPException(400, "Invalid price")

        old, target = item["status"], targets[action]

        if old == target:

            if action == "ready" and item.get("plant_id") != plant_id:
                conflict("Stock already reserved from another harvest")

            if action in {"quote", "confirm"}:
                if item.get("price_per_kg_paise") != price_per_kg_paise:
                    conflict("Price does not match the existing quote")

            return public_request(item)

        if old not in allowed[action]:
            conflict("Request status no longer permits this action")

        now = now_utc()

        updates = {
            "status": target,
            "updated_at": now
        }

        if action in {"quote", "confirm"}:
            if date.fromisoformat(item["required_date"]) < today():
                conflict("The requested delivery date has passed")

        if action == "quote":

            updates["price_per_kg_paise"] = price_per_kg_paise

            updates["amount_paise"] = amount_paise(
                item["quantity_g"],
                price_per_kg_paise
            )

        if action == "confirm":

            if item.get("price_per_kg_paise") != price_per_kg_paise:
                conflict("Price changed. Refresh your booking.")
        if action == "ready":
            plant = read_required(db.collection("garden_plants").document(plant_id), tx, "Plant not found", 404)
            if plant.get("user_id") != uid or not personal_plant(plant):
                raise HTTPException(403, "Select your personal harvest")
            actual = plant.get("crop_name", "")
            if not crop_matches(item["crop_name"], actual):
                conflict("The selected harvest does not match the requested crop")
            source = {"owner_type": "individual", "plant_id": plant_id, "crop_name": actual}
            real = actual_stock(db, tx, source, uid)
            q = item["quantity_g"]
            changes = stock_change(real, uid, q)
            lid = digest("prebooking-private-listing", bid)
            listing_ref = db.collection("marketplace_listings").document(lid)
            move_ref = real[6].document("prebooking_ready_" + bid)
            if listing_ref.get(transaction=tx).exists or move_ref.get(transaction=tx).exists:
                conflict("Booking stock already reserved")
            listing = {"listing_id": lid, "prebooking_id": bid, "prebooking_flow": FLOW, "owner_id": uid,
                       "owner_type": "individual", "crop_name": actual, **real[5],
                       "quantity_g": q, "remaining_quantity_g": q, "ordered_quantity_g": 0,
                       "sold_quantity_g": 0, "price_per_kg_paise": item["price_per_kg_paise"],
                       "status": "paused", "created_at": now, "updated_at": now}
            _, _, address = selected_address(db, item["consumer_id"], tx, required=True)
            delivery_distance(db, tx, listing, address)
            updates.update(confirmed_quantity_g=q, checkout_listing_id=lid, plant_id=plant_id)
            tx.update(real[0], changes)
            tx.create(listing_ref, listing)
            tx.create(move_ref, {"movement_id": move_ref.id, "movement_type": "prebooking_reserve",
                                 "owner_id": uid, "listing_id": lid, "inventory_id": real[0].id,
                                 "quantity_g": q, "crop_name": actual, "created_at": now})
        elif old == "ready":
            q, lid = item["confirmed_quantity_g"], item["checkout_listing_id"]
            listing_ref = db.collection("marketplace_listings").document(lid)
            listing = read_required(listing_ref, tx, "Booking reservation missing")
            if (listing.get("prebooking_id") != bid or listing.get("owner_id") != item["seller_id"]
                    or listing.get("inventory_id") != item["plant_id"]
                    or listing.get("status") != "paused" or listing_balance(listing) != (q, 0, 0)):
                conflict("Booking reservation mismatch")
            source = {"owner_type": "individual", "plant_id": item["plant_id"], "crop_name": listing["crop_name"]}
            real = actual_stock(db, tx, source, item["seller_id"], releasing=True)
            changes = stock_change(real, item["seller_id"], -q)
            move_ref = real[6].document("prebooking_release_" + bid)
            if move_ref.get(transaction=tx).exists:
                conflict("Booking release already recorded")
            tx.update(real[0], changes)
            tx.update(listing_ref, {"status": "cancelled", "remaining_quantity_g": 0, "updated_at": now})
            tx.create(move_ref, {"movement_id": move_ref.id, "movement_type": "prebooking_release",
                                 "owner_id": item["seller_id"], "listing_id": lid, "inventory_id": real[0].id,
                                 "quantity_g": q, "crop_name": listing["crop_name"], "created_at": now})
        tx.update(ref, updates)
        return public_request({**item, **updates})

    return seller.execute_with_retry(execute)
