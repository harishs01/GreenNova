import io
import threading
from pathlib import Path

import torch
import torch.nn as nn

from torchvision import models, transforms
from PIL import Image, ImageOps


BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_PATH = BASE_DIR / "models" / "plant_disease_v3.pth"


class DiseaseEngine:

    CONFIDENCE_THRESHOLD = 0.85
    MARGIN_THRESHOLD = 0.20

    MAX_IMAGE_BYTES = 10 * 1024 * 1024
    MAX_IMAGE_PIXELS = 20_000_000

    SUPPORTED_CROPS = {
        "tomato": "Tomato",
        "potato": "Potato",
        "bell pepper": "Pepper,_bell",
        "capsicum": "Pepper,_bell",
        "pepper": "Pepper,_bell"
    }

    def __init__(self):

        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        self.model = None
        self.class_names = []
        self.transform = None

        self.load_lock = threading.Lock()
        self.prediction_lock = threading.Lock()

    # ==========================================
    # LOAD TRAINED V3 MODEL
    # ==========================================

    def load_model(self):

        with self.load_lock:

            if self.model is not None:
                return

            if not MODEL_PATH.exists():
                raise FileNotFoundError(
                    f"Model not found: {MODEL_PATH}"
                )

            checkpoint = torch.load(
                MODEL_PATH,
                map_location=self.device,
                weights_only=True
            )

            self.class_names = checkpoint["class_names"]

            image_size = checkpoint.get("image_size", 224)

            model = models.efficientnet_b0(
                weights=None
            )

            in_features = model.classifier[1].in_features

            model.classifier = nn.Sequential(
                nn.Dropout(0.3),
                nn.Linear(
                    in_features,
                    len(self.class_names)
                )
            )

            model.load_state_dict(
                checkpoint["model_state_dict"]
            )

            model = model.to(self.device)

            model.eval()

            self.transform = transforms.Compose([

                transforms.Resize(
                    (image_size, image_size)
                ),

                transforms.ToTensor(),

                transforms.Normalize(
                    mean=[0.485, 0.456, 0.406],
                    std=[0.229, 0.224, 0.225]
                )
            ])

            self.model = model

            print("V3 Disease Model Loaded Successfully")
            print("Device:", self.device)
            print("Total Classes:", len(self.class_names))

    # ==========================================
    # IMAGE PREPROCESSING
    # ==========================================

    def preprocess_image(self, image_bytes):

        if not image_bytes:
            raise ValueError("Empty image")

        if len(image_bytes) > self.MAX_IMAGE_BYTES:
            raise ValueError("Image exceeds 10 MB")

        with Image.open(io.BytesIO(image_bytes)) as img:

            if img.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Unsupported image format")

            if img.width * img.height > self.MAX_IMAGE_PIXELS:
                raise ValueError("Image resolution too large")

            if img.width < 64 or img.height < 64:
                raise ValueError("Image resolution too small")

            image = ImageOps.exif_transpose(img)

            image = image.convert("RGB")

        image = self.transform(image)

        return image.unsqueeze(0).to(self.device)

    # ==========================================
    # FORMAT CLASS NAME
    # ==========================================

    def format_class(self, class_name):

        crop, disease = class_name.split("___", 1)

        if crop == "Pepper,_bell":
            crop = "Bell Pepper"

        disease = disease.replace("_", " ").strip()

        return crop, disease

    # ==========================================
    # AUTOMATIC DISEASE PREDICTION
    # ==========================================

    def predict(self, image_bytes, crop_name=None):

        self.load_model()

        image = self.preprocess_image(image_bytes)

        with self.prediction_lock:

            with torch.inference_mode():

                outputs = self.model(image)

                probabilities = torch.softmax(
                    outputs,
                    dim=1
                )[0].cpu()

        predictions = []

        for index, class_name in enumerate(self.class_names):

            crop, disease = self.format_class(class_name)

            predictions.append({

                "class_name": class_name,

                "crop": crop,

                "disease": disease,

                "probability": float(
                    probabilities[index]
                )
            })

        predictions.sort(
            key=lambda item: item["probability"],
            reverse=True
        )

        # Optional crop filtering.
        # By default, all 15 classes are considered.

        if crop_name:

            normalized = self.SUPPORTED_CROPS.get(
                crop_name.strip().lower()
            )

            if normalized is None:

                return {
                    "success": False,
                    "status": "unsupported_crop",
                    "message": "Crop is not supported"
                }

            predictions = [

                item for item in predictions

                if item["class_name"].startswith(
                    normalized + "___"
                )
            ]

        if not predictions:

            raise RuntimeError("No matching model classes")

        best = predictions[0]

        second_probability = (
            predictions[1]["probability"]
            if len(predictions) > 1
            else 0.0
        )

        confidence = best["probability"]

        margin = confidence - second_probability

        # ==========================================
        # PREDICTION RELIABILITY
        # ==========================================

        uncertain = (
            confidence < self.CONFIDENCE_THRESHOLD
            or margin < self.MARGIN_THRESHOLD
        )

        is_healthy = best["disease"].lower() == "healthy"

        if uncertain:

            status = "uncertain"

            message = (
                "A candidate condition was detected, "
                "but prediction reliability is low."
            )

        elif is_healthy:

            status = "healthy"

            message = "The uploaded leaf appears healthy."

        else:

            status = "possible_disease"

            message = (
                f"Possible {best['disease']} detected."
            )

        # ==========================================
        # TOP 5 PREDICTIONS
        # ==========================================

        top_predictions = []

        for item in predictions[:5]:

            top_predictions.append({

                "class_name": item["class_name"],

                "crop": item["crop"],

                "disease": item["disease"],

                "confidence": round(
                    item["probability"] * 100, 2
                )
            })

        # ==========================================
        # FINAL RESULT
        # ==========================================

        return {

            "success": True,

            "model": "EfficientNetB0-V3",

            "framework": "PyTorch",

            "status": status,

            "predicted_crop": best["crop"],

            "crop": best["crop"],

            "prediction": best["class_name"],

            "candidate_disease": best["disease"],

            "disease": (
                None if uncertain
                else best["disease"]
            ),

            "confidence": round(
                confidence * 100, 2
            ),

            "prediction_margin": round(
                margin * 100, 2
            ),

            "is_healthy": (
                None if uncertain
                else is_healthy
            ),

            "top_predictions": top_predictions,

            "message": message,

            "disclaimer": (
                "Preliminary AI prediction. "
                "The model supports only trained crops "
                "and cannot confirm a diagnosis."
            )
        }

    # ==========================================
    # SUPPORTED CROPS
    # ==========================================

    def get_supported_crops(self):

        return [
            "Tomato",
            "Potato",
            "Bell Pepper"
        ]


disease_engine = DiseaseEngine()