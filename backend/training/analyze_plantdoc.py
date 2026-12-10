from pathlib import Path
from PIL import Image
import json

DATASET_DIR = Path.home() / "MLDatasets" / "PlantDoc_clean"

BASE_DIR = Path(__file__).resolve().parents[1]

CLASSES_PATH = BASE_DIR / "models" / "disease_classes.json"

EVALUATION_DIR = BASE_DIR / "evaluation"

EVALUATION_DIR.mkdir(exist_ok=True)

VALID_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".webp", ".bmp"
}

report = []
summary = {}


def log(message):

    print(message)
    report.append(str(message))


log("=" * 60)
log("PLANTDOC DATASET ANALYSIS")
log("=" * 60)

if not DATASET_DIR.exists():
    raise FileNotFoundError(DATASET_DIR)


for split in ["train", "test"]:

    split_dir = DATASET_DIR / split

    if not split_dir.exists():
        log(f"Missing folder: {split_dir}")
        continue

    log(f"\n{split.upper()} DATASET")
    log("-" * 60)

    total_valid = 0
    total_invalid = 0

    class_counts = {}

    class_folders = sorted(
        p for p in split_dir.iterdir()
        if p.is_dir()
    )

    for class_folder in class_folders:

        valid = 0
        invalid = 0

        for image_path in class_folder.rglob("*"):

            if not image_path.is_file():
                continue

            if image_path.suffix.lower() not in VALID_EXTENSIONS:
                continue

            try:

                with Image.open(image_path) as img:
                    img.verify()

                valid += 1

            except Exception:

                invalid += 1
                log(f"Invalid image: {image_path}")

        class_counts[class_folder.name] = valid

        total_valid += valid
        total_invalid += invalid

        log(
            f"{class_folder.name:<45}"
            f" Valid: {valid:<5}"
            f" Invalid: {invalid}"
        )

    summary[split] = class_counts

    log("-" * 60)
    log(f"Total classes: {len(class_folders)}")
    log(f"Valid images: {total_valid}")
    log(f"Invalid images: {total_invalid}")


# Existing model classes

log("\n" + "=" * 60)
log("EXISTING PLANTVILLAGE MODEL CLASSES")
log("=" * 60)

with open(CLASSES_PATH, "r", encoding="utf-8") as file:
    existing_classes = json.load(file)

for index, class_name in enumerate(existing_classes):

    log(f"{index}: {class_name}")


# Check train and test class differences

train_classes = set(summary.get("train", {}))
test_classes = set(summary.get("test", {}))

log("\n" + "=" * 60)
log("CLASS CONSISTENCY")
log("=" * 60)

log(f"Common classes: {len(train_classes & test_classes)}")
log(f"Train only: {sorted(train_classes - test_classes)}")
log(f"Test only: {sorted(test_classes - train_classes)}")


# Save reports

report_path = EVALUATION_DIR / "plantdoc_analysis.txt"

report_path.write_text(
    "\n".join(report),
    encoding="utf-8"
)

json_path = EVALUATION_DIR / "plantdoc_summary.json"

with open(json_path, "w", encoding="utf-8") as file:

    json.dump(summary, file, indent=4)

print("\nAnalysis completed successfully!")
print("Report:", report_path)
print("JSON:", json_path)