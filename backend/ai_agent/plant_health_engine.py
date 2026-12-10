import logging

from concurrent.futures import ThreadPoolExecutor

from ai_agent.plant_identification import plant_identifier
from ai_agent.disease_engine import disease_engine


logger = logging.getLogger(__name__)


class PlantHealthEngine:

    SPECIES_MAPPING = {

        "solanum lycopersicum": "Tomato",

        "solanum tuberosum": "Potato",

        "capsicum annuum": "Bell Pepper"
    }

    MIN_LEAF_CONFIDENCE = 0.60

    # ==========================================
    # SAFE PLANT IDENTIFICATION
    # ==========================================

    def identify_plant(self, image_bytes):

        try:

            return plant_identifier.identify(
                image_bytes
            )

        except Exception:

            logger.exception(
                "Plant identification failed"
            )

            return {
                "success": False,
                "status": "identification_error",
                "message": "Plant identification unavailable"
            }

    # ==========================================
    # SAFE DISEASE PREDICTION
    # ==========================================

    def detect_disease(self, image_bytes):

        try:

            return disease_engine.predict(
                image_bytes
            )

        except Exception:

            logger.exception(
                "Disease prediction failed"
            )

            return {
                "success": False,
                "status": "disease_engine_error",
                "message": "Disease prediction failed"
            }

    # ==========================================
    # CHECK LEAF IMAGE
    # ==========================================

    def is_leaf_image(self, identification):

        organs = identification.get(
            "predicted_organs", []
        ) or []

        for organ in organs:

            if (
                organ.get("organ") == "leaf"
                and organ.get("score", 0)
                >= self.MIN_LEAF_CONFIDENCE
            ):

                return True

        return False

    # ==========================================
    # MAIN PLANT HEALTH ANALYSIS
    # ==========================================

    def analyze(self, image_bytes):

        # Both engines run independently.
        # PlantNet cannot block disease prediction.

        with ThreadPoolExecutor(max_workers=2) as executor:

            identification_future = executor.submit(
                self.identify_plant,
                image_bytes
            )

            disease_future = executor.submit(
                self.detect_disease,
                image_bytes
            )

            identification = identification_future.result()

            disease_result = disease_future.result()

        identification_success = identification.get(
            "success", False
        )

        disease_success = disease_result.get(
            "success", False
        )

        scientific_name = identification.get(
            "scientific_name", ""
        ) or ""

        identified_crop = self.SPECIES_MAPPING.get(
            scientific_name.strip().lower()
        )

        predicted_crop = disease_result.get(
            "predicted_crop"
        )

        plant_name = (
            identification.get("plant_name")
            or predicted_crop
            or "Unknown plant"
        )

        identification_reliable = (
            identification_success
            and identification.get("status") == "identified"
        )

        leaf_detected = self.is_leaf_image(
            identification
        )

        crop_match = (

            identified_crop == predicted_crop

            if identified_crop and predicted_crop

            else None
        )

        # ==========================================
        # BASE RESPONSE
        # ==========================================

        result = {

            "success": (
                identification_success or disease_success
            ),

            "plant_name": plant_name,

            "scientific_name": scientific_name,

            "identification_confidence": identification.get(
                "confidence"
            ),

            "predicted_crop": predicted_crop,

            "candidate_disease": disease_result.get(
                "candidate_disease"
            ),

            "disease": None,

            "disease_confidence": disease_result.get(
                "confidence"
            ),

            "disease_supported": (
                identified_crop is not None
            ),

            "leaf_detected": leaf_detected,

            "crop_match": crop_match,

            "identification": identification,

            "disease_analysis": disease_result,

            "warnings": [],

            "models_used": [],

            "disclaimer": (
                "AI-based preliminary assessment. "
                "Verify the condition before treatment."
            )
        }

        if identification_success:

            result["models_used"].append(
                "Pl@ntNet"
            )

        if disease_success:

            result["models_used"].append(
                "EfficientNetB0-V3"
            )

        # ==========================================
        # DISEASE ENGINE FAILURE
        # ==========================================

        if not disease_success:

            result["status"] = "disease_analysis_failed"

            result["message"] = disease_result.get(
                "message"
            )

            return result

        # ==========================================
        # VALIDATE IDENTIFICATION
        # ==========================================

        if not identification_reliable:

            result["warnings"].append(
                "Plant species could not be reliably verified."
            )

        # ==========================================
        # UNSUPPORTED PLANT SPECIES
        # ==========================================

        if identification_reliable and identified_crop is None:

            result["status"] = "unsupported_crop"

            result["message"] = (
                "Plant identified, but the disease model "
                "is not trained for this species."
            )

            result["warnings"].append(
                "Disease candidates must not be treated "
                "as valid diagnoses for this crop."
            )

            return result

        # ==========================================
        # CHECK SPECIES MATCH
        # ==========================================

        if crop_match is False:

            result["warnings"].append(
                "PlantNet and disease model disagree "
                "about the crop species."
            )

        # ==========================================
        # CHECK LEAF IMAGE
        # ==========================================

        if not leaf_detected:

            result["warnings"].append(
                "A leaf image could not be reliably verified. "
                "Upload a close-up image of the affected leaf."
            )

        # ==========================================
        # PEPPER VARIETY VALIDATION
        # ==========================================

        pepper_variety_uncertain = (
            scientific_name.strip().lower()
            == "capsicum annuum"
        )

        if pepper_variety_uncertain:

            result["warnings"].append(
                "The model is trained on bell pepper. "
                "Other pepper varieties are not validated."
            )

        # ==========================================
        # FINAL RELIABILITY CHECK
        # ==========================================

        reliable = (

            identification_reliable

            and crop_match is True

            and leaf_detected

            and not pepper_variety_uncertain

            and disease_result.get("status") in {
                "healthy",
                "possible_disease"
            }
        )

        if reliable:

            result["status"] = disease_result.get(
                "status"
            )

            result["disease"] = disease_result.get(
                "disease"
            )

            result["message"] = disease_result.get(
                "message"
            )

        else:

            result["status"] = "uncertain"

            result["message"] = (
                "Disease prediction completed. "
                "A candidate condition is available, "
                "but additional verification is required."
            )

        return result


plant_health_engine = PlantHealthEngine()