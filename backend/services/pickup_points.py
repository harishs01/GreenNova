import hashlib
import json
from fastapi import HTTPException


def point_id(data):
    key = [data["formatted_address"], float(data["latitude"]), float(data["longitude"])]
    if data.get("house_number"):
        key.append(data["house_number"])
    return hashlib.sha256(json.dumps(key).encode()).hexdigest()


def grower_ref(db, uid):
    return db.collection("seller_delivery_locations").document("individual_" + uid)


def snapshot(db, tx, uid, address_id, radius):
    ref = grower_ref(db, uid)
    current = ref.get(transaction=tx).to_dict()
    if not address_id or radius is None or not 0 < radius < float("inf"):
        raise HTTPException(422, "Choose a pickup address and delivery radius.")
    if current and current.get("formatted_address") and point_id(current) == address_id:
        data = current
    else:
        data = ref.collection("pickup_points").document(address_id).get(transaction=tx).to_dict()
    if not data or point_id(data) != address_id:
        raise HTTPException(409, "Pickup point unavailable. Refresh and select another address.")
    return {
        "address_id": address_id,
        "formatted_address": ", ".join(filter(None, [data.get("house_number"), data["formatted_address"]])),
        "landmark": data.get("landmark", ""),
        "label": data.get("label", ""),
        "latitude": data["latitude"],
        "longitude": data["longitude"],
        "delivery_radius_km": radius,
    }
