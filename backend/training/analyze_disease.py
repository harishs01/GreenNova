from pathlib import Path
from collections import Counter

BASE_DIR = Path(__file__).resolve().parents[1]

DATASET_DIR = (
    Path.home()
    / "MLDatasets"
    / "PlantVillage"
    / "raw"
    / "color"
)

SPLIT_DIR = (
    BASE_DIR
    / "datasets"
    / "raw"
    / "PlantVillage"
    / "splits"
)

if not DATASET_DIR.exists():
    raise FileNotFoundError(DATASET_DIR)

extensions = {".jpg", ".jpeg", ".png"}

images = [
    p for p in DATASET_DIR.rglob("*")
    if p.is_file()
    and p.suffix.lower() in extensions
]

classes = Counter(p.parent.name for p in images)

print("Total images:", len(images))
print("Total classes:", len(classes))

print("\nCLASS DISTRIBUTION")

for name, count in sorted(classes.items()):
    print(f"{name}: {count}")

print("\nSAMPLE IMAGE PATHS")

for path in images[:5]:
    print(path.relative_to(DATASET_DIR))

print("\nOFFICIAL DATASET SPLITS")

for name in ["color_train.txt", "color_test.txt"]:

    path = SPLIT_DIR / name

    lines = path.read_text(
        encoding="utf-8"
    ).splitlines()

    print(f"\n{name}")
    print("Total entries:", len(lines))

    for line in lines[:5]:
        print(line)