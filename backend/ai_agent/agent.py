
import os
import json

from ai_agent.modules.vision import BalconyVisionAnalyzer
from ai_agent.modules.weather import get_live_weather
from ai_agent.modules.ml_scorer import CropSuitabilityML
from ai_agent.modules.optimizer import FarmingLayoutOptimizer


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GUIDES_PATH = os.path.join(BASE_DIR, "data", "guides.json")


class UrbanFarmingAgent:

    def __init__(self):

        self.vision = BalconyVisionAnalyzer()
        self.ml_scorer = CropSuitabilityML()
        self.optimizer = FarmingLayoutOptimizer()

        with open(GUIDES_PATH, "r", encoding="utf-8") as f:
            self.guides = json.load(f)

    def generate_farming_plan(
        self,
        image_path: str,
        length_ft: float,
        width_ft: float,
        sunlight_hrs: float,
        location_id: str,
        budget_inr: float,
        water_availability: str,
        experience: str
    ) -> dict:

        # 1. Weather & Environmental Analysis

        weather_info = get_live_weather(location_id)

        # 2. Image & Space Analysis

        space_info = self.vision.analyze_image(
            image_path,
            length_ft,
            width_ft
        )

        # 3. Crop Recommendation & Suitability Scoring

        recommended_crops = self.ml_scorer.recommend(
            user_sun_hrs=sunlight_hrs,
            weather=weather_info,
            water_avail=water_availability,
            experience=experience,
            top_k=5
        )

        # 4. Smart Layout, Cost & Yield Optimization

        optimization_result = (
            self.optimizer.optimize_layout_and_budget(
                usable_area_sqft=space_info[
                    "usable_farming_area_sqft"
                ],
                budget_inr=budget_inr,
                top_crops=recommended_crops
            )
        )

        # 5. Organic Cultivation Guidance

        cultivation_guides = {}

        for item in optimization_result["layout_plan"]:

            crop_name = item["crop_name"]

            if crop_name in self.guides:

                cultivation_guides[crop_name] = (
                    self.guides[crop_name]
                )

        return {
            "agent_name": "Intelligent Urban Farming Advisor",
            "space_analysis": space_info,
            "weather_analysis": weather_info,
            "crop_recommendations": recommended_crops,
            "smart_layout": optimization_result["layout_plan"],
            "materials_recommendation": optimization_result["materials_needed"],
            "cost_estimation": optimization_result["cost_estimation"],
            "yield_estimation": optimization_result["yield_estimation"],
            "cultivation_and_organic_guidance": cultivation_guides,
            "disclaimer": "Space dimensions and sunlight hours are based on user input; cost and yield values are estimates."
        }
