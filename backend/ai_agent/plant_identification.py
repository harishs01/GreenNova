import io
from pathlib import Path

import requests
from dotenv import dotenv_values
from PIL import Image, ImageOps


# ==========================================
# LOAD BACKEND ENV FILE
# ==========================================

BASE_DIR = Path(__file__).resolve().parents[1]

ENV_PATH = BASE_DIR / ".env"

config = dotenv_values(
    ENV_PATH,
    encoding="utf-8-sig"
)


class PlantIdentificationEngine:

    API_URL = "https://my-api.plantnet.org/v2/identify/all"

    MIN_CONFIDENCE = 0.70

    MAX_IMAGE_BYTES = 10 * 1024 * 1024

    MAX_IMAGE_PIXELS = 20_000_000

    def __init__(self):

        self.api_key = (
            config.get("PLANTNET_API_KEY") or ""
        ).strip()

    # ==========================================
    # PREPARE IMAGE
    # ==========================================

    def prepare_image(self, image_bytes):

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

            image.thumbnail((1600, 1600))

            buffer = io.BytesIO()

            image.save(
                buffer,
                format="JPEG",
                quality=90
            )

        return buffer.getvalue()

    # ==========================================
    # IDENTIFY PLANT
    # ==========================================

    def identify(self, image_bytes):

        if not self.api_key:

            return {
                "success": False,
                "status": "configuration_error",
                "message": "PlantNet API key missing",
                "env_exists": ENV_PATH.exists()
            }

        try:

            image = self.prepare_image(image_bytes)

        except Exception:

            return {
                "success": False,
                "status": "invalid_image",
                "message": "Invalid or unsupported image"
            }

        # ==========================================
        # API REQUEST
        # ==========================================

        params = {
            "api-key": self.api_key,
            "lang": "en",
            "nb-results": 5,
            "include-related-images": "false"
        }

        files = {
            "images": (
                "plant.jpg",
                image,
                "image/jpeg"
            )
        }

        data = {
            "organs": "auto"
        }

        try:

            response = requests.post(
                self.API_URL,
                params=params,
                files=files,
                data=data,
                timeout=30
            )

        except requests.Timeout:

            return {
                "success": False,
                "status": "timeout",
                "message": "PlantNet request timed out"
            }

        except requests.RequestException:

            return {
                "success": False,
                "status": "connection_error",
                "message": "PlantNet service unavailable"
            }

        # ==========================================
        # API ERROR HANDLING
        # ==========================================

        if response.status_code in (401, 403):

            return {
                "success": False,
                "status": "authentication_error",
                "message": "Invalid API key or access denied"
            }

        if response.status_code == 404:

            return {
                "success": False,
                "status": "plant_not_found",
                "message": "Unable to identify a plant"
            }

        if response.status_code == 429:

            return {
                "success": False,
                "status": "quota_exceeded",
                "message": "PlantNet request limit reached"
            }

        if response.status_code != 200:

            return {
                "success": False,
                "status": "api_error",
                "status_code": response.status_code,
                "message": "PlantNet identification failed"
            }

        # ==========================================
        # PARSE RESPONSE
        # ==========================================

        try:

            result = response.json()

        except ValueError:

            return {
                "success": False,
                "status": "api_error",
                "message": "Invalid API response"
            }

        predictions = result.get("results", [])

        if not predictions:

            return {
                "success": False,
                "status": "unknown_plant",
                "message": "No plant species identified"
            }

        predictions.sort(
            key=lambda item: item.get("score", 0),
            reverse=True
        )

        # ==========================================
        # EXTRACT PLANT INFORMATION
        # ==========================================

        top_predictions = []

        for item in predictions:

            species = item.get("species", {})

            scientific_name = species.get(
                "scientificNameWithoutAuthor", ""
            )

            common_names = species.get(
                "commonNames", []
            ) or []

            plant_name = (
                common_names[0]
                if common_names
                else scientific_name
            )

            family = species.get("family") or {}

            top_predictions.append({

                "plant_name": plant_name,

                "scientific_name": scientific_name,

                "common_names": common_names,

                "family": family.get(
                    "scientificNameWithoutAuthor"
                ),

                "confidence": round(
                    item.get("score", 0) * 100,
                    2
                )
            })

        # ==========================================
        # BEST PREDICTION
        # ==========================================

        best = top_predictions[0]

        score = predictions[0].get("score", 0)

        status = (
            "identified"
            if score >= self.MIN_CONFIDENCE
            else "uncertain"
        )

        message = (
            "Plant identified successfully"
            if status == "identified"
            else "Low confidence. Upload a clearer plant image."
        )

        # ==========================================
        # FINAL RESPONSE
        # ==========================================

        return {

            "success": True,

            "status": status,

            "provider": "Pl@ntNet",

            "plant_name": best["plant_name"],

            "scientific_name": best["scientific_name"],

            "family": best["family"],

            "confidence": best["confidence"],

            "common_names": best["common_names"],

            "predicted_organs": result.get(
                "predictedOrgans", []
            ),

            "top_predictions": top_predictions,

            "remaining_requests": result.get(
                "remainingIdentificationRequests"
            ),

            "message": message
        }


# ==========================================
# SINGLETON INSTANCE
# ==========================================

plant_identifier = PlantIdentificationEngine()