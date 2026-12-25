"""Future commitments are separate from real inventory until ready."""
from datetime import date, datetime, timezone, timedelta

from fastapi import HTTPException
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services import seller_service as seller
from services.community_marketplace_service import find_crop, require_project_manager, require_sellable_project
from services.community_stock import community_stock_balance
from services.marketplace_service import now_utc, validate_stock
from services.order_service import digest, amount_paise, read_required, conflict, listing_balance, delivery_distance


def today():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


def offer_key(data):
    if data["owner_type"] == "individual":
        return digest("prebooking", "individual", data["plant_id"])
    return digest("prebooking", "community", data["community_id"], data["project_id"], data["crop_name"])


def public_offer(item):
    # No exact pickup point, private profile or buyer details in public offers.
    allowed = ("offer_id", "owner_type", "crop_name", "community_name", "project_name",
               "seller_name", "quantity_g", "booked_g", "price_per_kg_paise",
               "expected_harvest", "booking_deadline", "status")
    return {k: item[k] for k in allowed if k in item}


def source(db, tx, data, uid, growing=True):
    if data["owner_type"] == "individual":
        plant = read_required(db.collection("garden_plants").document(data["plant_id"]),
                              tx, "Plant not found", 404)
        if plant.get("user_id") != uid or plant.get("community_id") or plant.get("owner_type") == "community":
            raise HTTPException(403, "Personal plant ownership required")
        if growing and plant.get("status") != "growing":
            conflict("Plant is no longer growing")
        return {"crop_name": plant["crop_name"], "category": plant.get("category", "")}
    community_ref = db.collection("communities").document(data["community_id"])
    project_ref = community_ref.collection("projects").document(data["project_id"])
    community, project = require_project_manager(tx, community_ref, project_ref, uid)
    _, crop = find_crop(project, data["crop_name"])
    if growing:
        if project.get("status") != "cultivating" or project.get("finance_finalized"):
            conflict("Only cultivating projects can accept future bookings")
        cap = min(crop.get("target_grams", 0), crop.get("committed_grams", 0))
        if data["quantity_g"] > cap:
            conflict("Offer exceeds community crop commitment")
    return {"crop_name": crop["crop_name"], "community_name": community.get("name", ""),
            "project_name": project.get("name", "")}


def balance(offer):
    total, booked = offer["quantity_g"], offer["booked_g"]
    if any(type(x) is not int for x in (total, booked)) or not 0 <= booked <= total or total <= 0:
        conflict("Invalid pre-booking balance")
    return total - booked


def publish(uid, data):
    db = seller.db
    payload = data.model_dump(mode="json")
    # Crop identifiers in community projects are normalized to lowercase.
    if payload["crop_name"]:
        payload["crop_name"] = payload["crop_name"].lower()
    oid = offer_key(payload)
    ref = db.collection("prebooking_listings").document(oid)

    @firestore.transactional
    def execute(tx):
        doc = ref.get(transaction=tx)
        if doc.exists:
            item = doc.to_dict()
            if item.get("owner_id") == uid and item.get("request_payload") == payload:
                return {k: v for k, v in item.items() if k != "request_payload"}
            conflict("This crop already has a pre-booking offer")
        if data.booking_deadline < today() or data.expected_harvest < today():
            raise HTTPException(400, "Select a current or future date")
        info = source(db, tx, payload, uid)
        profile = read_required(db.collection("users").document(uid), tx, "Profile missing", 404)
        now = now_utc()
        item = {**payload, **info, "offer_id": oid, "owner_id": uid, "booked_g": 0,
                "seller_name": str(profile.get("name") or profile.get("full_name") or "Grower")[:100],
                "status": "open", "created_at": now, "updated_at": now}
        tx.create(ref, {**item, "request_payload": payload})
        return item

    return seller.execute_with_retry(execute)


