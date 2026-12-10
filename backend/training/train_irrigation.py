from pathlib import Path

import joblib
import matplotlib.pyplot as plt

from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    ConfusionMatrixDisplay,
    f1_score
)

from preprocess import (
    load_irrigation_data,
    build_preprocessor
)


BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_DIR = BASE_DIR / "models"

EVALUATION_DIR = BASE_DIR / "evaluation"

MODEL_DIR.mkdir(parents=True, exist_ok=True)

EVALUATION_DIR.mkdir(parents=True, exist_ok=True)


# LOAD DATA

X, y = load_irrigation_data()

print("Dataset shape:", X.shape)

print("\nTarget distribution:")
print(y.value_counts())


# TRAIN TEST SPLIT

X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42,
    stratify=y
)

print("\nTraining records:", len(X_train))

print("Testing records:", len(X_test))


# PREPROCESSING

preprocessor = build_preprocessor(X_train)


# RANDOM FOREST MODEL

classifier = RandomForestClassifier(
    n_estimators=300,
    class_weight="balanced",
    random_state=42,
    n_jobs=-1
)


# CREATE COMPLETE ML PIPELINE

model = Pipeline([
    ("preprocessor", preprocessor),
    ("classifier", classifier)
])


# TRAIN MODEL

print("\nTraining irrigation model...")

model.fit(X_train, y_train)

print("Training completed!")


# PREDICTION

y_pred = model.predict(X_test)


# MODEL EVALUATION

accuracy = accuracy_score(y_test, y_pred)

balanced_accuracy = balanced_accuracy_score(
    y_test,
    y_pred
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

print("\nMODEL PERFORMANCE")

print("Accuracy:", accuracy)

print("Balanced Accuracy:", balanced_accuracy)

print("Macro F1 Score:", macro_f1)

print("\nClassification Report:")

print(report)


# CONFUSION MATRIX

labels = ["LOW", "MEDIUM", "HIGH"]

cm = confusion_matrix(
    y_test,
    y_pred,
    labels=labels
)

print("\nConfusion Matrix:")

print(cm)

display = ConfusionMatrixDisplay(
    confusion_matrix=cm,
    display_labels=labels
)

display.plot(cmap="Greens")

plt.title("Irrigation Prediction Model")

plt.tight_layout()

plt.savefig(
    EVALUATION_DIR / "irrigation_confusion_matrix.png"
)

plt.close()


# SAVE EVALUATION REPORT

report_path = (
    EVALUATION_DIR /
    "irrigation_model_report.txt"
)

with open(report_path, "w") as file:

    file.write(f"Accuracy: {accuracy}\n")

    file.write(
        f"Balanced Accuracy: {balanced_accuracy}\n"
    )

    file.write(
        f"Macro F1 Score: {macro_f1}\n\n"
    )

    file.write(report)

    file.write("\nConfusion Matrix:\n")

    file.write(str(cm))


# SAVE TRAINED MODEL

model_path = MODEL_DIR / "irrigation_model.pkl"

joblib.dump(model, model_path)

print("\nModel saved successfully!")

print("Model path:", model_path)

print("Evaluation report:", report_path)