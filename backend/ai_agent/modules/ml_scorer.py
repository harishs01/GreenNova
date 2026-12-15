import os
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestRegressor

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CROPS_CSV = os.path.join(BASE_DIR, "data", "crops.csv")

WATER_MAP = {"Low": 1, "Medium": 2, "High": 3}
EXP_MAP = {
    "Beginner": 1,
    "Intermediate": 2,
    "Experienced": 3
}

class CropSuitabilityML:
    def __init__(self, crops_csv_path: str = DEFAULT_CROPS_CSV):
        self.df = pd.read_csv(crops_csv_path)
        self.model = RandomForestRegressor(n_estimators=100, random_state=42)
        self._train_model()

    def _compute_ground_truth_score(self, row, sun_hrs, max_temp, min_temp, water_lvl, exp_lvl):
        score = 100.0

        # 1. Sunlight penalty if user has less sun than crop needs
        if sun_hrs < row["min_sunlight_hrs"]:
            score -= (row["min_sunlight_hrs"] - sun_hrs) * 18.0
        else:
            score += min((sun_hrs - row["min_sunlight_hrs"]) * 2.0, 5.0)

        # 2. Live Weather Temperature match (from Open-Meteo)
        if max_temp > row["max_temp_c"]:
            score -= (max_temp - row["max_temp_c"]) * 8.0
        if min_temp < row["min_temp_c"]:
            score -= (row["min_temp_c"] - min_temp) * 6.0

        # 3. Water availability match
        crop_water = WATER_MAP[row["water_need"]]
        if water_lvl < crop_water:
            score -= (crop_water - water_lvl) * 20.0

        # 4. Experience match
        crop_exp = EXP_MAP[row["difficulty"]]
        if exp_lvl < crop_exp:
            score -= 15.0

        return max(0.0, min(100.0, score))

    def _train_model(self):
        """Generates training scenarios from crops.csv and fits RandomForestRegressor."""
        rng = np.random.default_rng(42)
        X, y = [], []

        for _, row in self.df.iterrows():
            for _ in range(120):
                sun_hrs = rng.uniform(1.0, 9.0)
                max_temp = rng.uniform(18.0, 42.0)
                min_temp = max_temp - rng.uniform(5.0, 12.0)
                water_lvl = rng.integers(1, 4)
                exp_lvl = rng.integers(1, 4)

                features = [
                    sun_hrs - row["min_sunlight_hrs"],
                    row["max_temp_c"] - max_temp,
                    min_temp - row["min_temp_c"],
                    water_lvl - WATER_MAP[row["water_need"]],
                    exp_lvl - EXP_MAP[row["difficulty"]]
                ]
                target = self._compute_ground_truth_score(
                    row, sun_hrs, max_temp, min_temp, water_lvl, exp_lvl
                )
                X.append(features)
                y.append(target)

        self.model.fit(np.array(X), np.array(y))

    def recommend(self, user_sun_hrs: float, weather: dict, water_avail: str, experience: str, top_k: int = 5) -> list:
        water_lvl = WATER_MAP.get(water_avail, 2)
        exp_lvl = EXP_MAP.get(experience, 1)
        max_temp = weather["avg_max_temp_c"]
        min_temp = weather["avg_min_temp_c"]

        results = []
        for _, row in self.df.iterrows():
            features = np.array([[
                user_sun_hrs - row["min_sunlight_hrs"],
                row["max_temp_c"] - max_temp,
                min_temp - row["min_temp_c"],
                water_lvl - WATER_MAP[row["water_need"]],
                exp_lvl - EXP_MAP[row["difficulty"]]
            ]])
            pred_score = round(float(self.model.predict(features)[0]), 1)

            reasons = []
            if user_sun_hrs >= row["min_sunlight_hrs"]:
                reasons.append(f"Gets enough sunlight ({user_sun_hrs}h vs {row['min_sunlight_hrs']}h required)")
            else:
                reasons.append(f"Needs {row['min_sunlight_hrs']}h sun (you have {user_sun_hrs}h)")

            if row["min_temp_c"] <= max_temp <= row["max_temp_c"]:
                reasons.append(f"Thrives in {weather['city']}'s {max_temp}°C weather")
            else:
                reasons.append(f"Temperature ({max_temp}°C) is slightly outside ideal {row['min_temp_c']}-{row['max_temp_c']}°C")

            results.append({
                "crop_name": row["crop_name"],
                "category": row["category"],
                "suitability_score": pred_score,
                "pot_diameter_cm": int(row["pot_diameter_cm"]),
                "plants_per_pot": int(row["plants_per_pot"]),
                "harvest_days": int(row["harvest_days"]),
                "yield_per_pot_kg": float(row["yield_per_pot_kg"]),
                "why_suitable": " | ".join(reasons)
            })

        results.sort(key=lambda x: x["suitability_score"], reverse=True)
        return results[:top_k]

if __name__ == "__main__":
    from ai_agent.modules.weather import get_live_weather
    w = get_live_weather("Chennai")
    ml = CropSuitabilityML()
    recs = ml.recommend(user_sun_hrs=5.0, weather=w, water_avail="Medium", experience="Beginner")
    print("Weather:", w)
    print("\nTop 5 Crops:")
    for r in recs:
        print(f"- {r['crop_name']}: {r['suitability_score']}% ({r['why_suitable']})")