def change_offer(uid, oid, data):
    db = seller.db
    ref = db.collection("prebooking_listings").document(oid)

    @firestore.transactional
    def execute(tx):
        item = read_required(ref, tx, "Offer not found", 404)
        if item["owner_id"] != uid:
            raise HTTPException(403, "Access denied")
        updates = data.model_dump(mode="json", exclude_none=True)
        revised = {**item, **updates}
        if item["status"] == "closed" and revised["status"] != "closed":
            conflict("Closed offers cannot be reopened")
        if revised["booking_deadline"] > revised["expected_harvest"]:
            raise HTTPException(400, "Booking deadline cannot be later than harvest")
        if revised["status"] == "open":
            source(db, tx, revised, uid)
            if date.fromisoformat(revised["booking_deadline"]) < today():
                conflict("Booking deadline has passed")
        updates["updated_at"] = now_utc()
        tx.update(ref, updates)
        return {k: v for k, v in {**item, **updates}.items() if k != "request_payload"}

    return seller.execute_with_retry(execute)


def book(uid, data):
    db = seller.db
    offer_ref = db.collection("prebooking_listings").document(data.offer_id)
    bid = digest("prebooking-request", uid, data.offer_id)
    ref = db.collection("prebookings").document(bid)

    @firestore.transactional
    def execute(tx):
        existing = ref.get(transaction=tx)
        if existing.exists:
            b = existing.to_dict()
            if (b["consumer_id"] == uid and b["quantity_g"] == data.quantity_g
                    and b["price_per_kg_paise"] == data.expected_price_per_kg_paise):
                return b
            conflict("You already have a booking for this offer")
        item = read_required(offer_ref, tx, "Offer not found", 404)
        if item["owner_id"] == uid:
            raise HTTPException(400, "Cannot book your own offer")
        if item["status"] != "open" or date.fromisoformat(item["booking_deadline"]) < today():
            conflict("Booking is closed")
        source(db, tx, item, item["owner_id"])
        user = db.collection("users").document(uid)
        profile = read_required(user, tx, "Consumer profile missing", 404)
        address_id = profile.get("selected_address_id")
        if not address_id:
            conflict("Select a delivery address before booking")
        addr = read_required(user.collection("addresses").document(address_id), tx, "Address missing")
        delivery_distance(db, tx, item, addr)
        if data.expected_price_per_kg_paise != item["price_per_kg_paise"]:
            conflict("Price changed. Refresh offers.")
        if data.quantity_g > balance(item):
            conflict("Insufficient future quantity")
        now = now_utc()
        b = {"booking_id": bid, "offer_id": item["offer_id"], "consumer_id": uid,
             "seller_id": item["owner_id"], "owner_type": item["owner_type"],
             "crop_name": item["crop_name"], "seller_name": item["seller_name"],
             "community_id": item.get("community_id"), "community_name": item.get("community_name"),
             "quantity_g": data.quantity_g, "confirmed_quantity_g": 0,
             "price_per_kg_paise": item["price_per_kg_paise"],
             "amount_paise": amount_paise(data.quantity_g, item["price_per_kg_paise"]),
             "expected_harvest": item["expected_harvest"], "status": "pending",
             "created_at": now, "updated_at": now}
        tx.update(offer_ref, {"booked_g": item["booked_g"] + data.quantity_g, "updated_at": now})
        tx.create(ref, b)
        return b

    return seller.execute_with_retry(execute)


def actual_stock(db, tx, offer, uid, releasing=False):
    """Return real source reservation details. No writes."""
    if offer["owner_type"] == "individual":
        if not releasing:
            plant = read_required(db.collection("garden_plants").document(offer["plant_id"]),
                                  tx, "Plant missing")
            
            if plant.get("user_id") != uid or plant.get("status") != "harvested":
                conflict("Harvest the selected plant first")
        ref = db.collection("inventory_batches").document(offer["plant_id"])
        stock = read_required(ref, tx, "Allocate harvest to seller inventory first")
        listed = validate_stock(stock, uid, ref.id)
        if stock.get("plant_id") != offer["plant_id"] or stock.get("crop_name") != offer["crop_name"]:
            conflict("Harvest inventory mismatch")
        details = {"inventory_id": ref.id, "category": stock.get("category", ""),
                   "harvested_at": stock.get("harvested_at")}
        if stock.get("pickup_location"):
            details["pickup_location"] = stock["pickup_location"]
        movement = db.collection("inventory_movements")
        return ref, stock, None, listed, stock["available_quantity_g"], details, movement

    community = db.collection("communities").document(offer["community_id"])
    ref = community.collection("projects").document(offer["project_id"])
    if releasing:
        project = read_required(ref, tx, "Community project missing")
        if project.get("created_by") != uid:
            conflict("Project owner changed")
    else:
        _, project = require_project_manager(tx, community, ref, uid)
        require_sellable_project(project)
    _, crop = find_crop(project, offer["crop_name"])
    _, _, reserved, available = community_stock_balance(crop)
    details = {k: offer[k] for k in ("community_id", "community_name", "project_id", "project_name")}
    return ref, project, crop, reserved, available, details, ref.collection("marketplace_movements")


