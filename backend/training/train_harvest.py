from pathlib import Path

import pandas as pd
import numpy as np
import joblib

from sklearn.ensemble import RandomForestRegressor
from xgboost import XGBRegressor

from sklearn.pipeline import Pipeline

from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

from preprocess import build_preprocessor


BASE_DIR = Path(__file__).resolve().parents[1]

RAW_DIR = BASE_DIR / "datasets" / "raw"
MODEL_DIR = BASE_DIR / "models"
EVALUATION_DIR = BASE_DIR / "evaluation"

MODEL_DIR.mkdir(parents=True, exist_ok=True)
EVALUATION_DIR.mkdir(parents=True, exist_ok=True)


# LOAD DATASET

df = pd.read_csv(RAW_DIR / "yield_df.csv")

df.columns = df.columns.str.strip()

df = df.loc[:, ~df.columns.str.startswith("Unnamed")]

df = df.drop_duplicates()

df = df.dropna(subset=["hg/ha_yield"])

df = df.sort_values("Year")


# FEATURE SELECTION

features = [
    "Area",
    "Item",
    "Year",
    "average_rain_fall_mm_per_year",
    "pesticides_tonnes",
    "avg_temp"
]

target = "hg/ha_yield"

print("Dataset shape:", df.shape)

print("\nAvailable crops:")
print(df["Item"].value_counts())


# TIME-BASED TRAIN TEST SPLIT

years = sorted(df["Year"].unique())

split_year = years[int(len(years) * 0.8)]

train = df[df["Year"] < split_year]

test = df[df["Year"] >= split_year]

X_train = train[features]
y_train = train[target]

X_test = test[features]
y_test = test[target]

print("\nTraining records:", len(train))
print("Testing records:", len(test))

print("Training years:", train["Year"].min(),
      "-", train["Year"].max())

print("Testing years:", test["Year"].min(),
      "-", test["Year"].max())


# MODELS

classifiers = {
    "Random Forest": RandomForestRegressor(
        n_estimators=200,
        max_depth=20,
        random_state=42,
        n_jobs=-1
    ),

    "XGBoost": XGBRegressor(
        n_estimators=300,
        max_depth=6,
        learning_rate=0.05,
        objective="reg:squarederror",
        random_state=42,
        n_jobs=-1
    )
}

results = []
trained_models = {}


# TRAIN AND EVALUATE

for name, regressor in classifiers.items():

    print(f"\nTraining {name}...")

    model = Pipeline([
        ("preprocessor", build_preprocessor(X_train)),
        ("regressor", regressor)
    ])

    model.fit(X_train, y_train)

    predictions = model.predict(X_test)

    predictions = np.maximum(predictions, 0)

    mae = mean_absolute_error(
        y_test, predictions
    )

    rmse = np.sqrt(
        mean_squared_error(y_test, predictions)
    )

    r2 = r2_score(y_test, predictions)

    results.append({
        "Model": name,
        "MAE": mae,
        "RMSE": rmse,
        "R2 Score": r2
    })

    trained_models[name] = model

    print("Training completed!")


# MODEL COMPARISON

results_df = pd.DataFrame(results)

print("\nYIELD MODEL COMPARISON\n")

print(results_df.round(4).to_string(index=False))


# SELECT CANDIDATE MODEL

best_name = results_df.loc[
    results_df["RMSE"].idxmin(),
    "Model"
]

best_model = trained_models[best_name]

print("\nSelected Model:", best_name)


# SAVE MODEL

joblib.dump({
    "model": best_model,
    "model_name": best_name,
    "features": features,
    "target": target,
    "unit": "hg/ha",
    "supported_crops": sorted(
        X_train["Item"].unique()
    ),
    "supported_countries": sorted(
        X_train["Area"].unique()
    )
}, MODEL_DIR / "crop_yield_model.pkl")


# SAVE REPORT

results_df.to_csv(
    EVALUATION_DIR / "yield_model_comparison.csv",
    index=False
)

print("\nCrop yield model saved successfully!")