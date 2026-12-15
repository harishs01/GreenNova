
import os
import json
import re

from ai_agent.modules.vision import BalconyVisionAnalyzer
from ai_agent.modules.weather import get_live_weather
from ai_agent.modules.ml_scorer import CropSuitabilityML
from ai_agent.modules.optimizer import FarmingLayoutOptimizer


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

GUIDES_PATH = os.path.join(
    BASE_DIR, "data", "guides.json"
)


# Alternative crop names for existing cultivation guides
CROP_ALIASES = {
    "chilli": "green chilli",
    "green chili": "green chilli",
    "chili": "green chilli",
    "milagai": "green chilli",
    "palak": "spinach",
    "vendakkai": "okra",
    "bhindi": "okra",
    "eggplant": "brinjal",
    "kathirikai": "brinjal",
    "methi": "fenugreek",
    "vendhayam": "fenugreek",
    "keerai": "amaranthus",
    "pudina": "mint",
    "mullangi": "radish",
    "poondu": "garlic",
    "lemongrass": "lemon grass",
}


class UrbanFarmingAgent:

    def __init__(self):

        self.vision = BalconyVisionAnalyzer()
        self.ml_scorer = CropSuitabilityML()
        self.optimizer = FarmingLayoutOptimizer()

        # Load cultivation guide dataset
        with open(GUIDES_PATH, "r", encoding="utf-8") as f:
            self.guides = json.load(f)

        # Create normalized guide lookup
        self.guide_lookup = {}

        for crop_name, guide in self.guides.items():

            normalized_name = self.normalize_crop_name(
                crop_name
            )

            self.guide_lookup[normalized_name] = guide

        print(
            f"Loaded {len(self.guides)} cultivation guides"
        )

    @staticmethod
    def normalize_crop_name(crop_name):

        name = str(crop_name).strip().lower()

        # Remove variety name
        # Tomato - CO 3 (Marutham) -> tomato
        name = name.split(" - ", 1)[0]

        # Remove alternative names inside brackets
        # Brinjal (Kathirikai) -> brinjal
        name = re.sub(r"\([^)]*\)", "", name)

        # Remove extra spaces
        name = re.sub(r"\s+", " ", name).strip()

        # Handle alternative crop names
        name = CROP_ALIASES.get(name, name)

        return name

    def get_crop_guide(self, crop_name):

        crop_name = str(crop_name).strip()

        # 1. Exact variety name match
        if crop_name in self.guides:
            return self.guides[crop_name]

        # 2. Base crop name match
        base_crop = crop_name.split(" - ", 1)[0].strip()

        if base_crop in self.guides:
            return self.guides[base_crop]

        # 3. Normalized name and alias matching
        normalized_name = self.normalize_crop_name(
            crop_name
        )

        if normalized_name in self.guide_lookup:
            return self.guide_lookup[normalized_name]

        # 4. Missing cultivation guide
        print(
            f"[WARNING] Cultivation guide not found: "
            f"{crop_name}"
        )

        return None

    def generate_farming_plan(
        self,
        image_path: str,
        length_ft: float,
        width_ft: float,
        sunlight_hrs: float,
        location: str,
        budget_inr: float,
        water_availability: str,
        experience: str
    ) -> dict:

        # ==========================================
        # 1. IMAGE AND SPACE ANALYSIS
        # OpenCV + YOLOv8
        # ==========================================

        space_info = self.vision.analyze_image(
            image_path,
            length_ft,
            width_ft
        )

        # ==========================================
        # 2. WEATHER AND ENVIRONMENTAL ANALYSIS
        # Open-Meteo API
        # ==========================================

        weather_info = get_live_weather(location)

        # ==========================================
        # 3. ML CROP RECOMMENDATION
        # Random Forest Regressor
        # ==========================================

        recommended_crops = self.ml_scorer.recommend(
            user_sun_hrs=sunlight_hrs,
            weather=weather_info,
            water_avail=water_availability,
            experience=experience,
            top_k=5
        )

        # ==========================================
        # 4. SMART LAYOUT AND BUDGET OPTIMIZATION
        # Google OR-Tools
        # ==========================================

        optimization_result = (
            self.optimizer.optimize_layout_and_budget(
                usable_area_sqft=space_info[
                    "usable_farming_area_sqft"
                ],
                budget_inr=budget_inr,
                top_crops=recommended_crops
            )
        )

        # ==========================================
        # 5. CULTIVATION GUIDE GENERATION
        # Supports crop varieties and aliases
        # ==========================================

        cultivation_guides = {}

        # Include all recommended crops
        # and crops present in the optimized layout

        all_crops = (
            recommended_crops
            + optimization_result["layout_plan"]
        )

        for item in all_crops:

            crop_name = item["crop_name"]

            # Avoid duplicate guides
            if crop_name in cultivation_guides:
                continue

            guide = self.get_crop_guide(crop_name)

            if guide is not None:

                # Preserve the original variety name
                # for frontend selected-crop filtering

                cultivation_guides[crop_name] = guide

                print(
                    f"[SUCCESS] Guide found: {crop_name}"
                )

        print(
            f"Generated {len(cultivation_guides)} "
            f"cultivation guides"
        )

        # ==========================================
        # 6. FINAL RESPONSE
        # ==========================================

        return {
            "agent_name": (
                "Intelligent Urban Farming Advisor"
            ),

            "space_analysis": space_info,

            "weather_analysis": weather_info,

            "crop_recommendations": recommended_crops,

            "smart_layout": optimization_result[
                "layout_plan"
            ],

            "materials_recommendation": (
                optimization_result["materials_needed"]
            ),

            "cost_estimation": optimization_result[
                "cost_estimation"
            ],

            "yield_estimation": optimization_result[
                "yield_estimation"
            ],

            "cultivation_and_organic_guidance": (
                cultivation_guides
            ),

            "disclaimer": (
                "Space dimensions and sunlight hours "
                "are based on user input; cost and "
                "yield values are estimates."
            )
        }
