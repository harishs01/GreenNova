import os
import shutil
import uuid
from datetime import datetime, timezone

from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from firebase_config import db
from routes import auth, users
from ai_agent.agent import UrbanFarmingAgent


# Initialize FastAPI
app = FastAPI(
    title="GreenNova - AGRILOOP AI",
    version="2.0.0"
)


# Frontend and Backend Connection
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# Register API Routers
app.include_router(auth.router)
app.include_router(users.router)


# Initialize AI Agent
farming_agent = UrbanFarmingAgent()


# Temporary Image Upload Directory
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
        "ai_agent": "Intelligent Urban Farming Advisor Ready"
    }


# Store Data in Firebase
@app.post("/test")
def save_data():

    if db is None:
        raise HTTPException(
            status_code=503,
            detail="Firebase not configured"
        )

    data = {
        "project": "AGRILOOP AI",
        "team": "GreenNova",
        "status": "Firebase Connected"
    }

    db.collection("test").document("connection").set(data)

    return data


# Retrieve Data from Firebase
@app.get("/test")
def get_data():

    if db is None:
        raise HTTPException(
            status_code=503,
            detail="Firebase not configured"
        )

    doc = (
        db.collection("test")
        .document("connection")
        .get()
    )

    return doc.to_dict()


# Intelligent Urban Farming Advisor
@app.post("/analyze-balcony")
async def analyze_balcony(
    image: UploadFile = File(
        ..., description="Upload balcony or terrace photo"
    ),
    length_ft: float = Form(
        ..., gt=0, description="Length of space in feet"
    ),
    width_ft: float = Form(
        ..., gt=0, description="Width of space in feet"
    ),
    sunlight_hrs: float = Form(
        ..., ge=0, le=14, description="Daily sunlight hours"
    ),
    location: str = Form(
        ..., description="City name"
    ),
    budget_inr: float = Form(
        ..., gt=0, description="Available budget in INR"
    ),
    water_availability: str = Form(
        "Medium", description="Low, Medium, or High"
    ),
    experience: str = Form(
        "Beginner", description="Beginner or Experienced"
    ),
    user_id: str = Form(
        None, description="Optional Firebase User ID to save the plan"
    )
):

    temp_file_path = None

    try:

        ext = os.path.splitext(image.filename)[1] or ".png"

        temp_file_path = os.path.join(
            TEMP_UPLOAD_DIR,
            f"{uuid.uuid4()}{ext}"
        )

        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(image.file, buffer)

        # Generate AI Farming Plan
        plan = farming_agent.generate_farming_plan(
            image_path=temp_file_path,
            length_ft=length_ft,
            width_ft=width_ft,
            sunlight_hrs=sunlight_hrs,
            location=location,
            budget_inr=budget_inr,
            water_availability=water_availability,
            experience=experience
        )

        # Save Plan in Firebase
        if db is not None and user_id:

            plan_record = {
                "user_id": user_id,
                "created_at": datetime.now(
                    timezone.utc
                ).isoformat(),
                "plan": plan
            }

            _, doc_ref = db.collection(
                "farming_plans"
            ).add(plan_record)

            plan["firebase_plan_id"] = doc_ref.id

        return plan

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

    finally:

        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)