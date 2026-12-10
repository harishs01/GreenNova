from datetime import datetime, timezone
import math

from ai_agent.knowledge_engine import knowledge_engine
from ai_agent.reasoning_engine import reasoning_engine


class TreatmentAgent:

    SECTIONS = [

        "possible_causes",
        "symptoms",
        "immediate_actions",
        "organic_management",
        "prevention",
        "monitoring_plan",
        "daily_care_schedule"

    ]


    def __init__(self):

        self.knowledge = knowledge_engine

        self.reasoning = reasoning_engine


    def validate_sources(self, result, knowledge):

        valid_ids = set(
            range(1, len(knowledge) + 1)
        )

        for section in self.SECTIONS:

            items = result.get(section, [])

            validated = []

            if not isinstance(items, list):
                items = []

            for item in items:

                if not isinstance(item, dict):
                    continue

                advice = item.get("advice", "")

                if not isinstance(advice, str):
                    continue

                advice = advice.strip()

                source_ids = item.get(
                    "source_ids", []
                )

                if not isinstance(source_ids, list):
                    continue

                source_ids = [

                    source_id

                    for source_id in source_ids

                    if type(source_id) is int
                    and source_id in valid_ids

                ]

                if advice and source_ids:

                    validated.append({

                        "advice": advice,

                        "source_ids": sorted(
                            set(source_ids)
                        )

                    })

            result[section] = validated

        return result


    def format_references(self, knowledge):

        references = []

        for number, item in enumerate(
            knowledge,
            start=1
        ):

            references.append({

                "source_id": number,

                "document": item["source"],

                "page": item["page"],

                "category": item.get("category"),

                "similarity": item.get("similarity"),

                "rerank_score": item.get(
                    "rerank_score"
                )

            })

        return references


    def generate_plan(
        self,
        crop_name,
        disease_name,
        confidence=0,
        plant_details=None
    ):

        crop_name = crop_name.strip()

        disease_name = disease_name.strip()

        confidence = float(confidence)

        if not crop_name or not disease_name:

            raise ValueError(
                "Crop and disease are required."
            )

        if not math.isfinite(confidence):

            raise ValueError(
                "Invalid confidence score."
            )

        if not 0 <= confidence <= 100:

            raise ValueError(
                "Confidence must be between 0 and 100."
            )

        base_result = {

            "crop_name": crop_name,

            "predicted_disease": disease_name,

            "prediction_confidence": confidence,

            "generated_at": datetime.now(
                timezone.utc
            ).isoformat(),

            "agent": "GreenNova AI Treatment Agent",
            "report_version": 2,

            "models_used": [

                "Sentence Transformer",

                "FAISS",

                "BM25",

                "Cross-Encoder",

                self.reasoning.model_name

            ],

            "disclaimer": (
                "AI-generated agricultural guidance. "
                "The disease prediction is not a "
                "confirmed diagnosis."
            )

        }


        # Healthy plant

        if disease_name.lower() == "healthy":

            return {

                **base_result,

                "success": True,

                "status": "healthy_prediction",

                "summary": (
                    "The model predicts a healthy plant. "
                    "Disease-specific treatment is not "
                    "recommended from this result."
                ),

                "references": []

            }


        # Retrieve agricultural evidence

        print(
            f"Retrieving knowledge for "
            f"{crop_name} - {disease_name}"
        )

        knowledge = (
            self.knowledge.get_disease_knowledge(
                crop_name,
                disease_name
            )
        )


        # No matching evidence

        if not knowledge:

            return {

                **base_result,

                "success": False,

                "status": "insufficient_knowledge",

                "summary": (
                    "No matching agricultural evidence "
                    "was found for this crop and disease."
                ),

                "references": []

            }


        context = self.knowledge.build_context(
            knowledge
        )


        # Generate treatment using Gemini

        print("Generating treatment reasoning...")

        result = self.reasoning.generate_treatment(

            crop_name=crop_name,

            disease_name=disease_name,

            confidence=confidence,

            knowledge_context=context,

            plant_details=plant_details

        )


        # Validate reference IDs

        result = self.validate_sources(
            result,
            knowledge
        )

        references = self.format_references(
            knowledge
        )

        evidence_sufficient = (
            result.get("evidence_sufficient") is True
        )

        has_management = any(

            result.get(section)

            for section in [

                "immediate_actions",

                "organic_management",

                "prevention"

            ]

        )


        if not has_management:

            return {

                **base_result,

                "success": False,

                "status": "insufficient_knowledge",

                "summary": (
                    "Retrieved evidence is insufficient "
                    "for a disease-specific treatment plan."
                ),

                "references": references

            }


        # Keep evidence-backed low-risk care; never promote a candidate to diagnosis.
        status = "conditional_care" if confidence < 85 or not evidence_sufficient else "treatment_generated"
        if confidence < 85:
            result["summary"] = (
                f"{disease_name} is a possible condition, not a confirmed diagnosis. "
                "Follow the low-risk care steps below to reduce potential spread."
            )

        return {

            **result,

            **base_result,

            "success": True,

            "status": status,

            "retrieved_chunks": len(knowledge),

            "references": references

        }


treatment_agent = TreatmentAgent()
