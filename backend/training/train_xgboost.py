from pathlib import Path

import joblib
import numpy as np

from xgboost import XGBClassifier

from sklearn.preprocessing import LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.utils.class_weight import compute_sample_weight

from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score
)

from preprocess import (
    load_irrigation_data,
    build_preprocessor
)


BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_DIR = BASE_DIR / "models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)


# LOAD DATA

X, y = load_irrigation_data()

print("Dataset shape:", X.shape)


# TRAIN TEST SPLIT

X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y
)


# TARGET ENCODING

encoder = LabelEncoder()

y_train_encoded = encoder.fit_transform(y_train)
y_test_encoded = encoder.transform(y_test)


# HANDLE CLASS IMBALANCE

weights = compute_sample_weight(
    class_weight="balanced",
    y=y_train_encoded
)


# PREPROCESSING

preprocessor = build_preprocessor(X_train)


# XGBOOST MODEL

classifier = XGBClassifier(
    n_estimators=300,
    max_depth=6,
    learning_rate=0.05,
    subsample=0.8,
    colsample_bytree=0.8,
    objective="multi:softprob",
    num_class=len(encoder.classes_),
    eval_metric="mlogloss",
    random_state=42,
    n_jobs=-1
)


model = Pipeline([
    ("preprocessor", preprocessor),
    ("classifier", classifier)
])


# TRAIN MODEL

print("\nTraining XGBoost model...")

model.fit(
    X_train,
    y_train_encoded,
    classifier__sample_weight=weights
)

print("Training completed!")


# PREDICTION

predictions = model.predict(X_test)

y_pred = encoder.inverse_transform(
    predictions.astype(int)
)


# EVALUATION

print("\nXGBOOST PERFORMANCE")

print("Accuracy:", accuracy_score(y_test, y_pred))

print(
    "Balanced Accuracy:",
    balanced_accuracy_score(y_test, y_pred)
)

print(
    "Macro F1 Score:",
    f1_score(y_test, y_pred, average="macro")
)

print("\nClassification Report:")

print(
    classification_report(
        y_test,
        y_pred,
        zero_division=0
    )
)

print("\nConfusion Matrix:")

print(
    confusion_matrix(
        y_test,
        y_pred,
        labels=["LOW", "MEDIUM", "HIGH"]
    )
)


# SAVE MODEL

joblib.dump(
    {
        "model": model,
        "label_encoder": encoder
    },
    MODEL_DIR / "irrigation_xgboost.pkl"
)

print("\nXGBoost model saved successfully!")