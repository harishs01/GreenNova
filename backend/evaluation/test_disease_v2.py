from pathlib import Path
import tensorflow as tf
import numpy as np
import json

BASE_DIR = Path(__file__).resolve().parents[1]
MODEL_DIR = BASE_DIR / "models"

IMG_SIZE = 160

# Load class names
with open(MODEL_DIR / "disease_classes.json") as f:
    classes = json.load(f)

# Load both models
print("Loading V1 and V2 models...")

models = {
    "V1": tf.keras.models.load_model(
        MODEL_DIR / "plant_disease_model.keras",
        compile=False
    ),
    "V2": tf.keras.models.load_model(
        MODEL_DIR / "plant_disease_v2.keras",
        compile=False
    )
}

print("Models loaded successfully!")


def preprocess(path):

    image = tf.io.read_file(path)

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

    return tf.expand_dims(image, axis=0)


while True:

    path = input("\nEnter image path: ").strip().strip('"')

    if path.lower() == "exit":
        break

    if not Path(path).is_file():
        print("Image not found!")
        continue

    try:

        image = preprocess(path)

        for name, model in models.items():

            predictions = model.predict(
                image,
                verbose=0
            )[0]

            top3 = np.argsort(predictions)[-3:][::-1]

            print("\n" + "=" * 55)
            print("MODEL:", name)
            print("=" * 55)

            print("Prediction:", classes[top3[0]])

            confidence = predictions[top3[0]] * 100

            print(f"Confidence: {confidence:.2f}%")

            print("\nTop 3 Predictions:")

            for i in top3:
                print(
                    f"{classes[i]}: "
                    f"{predictions[i] * 100:.2f}%"
                )

            margin = (
                predictions[top3[0]] -
                predictions[top3[1]]
            ) * 100

            if confidence < 85 or margin < 20:
                print("\nWarning: Uncertain prediction")

    except Exception as e:
        print("Error:", e)
        