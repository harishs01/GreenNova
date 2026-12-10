from pathlib import Path
import sys

import joblib
import pandas as pd

from sklearn.model_selection import train_test_split

from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    precision_score,
    recall_score,
    f1_score
)


BASE_DIR = Path(__file__).resolve().parents[1]

sys.path.insert(0, str(BASE_DIR))

from training.preprocess import load_irrigation_data


# LOAD DATA

X, y = load_irrigation_data()

X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y
)


# LOAD RANDOM FOREST

rf = joblib.load(
    BASE_DIR / "models" / "irrigation_model.pkl"
)

rf_pred = rf.predict(X_test)


# LOAD XGBOOST

xgb_data = joblib.load(
    BASE_DIR / "models" / "irrigation_xgboost.pkl"
)

xgb = xgb_data["model"]
encoder = xgb_data["label_encoder"]

xgb_pred = encoder.inverse_transform(
    xgb.predict(X_test).astype(int)
)


# EVALUATION FUNCTION

def evaluate(name, predictions):

    return {
        "Model": name,

        "Accuracy": accuracy_score(
            y_test, predictions
        ),

        "Balanced Accuracy": balanced_accuracy_score(
            y_test, predictions
        ),

        "Precision": precision_score(
            y_test,
            predictions,
            average="macro",
            zero_division=0
        ),

        "Recall": recall_score(
            y_test,
            predictions,
            average="macro",
            zero_division=0
        ),

        "F1 Score": f1_score(
            y_test,
            predictions,
            average="macro"
        ),

        "High Class Recall": recall_score(
            y_test,
            predictions,
            labels=["HIGH"],
            average="macro",
            zero_division=0
        )
    }


results = pd.DataFrame([
    evaluate("Random Forest", rf_pred),
    evaluate("XGBoost", xgb_pred)
])


print("\nMODEL COMPARISON\n")

print(results.round(4).to_string(index=False))


best_model = results.loc[
    results["F1 Score"].idxmax()
]

print("\nCandidate Best Model:", best_model["Model"])

results.to_csv(
    BASE_DIR / "evaluation" / "model_comparison.csv",
    index=False
)