def stock_change(stock_result, uid, delta):
    ref, stock, crop, reserved, available, _, _ = stock_result
    if delta > available or reserved + delta < 0:
        conflict("Insufficient actual stock or missing stock reservation")
    if crop is None:
        changes = {"available_quantity_g": stock["available_quantity_g"] - delta,
                   "reserved_quantity_g": stock["reserved_quantity_g"] + delta,
                   "listed_quantity_g": reserved + delta, "updated_at": now_utc()}
        validate_stock({**stock, **changes}, uid, ref.id)
    else:
        crop["marketplace_reserved_grams"] = reserved + delta
        community_stock_balance(crop)
        changes = {"crops": stock["crops"], "updated_at": firestore.SERVER_TIMESTAMP}
    return changes


def change_booking(uid, bid, action, quantity=None, consumer=False):
    db = seller.db
    ref = db.collection("prebookings").document(bid)

    @firestore.transactional
    def execute(tx):
        b = read_required(ref, tx, "Booking not found", 404)
        if b.get("flow") == "consumer_request":
            conflict("Use consumer request endpoints")
        if b["consumer_id" if consumer else "seller_id"] != uid:
            raise HTTPException(403, "Access denied")
        targets = {"accept": "accepted", "reject": "rejected", "ready": "ready", "cancel": "cancelled"}
        allowed = {"accept": {"pending"}, "reject": {"pending", "accepted", "ready"},
                   "ready": {"accepted"}, "cancel": {"pending", "accepted", "ready"}}
        if action not in targets or consumer != (action == "cancel"):
            raise HTTPException(400, "Invalid action")
        target, old = targets[action], b["status"]
        if old == target:
            if action == "ready" and b["confirmed_quantity_g"] != quantity:
                conflict("Confirmed quantity is already reserved")
            return b
        if old not in allowed[action]:
            conflict("Booking status no longer permits this action")
        offer_ref = db.collection("prebooking_listings").document(b["offer_id"])
        item = read_required(offer_ref, tx, "Offer missing")
        balance(item)
        if item["owner_id"] != b["seller_id"]:
            conflict("Offer ownership mismatch")
        q = b["confirmed_quantity_g"] if old == "ready" else b["quantity_g"]
        if type(q) is not int or not 0 < q <= item["booked_g"]:
            conflict("Invalid booking quantity")
        now = now_utc()
        updates = {"status": target, "updated_at": now}
        release = 0
        if action == "accept":
            source(db, tx, item, uid, growing=False)
        elif action == "ready":
            if type(quantity) is not int or not 0 < quantity <= q:
                raise HTTPException(400, "Confirmed quantity cannot exceed booked quantity")
            real = actual_stock(db, tx, item, uid)
            changes = stock_change(real, uid, quantity)
            lid = digest("prebooking-private-listing", bid)
            listing_ref = db.collection("marketplace_listings").document(lid)
            move_ref = real[6].document("prebooking_ready_" + bid)
            if listing_ref.get(transaction=tx).exists or move_ref.get(transaction=tx).exists:
                conflict("Booking stock already reserved")
            listing = {"listing_id": lid, "prebooking_id": bid, "owner_id": uid,
                       "owner_type": b["owner_type"], "crop_name": b["crop_name"], **real[5],
                       "quantity_g": quantity, "remaining_quantity_g": quantity,
                       "ordered_quantity_g": 0, "sold_quantity_g": 0,
                       "price_per_kg_paise": b["price_per_kg_paise"], "status": "paused",
                       "created_at": now, "updated_at": now}
            updates.update(confirmed_quantity_g=quantity, checkout_listing_id=lid,
                           amount_paise=amount_paise(quantity, b["price_per_kg_paise"]))
            release = q - quantity
            tx.update(real[0], changes)
            tx.create(listing_ref, listing)
            tx.create(move_ref, {"movement_id": move_ref.id, "movement_type": "prebooking_reserve",
                                "owner_id": uid, "listing_id": lid, "quantity_g": quantity, "created_at": now,
                                "crop_name": b["crop_name"], **({"inventory_id": real[0].id} if real[2] is None else {})})
        elif action in ("cancel", "reject"):
            release = q
            if old == "ready":
                lid = b["checkout_listing_id"]
                listing_ref = db.collection("marketplace_listings").document(lid)
                listing = read_required(listing_ref, tx, "Booking reservation missing")
                if (listing.get("prebooking_id") != bid or listing.get("owner_id") != b["seller_id"]
                        or listing["status"] != "paused" or listing_balance(listing) != (q, 0, 0)):
                    conflict("Booking reservation mismatch")
                real = actual_stock(db, tx, item, b["seller_id"], releasing=True)
                changes = stock_change(real, b["seller_id"], -q)
                move_ref = real[6].document("prebooking_release_" + bid)
                if move_ref.get(transaction=tx).exists:
                    conflict("Booking release already recorded")
                tx.update(real[0], changes)
                tx.update(listing_ref, {"status": "cancelled", "remaining_quantity_g": 0, "updated_at": now})
                tx.create(move_ref, {"movement_id": move_ref.id, "movement_type": "prebooking_release",
                                    "owner_id": b["seller_id"], "listing_id": lid, "quantity_g": q, "created_at": now,
                                    "crop_name": b["crop_name"], **({"inventory_id": real[0].id} if real[2] is None else {})})
        if release:
            tx.update(offer_ref, {"booked_g": item["booked_g"] - release, "updated_at": now})
        tx.update(ref, updates)
        return {**b, **updates}

    return seller.execute_with_retry(execute)


