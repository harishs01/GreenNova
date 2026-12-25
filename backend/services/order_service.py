
import hashlib
import math
from services.address_service import calculate_distance_km
from collections import defaultdict

from fastapi import HTTPException
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from schemas.orders import CreateOrderRequest
from services import seller_service as seller
from services.marketplace_service import now_utc, validate_stock
from services.community_stock import community_stock_balance
from services.community_marketplace_service import find_crop, require_sellable_project


def conflict(message):
    raise HTTPException(409, message)


def digest(*parts):
    # Length-prefix avoids delimiter ambiguity.
    return hashlib.sha256(
        "".join(f"{len(p)}:{p}" for p in parts).encode("utf-8")
    ).hexdigest()


def amount_paise(q, price):
    # Same ROUND_HALF_UP rule as the existing project finance service.
    amount = (q * price + 500) // 1000
    if amount <= 0:
        raise HTTPException(400, "Order amount must be at least one paise")
    return amount


def listing_balance(listing):
    total = listing.get("quantity_g")
    remaining = listing.get("remaining_quantity_g")
    ordered = listing.get("ordered_quantity_g", 0)
    sold = listing.get("sold_quantity_g", 0)
    if any(type(v) is not int or v < 0 for v in (total, remaining, ordered, sold)):
        conflict("Invalid listing balance")
    status = listing.get("status")
    if total <= 0 or status not in {"active", "paused", "cancelled", "sold_out"}:
        conflict("Invalid listing state")
    if remaining + ordered + sold > total:
        conflict("Inconsistent listing balance")
    if status != "cancelled" and remaining + ordered + sold != total:
        conflict("Inconsistent listing balance")
    if status == "cancelled" and remaining != 0:
        conflict("Cancelled listing has available stock")
    if status == "sold_out" and (remaining or ordered or sold != total):
        conflict("Invalid sold-out listing")
    return remaining, ordered, sold


def read_required(ref, tx, message, status=409):
    doc = ref.get(transaction=tx)
    if not doc.exists:
        raise HTTPException(status, message)
    return doc.to_dict()


def source_for(db, tx, listing, *, manager_required=True, sellable=True):
    """Read source and verify ownership. No writes here."""
    uid = listing["owner_id"]
    if listing["owner_type"] == "individual":
        ref = db.collection("inventory_batches").document(listing["inventory_id"])
        stock = read_required(ref, tx, "Listing inventory missing")
        reservation = validate_stock(stock, uid, ref.id)
        return ref, stock, None, reservation

    if listing["owner_type"] != "community":
        conflict("Unknown seller type")

    community = db.collection("communities").document(listing["community_id"])
    ref = community.collection("projects").document(listing["project_id"])
    read_required(community, tx, "Community missing")
    project = read_required(ref, tx, "Community project missing")
    if project.get("created_by") != uid:
        conflict("Project ownership changed")
    if manager_required:
        member = community.collection("members").document(uid).get(transaction=tx)
        if not member.exists:
            raise HTTPException(403, "Project seller is no longer a community member")
    if sellable:
        require_sellable_project(project)
    _, crop = find_crop(project, listing["crop_name"])
    _, _, reservation, _ = community_stock_balance(crop)
    return ref, project, crop, reservation


def public_order(order):
    # Do not expose checkout idempotency payloads or private profile fields.
    return {key: value for key, value in order.items() if key != "request_payload"}


def delivery_distance(db, tx, listing, address):
    owner = listing["owner_type"]
    key = listing.get("community_id") if owner == "community" else listing.get("owner_id")
    if not key or owner not in ("individual", "community"):
        conflict("Invalid delivery location")
    settings = read_required(db.collection("seller_delivery_locations").document(
        f"{owner}_{key}"), tx, "Seller delivery settings missing")
    if settings.get("active") is not True:
        conflict("Delivery is paused. Refresh your cart.")
    point = (listing.get("pickup_location") if owner == "individual" else None) or settings
    try:
        lat, lon = float(point["latitude"]), float(point["longitude"])
        radius = float(point.get("delivery_radius_km", 10))
    except (TypeError, ValueError, KeyError, OverflowError):
        conflict("Pickup point unavailable. Refresh your cart.")
    if not (-90 <= lat <= 90 and -180 <= lon <= 180 and 0 < radius < math.inf):
        conflict("Invalid pickup point")
    km = calculate_distance_km(address["latitude"], address["longitude"], lat, lon)
    if not math.isfinite(km) or km > radius:
        conflict("A seller no longer delivers here. Refresh your cart.")
    return round(km, 2)


