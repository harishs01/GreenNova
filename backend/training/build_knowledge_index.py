import json
import re
from pathlib import Path

import pymupdf
import faiss
import numpy as np

from sentence_transformers import SentenceTransformer


BASE_DIR = Path(__file__).resolve().parents[1]

KNOWLEDGE_DIR = BASE_DIR / "datasets" / "crop_knowledge"
VECTOR_DIR = BASE_DIR / "vector_store"

INDEX_PATH = VECTOR_DIR / "knowledge.index"
METADATA_PATH = VECTOR_DIR / "knowledge_metadata.json"

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

CHUNK_SIZE = 120
CHUNK_OVERLAP = 25

VECTOR_DIR.mkdir(parents=True, exist_ok=True)


# ==========================================
# CROP AND DISEASE VOCABULARY
# ==========================================

CROPS = {
    "tomato": ["tomato", "tomatoes"],
    "potato": ["potato", "potatoes"],
    "bell pepper": [
    "bell pepper",
    "bell peppers",
    "capsicum",
    "sweet pepper",
    "pepper",
    "peppers"
],
    "chilli": ["chilli", "chili"],
    "onion": ["onion"],
    "brinjal": ["brinjal", "eggplant"],
    "banana": ["banana"],
    "cowpea": ["cowpea"],
    "beans": ["beans"],
    "cabbage": ["cabbage"],
    "cauliflower": ["cauliflower"]
}

DISEASES = {
    "early blight": [
        "early blight",
        "alternaria blight",
        "alternaria solani"
    ],
    "late blight": [
        "late blight",
        "phytophthora infestans"
    ],
    "bacterial spot": [
        "bacterial spot",
        "bacterial leaf spot",
        "xanthomonas"
    ],
    "leaf mold": [
        "leaf mold",
        "leaf mould",
        "passalora fulva",
        "cladosporium fulvum"
    ],
    "septoria leaf spot": [
        "septoria",
        "septoria lycopersici"
    ],
    "target spot": [
        "target spot",
        "corynespora cassiicola"
    ],
    "spider mites": [
        "spider mite",
        "spider mites",
        "tetranychus urticae"
    ],
    "mosaic virus": [
        "mosaic virus",
        "tomato mosaic virus"
    ],
    "yellow leaf curl virus": [
        "yellow leaf curl",
        "tylcv"
    ]
}


def clean_text(text):

    text = text.replace("\x00", "")
    text = re.sub(r"\s+", " ", text)

    return text.strip()


def contains_term(text, term):

    return bool(
        re.search(
            r"\b" + re.escape(term) + r"\b",
            text.lower()
        )
    )


def extract_metadata(text, vocabulary):

    return [
        name
        for name, aliases in vocabulary.items()
        if any(
            contains_term(text, alias)
            for alias in aliases
        )
    ]


# ==========================================
# COLUMN-AWARE PDF EXTRACTION
# ==========================================

def extract_regions(page):

    blocks = page.get_text("blocks")

    blocks = [
        block for block in blocks
        if len(block) >= 7
        and block[6] == 0
        and block[4].strip()
    ]

    middle = page.rect.width / 2

    left = []
    right = []
    spanning = []

    for block in blocks:

        x0, y0, x1, y1 = block[:4]

        if x1 <= middle + 12:
            left.append(block)

        elif x0 >= middle - 12:
            right.append(block)

        else:
            spanning.append(block)

    def join_blocks(items):

        items = sorted(
            items,
            key=lambda item: (item[1], item[0])
        )

        return "\n".join(
            item[4] for item in items
        )

    # Two-column document
    if left and right:

        regions = []

        if spanning:
            regions.append(
                join_blocks(spanning)
            )

        regions.append(join_blocks(left))
        regions.append(join_blocks(right))

        return regions

    # Single-column document
    return [join_blocks(blocks)]


# ==========================================
# TEXT CHUNKING
# ==========================================

def split_text(text):

    words = clean_text(text).split()

    chunks = []

    step = CHUNK_SIZE - CHUNK_OVERLAP

    for start in range(0, len(words), step):

        end = min(start + CHUNK_SIZE, len(words))

        chunk = " ".join(words[start:end])

        if len(chunk.split()) >= 10:
            chunks.append(chunk)

        if end == len(words):
            break

    return chunks


# ==========================================
# PROCESS PDF
# ==========================================

def extract_pdf(pdf_path):

    records = []

    empty_pages = 0

    print(f"\nProcessing: {pdf_path.name}")

    with pymupdf.open(pdf_path) as document:

        print(f"Pages: {len(document)}")

        for page_number, page in enumerate(
            document,
            start=1
        ):

            regions = extract_regions(page)

            if not any(
                region.strip() for region in regions
            ):

                empty_pages += 1
                continue

            chunk_number = 0

            for region in regions:

                for chunk in split_text(region):

                    chunk_number += 1

                    crops = extract_metadata(
                        chunk,
                        CROPS
                    )

                    diseases = extract_metadata(
                        chunk,
                        DISEASES
                    )

                    records.append({

                        "text": chunk,

                        "source": pdf_path.name,

                        "source_path": str(
                            pdf_path.relative_to(
                                KNOWLEDGE_DIR
                            )
                        ),

                        "category": pdf_path.parent.name,

                        "page": page_number,

                        "chunk": chunk_number,

                        "crops": crops,

                        "diseases": diseases

                    })

    print(f"Extracted chunks: {len(records)}")
    print(f"Pages without text: {empty_pages}")

    return records


# ==========================================
# BUILD VECTOR DATABASE
# ==========================================

def build_index():

    print("=" * 60)
    print("GREENNOVA HYBRID KNOWLEDGE INDEX")
    print("=" * 60)

    records = []

    pdf_files = sorted(
        KNOWLEDGE_DIR.rglob("*.pdf")
    )

    for pdf_path in pdf_files:

        records.extend(
            extract_pdf(pdf_path)
        )

    if not records:
        raise RuntimeError(
            "No knowledge extracted."
        )

    # Remove duplicate chunks within each document
    unique = {}

    for record in records:

        key = (
            record["source_path"],
            record["text"]
        )

        unique.setdefault(key, record)

    records = list(unique.values())

    print(f"\nTotal unique chunks: {len(records)}")

    print("Loading embedding model...")

    model = SentenceTransformer(MODEL_NAME)

    embeddings = model.encode(

        [record["text"] for record in records],

        batch_size=32,

        normalize_embeddings=True,

        convert_to_numpy=True,

        show_progress_bar=True

    )

    embeddings = np.ascontiguousarray(
        embeddings,
        dtype=np.float32
    )

    dimension = embeddings.shape[1]

    index = faiss.IndexFlatIP(dimension)

    index.add(embeddings)

    faiss.write_index(
        index,
        str(INDEX_PATH)
    )

    metadata = {

        "version": 2,

        "embedding_model": MODEL_NAME,

        "embedding_dimension": dimension,

        "total_chunks": len(records),

        "records": records

    }

    with open(
        METADATA_PATH,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            metadata,
            file,
            indent=2,
            ensure_ascii=False
        )

    print("\nHYBRID INDEX BUILT SUCCESSFULLY")

    print(f"Total vectors: {index.ntotal}")

    print(
        "Chunks with crop metadata:",
        sum(bool(r["crops"]) for r in records)
    )

    print(
        "Chunks with disease metadata:",
        sum(bool(r["diseases"]) for r in records)
    )

    print(f"Index: {INDEX_PATH}")
    print(f"Metadata: {METADATA_PATH}")


if __name__ == "__main__":

    build_index()