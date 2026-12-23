from fastapi import APIRouter, Depends, HTTPException, Query
from google.cloud import firestore
from pydantic import BaseModel, ConfigDict, Field

from dependencies.auth import require_role, verify_token
from firebase_config import db
from services.pickup_points import grower_ref, point_id
from services.address_service import search_addresses

router = APIRouter(prefix="/seller/delivery", dependencies=[Depends(require_role("grower"))])


class DeliveryPoint(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    formatted_address: str = Field(min_length=3, max_length=500)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    delivery_radius_km: float = Field(gt=0, allow_inf_nan=False)
    active: bool


@router.get("/search")
def search(q: str = Query(min_length=3, max_length=200)):
    if len(q.strip()) < 3:
        raise HTTPException(422, "Enter at least three characters")
    return search_addresses(q.strip())


@firestore.transactional
def settings(tx, uid, community_id, point=None):
    owner = "individual_" + uid
    if community_id is not None:
        if not community_id or "/" in community_id or community_id in {".", ".."}:
            raise HTTPException(400, "Invalid community")
        community = db.collection("communities").document(community_id)
        member = community.collection("members").document(uid).get(transaction=tx)
        if not community.get(transaction=tx).exists or (member.to_dict() or {}).get("role") != "admin":
            raise HTTPException(403, "Only a community admin can manage the shared delivery point.")
        owner = "community_" + community_id

    ref = db.collection("seller_delivery_locations").document(owner)
    if point is None:
        data = ref.get(transaction=tx).to_dict()
        return {"location": data}
    values = point.model_dump()
    if community_id is None:
        previous = ref.get(transaction=tx).to_dict()
        points = ref.collection("pickup_points")
        if previous and previous.get("formatted_address") and point_id(previous) != point_id(values):
            tx.set(points.document(point_id(previous)), previous)
        tx.set(points.document(point_id(values)), values)
    tx.set(ref, {**values, "updated_at": firestore.SERVER_TIMESTAMP}, merge=community_id is not None)
    return {"location": values}


@router.get("")
def read_point(community_id: str | None = None, token: dict = Depends(verify_token)):
    return settings(db.transaction(), token["uid"], community_id)


@router.put("")
def save_point(point: DeliveryPoint, community_id: str | None = None,
               token: dict = Depends(verify_token)):
    return settings(db.transaction(), token["uid"], community_id, point)

class PickupAddress(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    label: str = Field(min_length=1, max_length=40)
    house_number: str = Field(default="", max_length=100)
    landmark: str = Field(default="", max_length=200)
    formatted_address: str = Field(min_length=3, max_length=500)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    delivery_radius_km: float = Field(gt=0, allow_inf_nan=False)


def address_key(data):
    return point_id(data) if data and data.get("formatted_address") else None


@router.get("/points")
def saved_points(token: dict = Depends(verify_token)):
    ref = grower_ref(db, token["uid"])
    current = ref.get().to_dict() or {}
    default = address_key(current)
    points = {}
    if default:
        points[default] = current
    for doc in ref.collection("pickup_points").stream():
        points.setdefault(doc.id, doc.to_dict())
    return {"default_id": default, "active": current.get("active", True),
            "points": [dict(id=k, label=p.get("label") or "Pickup",
                            house_number=p.get("house_number", ""),
                            landmark=p.get("landmark", ""),
                            formatted_address=p["formatted_address"],
                            latitude=p["latitude"], longitude=p["longitude"],
                            delivery_radius_km=p.get("delivery_radius_km", 10))
                       for k, p in points.items()]}


@firestore.transactional
def modify(tx, uid, operation, key=None, data=None):
    ref = grower_ref(db, uid)
    book = ref.collection("pickup_points")
    current = ref.get(transaction=tx).to_dict() or {}
    default = address_key(current)
    active = current.get("active", True)
    if key is not None:
        if len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
            raise HTTPException(422, "Invalid address ID.")
        old = current if key == default else book.document(key).get(transaction=tx).to_dict()
        if not old:
            raise HTTPException(404, "Address no longer available. Refresh your address book.")
    if operation == "delete":
        if key == default and next((d for d in book.limit(2).stream(transaction=tx) if d.id != key), None):
            raise HTTPException(409, "Choose another default address before deleting this one.")
        tx.delete(book.document(key))
        if key == default:
            # Preserve the global switch for existing, location-locked batches.
            tx.set(ref, {"active": active})
        return {"deleted": key}

    values = old if operation == "select" else data.model_dump()
    target = point_id(values)
    if operation != "select" and target != key:
        if target == default or book.document(target).get(transaction=tx).exists:
            raise HTTPException(409, "This pickup address already exists. Choose it from the list.")
    if default and key != default:
        tx.set(book.document(default), current)
    if key and key != target:
        tx.delete(book.document(key))
    tx.set(book.document(target), values)
    if operation == "select" or not default or key == default:
        tx.set(ref, {**values, "active": active, "updated_at": firestore.SERVER_TIMESTAMP})
    return {"id": target}


@router.post("/points")
def add_address(data: PickupAddress, token: dict = Depends(verify_token)):
    return modify(db.transaction(), token["uid"], "add", data=data)


@router.put("/points/{key}")
def edit_address(key: str, data: PickupAddress, token: dict = Depends(verify_token)):
    return modify(db.transaction(), token["uid"], "edit", key, data)


@router.delete("/points/{key}")
def delete_address(key: str, token: dict = Depends(verify_token)):
    return modify(db.transaction(), token["uid"], "delete", key)


@router.patch("/points/{key}/default")
def make_default(key: str, token: dict = Depends(verify_token)):
    return modify(db.transaction(), token["uid"], "select", key)


@router.patch("/availability")
def availability(active: bool, token: dict = Depends(verify_token)):
    grower_ref(db, token["uid"]).set({"active": active}, merge=True)
    return {"active": active}

