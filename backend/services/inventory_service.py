from decimal import Decimal, ROUND_DOWN


def kg_to_grams(quantity_kg):

    quantity = Decimal(str(quantity_kg))

    if not quantity.is_finite() or quantity < 0:
        raise ValueError("Invalid harvest quantity")

    return int(
        (quantity * 1000).to_integral_value(
            rounding=ROUND_DOWN
        )
    )


def grams_to_kg(quantity_g):

    return quantity_g / 1000


def create_inventory_batch(
    inventory_id,
    plant_id,
    plant,
    uid,
    quantity_g,
    created_at
):

    return {
        "inventory_id": inventory_id,
        "plant_id": plant_id,
        "plan_id": plant.get("plan_id"),

        "owner_id": uid,
        "owner_type": "individual",
        "contributor_id": uid,
        "community_id": None,

        "crop_name": plant["crop_name"],
        "category": plant.get("category", ""),

        "garden_name": plant.get("garden_name"),
        "garden_type": plant.get("garden_type"),

        "total_quantity_g": quantity_g,
        "available_quantity_g": quantity_g,
        "reserved_quantity_g": 0,
        "sold_quantity_g": 0,
        "damaged_quantity_g": 0,

        "harvested_at": plant.get("harvested_at"),

        "status": "available",

        "created_at": created_at,
        "updated_at": created_at
    }