def place_order(uid: str, data: CreateOrderRequest):
    db = seller.db
    checkout_id = digest("checkout", uid, data.request_id)
    checkout_ref = db.collection("order_checkouts").document(checkout_id)
    # Sort for stable idempotency, regardless of cart order.
    items = sorted(data.items, key=lambda item: item.listing_id)
    payload = [item.model_dump() for item in items]
    expected = data.expected_address.model_dump()
    revision = digest("delivery", data.address_id, *[str(v) for v in expected.values()])

    @firestore.transactional
    def execute(tx):
        prior = checkout_ref.get(transaction=tx)
        if prior.exists:
            checkout = prior.to_dict()
            if checkout.get("consumer_id") != uid or checkout.get("items") != payload or checkout.get("delivery_revision") != revision:
                conflict("Request ID already used with different checkout data")
            orders = [
                read_required(db.collection("orders").document(oid), tx,
                              "Checkout order missing")
                for oid in checkout["order_ids"]
            ]
            return {
                "checkout_id": checkout_id,
                "orders": [public_order(o) for o in orders],
                "total_amount_paise": checkout["total_amount_paise"],
            }

        user = db.collection("users").document(uid)
        profile = read_required(user, tx, "Consumer profile missing", 404)
        if profile.get("selected_address_id") != data.address_id:
            conflict("Delivery address changed. Refresh your cart.")
        saved = read_required(user.collection("addresses").document(data.address_id),
                              tx, "Address removed. Refresh your cart.")
        if any(saved.get(k, "" if k == "landmark" else None) != v for k, v in expected.items()):
            conflict("Delivery address was edited. Refresh your cart.")
        records = []
        booking_updates = []
        reservations = defaultdict(int)
        now = now_utc()

        # All reads and validations happen before the first transaction write.
        for item in items:
            listing_ref = db.collection("marketplace_listings").document(item.listing_id)
            listing = read_required(listing_ref, tx, "Listing not found", 404)
            if listing.get("listing_id") != item.listing_id:
                conflict("Listing ID mismatch")
            if listing.get("owner_id") == uid:
                raise HTTPException(400, "Cannot order your own listing")
            remaining, ordered, sold = listing_balance(listing)
            booking_ref = None
            if listing.get("prebooking_id"):
                booking_ref = db.collection("prebookings").document(listing["prebooking_id"])
                booking = read_required(booking_ref, tx, "Pre-booking not found")
                if booking.get("consumer_id") != uid:
                    raise HTTPException(403, "This stock is reserved for another consumer")
                if (len(items) != 1 or booking.get("status") != "ready"
                        or booking.get("checkout_listing_id") != item.listing_id
                        or booking.get("seller_id") != listing["owner_id"]
                        or booking.get("confirmed_quantity_g") != item.quantity_g
                        or listing["status"] != "paused" or remaining != item.quantity_g
                        or ordered or sold):
                    conflict("Pre-booking reservation changed. Refresh My Pre-Bookings.")
            elif listing["status"] != "active" or item.quantity_g > remaining:
                conflict("Listing unavailable or insufficient listing stock")
            price = listing.get("price_per_kg_paise")
            if type(price) is not int or price != item.expected_price_per_kg_paise:
                conflict("Price changed; refresh your cart")
            distance = delivery_distance(db, tx, listing, expected)
            source_ref, _, crop, reserved = source_for(db, tx, listing)
            source_key = (source_ref.path, crop["crop_name"] if crop is not None else None)
            reservations[source_key] += remaining + ordered
            if reservations[source_key] > reserved:
                conflict("Listing source reservation mismatch")

            order_id = digest("order", checkout_id, item.listing_id)
            order_ref = db.collection("orders").document(order_id)
            if order_ref.get(transaction=tx).exists:
                conflict("Order exists without checkout record")

            amount = amount_paise(item.quantity_g, price)
            order = {
                "order_id": order_id,
                "checkout_id": checkout_id,
                "consumer_id": uid,
                "seller_id": listing["owner_id"],
                "owner_type": listing["owner_type"],
                "listing_id": item.listing_id,
                "crop_name": listing["crop_name"],
                "quantity_g": item.quantity_g,
                "price_per_kg_paise": price,
                "amount_paise": amount,
                "delivery_address": expected,
                "distance_km": distance,
                "payment_method": "cod",
                "payment_status": "due",
                "status": "pending",
                "created_at": now,
                "updated_at": now,
            }
            for key in ("inventory_id", "community_id", "community_name",
                        "project_id", "project_name"):
                if key in listing:
                    order[key] = listing[key]
            updates = {
                "remaining_quantity_g": remaining - item.quantity_g,
                "ordered_quantity_g": ordered + item.quantity_g,
                "sold_quantity_g": sold,
                "updated_at": now,
            }
            if booking_ref is not None:
                # Close this private listing upon conversion. Existing order
                # cancellations then release stock instead of reopening it.
                updates["status"] = "cancelled"
                order["prebooking_id"] = listing["prebooking_id"]
                booking_updates.append((booking_ref, {
                    "status": "converted", "order_id": order_id, "updated_at": now,
                }))
            listing_balance({**listing, **updates})
            records.append((listing_ref, updates, order_ref, order))

        orders = [record[3] for record in records]
        total = sum(order["amount_paise"] for order in orders)
        for listing_ref, updates, order_ref, order in records:
            tx.update(listing_ref, updates)
            tx.create(order_ref, order)
        for booking_ref, updates in booking_updates:
            tx.update(booking_ref, updates)
        tx.create(checkout_ref, {
            "checkout_id": checkout_id, "consumer_id": uid, "items": payload,
            "delivery_revision": revision,
            "order_ids": [order["order_id"] for order in orders],
            "total_amount_paise": total, "created_at": now,
        })
        return {"checkout_id": checkout_id, "orders": orders,
                "total_amount_paise": total}

    return seller.execute_with_retry(execute)


