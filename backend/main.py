from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from firebase_config import db

app = FastAPI(title="GreenNova - AGRILOOP AI")

# Frontend and Backend Connection
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# Backend Connection Test
@app.get("/")
def home():
    return {
        "project": "AGRILOOP AI",
        "team": "GreenNova",
        "status": "Backend Connected Successfully"
    }


# Store Data in Firebase
@app.post("/test")
def save_data():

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

    doc = db.collection("test").document("connection").get()

    return doc.to_dict()