from fastapi import HTTPException
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_config import db
from services.community_stock import community_stock_balance

from schemas.community_seller import (
    CommunityStockItem,
    MemberContributionItem
)


# ==========================================
# COMMUNITY MEMBERSHIP VALIDATION
# ==========================================

def get_member_community(uid, cid):

    if not cid or "/" in cid:
        raise HTTPException(400, "Invalid community ID")

    community_ref = db.collection(
        "communities"
    ).document(cid)

    community_doc = community_ref.get()

    if not community_doc.exists:
        raise HTTPException(404, "Community not found")

    member_doc = community_ref.collection(
        "members"
    ).document(uid).get()

    if not member_doc.exists:
        raise HTTPException(
            403,
            "You are not a community member"
        )

    return (
        community_ref,
        community_doc.to_dict(),
        member_doc.to_dict()
    )


# ==========================================
# GET USER COMMUNITIES
# ==========================================

def get_seller_communities(uid):

    memberships = db.collection_group(
        "members"
    ).where(
        filter=FieldFilter("uid", "==", uid)
    ).stream()

    communities = []

    for membership in memberships:

        community_ref = (
            membership.reference.parent.parent
        )

        if community_ref.parent.id != "communities":
            continue

        community_doc = community_ref.get()

        if not community_doc.exists:
            continue

        community = community_doc.to_dict()

        communities.append({
            "community_id": community_doc.id,
            "name": community.get("name", ""),
            "location": community.get("location", ""),
            "role": membership.to_dict().get("role"),
            "member_count": community.get(
                "member_count", 0
            )
        })

    communities.sort(
        key=lambda item: item["name"].lower()
    )

    return {
        "total_communities": len(communities),
        "communities": communities
    }


# ==========================================
# GET COMMUNITY INVENTORY
# ==========================================

def get_community_inventory(uid, cid):

    community_ref, community, member = (
        get_member_community(uid, cid)
    )

    inventory = []

    for project_doc in community_ref.collection(
        "projects"
    ).stream():

        project = project_doc.to_dict()

        for crop in project.get("crops", []):

            delivered, sold, reserved, available = community_stock_balance(crop)

            item = CommunityStockItem(
                project_id=project_doc.id,
                project_name=project.get("name", ""),
                project_status=project.get("status", ""),
                crop_name=crop["crop_name"],

                target_g=crop.get("target_grams", 0),
                committed_g=crop.get("committed_grams", 0),
                harvested_g=crop.get("harvested_grams", 0),
                delivered_g=delivered,
                sold_g=sold,
                available_g=available,
                reserved_g=reserved,
                can_publish_listing=(
                    project.get("created_by") == uid
                    and project.get("status") == "fulfilled"
                    and not project.get("finance_finalized")
                    and available > 0
                ),

                expected_price_paise=crop.get(
                    "expected_price_paise", 0
                ),

                can_manage_sales=(
                    project.get("created_by") == uid
                )
            )

            inventory.append(item.model_dump())

    inventory.sort(
        key=lambda item: (
            item["project_name"],
            item["crop_name"]
        )
    )

    return {
        "community_id": cid,
        "community_name": community.get("name", ""),
        "role": member.get("role"),

        "total_crop_records": len(inventory),

        "total_delivered_g": sum(
            item["delivered_g"] for item in inventory
        ),

        "total_sold_g": sum(
            item["sold_g"] for item in inventory
        ),

        "total_reserved_g": sum(
            item["reserved_g"] for item in inventory
        ),

        "total_available_g": sum(
            item["available_g"] for item in inventory
        ),

        "inventory": inventory
    }


# ==========================================
# GET MEMBER CONTRIBUTIONS
# ==========================================

def get_member_contributions(uid, cid):

    community_ref, community, member = (
        get_member_community(uid, cid)
    )

    contributions = []

    for project_doc in community_ref.collection(
        "projects"
    ).stream():

        project = project_doc.to_dict()

        participant_doc = project_doc.reference.collection(
            "participants"
        ).document(uid).get()

        if not participant_doc.exists:
            continue

        participant = participant_doc.to_dict()

        for crop_name, crop in participant.get(
            "crops", {}
        ).items():

            committed = crop.get("committed_grams", 0)
            harvested = crop.get("harvested_grams", 0)
            delivered = crop.get("delivered_grams", 0)
            sold = crop.get("sold_grams", 0)

            if delivered > harvested or sold > delivered:
                raise HTTPException(
                    409,
                    "Inconsistent contribution records"
                )

            item = MemberContributionItem(
                project_id=project_doc.id,
                project_name=project.get("name", ""),
                crop_name=crop_name,

                committed_g=committed,
                harvested_g=harvested,
                delivered_g=delivered,
                sold_g=sold,
                undelivered_g=harvested - delivered
            )

            contributions.append(item.model_dump())

    return {
        "community_id": cid,
        "community_name": community.get("name", ""),
        "user_id": uid,
        "role": member.get("role"),

        "total_committed_g": sum(
            item["committed_g"] for item in contributions
        ),

        "total_harvested_g": sum(
            item["harvested_g"] for item in contributions
        ),

        "total_delivered_g": sum(
            item["delivered_g"] for item in contributions
        ),

        "total_sold_g": sum(
            item["sold_g"] for item in contributions
        ),

        "total_undelivered_g": sum(
            item["undelivered_g"] for item in contributions
        ),

        "contributions": contributions
    }