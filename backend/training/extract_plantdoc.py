from pathlib import Path
import subprocess
import re

REPO_DIR = Path.home() / "MLDatasets" / "PlantDoc"

OUTPUT_DIR = Path.home() / "MLDatasets" / "PlantDoc_clean"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Read files from downloaded Git repository

result = subprocess.check_output(
    ["git", "ls-tree", "-r", "--name-only", "-z", "HEAD"],
    cwd=REPO_DIR
)

files = result.decode("utf-8").split("\0")

files = [
    f for f in files
    if f.startswith(("train/", "test/"))
]

print("Total dataset files:", len(files))

count = 0
renamed = 0
failed = 0

for file in files:

    # Replace invalid Windows filename characters

    safe_name = re.sub(
        r'[<>:"\\|?*]',
        "_",
        file
    )

    if safe_name != file:
        renamed += 1

    output_path = OUTPUT_DIR / safe_name

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    # Avoid overwriting files with identical sanitized names

    index = 1

    while output_path.exists():

        original = Path(safe_name)

        output_path = OUTPUT_DIR / original.with_name(
            f"{original.stem}_{index}{original.suffix}"
        )

        index += 1

    try:

        data = subprocess.check_output(
            ["git", "show", f"HEAD:{file}"],
            cwd=REPO_DIR
        )

        output_path.write_bytes(data)

        count += 1

        if count % 100 == 0:
            print(f"Extracted: {count}/{len(files)}")

    except Exception as error:

        failed += 1

        print("Failed:", file, error)

print("\n==============================")
print("EXTRACTION SUMMARY")
print("==============================")
print("Extracted files:", count)
print("Renamed files:", renamed)
print("Failed files:", failed)
print("Dataset location:", OUTPUT_DIR)
print("==============================")