import secrets
import string


from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import firestore
from google.api_core.exceptions import AlreadyExists

from firebase_config import db
from dependencies.auth import require_role, verify_token
from firebase_admin import auth
from google.cloud.firestore_v1.base_query import FieldFilter

from schemas.community import (
    CreateCommunityRequest,
    JoinCommunityRequest,
    AddMemberRequest
)
from schemas.community import (
    CreateResourceRequest,
    RequestResourceRequest,
    UpdateResourceRequest
)
from schemas.community import (
    CreateProjectRequest,
    UpdateProjectRequest
)
from datetime import datetime
from zoneinfo import ZoneInfo

from schemas.community import (
    RecordProjectSaleRequest,
    UpdateSettlementRequest
)
from decimal import Decimal, ROUND_HALF_UP
from services.community_stock import (
    community_stock_balance, ensure_no_marketplace_reservations
)

router = APIRouter(
    prefix="/communities",
    tags=["Community Management"]
)


# ==========================================
# GENERATE INVITATION CODE
# ==========================================

def generate_invite_code():

    characters = string.ascii_uppercase + string.digits

    return "".join(
        secrets.choice(characters)
        for _ in range(8)
    )


# ==========================================
# CREATE COMMUNITY
# ==========================================

@router.post("", status_code=201)
def create_community(
    data: CreateCommunityRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = db.collection("communities").document()

    community_id = community_ref.id

    for _ in range(5):

        invite_code = generate_invite_code()

        code_ref = db.collection(
            "community_codes"
        ).document(invite_code)

        member_ref = community_ref.collection(
            "members"
        ).document(uid)

        community_data = {
            "community_id": community_id,
            "name": data.name,
            "description": data.description,
            "location": data.location,
            "admin_id": uid,
            "invite_code": invite_code,
            "member_count": 1,
            "created_at": firestore.SERVER_TIMESTAMP
        }

        member_data = {
            "uid": uid,
            "name": current_user.get("name", ""),
            "role": "admin",
            "joined_at": firestore.SERVER_TIMESTAMP
        }

        batch = db.batch()

        batch.create(code_ref, {
            "community_id": community_id
        })

        batch.create(
            community_ref,
            community_data
        )

        batch.create(
            member_ref,
            member_data
        )

        try:

            batch.commit()

            return {
                "message": "Community created successfully",
                "community_id": community_id,
                "name": data.name,
                "invite_code": invite_code,
                "role": "admin",
                "member_count": 1
            }

        except AlreadyExists:

            continue

    raise HTTPException(
        status_code=503,
        detail="Unable to generate unique invitation code"
    )

@router.post("/join")
def join_community(
    data: JoinCommunityRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    code_ref = db.collection("community_codes").document(
        data.invite_code
    )

    transaction = db.transaction()

    @firestore.transactional
    def join(transaction):

        code_doc = code_ref.get(transaction=transaction)

        if not code_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Invalid invitation code"
            )

        community_id = code_doc.to_dict()["community_id"]

        community_ref = db.collection(
            "communities"
        ).document(community_id)

        member_ref = community_ref.collection(
            "members"
        ).document(uid)

        community_doc = community_ref.get(
            transaction=transaction
        )

        if not community_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Community not found"
            )

        member_doc = member_ref.get(
            transaction=transaction
        )

        if member_doc.exists:
            raise HTTPException(
                status_code=409,
                detail="You are already a member"
            )

        community_data = community_doc.to_dict()

        transaction.set(member_ref, {
            "uid": uid,
            "name": current_user.get("name", ""),
            "role": "member",
            "joined_at": firestore.SERVER_TIMESTAMP
        })

        transaction.update(community_ref, {
            "member_count": firestore.Increment(1)
        })

        return {
            "message": "Community joined successfully",
            "community_id": community_id,
            "name": community_data["name"],
            "role": "member",
            "member_count": community_data["member_count"] + 1
        }

    return join(transaction)
def get_community_ref(cid):
    ref = db.collection("communities").document(cid)

    if not ref.get().exists:
        raise HTTPException(404, "Community not found")

    return ref


def check_membership(community_ref, uid):
    member = community_ref.collection("members").document(uid).get()

    if not member.exists:
        raise HTTPException(403, "You are not a community member")

    return member.to_dict()


def check_admin(community_ref, uid):
    member = check_membership(community_ref, uid)

    if member["role"] != "admin":
        raise HTTPException(403, "Only admin can perform this action")

