from pathlib import Path
from PIL import Image
from collections import Counter
import pandas as pd
import hashlib
import json
import random

random.seed(42)

BASE_DIR = Path(__file__).resolve().parents[1]

PV_DIR = Path.home() / "MLDatasets" / "PlantVillage"

PD_DIR = Path.home() / "MLDatasets" / "PlantDoc_clean"

SPLIT_DIR = (
    BASE_DIR / "datasets" / "raw"
    / "PlantVillage" / "splits"
)

OUTPUT_DIR = BASE_DIR / "datasets" / "processed"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

CLASSES_PATH = BASE_DIR / "models" / "disease_classes.json"

with open(CLASSES_PATH, encoding="utf-8") as f:
    class_names = json.load(f)

class_to_id = {
    name: i for i, name in enumerate(class_names)
}

# PlantDoc to PlantVillage class mapping

CLASS_MAPPING = {
    "Bell_pepper leaf":
        "Pepper,_bell___healthy",

    "Bell_pepper leaf spot":
        "Pepper,_bell___Bacterial_spot",

    "Potato leaf early blight":
        "Potato___Early_blight",

    "Potato leaf late blight":
        "Potato___Late_blight",

    "Tomato leaf":
        "Tomato___healthy",

    "Tomato Early blight leaf":
        "Tomato___Early_blight",

    "Tomato leaf bacterial spot":
        "Tomato___Bacterial_spot",

    "Tomato leaf late blight":
        "Tomato___Late_blight",

    "Tomato leaf mosaic virus":
        "Tomato___Tomato_mosaic_virus",

    "Tomato leaf yellow virus":
        "Tomato___Tomato_Yellow_Leaf_Curl_Virus",

    "Tomato mold leaf":
        "Tomato___Leaf_Mold",

    "Tomato Septoria leaf spot":
        "Tomato___Septoria_leaf_spot",

    "Tomato two spotted spider mites leaf":
        "Tomato___Spider_mites Two-spotted_spider_mite"
}

VALID_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".bmp", ".webp"
}

rows = []
seen_hashes = set()

duplicates = 0
invalid_images = 0

# Validate image and generate hash

def validate_image(path):

    try:
        with Image.open(path) as image:
            image.convert("RGB").load()

        return hashlib.sha256(
            path.read_bytes()
        ).hexdigest()

    except Exception:
        return None


# Add image to manifest

def add_image(path, label, source, split):

    global duplicates, invalid_images

    if label not in class_to_id:
        return

    image_hash = validate_image(path)

    if image_hash is None:
        invalid_images += 1
        return

    if image_hash in seen_hashes:
        duplicates += 1
        return

    seen_hashes.add(image_hash)

    rows.append({
        "image_path": str(path.resolve()),
        "class_name": label,
        "class_id": class_to_id[label],
        "source": source,
        "split": split,
        "image_hash": image_hash
    })


# Load PlantVillage official splits

def load_plantvillage(split):

    split_file = SPLIT_DIR / f"color_{split}.txt"

    paths = split_file.read_text(
        encoding="utf-8"
    ).splitlines()

    for relative_path in paths:

        relative_path = relative_path.strip()

        if not relative_path:
            continue

        path = PV_DIR / relative_path

        label = path.parent.name

        if label not in class_to_id:
            continue

        if path.is_file():

            add_image(
                path,
                label,
                "PlantVillage",
                split
            )


# Load PlantDoc official splits

def load_plantdoc(split):

    for folder, label in CLASS_MAPPING.items():

        class_dir = PD_DIR / split / folder

        if not class_dir.exists():
            continue

        for path in sorted(class_dir.rglob("*")):

            if not path.is_file():
                continue

            if path.suffix.lower() not in VALID_EXTENSIONS:
                continue

            add_image(
                path,
                label,
                "PlantDoc",
                split
            )


# Verify mappings

for label in CLASS_MAPPING.values():

    if label not in class_to_id:
        raise ValueError(
            f"Unknown model class: {label}"
        )


# Load test data first to prevent exact
# duplicate images entering training

print("Loading PlantDoc test images...")
load_plantdoc("test")

print("Loading PlantVillage test images...")
load_plantvillage("test")

print("Loading PlantDoc training images...")
load_plantdoc("train")

print("Loading PlantVillage training images...")
load_plantvillage("train")


# Create dataframe

df = pd.DataFrame(rows)

train_df = df[df["split"] == "train"].copy()

test_df = df[df["split"] == "test"].copy()


# Verify no exact duplicate leakage

overlap = set(train_df["image_hash"]) & set(
    test_df["image_hash"]
)

assert len(overlap) == 0, "Data leakage detected!"


# Save manifests

train_df.to_csv(
    OUTPUT_DIR / "disease_train.csv",
    index=False
)

test_df.to_csv(
    OUTPUT_DIR / "disease_test.csv",
    index=False
)


# Dataset summary

print("\n" + "=" * 60)
print("COMBINED DATASET SUMMARY")
print("=" * 60)

print("Total images:", len(df))
print("Training images:", len(train_df))
print("Testing images:", len(test_df))
print("Duplicates removed:", duplicates)
print("Invalid images:", invalid_images)
print("Train-test hash overlap:", len(overlap))

print("\nDATASET DISTRIBUTION")

print(
    df.groupby(
        ["source", "split"]
    ).size().to_string()
)

print("\nTRAINING CLASS DISTRIBUTION")

print(
    train_df.groupby(
        ["class_name", "source"]
    ).size().unstack(fill_value=0)
)

print("\nTESTING CLASS DISTRIBUTION")

print(
    test_df.groupby(
        ["class_name", "source"]
    ).size().unstack(fill_value=0)
)

print("\nDataset preparation completed!")
print("Saved to:", OUTPUT_DIR)