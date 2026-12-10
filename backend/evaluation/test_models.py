from pathlib import Path
import pandas as pd
import joblib

BASE_DIR = Path(__file__).resolve().parents[1]

data = joblib.load(
    BASE_DIR / "models" / "best_irrigation_model.pkl"
)

model = data["model"]
encoder = data["label_encoder"]

sample = pd.DataFrame([{
    "Soil_Type": "Loamy",
    "Soil_pH": 6.5,
    "Soil_Moisture": 12.0,
    "Organic_Carbon": 0.8,
    "Electrical_Conductivity": 1.2,
    "Temperature_C": 38.0,
    "Humidity": 35.0,
    "Rainfall_mm": 100.0,
    "Sunlight_Hours": 9.0,
    "Wind_Speed_kmh": 8.0,
    "Crop_Type": "Potato",
    "Crop_Growth_Stage": "Vegetative",
    "Season": "Zaid",
    "Irrigation_Type": "Drip",
    "Water_Source": "Groundwater",
    "Field_Area_hectare": 0.5,
    "Mulching_Used": "No",
    "Previous_Irrigation_mm": 5.0,
    "Region": "South"
}])

prediction = model.predict(sample)

result = encoder.inverse_transform(
    prediction.astype(int)
)[0]

probabilities = model.predict_proba(sample)[0]

print("\nIRRIGATION PREDICTION")
print("-------------------------")

print("Crop:", sample["Crop_Type"][0])
print("Soil Moisture:", sample["Soil_Moisture"][0])
print("Temperature:", sample["Temperature_C"][0])

print("Predicted Irrigation Need:", result)

print("\nClass Probabilities:")

for label, probability in zip(
    encoder.classes_,
    probabilities
):
    print(f"{label}: {probability * 100:.2f}%")