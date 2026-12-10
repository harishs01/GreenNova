import os

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"

from pathlib import Path
import tensorflow as tf
import numpy as np
import json

# Configuration

IMG_SIZE = 160

BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_PATH = BASE_DIR / "models" / "plant_disease_model.keras"

CLASSES_PATH = BASE_DIR / "models" / "disease_classes.json"


# Check model files

if not MODEL_PATH.exists():
    raise FileNotFoundError(MODEL_PATH)

if not CLASSES_PATH.exists():
    raise FileNotFoundError(CLASSES_PATH)


# Load model

print("Loading disease detection model...")

model = tf.keras.models.load_model(
    MODEL_PATH,
    compile=False
)

with open(CLASSES_PATH, "r", encoding="utf-8") as file:
    class_names = json.load(file)

if model.output_shape[-1] != len(class_names):
    raise ValueError("Model and class labels mismatch")

print("Model loaded successfully!")
print("Supported classes:", len(class_names))


# Image preprocessing

def preprocess_image(image_path):

    image = tf.io.read_file(image_path)

    image = tf.io.decode_image(
        image,
        channels=3,
        expand_animations=False
    )

    image.set_shape([None, None, 3])

    image = tf.image.resize(
        image,
        [IMG_SIZE, IMG_SIZE],
        method="bilinear"
    )

    image = tf.cast(image, tf.float32)

    image = tf.expand_dims(image, axis=0)

    return image


# Disease prediction

def predict_disease(image_path):

    image = preprocess_image(image_path)

    predictions = model.predict(
        image,
        verbose=0
    )[0]

    top_indices = np.argsort(predictions)[::-1]

    index = top_indices[0]

    confidence = float(predictions[index]) * 100

    second_confidence = float(
        predictions[top_indices[1]]
    ) * 100

    margin = confidence - second_confidence

    class_name = class_names[index]

    crop, disease = class_name.split("___", 1)

    print("\n===================================")
    print("PLANT DISEASE PREDICTION")
    print("===================================")

    print("Crop:", crop)
    print("Predicted Disease:", disease.replace("_", " "))
    print(f"Model Confidence: {confidence:.2f}%")
    print(f"Confidence Margin: {margin:.2f}%")

    print("\nTOP 3 PREDICTIONS")

    for i in top_indices[:3]:

        print(
            class_names[i],
            f"{predictions[i] * 100:.2f}%"
        )

    print("\nPREDICTION STATUS")

    if confidence < 85 or margin < 20:

        print("Status: UNCERTAIN")
        print("Upload another clear leaf image.")

    elif disease.lower() == "healthy":

        print("Status: LIKELY HEALTHY")

    else:

        print("Status: POSSIBLE DISEASE")
        print("Verify visible symptoms before treatment.")

    print("===================================")


# Continuous testing

while True:

    image_path = input(
        "\nEnter leaf image path (or exit): "
    ).strip().strip('"')

    if image_path.lower() == "exit":

        print("Testing completed.")
        break

    if not Path(image_path).is_file():

        print("Error: Image file not found.")
        continue

    try:

        predict_disease(image_path)

    except Exception as error:

        print("Prediction error:", error)