@router.get("/my")
def my_communities(
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    memberships = db.collection_group("members").where(
        filter=FieldFilter("uid", "==", uid)
    ).stream()

    communities = []

    for member in memberships:
        community_ref = member.reference.parent.parent

        if community_ref.parent.id != "communities":
            continue

        community = community_ref.get()

        if community.exists:
            data = community.to_dict()
            data["role"] = member.to_dict()["role"]
            communities.append(data)

    return {
        "total": len(communities),
        "communities": communities
    }

@router.get("/{cid}")
def community_details(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    membership = check_membership(community_ref, uid)

    community = community_ref.get().to_dict()

    members = [
        member.to_dict()
        for member in community_ref.collection("members").stream()
    ]

    community["role"] = membership["role"]
    community["members"] = members

    return community

@router.post("/{cid}/members", status_code=201)
def add_member(
    cid: str,
    data: AddMemberRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_admin(community_ref, uid)

    try:
        target_user = auth.get_user_by_email(data.email)
    except auth.UserNotFoundError:
        raise HTTPException(404, "User not found")

    target_uid = target_user.uid

    user_ref = db.collection("users").document(target_uid)
    member_ref = community_ref.collection("members").document(target_uid)

    transaction = db.transaction()

    @firestore.transactional
    def add(transaction):
        community_doc = community_ref.get(transaction=transaction)
        user_doc = user_ref.get(transaction=transaction)
        member_doc = member_ref.get(transaction=transaction)

        if not community_doc.exists:
            raise HTTPException(404, "Community not found")

        if community_doc.to_dict()["admin_id"] != uid:
            raise HTTPException(403, "Only admin can add members")

        if not user_doc.exists:
            raise HTTPException(404, "User profile not found")

        user_data = user_doc.to_dict()

        if user_data.get("role") != "grower":
            raise HTTPException(400, "Only growers can join")

        if member_doc.exists:
            raise HTTPException(409, "User is already a member")

        transaction.set(member_ref, {
            "uid": target_uid,
            "name": user_data.get("name", ""),
            "role": "member",
            "joined_at": firestore.SERVER_TIMESTAMP
        })

        transaction.update(community_ref, {
            "member_count": firestore.Increment(1)
        })

        return {
            "message": "Member added successfully",
            "uid": target_uid,
            "role": "member"
        }

    return add(transaction)

@router.delete("/{cid}/members/{member_uid}")
def remove_member(
    cid: str,
    member_uid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_admin(community_ref, uid)

    if member_uid == uid:
        raise HTTPException(400, "Admin cannot remove themselves")

    member_ref = community_ref.collection("members").document(member_uid)

    transaction = db.transaction()

    @firestore.transactional
    def remove(transaction):
        community_doc = community_ref.get(transaction=transaction)
        member_doc = member_ref.get(transaction=transaction)

        if not community_doc.exists:
            raise HTTPException(404, "Community not found")

        if community_doc.to_dict()["admin_id"] != uid:
            raise HTTPException(403, "Only admin can remove members")

        if not member_doc.exists:
            raise HTTPException(404, "Member not found")

        managed_projects = community_ref.collection("projects").where(
            filter=FieldFilter("created_by", "==", member_uid)
        ).stream(transaction=transaction)
        for managed_doc in managed_projects:
            ensure_no_marketplace_reservations(managed_doc.to_dict())

        transaction.delete(member_ref)

        transaction.update(community_ref, {
            "member_count": firestore.Increment(-1)
        })

        return {
            "message": "Member removed successfully",
            "uid": member_uid
        }

    return remove(transaction)

@router.post("/{cid}/resources", status_code=201)
def create_resource(
    cid: str,
    data: CreateResourceRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    resource_ref = community_ref.collection(
        "resources"
    ).document()

    resource_data = {
        "resource_id": resource_ref.id,
        "owner_id": uid,
        "owner_name": current_user.get("name", ""),
        **data.model_dump(),
        "created_at": firestore.SERVER_TIMESTAMP
    }

    resource_ref.set(resource_data)

    return {
        "message": "Resource listed successfully",
        "resource_id": resource_ref.id
    }
@router.get("/{cid}/resources")
def get_resources(
    cid: str,
    name: str = "",
    unit: str = "",
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    resources = []

    for doc in community_ref.collection("resources").stream():
        data = doc.to_dict()

        if data["quantity"] <= 0:
            continue

        if name and name.lower() not in data["name"].lower():
            continue

        if unit and unit != data["unit"]:
            continue

        resources.append(data)

    resources.sort(
        key=lambda item: (
            item["name"].lower(),
            item["unit"],
            item["price_per_unit"]
        )
    )

    return {
        "total": len(resources),
        "resources": resources
    }

@router.post(
    "/{cid}/resources/{rid}/requests",
    status_code=201
)
def request_resource(
    cid: str,
    rid: str,
    data: RequestResourceRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    resource_ref = community_ref.collection(
        "resources"
    ).document(rid)

    resource_doc = resource_ref.get()

    if not resource_doc.exists:
        raise HTTPException(404, "Resource not found")

    resource = resource_doc.to_dict()

    if resource["owner_id"] == uid:
        raise HTTPException(
            400, "Cannot request your own resource"
        )

    check_membership(
        community_ref, resource["owner_id"]
    )

    if data.quantity > resource["quantity"]:
        raise HTTPException(
            400, "Insufficient quantity"
        )

    request_ref = community_ref.collection(
        "resource_requests"
    ).document()

    total_price = (
        data.quantity * resource["price_per_unit"]
    )

    request_ref.set({
        "request_id": request_ref.id,
        "resource_id": rid,
        "resource_name": resource["name"],
        "owner_id": resource["owner_id"],
        "buyer_id": uid,
        "buyer_name": current_user.get("name", ""),
        "quantity": data.quantity,
        "unit": resource["unit"],
        "price_per_unit": resource["price_per_unit"],
        "total_price": total_price,
        "status": "pending",
        "created_at": firestore.SERVER_TIMESTAMP
    })

    return {
        "message": "Resource request submitted",
        "request_id": request_ref.id,
        "total_price": total_price,
        "status": "pending"
    }

@router.get("/{cid}/requests")
def get_resource_requests(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    incoming = []
    outgoing = []

    for doc in community_ref.collection(
        "resource_requests"
    ).stream():

        data = doc.to_dict()

        if data["owner_id"] == uid:
            incoming.append(data)

        if data["buyer_id"] == uid:
            outgoing.append(data)

    return {
        "incoming_requests": incoming,
        "outgoing_requests": outgoing
    }

@router.patch("/{cid}/requests/{request_id}")
def update_resource_request(
    cid: str,
    request_id: str,
    data: UpdateResourceRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    request_ref = community_ref.collection(
        "resource_requests"
    ).document(request_id)

    transaction = db.transaction()

    @firestore.transactional
    def update_request(transaction):

        request_doc = request_ref.get(
            transaction=transaction
        )

        if not request_doc.exists:
            raise HTTPException(404, "Request not found")

        request = request_doc.to_dict()

        if request["owner_id"] != uid:
            raise HTTPException(
                403, "Only resource owner can update"
            )

        current_status = request["status"]
        new_status = data.status

        allowed = {
            "pending": ["accepted", "rejected"],
            "accepted": ["completed"],
            "rejected": [],
            "completed": []
        }

        if new_status not in allowed.get(
            current_status, []
        ):
            raise HTTPException(
                400, "Invalid status transition"
            )

        if new_status == "accepted":

            buyer_ref = community_ref.collection(
                "members"
            ).document(request["buyer_id"])

            owner_ref = community_ref.collection(
                "members"
            ).document(uid)

            buyer_doc = buyer_ref.get(
                transaction=transaction
            )

            owner_doc = owner_ref.get(
                transaction=transaction
            )

            if not buyer_doc.exists or not owner_doc.exists:
                raise HTTPException(
                    400, "Buyer or seller is no longer a member"
                )

            resource_ref = community_ref.collection(
                "resources"
            ).document(request["resource_id"])

            resource_doc = resource_ref.get(
                transaction=transaction
            )

            if not resource_doc.exists:
                raise HTTPException(
                    404, "Resource not found"
                )

            resource = resource_doc.to_dict()

            if resource["quantity"] < request["quantity"]:
                raise HTTPException(
                    409, "Insufficient available quantity"
                )

            transaction.update(resource_ref, {
                "quantity": firestore.Increment(
                    -request["quantity"]
                )
            })

        updates = {
            "status": new_status,
            "updated_at": firestore.SERVER_TIMESTAMP
        }

        if new_status == "completed":
            updates["completed_at"] = (
                firestore.SERVER_TIMESTAMP
            )

        transaction.update(request_ref, updates)

        return {
            "message": "Request updated successfully",
            "status": new_status,
            "total_price": request["total_price"]
        }

    return update_request(transaction)

# ==========================================
# MY RESOURCES AND REVENUE SUMMARY
# ==========================================

@router.get("/{cid}/resources/my")
def my_resources(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):
    uid = token_data["uid"]

    community_ref = get_community_ref(cid)
    check_membership(community_ref, uid)

    resources = []
    sales_history = []

    total_revenue = 0
    accepted_order_value = 0
    pending_order_value = 0

    revenue_by_resource = {}
    sold_by_resource = {}

    # 1. Get resources posted by current grower

    resource_docs = community_ref.collection(
        "resources"
    ).where(
        filter=FieldFilter("owner_id", "==", uid)
    ).stream()

    for doc in resource_docs:
        resources.append(doc.to_dict())

    # 2. Get requests received by current grower

    request_docs = community_ref.collection(
        "resource_requests"
    ).where(
        filter=FieldFilter("owner_id", "==", uid)
    ).stream()

    for doc in request_docs:

        request = doc.to_dict()

        rid = request["resource_id"]
        amount = request["total_price"]
        status = request["status"]

        # Calculate completed sales revenue

        if status == "completed":

            total_revenue += amount

            sales_history.append(request)

            revenue_by_resource[rid] = (
                revenue_by_resource.get(rid, 0)
                + amount
            )

            sold_by_resource[rid] = (
                sold_by_resource.get(rid, 0)
                + request["quantity"]
            )

        elif status == "accepted":

            accepted_order_value += amount

        elif status == "pending":

            pending_order_value += amount

    # 3. Calculate revenue for each resource

    for resource in resources:

        rid = resource["resource_id"]

        resource["revenue_earned"] = (
            revenue_by_resource.get(rid, 0)
        )

        resource["quantity_sold"] = (
            sold_by_resource.get(rid, 0)
        )

        resource["available_quantity"] = (
            resource["quantity"]
        )

        resource["listing_status"] = (
            "available"
            if resource["quantity"] > 0
            else "out_of_stock"
        )

    # 4. Return personal resource dashboard

    return {
        "community_id": cid,
        "grower_id": uid,
        "grower_name": current_user.get("name", ""),
        "currency": "INR",

        "summary": {
            "total_resources_posted": len(resources),

            "available_listings": sum(
                1 for resource in resources
                if resource["quantity"] > 0
            ),

            "completed_sales": len(sales_history),

            "total_revenue": total_revenue,

            "accepted_order_value": accepted_order_value,

            "pending_order_value": pending_order_value
        },

        "my_resources": resources,

        "sales_history": sales_history
    }

# ==========================================
# PHASE 3 - JOINT FARMING
# API 13 - CREATE PROJECT
# ==========================================

@router.post("/{cid}/projects", status_code=201)
def create_project(
    cid: str,
    data: CreateProjectRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = get_community_ref(cid)

    project_ref = community_ref.collection(
        "projects"
    ).document()

    transaction = db.transaction()

    @firestore.transactional
    def create(transaction):

        community_doc = community_ref.get(
            transaction=transaction
        )

        if not community_doc.exists:
            raise HTTPException(404, "Community not found")

        members = list(
            community_ref.collection("members").stream(
                transaction=transaction
            )
        )

        member_ids = [member.id for member in members]

        if uid not in member_ids:
            raise HTTPException(
                403, "You are not a community member"
            )

        member_count = len(members)

        if member_count > 400:
            raise HTTPException(
                400, "Project member limit exceeded"
            )

        crops = []

        for crop in data.crops:

            target_grams = int(crop.target_kg * 1000)

            crops.append({
                "crop_name": crop.crop_name,
                "target_grams": target_grams,
                "original_target_grams": target_grams,
                "expected_price_paise": int(
                    crop.expected_price_per_kg * 100
                ),
                "individual_limit_grams":
                    target_grams // member_count,
                "delivery_deadline":
                    crop.delivery_deadline.isoformat(),
                "committed_grams": 0,
                "harvested_grams": 0,
                "delivered_grams": 0,
                "sold_grams": 0
            })

        project_data = {
            "project_id": project_ref.id,
            "community_id": cid,
            "name": data.name,
            "description": data.description,
            "demand_source": data.demand_source,
            "created_by": uid,
            "creator_name": current_user.get("name", ""),
            "participant_count": member_count,
            "contribution_deadline":
                data.contribution_deadline.isoformat(),
            "contribution_round": 1,
            "status": "planning",
            "crops": crops,
            "created_at": firestore.SERVER_TIMESTAMP
        }

        transaction.create(project_ref, project_data)

        # Automatically include every existing member

        for member in members:

            participant_ref = project_ref.collection(
                "participants"
            ).document(member.id)

            participant_crops = {
                crop["crop_name"]: {
                    "committed_grams": 0,
                    "harvested_grams": 0,
                    "delivered_grams": 0,
                    "sold_grams": 0
                }
                for crop in crops
            }

            transaction.create(participant_ref, {
                "uid": member.id,
                "name": member.to_dict().get("name", ""),
                "crops": participant_crops,
                "joined_at": firestore.SERVER_TIMESTAMP
            })

        return {
            "message": "Project created successfully",
            "project_id": project_ref.id,
            "name": data.name,
            "created_by": uid,
            "participant_count": member_count,
            "status": "planning",
            "contribution_round": 1,
            "crops": [
                {
                    "crop_name": crop["crop_name"],
                    "target_kg":
                        crop["target_grams"] / 1000,
                    "individual_limit_kg":
                        crop["individual_limit_grams"] / 1000,
                    "delivery_deadline":
                        crop["delivery_deadline"]
                }
                for crop in crops
            ]
        }

    return create(transaction)
# ==========================================
# API 14 - LIST COMMUNITY PROJECTS
# ==========================================

@router.get("/{cid}/projects")
def get_projects(
    cid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = get_community_ref(cid)

    check_membership(community_ref, uid)

    projects = []

    project_docs = community_ref.collection(
        "projects"
    ).order_by(
        "created_at",
        direction=firestore.Query.DESCENDING
    ).stream()

    for doc in project_docs:

        project = doc.to_dict()

        participant = doc.reference.collection(
            "participants"
        ).document(uid).get()

        crops = []

        for crop in project["crops"]:

            target = crop["target_grams"]
            committed = crop["committed_grams"]
            harvested = crop["harvested_grams"]
            delivered = crop["delivered_grams"]

            crops.append({
                "crop_name": crop["crop_name"],
                "target_kg": target / 1000,
                "committed_kg": committed / 1000,
                "harvested_kg": harvested / 1000,
                "delivered_kg": delivered / 1000,
                "delivery_deadline": crop["delivery_deadline"],
                "commitment_progress": round(
                    committed / target * 100, 2
                ),
                "delivery_progress": round(
                    delivered / target * 100, 2
                )
            })

        projects.append({
            "project_id": doc.id,
            "name": project["name"],
            "description": project["description"],
            "demand_source": project["demand_source"],
            "created_by": project["created_by"],
            "creator_name": project["creator_name"],
            "participant_count": project["participant_count"],
            "contribution_deadline":
                project["contribution_deadline"],
            "contribution_round":
                project["contribution_round"],
            "status": project["status"],
            "is_participant": participant.exists,
            "is_creator": project["created_by"] == uid,
            "crops": crops,
            "created_at": project["created_at"]
        })

    return {
        "community_id": cid,
        "total_projects": len(projects),
        "projects": projects
    }

# ==========================================
# API 15 - PROJECT DETAILS
# ==========================================

@router.get("/{cid}/projects/{pid}")
def get_project_details(
    cid: str,
    pid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = get_community_ref(cid)

    check_membership(community_ref, uid)

    project_ref = community_ref.collection(
        "projects"
    ).document(pid)

    project_doc = project_ref.get()

    if not project_doc.exists:
        raise HTTPException(404, "Project not found")

    project = project_doc.to_dict()

    # 1. Get collective crop progress

    crops = []

    for crop in project["crops"]:

        target = crop["target_grams"]
        committed = crop["committed_grams"]
        harvested = crop["harvested_grams"]
        delivered = crop["delivered_grams"]

        crops.append({
            "crop_name": crop["crop_name"],

            "original_target_kg":
                crop["original_target_grams"] / 1000,

            "target_kg": target / 1000,

            "individual_limit_kg":
                crop["individual_limit_grams"] / 1000,

            "expected_price_per_kg":
                crop["expected_price_paise"] / 100,

            "delivery_deadline":
                crop["delivery_deadline"],

            "committed_kg": committed / 1000,

            "harvested_kg": harvested / 1000,

            "delivered_kg": delivered / 1000,

            "sold_kg": crop["sold_grams"] / 1000,

            "remaining_commitment_kg":
                max(0, target - committed) / 1000,

            "remaining_delivery_kg":
                max(0, target - delivered) / 1000,

            "commitment_progress":
                round(committed / target * 100, 2)
                if target > 0 else 0,

            "harvest_progress":
                round(harvested / target * 100, 2)
                if target > 0 else 0,

            "delivery_progress":
                round(delivered / target * 100, 2)
                if target > 0 else 0
        })

    # 2. Get participant details

    participants = []

    my_contribution = None

    participant_docs = project_ref.collection(
        "participants"
    ).stream()

    for doc in participant_docs:

        participant = doc.to_dict()

        contributions = []

        for crop in crops:

            crop_name = crop["crop_name"]

            personal = participant["crops"][crop_name]

            contributions.append({
                "crop_name": crop_name,

                "individual_limit_kg":
                    crop["individual_limit_kg"],

                "committed_kg":
                    personal["committed_grams"] / 1000,

                "harvested_kg":
                    personal["harvested_grams"] / 1000,

                "delivered_kg":
                    personal["delivered_grams"] / 1000,

                "sold_kg":
                    personal["sold_grams"] / 1000
            })

        participant_data = {
            "uid": doc.id,
            "name": participant["name"],
            "is_creator":
                doc.id == project["created_by"],
            "contributions": contributions
        }

        participants.append(participant_data)

        if doc.id == uid:
            my_contribution = participant_data

    # 3. Return complete project details

    return {
        "project_id": pid,
        "community_id": cid,
        "name": project["name"],
        "description": project["description"],
        "demand_source": project["demand_source"],
        "created_by": project["created_by"],
        "creator_name": project["creator_name"],
        "participant_count": project["participant_count"],
        "contribution_deadline":
            project["contribution_deadline"],
        "contribution_round":
            project["contribution_round"],
        "status": project["status"],
        "is_creator": project["created_by"] == uid,
        "is_participant": my_contribution is not None,
        "crops": crops,
        "participants": participants,
        "my_contribution": my_contribution,
        "created_at": project["created_at"]
    }


# ==========================================
# API 16 - UPDATE JOINT FARMING PROJECT
# ==========================================

@router.patch("/{cid}/projects/{pid}")
def update_project(
    cid: str,
    pid: str,
    data: UpdateProjectRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = get_community_ref(cid)

    project_ref = community_ref.collection(
        "projects"
    ).document(pid)

    transaction = db.transaction()

    @firestore.transactional
    def update(transaction):

        # Verify community membership

        member_doc = community_ref.collection(
            "members"
        ).document(uid).get(transaction=transaction)

        if not member_doc.exists:
            raise HTTPException(
                403, "You are not a community member"
            )

        # Verify project

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(404, "Project not found")

        project = project_doc.to_dict()

        # Verify project participation

        participant_ref = project_ref.collection(
            "participants"
        ).document(uid)

        participant_doc = participant_ref.get(
            transaction=transaction
        )

        if not participant_doc.exists:
            raise HTTPException(
                403, "You are not a participant in this project"
            )

        participant = participant_doc.to_dict()

        action = data.action
        status = project["status"]
        crops = project["crops"]
        current_round = project["contribution_round"]

        today = datetime.now(
            ZoneInfo("Asia/Kolkata")
        ).date().isoformat()

        is_creator = project["created_by"] == uid

        creator_actions = {
            "open_round_2",
            "start_cultivation",
            "confirm_delivery",
            "revise_target",
            "update_delivery_deadline"
        }

        if action in creator_actions and not is_creator:
            raise HTTPException(
                403, "Only project creator can perform this action"
            )

        if status in ["fulfilled", "completed"]:
            raise HTTPException(
                400, "This project is already fulfilled or completed"
            )

        # Find selected crop

        crop = None

        if data.crop_name is not None:

            crop = next(
                (
                    item for item in crops
                    if item["crop_name"] == data.crop_name
                ),
                None
            )

            if crop is None:
                raise HTTPException(
                    404, "Crop not found in project"
                )

        quantity = (
            int(data.quantity_kg * 1000)
            if data.quantity_kg is not None
            else 0
        )

        project_updates = {}

        participant_updates = None

        target_participant_ref = participant_ref

        # ======================================
        # ACTION 1 - SET CONTRIBUTION
        # ======================================

        if action == "set_contribution":

            if status != "planning":
                raise HTTPException(
                    400, "Contribution period is closed"
                )

            personal = participant["crops"][data.crop_name]

            old_quantity = personal["committed_grams"]

            if current_round == 1:

                if today > project["contribution_deadline"]:
                    raise HTTPException(
                        400, "Round 1 deadline has passed"
                    )

                if quantity > crop["individual_limit_grams"]:
                    raise HTTPException(
                        400, "Individual contribution limit exceeded"
                    )

            elif current_round == 2:

                if quantity < old_quantity:
                    raise HTTPException(
                        400,
                        "Round 2 only allows additional commitments"
                    )

            else:
                raise HTTPException(
                    400, "Invalid contribution round"
                )

            new_total = (
                crop["committed_grams"]
                - old_quantity
                + quantity
            )

            if new_total > crop["target_grams"]:
                raise HTTPException(
                    400, "Quantity exceeds remaining demand"
                )

            personal["committed_grams"] = quantity

            crop["committed_grams"] = new_total

            participant_updates = participant["crops"]

            message = "Contribution updated successfully"

        # ======================================
        # ACTION 2 - OPEN ROUND 2
        # ======================================

        elif action == "open_round_2":

            if status != "planning" or current_round != 1:
                raise HTTPException(
                    400, "Cannot open Round 2"
                )

            if today <= project["contribution_deadline"]:
                raise HTTPException(
                    400, "Round 1 contribution period is still active"
                )

            remaining = any(
                item["committed_grams"] < item["target_grams"]
                for item in crops
            )

            if not remaining:
                raise HTTPException(
                    400, "All crop targets are already committed"
                )

            project_updates["contribution_round"] = 2

            message = "Round 2 opened successfully"

        # ======================================
        # ACTION 3 - START CULTIVATION
        # ======================================

        elif action == "start_cultivation":

            if status != "planning":
                raise HTTPException(
                    400, "Project is not in planning stage"
                )

            for item in crops:

                if item["committed_grams"] < item["target_grams"]:
                    raise HTTPException(
                        400,
                        f"Insufficient commitments for {item['crop_name']}"
                    )

                if today >= item["delivery_deadline"]:
                    raise HTTPException(
                        400,
                        f"Delivery deadline must be revised for "
                        f"{item['crop_name']}"
                    )

            project_updates["status"] = "cultivating"

            project_updates["cultivation_started_at"] = (
                firestore.SERVER_TIMESTAMP
            )

            message = "Cultivation started successfully"

        # ======================================
        # ACTION 4 - UPDATE HARVEST
        # ======================================

        elif action == "update_harvest":

            if status != "cultivating":
                raise HTTPException(
                    400, "Cultivation has not started"
                )

            personal = participant["crops"][data.crop_name]

            if personal["committed_grams"] == 0:
                raise HTTPException(
                    400, "You have not committed to this crop"
                )

            if quantity < personal["delivered_grams"]:
                raise HTTPException(
                    400,
                    "Harvest cannot be less than delivered quantity"
                )

            if personal.get("linked_harvest_grams", 0):
                raise HTTPException(409, "Use linked harvest allocation for this crop")

            old_harvest = personal["harvested_grams"]

            personal["harvested_grams"] = quantity

            crop["harvested_grams"] = (
                crop["harvested_grams"]
                - old_harvest
                + quantity
            )

            participant_updates = participant["crops"]

            message = "Harvest updated successfully"

        # ======================================
        # ACTION 5 - CONFIRM DELIVERY
        # ======================================

        elif action == "confirm_delivery":

            if status != "cultivating":
                raise HTTPException(
                    400, "Project is not in cultivation stage"
                )

            target_participant_ref = project_ref.collection(
                "participants"
            ).document(data.member_uid)

            target_doc = target_participant_ref.get(
                transaction=transaction
            )

            if not target_doc.exists:
                raise HTTPException(
                    404, "Participant not found"
                )

            target_participant = target_doc.to_dict()

            personal = target_participant["crops"][data.crop_name]

            if quantity > personal["harvested_grams"]:
                raise HTTPException(
                    400, "Delivery cannot exceed actual harvest"
                )

            if quantity < personal["sold_grams"]:
                raise HTTPException(
                    400, "Delivery cannot be less than sold quantity"
                )

            old_delivery = personal["delivered_grams"]

            new_total = (
                crop["delivered_grams"]
                - old_delivery
                + quantity
            )

            if new_total > crop["target_grams"]:
                raise HTTPException(
                    400, "Delivery exceeds agreed crop target"
                )

            personal["delivered_grams"] = quantity

            crop["delivered_grams"] = new_total

            participant_updates = target_participant["crops"]

            message = "Delivery confirmed successfully"

        # ======================================
        # ACTION 6 - REVISE TARGET
        # ======================================

        elif action == "revise_target":

            if quantity >= crop["target_grams"]:
                raise HTTPException(
                    400, "Revised target must be lower than current target"
                )

            if quantity < crop["delivered_grams"]:
                raise HTTPException(
                    400, "Target cannot be less than delivered quantity"
                )

            if status == "planning":

                if current_round != 2:
                    raise HTTPException(
                        400, "Target revision is allowed after Round 1"
                    )

                if quantity < crop["committed_grams"]:
                    raise HTTPException(
                        400,
                        "Target cannot be less than existing commitments"
                    )

            crop["target_grams"] = quantity

            message = "Crop target revised successfully"

        # ======================================
        # ACTION 7 - UPDATE DELIVERY DEADLINE
        # ======================================

        elif action == "update_delivery_deadline":

            new_deadline = data.delivery_deadline.isoformat()

            if new_deadline <= today:
                raise HTTPException(
                    400, "Delivery deadline must be in the future"
                )

            if new_deadline <= project["contribution_deadline"]:
                raise HTTPException(
                    400,
                    "Delivery deadline must follow contribution deadline"
                )

            if crop["delivered_grams"] >= crop["target_grams"]:
                raise HTTPException(
                    400, "Crop delivery is already fulfilled"
                )

            crop["delivery_deadline"] = new_deadline

            message = "Delivery deadline updated successfully"

        # ======================================
        # CHECK PROJECT FULFILMENT
        # ======================================

        if status == "cultivating":

            all_delivered = all(
                item["delivered_grams"] >= item["target_grams"]
                for item in crops
            )

            if all_delivered:

                project_updates["status"] = "fulfilled"

                project_updates["fulfilled_at"] = (
                    firestore.SERVER_TIMESTAMP
                )

        # ======================================
        # SAVE CHANGES
        # ======================================

        project_updates["crops"] = crops

        project_updates["updated_at"] = (
            firestore.SERVER_TIMESTAMP
        )

        if participant_updates is not None:

            transaction.update(
                target_participant_ref,
                {
                    "crops": participant_updates,
                    "updated_at": firestore.SERVER_TIMESTAMP
                }
            )

        transaction.update(
            project_ref,
            project_updates
        )

        return {
            "message": message,
            "project_id": pid,
            "action": action,
            "status": project_updates.get("status", status),
            "contribution_round": project_updates.get(
                "contribution_round", current_round
            ),
            "crops": [
                {
                    "crop_name": item["crop_name"],
                    "target_kg": item["target_grams"] / 1000,
                    "committed_kg": item["committed_grams"] / 1000,
                    "harvested_kg": item["harvested_grams"] / 1000,
                    "delivered_kg": item["delivered_grams"] / 1000,
                    "remaining_commitment_kg": max(
                        0,
                        item["target_grams"]
                        - item["committed_grams"]
                    ) / 1000,
                    "delivery_deadline": item["delivery_deadline"]
                }
                for item in crops
            ]
        }

    return update(transaction)

# ==========================================
# API 17 - DELETE JOINT FARMING PROJECT
# ==========================================

@router.delete("/{cid}/projects/{pid}")
def delete_project(
    cid: str,
    pid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref = get_community_ref(cid)

    project_ref = community_ref.collection(
        "projects"
    ).document(pid)

    transaction = db.transaction()

    @firestore.transactional
    def remove(transaction):

        member_doc = community_ref.collection(
            "members"
        ).document(uid).get(transaction=transaction)

        if not member_doc.exists:
            raise HTTPException(
                403, "You are not a community member"
            )

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(404, "Project not found")

        project = project_doc.to_dict()

        if project["created_by"] != uid:
            raise HTTPException(
                403, "Only project creator can delete this project"
            )

        if project["status"] != "planning":
            raise HTTPException(
                400, "Only planning-stage projects can be deleted"
            )

        for crop in project["crops"]:

            if any(
                crop[field] > 0
                for field in [
                    "committed_grams",
                    "harvested_grams",
                    "delivered_grams",
                    "sold_grams"
                ]
            ):
                raise HTTPException(
                    400, "Project already contains farming commitments"
                )

        # Check financial records

        transactions = list(
            project_ref.collection("transactions")
            .limit(1)
            .stream(transaction=transaction)
        )

        settlements = list(
            project_ref.collection("settlements")
            .limit(1)
            .stream(transaction=transaction)
        )

        if transactions or settlements:
            raise HTTPException(
                400, "Project contains financial records"
            )

        # Get participant documents

        participants = list(
            project_ref.collection("participants").stream(
                transaction=transaction
            )
        )

        # Delete participants

        for participant in participants:
            transaction.delete(participant.reference)

        # Delete project

        transaction.delete(project_ref)

        return {
            "message": "Project deleted successfully",
            "project_id": pid
        }

    return remove(transaction)




# ==========================================================
# FINANCE HELPER FUNCTIONS
# ==========================================================

def finance_rupees(paise):
    return paise / 100


def finance_kg(grams):
    return grams / 1000


def finance_project_ref(cid, pid):

    community_ref = get_community_ref(cid)

    project_ref = (
        community_ref
        .collection("projects")
        .document(pid)
    )

    return community_ref, project_ref


def finance_allocate(total_paise, weights):

    """
    Distribute revenue proportionally using integer paise.

    Largest remainder method ensures that the sum of
    individual revenue shares equals the total revenue.
    """

    allocation = {
        uid: 0
        for uid in weights
    }

    total_weight = sum(weights.values())

    if total_paise == 0:
        return allocation

    if total_weight <= 0:
        raise HTTPException(
            status_code=400,
            detail="No confirmed crop contributions"
        )

    remainders = []

    for uid, weight in weights.items():

        numerator = total_paise * weight

        allocation[uid] = numerator // total_weight

        remainder = numerator % total_weight

        remainders.append((uid, remainder))

    remaining = total_paise - sum(allocation.values())

    remainders.sort(
        key=lambda item: (-item[1], item[0])
    )

    for uid, _ in remainders[:remaining]:
        allocation[uid] += 1

    return allocation


def finance_calculate(project, participants, sales):

    """
    Calculate collective revenue and member-wise revenue.

    Revenue is calculated independently for each crop
    using confirmed delivered quantities.
    """

    members = {}

    for participant in participants:

        uid = participant["uid"]

        members[uid] = {
            "uid": uid,
            "name": participant.get("name", ""),
            "total_committed_grams": 0,
            "total_delivered_grams": 0,
            "total_revenue_paise": 0,
            "crops": []
        }

    crop_summaries = []

    total_project_revenue = 0
    total_project_delivered = 0
    total_project_sold = 0

    for crop in project.get("crops", []):

        crop_name = crop["crop_name"]

        crop_sales = [
            sale for sale in sales
            if sale.get("crop_name") == crop_name
        ]

        crop_revenue = sum(
            sale.get("amount_paise", 0)
            for sale in crop_sales
        )

        sold_grams = sum(
            sale.get("quantity_grams", 0)
            for sale in crop_sales
        )

        weights = {}

        for participant in participants:

            uid = participant["uid"]

            personal_crop = (
                participant
                .get("crops", {})
                .get(crop_name, {})
            )

            weights[uid] = personal_crop.get(
                "delivered_grams", 0
            )

        total_delivered = sum(weights.values())

        if total_delivered != crop.get(
            "delivered_grams", 0
        ):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Inconsistent delivery records "
                    f"for {crop_name}"
                )
            )

        if sold_grams > total_delivered:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Sales exceed confirmed deliveries "
                    f"for {crop_name}"
                )
            )

        allocation = finance_allocate(
            crop_revenue,
            weights
        )

        for participant in participants:

            uid = participant["uid"]

            personal_crop = (
                participant
                .get("crops", {})
                .get(crop_name, {})
            )

            committed = personal_crop.get(
                "committed_grams", 0
            )

            delivered = weights[uid]

            revenue = allocation[uid]

            contribution_percentage = (
                round(
                    delivered / total_delivered * 100,
                    2
                )
                if total_delivered > 0
                else 0
            )

            members[uid]["total_committed_grams"] += (
                committed
            )

            members[uid]["total_delivered_grams"] += (
                delivered
            )

            members[uid]["total_revenue_paise"] += (
                revenue
            )

            members[uid]["crops"].append({
                "crop_name": crop_name,
                "committed_kg": finance_kg(committed),
                "delivered_kg": finance_kg(delivered),
                "contribution_percentage":
                    contribution_percentage,
                "revenue_paise": revenue,
                "revenue": finance_rupees(revenue)
            })

        total_project_revenue += crop_revenue
        total_project_delivered += total_delivered
        total_project_sold += sold_grams

        crop_summaries.append({
            "crop_name": crop_name,

            "original_target_kg": finance_kg(
                crop.get(
                    "original_target_grams",
                    crop["target_grams"]
                )
            ),

            "target_kg": finance_kg(
                crop["target_grams"]
            ),

            "committed_kg": finance_kg(
                crop.get("committed_grams", 0)
            ),

            "harvested_kg": finance_kg(
                crop.get("harvested_grams", 0)
            ),

            "delivered_kg": finance_kg(
                total_delivered
            ),

            "sold_kg": finance_kg(sold_grams),

            "unsold_kg": finance_kg(
                max(0, total_delivered - sold_grams)
            ),

            "expected_price_per_kg": finance_rupees(
                crop.get("expected_price_paise", 0)
            ),

            "average_selling_price_per_kg": (
                round(
                    crop_revenue * 10 / sold_grams,
                    2
                )
                if sold_grams > 0
                else 0
            ),

            "total_revenue_paise": crop_revenue,

            "total_revenue": finance_rupees(
                crop_revenue
            )
        })

    member_summaries = []

    for member in members.values():

        member["total_committed_kg"] = finance_kg(
            member["total_committed_grams"]
        )

        member["total_delivered_kg"] = finance_kg(
            member["total_delivered_grams"]
        )

        member["total_revenue"] = finance_rupees(
            member["total_revenue_paise"]
        )

        member["revenue_percentage"] = (
            round(
                member["total_revenue_paise"]
                / total_project_revenue * 100,
                2
            )
            if total_project_revenue > 0
            else 0
        )

        member_summaries.append(member)

    return {
        "total_revenue_paise": total_project_revenue,

        "total_revenue": finance_rupees(
            total_project_revenue
        ),

        "total_delivered_kg": finance_kg(
            total_project_delivered
        ),

        "total_sold_kg": finance_kg(
            total_project_sold
        ),

        "total_unsold_kg": finance_kg(
            max(
                0,
                total_project_delivered
                - total_project_sold
            )
        ),

        "crops": crop_summaries,

        "members": member_summaries
    }


# ==========================================================
# API 18 - RECORD COLLECTIVE PROJECT SALE
# ==========================================================

@router.post(
    "/{cid}/projects/{pid}/transactions",
    status_code=201
)
def record_project_sale(
    cid: str,
    pid: str,
    data: RecordProjectSaleRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref, project_ref = finance_project_ref(
        cid, pid
    )

    sale_ref = (
        project_ref
        .collection("transactions")
        .document(data.reference_id)
    )

    transaction = db.transaction()

    @firestore.transactional
    def record(transaction):

        member_doc = (
            community_ref
            .collection("members")
            .document(uid)
            .get(transaction=transaction)
        )

        if not member_doc.exists:
            raise HTTPException(
                status_code=403,
                detail="You are not a community member"
            )

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        project = project_doc.to_dict()

        if project["created_by"] != uid:
            raise HTTPException(
                status_code=403,
                detail="Only project creator can record sales"
            )

        quantity_grams = int(
            data.quantity_kg * 1000
        )

        price_paise = int(
            data.price_per_kg * 100
        )

        existing_sale = sale_ref.get(
            transaction=transaction
        )

        if existing_sale.exists:

            previous = existing_sale.to_dict()

            if (
                previous.get("crop_name") != data.crop_name
                or previous.get("quantity_grams") != quantity_grams
                or previous.get("price_per_kg_paise") != price_paise
                or previous.get("buyer_name") != (
                    data.buyer_name
                    or project.get("demand_source", "")
                )
            ):
                raise HTTPException(
                    status_code=409,
                    detail="Sale reference already used"
                )

            return {
                "message": "Sale already recorded",
                "transaction_id": sale_ref.id,
                "total_sale_revenue": finance_rupees(
                    previous["amount_paise"]
                )
            }

        if project.get("finance_finalized", False):
            raise HTTPException(
                status_code=400,
                detail="Project finance is already finalized"
            )

        if project["status"] != "fulfilled":
            raise HTTPException(
                status_code=400,
                detail=(
                    "Complete collective delivery "
                    "before recording sales"
                )
            )

        crops = project.get("crops", [])

        crop = next(
            (
                item for item in crops
                if item["crop_name"] == data.crop_name
            ),
            None
        )

        if crop is None:
            raise HTTPException(
                status_code=404,
                detail="Crop not found in project"
            )

        _, _, _, available_grams = community_stock_balance(crop)

        if quantity_grams > available_grams:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Sale quantity exceeds available "
                    "confirmed delivery"
                )
            )

        amount_paise = int(
            (
                Decimal(quantity_grams)
                * Decimal(price_paise)
                / Decimal(1000)
            ).quantize(
                Decimal("1"),
                rounding=ROUND_HALF_UP
            )
        )

        if amount_paise <= 0:
            raise HTTPException(
                status_code=400,
                detail="Sale amount must be at least one paise"
            )

        sale_data = {
            "transaction_id": sale_ref.id,
            "type": "sale",
            "project_id": pid,
            "crop_name": data.crop_name,

            "quantity_grams": quantity_grams,

            "price_per_kg_paise": price_paise,

            "amount_paise": amount_paise,

            "buyer_name": (
                data.buyer_name
                or project.get("demand_source", "")
            ),

            "recorded_by": uid,

            "created_at": firestore.SERVER_TIMESTAMP
        }

        crop["sold_grams"] = (
            crop.get("sold_grams", 0)
            + quantity_grams
        )

        total_revenue_paise = (
            project.get("total_revenue_paise", 0)
            + amount_paise
        )

        transaction.create(
            sale_ref,
            sale_data
        )

        transaction.update(
            project_ref,
            {
                "crops": crops,

                "total_revenue_paise":
                    total_revenue_paise,

                "updated_at":
                    firestore.SERVER_TIMESTAMP
            }
        )

        return {
            "message": "Collective sale recorded successfully",

            "transaction_id": sale_ref.id,

            "project_id": pid,

            "crop_name": data.crop_name,

            "sold_kg": finance_kg(quantity_grams),

            "price_per_kg": finance_rupees(
                price_paise
            ),

            "total_sale_revenue": finance_rupees(
                amount_paise
            ),

            "total_project_revenue": finance_rupees(
                total_revenue_paise
            ),

            "remaining_unsold_kg": finance_kg(
                crop.get("delivered_grams", 0) - crop["sold_grams"]
            ),
            "remaining_available_kg": finance_kg(
                available_grams - quantity_grams
            )
        }

    return record(transaction)


# ==========================================================
# API 19 - PROJECT FINANCE DASHBOARD
# ==========================================================

@router.get("/{cid}/projects/{pid}/finance")
def get_project_finance(
    cid: str,
    pid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref, project_ref = finance_project_ref(
        cid, pid
    )

    transaction = db.transaction(read_only=True)

    @firestore.transactional
    def read_finance(transaction):

        member_doc = (
            community_ref
            .collection("members")
            .document(uid)
            .get(transaction=transaction)
        )

        if not member_doc.exists:
            raise HTTPException(
                status_code=403,
                detail="You are not a community member"
            )

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        project = project_doc.to_dict()

        participant_docs = list(
            project_ref
            .collection("participants")
            .stream(transaction=transaction)
        )

        participants = [
            doc.to_dict()
            for doc in participant_docs
        ]

        if not any(
            participant["uid"] == uid
            for participant in participants
        ):
            raise HTTPException(
                status_code=403,
                detail="You are not a project participant"
            )

        sale_docs = list(
            project_ref
            .collection("transactions")
            .stream(transaction=transaction)
        )

        sales = [
            doc.to_dict()
            for doc in sale_docs
            if doc.to_dict().get("type") == "sale"
        ]

        settlement_docs = list(
            project_ref
            .collection("settlements")
            .stream(transaction=transaction)
        )

        settlements = [
            doc.to_dict()
            for doc in settlement_docs
        ]

        summary = finance_calculate(
            project,
            participants,
            sales
        )

        settlement_map = {
            item["member_uid"]: item
            for item in settlements
        }

        total_paid_paise = 0

        for member in summary["members"]:

            settlement = settlement_map.get(
                member["uid"]
            )

            if settlement:

                member["settlement_id"] = settlement[
                    "settlement_id"
                ]

                member["settlement_status"] = settlement[
                    "status"
                ]

                member["finalized_revenue"] = (
                    finance_rupees(
                        settlement["amount_paise"]
                    )
                )

                member["received_revenue"] = (
                    finance_rupees(
                        settlement["amount_paise"]
                    )
                    if settlement["status"] == "paid"
                    else 0
                )

                if settlement["status"] == "paid":

                    total_paid_paise += settlement[
                        "amount_paise"
                    ]

            else:

                member["settlement_id"] = None

                member["settlement_status"] = (
                    "not_finalized"
                )

                member["finalized_revenue"] = 0

                member["received_revenue"] = 0

        my_finance = next(
            (
                member
                for member in summary["members"]
                if member["uid"] == uid
            ),
            None
        )

        sale_history = []

        for sale in sales:

            sale_history.append({
                "transaction_id": sale["transaction_id"],

                "crop_name": sale["crop_name"],

                "quantity_kg": finance_kg(
                    sale["quantity_grams"]
                ),

                "price_per_kg": finance_rupees(
                    sale["price_per_kg_paise"]
                ),

                "revenue": finance_rupees(
                    sale["amount_paise"]
                ),

                "buyer_name": sale.get(
                    "buyer_name", ""
                ),

                "created_at": sale.get("created_at")
            })

        sale_history.sort(
            key=lambda item: str(item["created_at"]),
            reverse=True
        )

        return {
            "project_id": pid,

            "project_name": project["name"],

            "status": project["status"],

            "is_creator": (
                project["created_by"] == uid
            ),

            "finance_finalized": project.get(
                "finance_finalized", False
            ),

            "total_revenue": summary[
                "total_revenue"
            ],

            "total_delivered_kg": summary[
                "total_delivered_kg"
            ],

            "total_sold_kg": summary[
                "total_sold_kg"
            ],

            "total_unsold_kg": summary[
                "total_unsold_kg"
            ],

            "total_paid": finance_rupees(
                total_paid_paise
            ),

            "total_unpaid_revenue": finance_rupees(
                max(
                    0,
                    summary["total_revenue_paise"]
                    - total_paid_paise
                )
            ),

            "crop_finance": summary["crops"],

            "member_finance": summary["members"],

            "my_finance": my_finance,

            "sales_history": sale_history
        }

    return read_finance(transaction)


# ==========================================================
# API 20 - FINALIZE REVENUE DISTRIBUTION
# ==========================================================

@router.post(
    "/{cid}/projects/{pid}/settlements",
    status_code=201
)
def finalize_project_settlements(
    cid: str,
    pid: str,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref, project_ref = finance_project_ref(
        cid, pid
    )

    transaction = db.transaction()

    @firestore.transactional
    def finalize(transaction):

        member_doc = (
            community_ref
            .collection("members")
            .document(uid)
            .get(transaction=transaction)
        )

        if not member_doc.exists:
            raise HTTPException(
                status_code=403,
                detail="You are not a community member"
            )

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        project = project_doc.to_dict()

        if project["created_by"] != uid:
            raise HTTPException(
                status_code=403,
                detail=(
                    "Only project creator can "
                    "finalize revenue"
                )
            )

        if project.get("finance_finalized", False):
            raise HTTPException(
                status_code=409,
                detail="Revenue already finalized"
            )

        if project["status"] != "fulfilled":
            raise HTTPException(
                status_code=400,
                detail="Project deliveries are not fulfilled"
            )

        ensure_no_marketplace_reservations(project)

        participant_docs = list(
            project_ref
            .collection("participants")
            .stream(transaction=transaction)
        )

        participants = [
            doc.to_dict()
            for doc in participant_docs
        ]

        sale_docs = list(
            project_ref
            .collection("transactions")
            .stream(transaction=transaction)
        )

        sales = [
            doc.to_dict()
            for doc in sale_docs
            if doc.to_dict().get("type") == "sale"
        ]

        existing_settlements = list(
            project_ref
            .collection("settlements")
            .limit(1)
            .stream(transaction=transaction)
        )

        if existing_settlements:
            raise HTTPException(
                status_code=409,
                detail="Settlement records already exist"
            )

        if not participants:
            raise HTTPException(
                status_code=400,
                detail="No project participants found"
            )

        if not sales:
            raise HTTPException(
                status_code=400,
                detail="No collective sales recorded"
            )

        summary = finance_calculate(
            project,
            participants,
            sales
        )

        total_revenue_paise = summary[
            "total_revenue_paise"
        ]

        if total_revenue_paise != project.get(
            "total_revenue_paise", 0
        ):
            raise HTTPException(
                status_code=409,
                detail="Project revenue records are inconsistent"
            )

        if len(participants) > 400:
            raise HTTPException(
                status_code=400,
                detail="Project participant limit exceeded"
            )

        settlement_results = []

        pending_count = 0

        for member in summary["members"]:

            member_uid = member["uid"]

            amount_paise = member[
                "total_revenue_paise"
            ]

            settlement_ref = (
                project_ref
                .collection("settlements")
                .document(member_uid)
            )

            settlement_status = (
                "pending"
                if amount_paise > 0
                else "not_required"
            )

            if settlement_status == "pending":
                pending_count += 1

            settlement_data = {
                "settlement_id": settlement_ref.id,

                "project_id": pid,

                "member_uid": member_uid,

                "member_name": member["name"],

                "contributed_grams": member[
                    "total_delivered_grams"
                ],

                "amount_paise": amount_paise,

                "crop_breakdown": member["crops"],

                "status": settlement_status,

                "created_at":
                    firestore.SERVER_TIMESTAMP
            }

            transaction.create(
                settlement_ref,
                settlement_data
            )

            settlement_results.append({
                "settlement_id": settlement_ref.id,

                "member_uid": member_uid,

                "member_name": member["name"],

                "contributed_kg": member[
                    "total_delivered_kg"
                ],

                "revenue_share": finance_rupees(
                    amount_paise
                ),

                "status": settlement_status
            })

        project_updates = {
            "finance_finalized": True,

            "finalized_revenue_paise":
                total_revenue_paise,

            "pending_settlement_count":
                pending_count,

            "total_paid_paise": 0,

            "finance_finalized_at":
                firestore.SERVER_TIMESTAMP,

            "updated_at":
                firestore.SERVER_TIMESTAMP
        }

        if pending_count == 0:

            project_updates["status"] = "completed"

            project_updates["completed_at"] = (
                firestore.SERVER_TIMESTAMP
            )

        transaction.update(
            project_ref,
            project_updates
        )

        return {
            "message": "Revenue distribution finalized successfully",

            "project_id": pid,

            "finance_finalized": True,

            "status": project_updates.get(
                "status",
                project["status"]
            ),

            "total_project_revenue": finance_rupees(
                total_revenue_paise
            ),

            "total_settlements": len(
                settlement_results
            ),

            "pending_settlements": pending_count,

            "settlements": settlement_results
        }

    return finalize(transaction)


# ==========================================================
# API 21 - CONFIRM MEMBER SETTLEMENT
# ==========================================================

@router.patch(
    "/{cid}/projects/{pid}/settlements/{sid}"
)
def update_project_settlement(
    cid: str,
    pid: str,
    sid: str,
    data: UpdateSettlementRequest,
    current_user: dict = Depends(require_role("grower")),
    token_data: dict = Depends(verify_token)
):

    uid = token_data["uid"]

    community_ref, project_ref = finance_project_ref(
        cid, pid
    )

    settlement_ref = (
        project_ref
        .collection("settlements")
        .document(sid)
    )

    transaction = db.transaction()

    @firestore.transactional
    def update(transaction):

        member_doc = (
            community_ref
            .collection("members")
            .document(uid)
            .get(transaction=transaction)
        )

        if not member_doc.exists:
            raise HTTPException(
                status_code=403,
                detail="You are not a community member"
            )

        project_doc = project_ref.get(
            transaction=transaction
        )

        if not project_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        project = project_doc.to_dict()

        if project["created_by"] != uid:
            raise HTTPException(
                status_code=403,
                detail=(
                    "Only project creator can "
                    "confirm settlements"
                )
            )

        if not project.get(
            "finance_finalized", False
        ):
            raise HTTPException(
                status_code=400,
                detail="Revenue has not been finalized"
            )

        settlement_doc = settlement_ref.get(
            transaction=transaction
        )

        if not settlement_doc.exists:
            raise HTTPException(
                status_code=404,
                detail="Settlement not found"
            )

        settlement = settlement_doc.to_dict()

        if settlement["status"] == "paid":
            raise HTTPException(
                status_code=409,
                detail="Settlement already marked as paid"
            )

        if settlement["status"] != "pending":
            raise HTTPException(
                status_code=400,
                detail="This settlement does not require payment"
            )

        if project["status"] != "fulfilled":
            raise HTTPException(
                status_code=400,
                detail="Project is not awaiting settlements"
            )

        current_pending = project.get(
            "pending_settlement_count", 0
        )

        if current_pending <= 0:
            raise HTTPException(
                status_code=409,
                detail="Settlement records are inconsistent"
            )

        pending_count = current_pending - 1

        total_paid_paise = (
            project.get("total_paid_paise", 0)
            + settlement["amount_paise"]
        )

        finalized_revenue = project.get(
            "finalized_revenue_paise", 0
        )

        if total_paid_paise > finalized_revenue:
            raise HTTPException(
                status_code=409,
                detail="Payment exceeds finalized revenue"
            )

        if (
            pending_count == 0
            and total_paid_paise != finalized_revenue
        ):
            raise HTTPException(
                status_code=409,
                detail="Final settlement totals do not match"
            )

        transaction.update(
            settlement_ref,
            {
                "status": data.status,

                "paid_at":
                    firestore.SERVER_TIMESTAMP,

                "confirmed_by": uid
            }
        )

        project_updates = {
            "pending_settlement_count":
                pending_count,

            "total_paid_paise":
                total_paid_paise,

            "updated_at":
                firestore.SERVER_TIMESTAMP
        }

        if pending_count == 0:

            project_updates["status"] = "completed"

            project_updates["completed_at"] = (
                firestore.SERVER_TIMESTAMP
            )

        transaction.update(
            project_ref,
            project_updates
        )

        return {
            "message": "Settlement marked as paid successfully",

            "settlement_id": sid,

            "member_uid": settlement["member_uid"],

            "member_name": settlement["member_name"],

            "paid_amount": finance_rupees(
                settlement["amount_paise"]
            ),

            "remaining_pending_settlements":
                pending_count,

            "total_project_paid": finance_rupees(
                total_paid_paise
            ),

            "project_status": project_updates.get(
                "status",
                project["status"]
            )
        }

    return update(transaction)


# ==========================================================
# END OF PHASE 4 - COMMUNITY PROJECT FINANCE
# ==========================================================
