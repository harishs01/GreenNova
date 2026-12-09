import os
import math
import pandas as pd
from ortools.sat.python import cp_model

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_MATERIALS_CSV = os.path.join(BASE_DIR, "data", "materials.csv")

class FarmingLayoutOptimizer:
    def __init__(self, materials_csv_path: str = DEFAULT_MATERIALS_CSV):
        self.materials_df = pd.read_csv(materials_csv_path)

    def optimize_layout_and_budget(
        self, usable_area_sqft: float, budget_inr: float, top_crops: list
    ) -> dict:
        # Convert usable sq.ft to sq.cm (1 sq.ft = 929.03 sq.cm)
        usable_area_sqcm = int(usable_area_sqft * 929.03)

        fixed_cost_inr = 330
        available_pot_budget = max(170, int(budget_inr - fixed_cost_inr))

        model = cp_model.CpModel()
        pot_vars = []

        for i, crop in enumerate(top_crops):
            # Space needed per pot = (diameter + 5cm spacing)^2
            side_cm = crop["pot_diameter_cm"] + 5
            pot_area_sqcm = side_cm * side_cm
            max_by_space = max(1, usable_area_sqcm // pot_area_sqcm)
            max_pots = min(3, max_by_space)  # Cap at 3 pots per crop for variety

            var = model.NewIntVar(0, max_pots, f"pots_{i}")
            pot_vars.append((var, crop, pot_area_sqcm))

        # Constraint 1: Total pot footprint <= Usable farming area
        model.Add(
            sum(var * area for var, _, area in pot_vars) <= usable_area_sqcm
        )

        # Constraint 2: Estimated pot setup cost <= Available budget
        cost_per_pot = 170
        model.Add(
            sum(var * cost_per_pot for var, _, _ in pot_vars) <= available_pot_budget
        )

        # Objective: Maximize (Suitability Score * Yield * Number of Pots)
        model.Maximize(
            sum(
                var * int(crop["suitability_score"] * crop["yield_per_pot_kg"] * 10)
                for var, crop, _ in pot_vars
            )
        )

        solver = cp_model.CpSolver()
        status = solver.Solve(model)

        layout_plan = []
        total_pots = 0
        large_bags = 0
        medium_bags = 0
        total_yield_kg = 0.0

        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            for var, crop, _ in pot_vars:
                count = solver.Value(var)
                if count > 0:
                    total_pots += count
                    if crop["pot_diameter_cm"] >= 30:
                        large_bags += count
                    else:
                        medium_bags += count

                    est_yield = round(count * crop["yield_per_pot_kg"], 2)
                    total_yield_kg += est_yield

                    layout_plan.append({
                        "crop_name": crop["crop_name"],
                        "recommended_pots": count,
                        "plants_per_pot": crop["plants_per_pot"],
                        "total_plants": count * crop["plants_per_pot"],
                        "pot_size_cm": crop["pot_diameter_cm"],
                        "spacing_between_pots_cm": 5,
                        "placement_tip": "Place along sunny railing/edge" if crop["pot_diameter_cm"] >= 30 else "Place in inner row or tiered stand",
                        "expected_harvest_days": crop["harvest_days"],
                        "estimated_yield_kg": est_yield
                    })

        # Fallback if budget/space was super tiny
        if total_pots == 0 and top_crops:
            c = top_crops[0]
            total_pots = 1
            medium_bags = 1
            total_yield_kg = c["yield_per_pot_kg"]
            layout_plan.append({
                "crop_name": c["crop_name"],
                "recommended_pots": 1,
                "plants_per_pot": c["plants_per_pot"],
                "total_plants": c["plants_per_pot"],
                "pot_size_cm": c["pot_diameter_cm"],
                "spacing_between_pots_cm": 5,
                "placement_tip": "Place in brightest spot",
                "expected_harvest_days": c["harvest_days"],
                "estimated_yield_kg": c["yield_per_pot_kg"]
            })

        # Calculate exact materials & INR cost from materials.csv
        shopping_list = self._calculate_materials(total_pots, large_bags, medium_bags, len(layout_plan))
        total_estimated_cost = sum(item["total_cost_inr"] for item in shopping_list)

        # Guarantee rounded material total never exceeds user's budget
        while total_estimated_cost > budget_inr and total_pots > 1:
            layout_plan.sort(key=lambda x: x["recommended_pots"], reverse=True)
            target = layout_plan[0]
            per_pot_yield = target["estimated_yield_kg"] / target["recommended_pots"]
            target["recommended_pots"] -= 1
            target["total_plants"] = target["recommended_pots"] * target["plants_per_pot"]
            target["estimated_yield_kg"] = round(target["recommended_pots"] * per_pot_yield, 2)

            if target["pot_size_cm"] >= 30:
                large_bags -= 1
            else:
                medium_bags -= 1
            total_pots -= 1

            layout_plan = [item for item in layout_plan if item["recommended_pots"] > 0]
            total_yield_kg = sum(item["estimated_yield_kg"] for item in layout_plan)
            shopping_list = self._calculate_materials(total_pots, large_bags, medium_bags, len(layout_plan))
            total_estimated_cost = sum(item["total_cost_inr"] for item in shopping_list)

        return {
            "total_pots": total_pots,
            "layout_plan": layout_plan,
            "materials_needed": shopping_list,
            "cost_estimation": {
                "user_budget_inr": budget_inr,
                "estimated_total_cost_inr": total_estimated_cost,
                "within_budget": total_estimated_cost <= budget_inr,
                "note": "Costs are approximate local retail estimates."
            },
            "yield_estimation": {
                "total_estimated_harvest_kg": round(total_yield_kg, 2),
                "note": "Yield depends on sunlight consistency and organic care."
            }
        }

    def _calculate_materials(self, total_pots: int, large_bags: int, medium_bags: int, crop_varieties: int) -> list:
        items = []
        price_map = dict(zip(self.materials_df["item_id"], self.materials_df["unit_price_inr"]))
        name_map = dict(zip(self.materials_df["item_id"], self.materials_df["item_name"]))

        def add_item(item_id, qty):
            if qty > 0:
                unit_price = int(price_map[item_id])
                items.append({
                    "item_name": name_map[item_id],
                    "quantity": qty,
                    "unit_price_inr": unit_price,
                    "total_cost_inr": qty * unit_price
                })

        add_item("MAT01", large_bags)                               # 12x12 grow bags
        add_item("MAT02", medium_bags)                              # 9x9 grow bags
        add_item("MAT03", math.ceil(total_pots / 2))                # Coco peat (1kg per 2 pots)
        add_item("MAT04", math.ceil(total_pots / 4))                # Vermicompost (5kg per 4 pots)
        add_item("MAT05", math.ceil(total_pots / 3))                # Red soil (10kg per 3 pots)
        add_item("MAT07", max(1, math.ceil(crop_varieties / 2)))    # Organic seeds
        add_item("MAT06", 1)                                        # Neem oil (100ml)
        add_item("MAT10", 1)                                        # Watering can

        return items