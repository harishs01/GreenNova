import os
import shutil
import uuid
from datetime import datetime, timezone
from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from ai_agent.agent import UrbanFarmingAgent

# Safely load Firebase if firebase-key.json is present on the machine
try:
    from firebase_config import db
except Exception as e:
    print(f"[INFO] Firebase key not found locally ({e}). Running in local API mode.")
    db = None

app = FastAPI(title="GreenNova - AGRILOOP AI")

# Frontend and Backend Connection (Vite dev server + local fallback)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Intelligent Urban Farming Advisor Agent once on startup
farming_agent = UrbanFarmingAgent()

TEMP_UPLOAD_DIR = "temp_uploads"
os.makedirs(TEMP_UPLOAD_DIR, exist_ok=True)


# Backend Connection Test
@app.get("/")
def home():
    return {
        "project": "AGRILOOP AI",
        "team": "GreenNova",
        "status": "Backend Connected Successfully",
        "firebase_connected": db is not None,
        "ai_agent": "Intelligent Urban Farming Advisor Ready",
    }


# Store Data in Firebase
@app.post("/test")
def save_data():
    if db is None:
        raise HTTPException(status_code=503, detail="firebase-key.json not configured locally")
    data = {
        "project": "AGRILOOP AI",
        "team": "GreenNova",
        "status": "Firebase Connected",
    }
    db.collection("test").document("connection").set(data)
    return data


# Retrieve Data from Firebase
@app.get("/test")
def get_data():
    if db is None:
        raise HTTPException(status_code=503, detail="firebase-key.json not configured locally")
    doc = db.collection("test").document("connection").get()
    return doc.to_dict()


# Intelligent Urban Farming Advisor Endpoint
@app.post("/analyze-balcony")
async def analyze_balcony(
    image: UploadFile = File(..., description="Upload balcony or terrace photo"),
    length_ft: float = Form(..., gt=0, description="Length of space in feet"),
    width_ft: float = Form(..., gt=0, description="Width of space in feet"),
    sunlight_hrs: float = Form(..., ge=0, le=14, description="Daily sunlight hours"),
    location: str = Form(..., description="City name (e.g., Chennai, Coimbatore, Ooty)"),
    budget_inr: float = Form(..., gt=0, description="Available budget in INR"),
    water_availability: str = Form("Medium", description="Low, Medium, or High"),
    experience: str = Form("Beginner", description="Beginner or Experienced"),
    user_id: str = Form(None, description="Optional Firebase User ID to save the plan"),
):
    temp_file_path = None
    try:
        ext = os.path.splitext(image.filename)[1] or ".png"
        temp_file_path = os.path.join(TEMP_UPLOAD_DIR, f"{uuid.uuid4()}{ext}")
        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(image.file, buffer)

        plan = farming_agent.generate_farming_plan(
            image_path=temp_file_path,
            length_ft=length_ft,
            width_ft=width_ft,
            sunlight_hrs=sunlight_hrs,
            location=location,
            budget_inr=budget_inr,
            water_availability=water_availability,
            experience=experience,
        )

        # Save generated plan to Firebase Firestore if db is available and user_id is provided
        if db is not None and user_id:
            plan_record = {
                "user_id": user_id,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "plan": plan,
            }
            _, doc_ref = db.collection("farming_plans").add(plan_record)
            plan["firebase_plan_id"] = doc_ref.id

        return plan

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)