def _transition(uid, order_id, action, buyer=False):
    db = seller.db
    order_ref = db.collection("orders").document(order_id)
    targets = {"accept": "accepted", "reject": "rejected",
               "fulfil": "fulfilled", "cancel": "cancelled"}
    if action not in targets or buyer != (action == "cancel"):
        raise HTTPException(400, "Invalid action")
    target = targets[action]

    @firestore.transactional
    def execute(tx):
        order = read_required(order_ref, tx, "Order not found", 404)
        if order.get("consumer_id" if buyer else "seller_id") != uid:
            raise HTTPException(403, "Access denied")
        old = order.get("status")
        if old == target:
            return public_order(order)

        allowed = {
            "accept": {"pending"},
            "reject": {"pending", "accepted"},
            "cancel": {"pending", "accepted"},
            "fulfil": {"accepted"},
        }
        if old not in allowed[action]:
            conflict(f"Cannot {action} an order in status {old}")

        listing_ref = db.collection("marketplace_listings").document(order["listing_id"])
        listing = read_required(listing_ref, tx, "Order listing missing")
        if (listing.get("listing_id") != order["listing_id"]
            or listing.get("owner_id") != order["seller_id"]
            or listing.get("owner_type") != order["owner_type"]
            or any(listing.get(key) != order.get(key) for key in
                   ("inventory_id", "community_id", "project_id", "crop_name"))):
            conflict("Order listing ownership mismatch")

        remaining, ordered, sold = listing_balance(listing)
        q = order.get("quantity_g")
        if type(q) is not int or not 0 < q <= ordered:
            conflict("Order reservation missing")
        if order.get("amount_paise") != amount_paise(q, order["price_per_kg_paise"]):
            conflict("Order amount mismatch")

        # A consumer must still be able to cancel if seller loses membership.
        source_ref, source, crop, reserved = source_for(
            db, tx, listing, manager_required=not buyer and action != "reject",
            sellable=action in {"accept", "fulfil"},
        )
        if remaining + ordered > reserved:
            conflict("Source reservation missing")

        now = now_utc()
        order_updates = {"status": target, "updated_at": now,
                         f"{target}_at": now}
        if order.get("payment_method") == "cod" and action != "accept":
            order_updates["payment_status"] = "collected" if action == "fulfil" else "void"
        if action == "accept":
            tx.update(order_ref, order_updates)
            return public_order({**order, **order_updates})

        listing_updates = {
            "ordered_quantity_g": ordered - q,
            "updated_at": now,
        }
        is_sale = action == "fulfil"
        # An abandoned consumer-led checkout must not strand private stock.
        demand_ref = None
        if listing.get("prebooking_flow") == "consumer_request" and action in {"cancel", "reject"}:
            demand_ref = db.collection("prebookings").document(listing["prebooking_id"])
            booking = read_required(demand_ref, tx, "Pre-booking request missing")
            if (booking.get("flow") != "consumer_request"
                    or booking.get("order_id") != order_id
                    or booking.get("status") != "converted"
                    or booking.get("checkout_listing_id") != listing_ref.id
                    or booking.get("confirmed_quantity_g") != q
                    or remaining or sold or ordered != q):
                conflict("Pre-booking order reservation mismatch")
        source_release = is_sale or listing["status"] == "cancelled" or demand_ref is not None
        if is_sale:
            listing_updates["sold_quantity_g"] = sold + q
            if remaining == 0 and ordered == q and listing["status"] != "cancelled":
                listing_updates["status"] = "sold_out"
        elif demand_ref is not None:
            listing_updates.update(status="cancelled", remaining_quantity_g=0)
        elif listing["status"] != "cancelled":
            listing_updates["remaining_quantity_g"] = remaining + q

        listing_balance({**listing, **listing_updates})
        source_updates = None
        movement_ref = None
        sale_ref = None
        sale_data = None

        if source_release:
            if crop is None:
                source_updates = {
                    "reserved_quantity_g": source["reserved_quantity_g"] - q,
                    "listed_quantity_g": source.get("listed_quantity_g", 0) - q,
                    "updated_at": now,
                }
                field = "sold_quantity_g" if is_sale else "available_quantity_g"
                source_updates[field] = source[field] + q
                validate_stock({**source, **source_updates},
                               order["seller_id"], source_ref.id)
                movement_ref = db.collection("inventory_movements").document(
                    f"order_{target}_{order_id}"
                )
            else:
                crop["marketplace_reserved_grams"] = reserved - q
                source_updates = {"crops": source["crops"],
                                  "updated_at": firestore.SERVER_TIMESTAMP}
                if is_sale:
                    crop["sold_grams"] = crop.get("sold_grams", 0) + q
                    revenue = source.get("total_revenue_paise", 0)
                    if type(revenue) is not int or revenue < 0:
                        conflict("Invalid project revenue")
                    source_updates["total_revenue_paise"] = revenue + order["amount_paise"]
                    # Same sale ledger as routes/community.py; settlement
                    # computes member shares from these sale documents.
                    sale_ref = source_ref.collection("transactions").document(
                        f"marketplace_{order_id}"
                    )
                    if sale_ref.get(transaction=tx).exists:
                        conflict("Order sale already recorded")
                    sale_data = {
                        "transaction_id": sale_ref.id,
                        "type": "sale",
                        "project_id": order["project_id"],
                        "crop_name": order["crop_name"],
                        "quantity_grams": q,
                        "price_per_kg_paise": order["price_per_kg_paise"],
                        "amount_paise": order["amount_paise"],
                        "buyer_name": "Marketplace customer",
                        "recorded_by": order["seller_id"],
                        "order_id": order_id,
                        "source": "marketplace",
                        "created_at": firestore.SERVER_TIMESTAMP,
                    }
                community_stock_balance(crop)
                movement_ref = source_ref.collection("marketplace_movements").document(
                    f"order_{target}_{order_id}"
                )
            if movement_ref.get(transaction=tx).exists:
                conflict("Order stock movement already recorded")

        # All reads above; writes below.
        if source_updates is not None:
            tx.update(source_ref, source_updates)
            movement = {
                "movement_id": movement_ref.id,
                "movement_type": "order_sale" if is_sale else "order_release",
                "owner_id": order["seller_id"],
                "listing_id": order["listing_id"],
                "order_id": order_id,
                "crop_name": order["crop_name"],
                "quantity_g": q,
                "created_at": now,
            }
            if crop is None:
                movement["inventory_id"] = source_ref.id
            tx.create(movement_ref, movement)
        if sale_ref is not None:
            tx.create(sale_ref, sale_data)
        if demand_ref is not None:
            tx.update(demand_ref, {"status": target, "updated_at": now})
        tx.update(listing_ref, listing_updates)
        tx.update(order_ref, order_updates)
        return public_order({**order, **order_updates})

    return seller.execute_with_retry(execute)


def cancel_order(uid, order_id):
    return _transition(uid, order_id, "cancel", buyer=True)


def update_seller_order(uid, order_id, action):
    return _transition(uid, order_id, action)


def get_order(uid, order_id):
    doc = seller.db.collection("orders").document(order_id).get()
    if not doc.exists:
        raise HTTPException(404, "Order not found")
    order = doc.to_dict()
    if uid not in (order.get("consumer_id"), order.get("seller_id")):
        raise HTTPException(403, "Access denied")
    return public_order(order)


def list_orders(uid, seller_view=False):
    field = "seller_id" if seller_view else "consumer_id"
    docs = seller.db.collection("orders").where(
        filter=FieldFilter(field, "==", uid)
    ).stream()
    orders = [public_order(doc.to_dict()) for doc in docs]
    orders.sort(key=lambda order: order["created_at"], reverse=True)
    return {"total_orders": len(orders), "orders": orders}
