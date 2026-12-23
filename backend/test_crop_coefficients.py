import json

from firebase_config import db
from services.notification_service import (
    send_notification_to_user
)

user_id = input("Enter user UID: ").strip()
plant_id = input("Enter plant ID: ").strip()

# Validate plant

plant_doc = db.collection(
    "garden_plants"
).document(plant_id).get()

if not plant_doc.exists:
    raise ValueError("Plant not found")

plant = plant_doc.to_dict()

if plant.get("user_id") != user_id:
    raise ValueError("Plant ownership mismatch")

if plant.get("status") != "growing":
    raise ValueError("Plant is not growing")

crop_name = plant["crop_name"]

city = input("Enter saved garden city: ").strip()


# ==========================================
# TEST 1 - VIEW PLANT
# ==========================================

result = send_notification_to_user(
    uid=user_id,
    title=f"💧 {crop_name} - Irrigation Alert",
    body="Click View Plant to open your crop.",
    data={
        "type": "irrigation",
        "user_id": user_id,
        "plant_id": plant_id,
        "crop_name": crop_name
    }
)

print("\n===== VIEW PLANT TEST =====")
print(json.dumps(result, indent=4))

input("\nTest View Plant and press Enter...")


# ==========================================
# TEST 2 - VIEW FORECAST
# ==========================================

result = send_notification_to_user(
    uid=user_id,
    title="🌧️ Rainfall Alert",
    body="Click View Forecast to check weather.",
    data={
        "type": "rainfall",
        "user_id": user_id,
        "city": city
    }
)

print("\n===== VIEW FORECAST TEST =====")
print(json.dumps(result, indent=4))

input("\nTest View Forecast and press Enter...")


# ==========================================
# TEST 3 - VIEW GARDEN
# ==========================================

result = send_notification_to_user(
    uid=user_id,
    title="🌡️ High Temperature Alert",
    body="Click View Garden to monitor your plants.",
    data={
        "type": "heat",
        "user_id": user_id,
        "city": city
    }
)

print("\n===== VIEW GARDEN TEST =====")
print(json.dumps(result, indent=4))

print("\nAll test notifications sent.")