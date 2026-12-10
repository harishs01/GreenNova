import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]

sys.path.insert(0, str(BASE_DIR))

from ai_agent.knowledge_engine import knowledge_engine


def main():

    print("=" * 60)
    print("GREENNOVA HYBRID RAG TEST")
    print("=" * 60)

    knowledge_engine.load()

    while True:

        crop = input(
            "\nEnter crop name (q to exit): "
        ).strip()

        if crop.lower() == "q":
            break

        disease = input(
            "Enter disease name: "
        ).strip()

        results = knowledge_engine.get_disease_knowledge(
            crop,
            disease
        )

        print(f"\nRetrieved chunks: {len(results)}")

        if not results:

            print(
                "Insufficient crop-specific disease knowledge."
            )

            continue

        for number, result in enumerate(
            results,
            start=1
        ):

            print(f"\nRESULT {number}")

            print(f"Source: {result['source']}")

            print(f"Page: {result['page']}")

            print(f"Crops: {result['crops']}")

            print(f"Diseases: {result['diseases']}")

            print(f"Semantic: {result['similarity']}")

            print(f"BM25: {result['bm25_score']}")

            print(f"Hybrid: {result['hybrid_score']}")

            print(f"Rerank: {result['rerank_score']}")

            print("\nKnowledge:")

            print(result["text"])

            print("-" * 60)


if __name__ == "__main__":

    main()