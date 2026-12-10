from pathlib import Path

import torch
import torch.nn as nn
from torchvision import models, transforms
from PIL import Image


BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_PATH = BASE_DIR / "models" / "plant_disease_v3.pth"

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)


# =====================================
# LOAD CHECKPOINT
# =====================================

checkpoint = torch.load(
    MODEL_PATH,
    map_location=DEVICE,
    weights_only=True
)

CLASS_NAMES = checkpoint["class_names"]
IMG_SIZE = checkpoint["image_size"]

NUM_CLASSES = len(CLASS_NAMES)


# =====================================
# BUILD MODEL
# =====================================

model = models.efficientnet_b0(weights=None)

in_features = model.classifier[1].in_features

model.classifier = nn.Sequential(
    nn.Dropout(0.3),
    nn.Linear(in_features, NUM_CLASSES)
)

model.load_state_dict(
    checkpoint["model_state_dict"]
)

model = model.to(DEVICE)
model.eval()

print("V3 Model loaded successfully!")
print("Device:", DEVICE)
print("Classes:", NUM_CLASSES)


# =====================================
# IMAGE PREPROCESSING
# =====================================

transform = transforms.Compose([

    transforms.Resize((IMG_SIZE, IMG_SIZE)),

    transforms.ToTensor(),

    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])


# =====================================
# PREDICTION
# =====================================

def predict(image_path, crop="all"):

    with Image.open(image_path) as img:
        image = img.convert("RGB")

    image = transform(image)

    image = image.unsqueeze(0).to(DEVICE)

    with torch.no_grad():

        outputs = model(image)

        probabilities = torch.softmax(
            outputs, dim=1
        )[0].cpu()

    # All class predictions
    results = [
        (name, float(probabilities[i]) * 100)
        for i, name in enumerate(CLASS_NAMES)
    ]

    results.sort(
        key=lambda x: x[1],
        reverse=True
    )

    print("\n" + "=" * 55)
    print("MODEL: V3 - EfficientNetB0")
    print("=" * 55)

    print("\nOverall Top 3 Predictions:")

    for name, confidence in results[:3]:
        print(f"{name}: {confidence:.2f}%")

    # Crop-specific filtering
    if crop != "all":

        results = [
            (name, confidence)
            for name, confidence in results
            if name.lower().startswith(
                crop.lower() + "___"
            )
        ]

        print("\nCrop-specific Top 3:")

        for name, confidence in results[:3]:
            print(f"{name}: {confidence:.2f}%")

    if not results:
        print("Unsupported crop")
        return

    prediction, confidence = results[0]

    second_confidence = (
        results[1][1] if len(results) > 1 else 0
    )

    margin = confidence - second_confidence

    print("\nFinal Prediction:", prediction)
    print(f"Confidence: {confidence:.2f}%")
    print(f"Prediction Margin: {margin:.2f}%")

    if confidence < 85 or margin < 20:

        print("Warning: Uncertain prediction")

    elif prediction.endswith("___healthy"):

        print("Result: Likely healthy leaf")

    else:

        print("Result: Possible disease detected")


# =====================================
# CONTINUOUS TESTING
# =====================================

while True:

    path = input(
        "\nEnter image path: "
    ).strip().strip('"').strip("'")

    if path.lower() == "exit":
        break

    if not Path(path).is_file():

        print("Image not found!")
        continue

    print("\nSelect Crop:")
    print("1. Automatic prediction")
    print("2. Tomato")
    print("3. Potato")
    print("4. Bell Pepper")

    choice = input("Enter choice: ").strip()

    crops = {
        "1": "all",
        "2": "Tomato",
        "3": "Potato",
        "4": "Pepper,_bell"
    }

    if choice not in crops:
        print("Invalid choice")
        continue

    try:

        predict(path, crops[choice])

    except Exception as e:

        print("Error:", e)