def seller_offers(uid):
    docs = seller.db.collection("prebooking_listings").where(filter=FieldFilter("owner_id", "==", uid)).stream()
    return {"offers": [{k: v for k, v in d.to_dict().items() if k != "request_payload"} for d in docs]}


def browse(uid, address_id):
    db = seller.db
    addr = db.collection("users").document(uid).collection("addresses").document(address_id).get()
    if not addr.exists:
        raise HTTPException(404, "Select a delivery address")
    rows = []
    for doc in db.collection("prebooking_listings").where(filter=FieldFilter("status", "==", "open")).stream():
        item = doc.to_dict()
        if item["owner_id"] == uid or item["booking_deadline"] < today().isoformat() or balance(item) <= 0:
            continue
        # Use the same delivery coverage policy as checkout. At this point
        # individual harvest pickup is not allocated yet, so use seller settings.
        try:
            source(db, None, item, item["owner_id"])
            distance = delivery_distance(db, None, item, addr.to_dict())
        except HTTPException:
            continue
        rows.append({**public_offer(item), "available_g": balance(item), "distance_km": distance})
    return {"offers": sorted(rows, key=lambda row: (row["distance_km"], row["expected_harvest"]))}


def bookings(uid, seller_view=False):
    db = seller.db
    field = "seller_id" if seller_view else "consumer_id"
    rows = []
    for doc in db.collection("prebookings").where(filter=FieldFilter(field, "==", uid)).stream():
        b = doc.to_dict()
        if b.get("flow") == "consumer_request":
            continue
        offer = db.collection("prebooking_listings").document(b["offer_id"]).get()
        if offer.exists:
            b["expected_harvest"] = offer.to_dict().get("expected_harvest", b["expected_harvest"])
        rows.append(b)
    return {"bookings": sorted(rows, key=lambda row: row["created_at"], reverse=True)}
