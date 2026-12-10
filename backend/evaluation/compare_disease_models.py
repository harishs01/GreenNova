import os
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

from pathlib import Path
import json
import numpy as np
import pandas as pd
import tensorflow as tf

from PIL import Image
from tensorflow import keras
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    f1_score,
    confusion_matrix
)

BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_DIR = BASE_DIR / "models"
DATA_DIR = BASE_DIR / "datasets" / "processed"
EVAL_DIR = BASE_DIR / "evaluation"

IMG_SIZE = 160
BATCH_SIZE = 16

# Load class names

with open(
    MODEL_DIR / "disease_classes.json",
    encoding="utf-8"
) as f:
    class_names = json.load(f)

# Load official test dataset

df = pd.read_csv(
    DATA_DIR / "disease_test.csv"
)

models = {
    "V1": MODEL_DIR / "plant_disease_model.keras",
    "V2": MODEL_DIR / "plant_disease_v2.keras"
}

results = []
reports = []

# Image preprocessing

def load_image(path, label):

    def read_image(p):
        p = p.numpy().decode("utf-8")

        with Image.open(p) as image:
            image = image.convert("RGB")
            return np.asarray(image, dtype=np.float32)

    image = tf.py_function(
        read_image,
        [path],
        Tout=tf.float32
    )

    image.set_shape([None, None, 3])

    image = tf.image.resize(
        image,
        [IMG_SIZE, IMG_SIZE],
        method="bilinear"
    )

    return image, label


def create_dataset(data):

    paths = data["image_path"].astype(str).tolist()

    labels = data["class_id"].astype("int32").tolist()

    dataset = tf.data.Dataset.from_tensor_slices(
        (paths, labels)
    )

    dataset = dataset.map(
        load_image,
        num_parallel_calls=tf.data.AUTOTUNE
    )

    return dataset.batch(
        BATCH_SIZE
    ).prefetch(tf.data.AUTOTUNE)


# Compare both models

for model_name, model_path in models.items():

    print("\n" + "=" * 60)
    print("Evaluating model:", model_name)
    print("=" * 60)

    model = keras.models.load_model(
        model_path,
        compile=False
    )

    if model.output_shape[-1] != len(class_names):
        raise ValueError("Class count mismatch")

    for source in ["PlantVillage", "PlantDoc"]:

        data = df[df["source"] == source].copy()

        dataset = create_dataset(data)

        y_true = data["class_id"].to_numpy()

        probabilities = model.predict(
            dataset,
            verbose=1
        )

        y_pred = np.argmax(
            probabilities,
            axis=1
        )

        labels = sorted(np.unique(y_true))

        accuracy = accuracy_score(
            y_true, y_pred
        )

        balanced_accuracy = balanced_accuracy_score(
            y_true, y_pred
        )

        macro_f1 = f1_score(
            y_true,
            y_pred,
            labels=labels,
            average="macro",
            zero_division=0
        )

        report = classification_report(
            y_true,
            y_pred,
            labels=labels,
            target_names=[
                class_names[i] for i in labels
            ],
            zero_division=0
        )

        results.append({
            "Model": model_name,
            "Dataset": source,
            "Test Images": len(data),
            "Accuracy": accuracy,
            "Balanced Accuracy": balanced_accuracy,
            "Macro F1": macro_f1
        })

        report_text = (
            f"\nModel: {model_name}\n"
            f"Dataset: {source}\n"
            f"Accuracy: {accuracy:.4f}\n"
            f"Balanced Accuracy: "
            f"{balanced_accuracy:.4f}\n"
            f"Macro F1: {macro_f1:.4f}\n\n"
            f"{report}"
        )

        print(report_text)

        reports.append(report_text)

        cm = confusion_matrix(
            y_true,
            y_pred,
            labels=list(range(len(class_names)))
        )

        pd.DataFrame(
            cm,
            index=class_names,
            columns=class_names
        ).to_csv(
            EVAL_DIR /
            f"{model_name}_{source}_confusion.csv"
        )

    del model
    keras.backend.clear_session()


# Final comparison

result_df = pd.DataFrame(results)

print("\n" + "=" * 70)
print("FINAL MODEL COMPARISON")
print("=" * 70)

print(
    result_df.to_string(
        index=False,
        float_format=lambda x: f"{x:.4f}"
    )
)

result_df.to_csv(
    EVAL_DIR / "disease_model_comparison.csv",
    index=False
)

with open(
    EVAL_DIR / "disease_comparison_report.txt",
    "w",
    encoding="utf-8"
) as f:
    f.write("\n".join(reports))

print("\nComparison completed successfully!")