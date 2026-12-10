from pathlib import Path
import pandas as pd
import numpy as np
import joblib

from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import LabelEncoder
from sklearn.pipeline import Pipeline
from sklearn.model_selection import (
    StratifiedKFold,
    cross_validate
)

from xgboost import XGBClassifier
from preprocess import build_preprocessor

BASE_DIR = Path(__file__).resolve().parents[1]

RAW_DIR = BASE_DIR / "datasets" / "raw"
MODEL_DIR = BASE_DIR / "models"

MODEL_DIR.mkdir(parents=True, exist_ok=True)

# LOAD DATASET

path = RAW_DIR / "Fertilizer Prediction.csv"

if not path.exists():
    path = RAW_DIR / "fertilizer.csv"

df = pd.read_csv(path)

df.columns = df.columns.str.strip()

df = df.rename(columns={
    "Temparature": "Temperature",
    "Phosphorous": "Phosphorus"
})

df = df.drop_duplicates()
df = df.dropna(subset=["Fertilizer Name"])

X = df.drop(columns=["Fertilizer Name"])
y = df["Fertilizer Name"]

print("Dataset shape:", X.shape)

print("\nTarget distribution:")
print(y.value_counts())

# ENCODE TARGET

encoder = LabelEncoder()
y_encoded = encoder.fit_transform(y)

# CROSS VALIDATION

cv = StratifiedKFold(
    n_splits=5,
    shuffle=True,
    random_state=42
)

# MODELS

classifiers = {
    "Random Forest": RandomForestClassifier(
        n_estimators=200,
        class_weight="balanced",
        random_state=42
    ),

    "XGBoost": XGBClassifier(
        n_estimators=200,
        max_depth=3,
        learning_rate=0.05,
        eval_metric="mlogloss",
        random_state=42
    )
}

results = []
pipelines = {}

# TRAIN AND COMPARE

for name, classifier in classifiers.items():

    print(f"\nEvaluating {name}...")

    model = Pipeline([
        ("preprocessor", build_preprocessor(X)),
        ("classifier", classifier)
    ])

    scores = cross_validate(
        model,
        X,
        y_encoded,
        cv=cv,
        scoring={
            "accuracy": "accuracy",
            "precision": "precision_macro",
            "recall": "recall_macro",
            "f1": "f1_macro"
        },
        error_score="raise"
    )

    results.append({
        "Model": name,
        "Accuracy": np.mean(scores["test_accuracy"]),
        "Precision": np.mean(scores["test_precision"]),
        "Recall": np.mean(scores["test_recall"]),
        "F1 Score": np.mean(scores["test_f1"])
    })

    pipelines[name] = model

# COMPARE RESULTS

results_df = pd.DataFrame(results)

print("\nFERTILIZER MODEL COMPARISON\n")

print(results_df.round(4).to_string(index=False))

# SELECT BEST MODEL

best_name = results_df.loc[
    results_df["F1 Score"].idxmax(),
    "Model"
]

print("\nSelected Model:", best_name)

best_model = pipelines[best_name]

# TRAIN SELECTED MODEL ON FULL DATASET

best_model.fit(X, y_encoded)

# SAVE MODEL

joblib.dump({
    "model": best_model,
    "label_encoder": encoder,
    "model_name": best_name,
    "features": X.columns.tolist(),
    "supported_crops": sorted(X["Crop Type"].unique()),
    "supported_soils": sorted(X["Soil Type"].unique())
}, MODEL_DIR / "fertilizer_model.pkl")

# SAVE REPORT

evaluation_dir = BASE_DIR / "evaluation"
evaluation_dir.mkdir(exist_ok=True)

results_df.to_csv(
    evaluation_dir / "fertilizer_comparison.csv",
    index=False
)

print("\nFertilizer model saved successfully!")