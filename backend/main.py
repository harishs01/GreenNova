from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from firebase_config import db
from routes import auth, users


app = FastAPI(
    title="GreenNova - AGRILOOP AI",
    version="2.0.0"
)


# FRONTEND BACKEND CONNECTION

app.add_middleware(

    CORSMiddleware,

    allow_origins=[
        "http://localhost:5173"
    ],

    allow_credentials=True,

    allow_methods=["*"],

    allow_headers=["*"]

)


# REGISTER API ROUTERS

app.include_router(auth.router)

app.include_router(users.router)


# BACKEND CONNECTION TEST

@app.get("/")
def home():

    return {

        "project": "AGRILOOP AI",

        "team": "GreenNova",

        "status": "Backend Connected Successfully"

    }


# STORE DATA IN FIREBASE

@app.post("/test")
def save_data():

    data = {

        "project": "AGRILOOP AI",

        "team": "GreenNova",

        "status": "Firebase Connected"

    }

    db.collection("test").document("connection").set(data)

    return data


# RETRIEVE DATA FROM FIREBASE

@app.get("/test")
def get_data():

    doc = (
        db.collection("test")
        .document("connection")
        .get()
    )

    return doc.to_dict()