import sys
import json
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]

sys.path.insert(0, str(BASE_DIR))


from ai_agent.treatment_agent import treatment_agent


def main():

    print("=" * 60)

    print("GREENNOVA AI TREATMENT AGENT")

    print("=" * 60)

    while True:

        crop = input(
            "\nEnter crop name (q to exit): "
        ).strip()

        if crop.lower() == "q":
            break

        disease = input(
            "Enter disease name: "
        ).strip()

        try:

            confidence = float(
                input("Prediction confidence (0-100): ")
            )

            result = treatment_agent.generate_plan(

                crop_name=crop,

                disease_name=disease,

                confidence=confidence,

                plant_details={

                    "growing_environment": "urban garden",

                    "location": "Tamil Nadu, India"

                }

            )

            print("\nAI TREATMENT REPORT")

            print("=" * 60)

            print(
                json.dumps(
                    result,
                    indent=4,
                    ensure_ascii=False
                )
            )

        except Exception as error:

            print(f"\nError: {error}")


if __name__ == "__main__":

    main()