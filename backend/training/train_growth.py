from pathlib import Path

import pandas as pd
import joblib
import numpy as np

from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline

from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score
)

from preprocess import build_preprocessor


BASE_DIR = Path(__file__).resolve().parents[1]

RAW_DIR = BASE_DIR / "datasets" / "raw"
MODEL_DIR = BASE_DIR / "models"
EVALUATION_DIR = BASE_DIR / "evaluation"

MODEL_DIR.mkdir(parents=True, exist_ok=True)
EVALUATION_DIR.mkdir(parents=True, exist_ok=True)


# LOAD DATASET

df = pd.read_csv(
    RAW_DIR / "plant_growth.csv",
    sep=";"
)

df.columns = df.columns.str.strip()

df = df.drop_duplicates()

df = df.dropna(subset=["BBCH_Stage", "Crop"])


# RECOVER MISSING PLANT AGE WHEN DATES EXIST

planting = pd.to_datetime(
    df["Planting_Date"],
    errors="coerce"
)

sampling = pd.to_datetime(
    df["Sampling_Date"],
    errors="coerce"
)

calculated_days = (sampling - planting).dt.days

calculated_days = calculated_days.where(
    calculated_days >= 0
)

df["Days_After_Planting"] = (
    df["Days_After_Planting"]
    .fillna(calculated_days)
)


# TARGET LABELS

df["Growth_Stage"] = (
    df["BBCH_Stage"].astype(int) // 10
)

stage_names = {
    1: "LEAF_DEVELOPMENT",
    3: "STEM_OR_ROSETTE_GROWTH",
    4: "VEGETATIVE_ORGAN_DEVELOPMENT"
}

df["Growth_Stage"] = (
    df["Growth_Stage"].map(stage_names)
)

df = df.dropna(subset=["Growth_Stage"])


# FEATURE SELECTION

features = [
    "Crop",
    "Days_After_Planting",
    "Height_cm",
    "Number_of_Leaves",
    "Plant_Diameter_Length_cm"
]

X = df[features].copy()

y = df["Growth_Stage"]


# GROUP RELATED PLANT OBSERVATIONS

groups = (
    df["Crop"].astype(str) + "_" +
    df["Variety"].fillna("UNKNOWN").astype(str) + "_" +
    df["Planting_Date"].fillna("UNKNOWN").astype(str)
)

print("Dataset shape:", X.shape)

print("\nGrowth stage distribution:")
print(y.value_counts())

print("\nTotal experiment groups:")
print(groups.nunique())


# GROUP-BASED TRAIN TEST SPLIT

splitter = GroupShuffleSplit(
    n_splits=30,
    test_size=0.20,
    random_state=42
)

selected_split = None

for train_idx, test_idx in splitter.split(
    X, y, groups
):

    train_labels = set(y.iloc[train_idx])
    test_labels = set(y.iloc[test_idx])

    if train_labels == test_labels == set(y):

        selected_split = (train_idx, test_idx)
        break

if selected_split is None:

    raise ValueError(
        "Could not create a grouped split "
        "containing all growth stages."
    )

train_idx, test_idx = selected_split

X_train = X.iloc[train_idx]
X_test = X.iloc[test_idx]

y_train = y.iloc[train_idx]
y_test = y.iloc[test_idx]

print("\nTraining records:", len(X_train))
print("Testing records:", len(X_test))

print("\nTraining distribution:")
print(y_train.value_counts())

print("\nTesting distribution:")
print(y_test.value_counts())


# PREPROCESSING

preprocessor = build_preprocessor(X_train)


# RANDOM FOREST MODEL

classifier = RandomForestClassifier(
    n_estimators=300,
    max_depth=15,
    class_weight="balanced",
    random_state=42,
    n_jobs=-1
)

model = Pipeline([
    ("preprocessor", preprocessor),
    ("classifier", classifier)
])


# TRAIN MODEL

print("\nTraining plant growth model...")

model.fit(X_train, y_train)

print("Training completed!")


# PREDICTIONS

y_pred = model.predict(X_test)


# EVALUATION

accuracy = accuracy_score(y_test, y_pred)

balanced_accuracy = balanced_accuracy_score(
    y_test, y_pred
)

macro_f1 = f1_score(
    y_test,
    y_pred,
    average="macro"
)

report = classification_report(
    y_test,
    y_pred,
    zero_division=0
)

print("\nPLANT GROWTH MODEL PERFORMANCE")

print("Accuracy:", accuracy)
print("Balanced Accuracy:", balanced_accuracy)
print("Macro F1 Score:", macro_f1)

print("\nClassification Report:")
print(report)

print("\nConfusion Matrix:")

labels = sorted(y.unique())

cm = confusion_matrix(
    y_test,
    y_pred,
    labels=labels
)

print("Labels:", labels)
print(cm)


# CHECK UNSEEN CROPS

unseen_crops = (
    set(X_test["Crop"]) -
    set(X_train["Crop"])
)

print("\nUnseen test crops:", unseen_crops)


# SAVE MODEL

joblib.dump({
    "model": model,
    "features": features,
    "supported_crops": sorted(
        X_train["Crop"].unique()
    ),
    "stage_names": stage_names
}, MODEL_DIR / "plant_growth_model.pkl")


# SAVE REPORT

with open(
    EVALUATION_DIR / "growth_model_report.txt",
    "w",
    encoding="utf-8"
) as file:

    file.write(f"Accuracy: {accuracy}\n")

    file.write(
        f"Balanced Accuracy: {balanced_accuracy}\n"
    )

    file.write(f"Macro F1 Score: {macro_f1}\n\n")

    file.write(report)

    file.write(f"\nLabels: {labels}\n")

    file.write(str(cm))

    file.write(
        f"\nUnseen test crops: {unseen_crops}"
    )

print("\nPlant growth model saved successfully!")