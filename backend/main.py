import os
import shutil
import uuid
from datetime import datetime, timezone

from routes import addresses
from fastapi import (
    FastAPI,
    File,
    Form,
    UploadFile,
    HTTPException,
    Depends
)

from fastapi.middleware.cors import CORSMiddleware

from firebase_config import db

from routes import (
    auth,
    users,
    farming,
    garden,
    disease,
    treatment,
    notifications,
    locations,
    community,
    seller,
    harvest_allocation,
    marketplace,
    community_seller
)

from dependencies.auth import require_role
from ai_agent.agent import UrbanFarmingAgent

from services.location_service import (
    get_location_by_id,
    LocationNotFoundError,
    LocationServiceError
)

from ai_agent.modules.weather import WeatherServiceError


# ==========================================
# INITIALIZE FASTAPI
# ==========================================

app = FastAPI(
    title="GreenNova - AGRILOOP AI",
    version="2.1.0"
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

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


# ==========================================
# REGISTER API ROUTERS
# ==========================================

app.include_router(auth.router)

app.include_router(users.router)

app.include_router(farming.router)

app.include_router(garden.router)

app.include_router(disease.router)

app.include_router(treatment.router)

app.include_router(notifications.router)

app.include_router(locations.router)

app.include_router(addresses.router)

app.include_router(community.router)

app.include_router(seller.router)

app.include_router(community_seller.router)

app.include_router(harvest_allocation.router)

app.include_router(marketplace.router)
from routes import orders
app.include_router(orders.router)
from routes import prebooking
app.include_router(prebooking.router)
from routes import community_marketplace
app.include_router(community_marketplace.router)


# ==========================================
# INITIALIZE AI AGENT
# ==========================================

farming_agent = UrbanFarmingAgent()


# ==========================================
# TEMPORARY IMAGE UPLOAD DIRECTORY
# ==========================================

TEMP_UPLOAD_DIR = "temp_uploads"

os.makedirs(
    TEMP_UPLOAD_DIR,
    exist_ok=True
)


# ==========================================
# BACKEND CONNECTION TEST
# ==========================================

@app.get("/")
def home():

    return {

        "project": "AGRILOOP AI",

        "team": "GreenNova",

        "version": "2.1.0",

        "status": "Backend Connected Successfully",

        "firebase_connected": db is not None,

        "ai_agent": "Intelligent Urban Farming Advisor Ready",

        "garden_management": "Active",

        "multiple_garden_plans": True,

        "plant_health_engine": "Registered",

        "plant_identification": "Pl@ntNet",

        "disease_detection": "EfficientNetB0-V3",

        "automatic_crop_identification": True,

        "disease_history": "Firebase Firestore",

        # AI TREATMENT AGENT

        "treatment_agent": "Registered",

        "knowledge_engine": "Hybrid RAG",

        "retrieval_technologies": [
            "Sentence Transformer",
            "FAISS",
            "BM25",
            "Cross-Encoder"
        ],

        "reasoning_engine": "Gemini",

        "treatment_history": "Firebase Firestore",

        "source_referenced_treatment": True,

        # LOCATION MANAGEMENT

        "location_management": "Registered",

        "location_selection": "Worldwide Searchable Dropdown",

        "location_source": "Open-Meteo Geocoding API",

        "weather_source": "Open-Meteo Live API",

        "timezone_storage": True,

        # NOTIFICATION MANAGEMENT

        "notifications": "Registered"
    }


# ==========================================
# STORE TEST DATA IN FIREBASE
# ==========================================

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

    db.collection(
        "test"
    ).document(
        "connection"
    ).set(data)

    return data


# ==========================================
# RETRIEVE TEST DATA FROM FIREBASE
# ==========================================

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


# ==========================================
# INTELLIGENT URBAN FARMING ADVISOR
# ==========================================

@app.post("/analyze-balcony")
def analyze_balcony(

    image: UploadFile = File(
        ...,
        description="Upload balcony or terrace photo"
    ),

    length_ft: float = Form(
        ...,
        gt=0,
        description="Length of space in feet"
    ),

    width_ft: float = Form(
        ...,
        gt=0,
        description="Width of space in feet"
    ),

    sunlight_hrs: float = Form(
        ...,
        ge=0,
        le=14,
        description="Daily sunlight hours"
    ),

    location_id: str = Form(
        ...,
        min_length=1,
        max_length=100,
        description="Selected Open-Meteo location ID"
    ),

    budget_inr: float = Form(
        ...,
        gt=0,
        description="Available budget in INR"
    ),

    water_availability: str = Form(
        "Medium",
        description="Low, Medium, or High"
    ),

    experience: str = Form(
        "Beginner",
        description="Beginner or Experienced"
    ),

    garden_name: str = Form(
        "My Garden",
        min_length=1,
        max_length=100,
        description="Name of the garden"
    ),

    garden_type: str = Form(
        "Balcony",
        pattern="^(Balcony|Terrace|Backyard|Other)$",
        description="Type of growing space"
    ),

    current_user: dict = Depends(
        require_role("grower")
    )

):

    temp_file_path = None

    if db is None:

        raise HTTPException(
            status_code=503,
            detail="Firebase not configured"
        )

    garden_name = garden_name.strip()

    if not garden_name:

        raise HTTPException(
            status_code=400,
            detail="Garden name cannot be empty"
        )

    try:

        # ======================================
        # GET AUTHENTICATED FIREBASE USER ID
        # ======================================

        user_id = current_user["uid"]


        # ======================================
        # VALIDATE SELECTED GARDEN LOCATION
        # ======================================

        selected_location = get_location_by_id(
            location_id
        )


        # ======================================
        # CREATE TEMPORARY IMAGE
        # ======================================

        ext = os.path.splitext(
            image.filename or ""
        )[1] or ".png"

        temp_file_path = os.path.join(
            TEMP_UPLOAD_DIR,
            f"{uuid.uuid4()}{ext}"
        )

        with open(temp_file_path, "wb") as buffer:

            shutil.copyfileobj(
                image.file,
                buffer
            )


        # ======================================
        # GENERATE AI FARMING PLAN
        # ======================================

        plan = farming_agent.generate_farming_plan(

            image_path=temp_file_path,

            length_ft=length_ft,

            width_ft=width_ft,

            sunlight_hrs=sunlight_hrs,

            location_id=selected_location["location_id"],

            budget_inr=budget_inr,

            water_availability=water_availability,

            experience=experience

        )


        # ======================================
        # RETRIEVE GARDEN TIMEZONE
        # ======================================

        weather_analysis = (
            plan.get("weather_analysis") or {}
        )

        garden_timezone = (
            weather_analysis.get("timezone")
            or selected_location.get("timezone")
        )


        # ======================================
        # CREATE TIMESTAMP
        # ======================================

        created_at = datetime.now(
            timezone.utc
        ).isoformat()


        # ======================================
        # STORE USER INPUTS
        # ======================================

        inputs = {

            "length_ft": length_ft,

            "width_ft": width_ft,

            "sunlight_hrs": sunlight_hrs,

            # LOCATION DETAILS

            "location": selected_location["city"],

            "location_id": selected_location["location_id"],

            "state_id": selected_location["state_id"],

            "state": selected_location["state"],

            "district": selected_location.get(
                "district", ""
            ),

            "country": selected_location["country"],

            "country_code": selected_location["country_code"],

            "timezone": garden_timezone,

            # FARMING DETAILS

            "budget_inr": budget_inr,

            "water_availability": water_availability,

            "experience": experience
        }


        # ======================================
        # PREPARE FIRESTORE DOCUMENT
        # ======================================

        plan_record = {

            "user_id": user_id,

            "garden_name": garden_name,

            "garden_type": garden_type,

            "created_at": created_at,

            "inputs": inputs,

            "plan": plan
        }


        # ======================================
        # SAVE NEW GARDEN PLAN IN FIREBASE
        # ======================================

        _, doc_ref = db.collection(
            "farming_plans"
        ).add(plan_record)


        # ======================================
        # PREPARE FRONTEND RESPONSE
        # ======================================

        response = {

            **plan,

            "firebase_plan_id": doc_ref.id,

            "garden_name": garden_name,

            "garden_type": garden_type,

            "created_at": created_at,

            "inputs": inputs
        }


        # ======================================
        # SUCCESS LOG
        # ======================================

        print("=" * 50)

        print("Garden plan saved successfully")

        print(f"Plan ID     : {doc_ref.id}")

        print(f"Garden Name : {garden_name}")

        print(f"Garden Type : {garden_type}")

        print(f"Location ID : {selected_location['location_id']}")

        print(f"City        : {selected_location['city']}")

        print(f"State       : {selected_location['state']}")

        print(f"District    : {selected_location.get('district', '')}")

        print(f"Country     : {selected_location['country']}")

        print(f"Latitude    : {selected_location['latitude']}")

        print(f"Longitude   : {selected_location['longitude']}")

        print(f"Timezone    : {garden_timezone}")

        print("=" * 50)


        return response


    # ==========================================
    # HANDLE HTTP ERRORS
    # ==========================================

    except HTTPException:

        raise


    # ==========================================
    # HANDLE INVALID LOCATION
    # ==========================================

    except LocationNotFoundError as e:

        print(f"Location validation error: {e}")

        raise HTTPException(
            status_code=422,
            detail=str(e)
        ) from e


    # ==========================================
    # HANDLE LOCATION AND WEATHER SERVICE FAILURE
    # ==========================================

    except (WeatherServiceError, LocationServiceError) as e:

        print(f"Location or weather service error: {e}")

        raise HTTPException(
            status_code=503,
            detail=str(e)
        ) from e


    # ==========================================
    # HANDLE UNEXPECTED ERRORS
    # ==========================================

    except Exception as e:

        print(f"Farming plan error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Unable to generate or save farming plan"
        ) from e


    finally:

        # ======================================
        # REMOVE TEMPORARY IMAGE
        # ======================================

        if temp_file_path and os.path.exists(temp_file_path):

            try:

                os.remove(temp_file_path)

            except OSError as e:

                print(f"Temporary file cleanup error: {e}")
