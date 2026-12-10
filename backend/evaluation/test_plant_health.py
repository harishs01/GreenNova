import sys
import json
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]

sys.path.insert(0, str(BASE_DIR))


from ai_agent.plant_health_engine import plant_health_engine


print("=" * 60)
print("GREENNOVA AI PLANT HEALTH DETECTION")
print("=" * 60)


while True:

    image_path = input(
        "\nEnter image path (or q to exit): "
    ).strip().strip('"')

    if image_path.lower() == "q":
        break

    path = Path(image_path)

    if not path.is_file():

        print("Image not found")

        continue

    try:

        image_bytes = path.read_bytes()

        print("\nAnalyzing plant image...\n")

        result = plant_health_engine.analyze(
            image_bytes
        )

        print("=" * 60)

        print("PLANT HEALTH REPORT")

        print("=" * 60)

        print(
            "Plant Name:",
            result.get("plant_name")
        )

        print(
            "Scientific Name:",
            result.get("scientific_name")
        )

        print(
            "Predicted Crop:",
            result.get("predicted_crop")
        )

        print(
            "Disease Candidate:",
            result.get("candidate_disease")
        )

        print(
            "Accepted Disease Prediction:",
            result.get("disease")
        )

        print(
            "Disease Confidence:",
            result.get("disease_confidence"),
            "%"
        )

        print(
            "Health Status:",
            result.get("status")
        )

        print(
            "Message:",
            result.get("message")
        )

        print("\nWarnings:")

        for warning in result.get("warnings", []):

            print("-", warning)

        print("\nFULL JSON RESPONSE:\n")

        print(
            json.dumps(
                result,
                indent=4,
                ensure_ascii=False
            )
        )

    except Exception as e:

        print("Error:", str(e))