import json
import re
from pathlib import Path
from threading import Lock

import faiss
import numpy as np

from rank_bm25 import BM25Okapi

from sentence_transformers import (
    SentenceTransformer,
    CrossEncoder
)


BASE_DIR = Path(__file__).resolve().parents[1]

VECTOR_DIR = BASE_DIR / "vector_store"

INDEX_PATH = VECTOR_DIR / "knowledge.index"

METADATA_PATH = VECTOR_DIR / "knowledge_metadata.json"

RERANK_MODEL = "cross-encoder/ms-marco-MiniLM-L-6-v2"


class KnowledgeEngine:

    def __init__(self):

        self.model = None
        self.reranker = None
        self.index = None
        self.bm25 = None

        self.records = []

        self.loaded = False

        self.load_lock = Lock()
        self.predict_lock = Lock()


    # ==========================================
    # TEXT TOKENIZATION
    # ==========================================

    @staticmethod
    def tokenize(text):

        return re.findall(
            r"\b[a-zA-Z0-9]+\b",
            text.lower()
        )


    # ==========================================
    # LOAD MODELS AND DATABASE
    # ==========================================

    def load(self):

        with self.load_lock:

            if self.loaded:
                return

            print("Loading Hybrid RAG Engine...")

            with open(
                METADATA_PATH,
                "r",
                encoding="utf-8"
            ) as file:

                metadata = json.load(file)

            if metadata.get("version") != 2:

                raise RuntimeError(
                    "Rebuild knowledge index first."
                )

            self.records = metadata["records"]

            self.index = faiss.read_index(
                str(INDEX_PATH)
            )

            self.model = SentenceTransformer(
                metadata["embedding_model"]
            )

            if self.index.ntotal != len(self.records):

                raise ValueError(
                    "Index and metadata mismatch."
                )

            if hasattr(
                self.model,
                "get_embedding_dimension"
            ):

                dimension = (
                    self.model.get_embedding_dimension()
                )

            else:

                dimension = (
                    self.model.get_sentence_embedding_dimension()
                )

            if self.index.d != dimension:

                raise ValueError(
                    "Embedding dimension mismatch."
                )

            print("Building BM25 keyword index...")

            corpus = [

                self.tokenize(record["text"])

                for record in self.records

            ]

            self.bm25 = BM25Okapi(corpus)

            print("Loading Cross-Encoder reranker...")

            self.reranker = CrossEncoder(
                RERANK_MODEL
            )

            self.loaded = True

            print("Hybrid RAG Engine loaded")

            print(f"Knowledge chunks: {len(self.records)}")


    # ==========================================
    # NORMALIZE MODEL DISEASE LABELS
    # ==========================================

    @staticmethod
    def normalize_disease(disease):

        disease = disease.lower()

        disease = disease.replace("_", " ")

        if "yellow leaf curl" in disease:
            return "yellow leaf curl virus"

        if "mosaic virus" in disease:
            return "mosaic virus"

        if "spider mite" in disease:
            return "spider mites"

        if "leaf mould" in disease:
            return "leaf mold"

        return disease.strip()


    @staticmethod
    def normalize_crop(crop):

        crop = crop.lower().strip()

        if crop in [
            "pepper",
            "pepper, bell",
            "pepper,_bell",
            "capsicum",
            "bell pepper"
        ]:

            return "bell pepper"

        if crop == "garden tomato":

            return "tomato"

        return crop


    # ==========================================
    # CROP AND DISEASE FILTERING
    # ==========================================

    def filter_candidates(
        self,
        crop,
        disease
    ):

        candidates = []

        for index, record in enumerate(
            self.records
        ):

            crops = record.get("crops", [])

            diseases = record.get("diseases", [])

            # Require explicit crop match
            if crop not in crops:
                continue

            # Require explicit disease match
            if disease not in diseases:
                continue

            candidates.append(index)

        return candidates


    # ==========================================
    # HYBRID SEARCH
    # ==========================================

    def search(
        self,
        query,
        crop_name,
        disease_name,
        top_k=5
    ):

        self.load()

        crop = self.normalize_crop(crop_name)

        disease = self.normalize_disease(
            disease_name
        )

        candidates = self.filter_candidates(
            crop,
            disease
        )

        if not candidates:

            print(
                f"No matching knowledge: {crop} / {disease}"
            )

            return []

        with self.predict_lock:

            embedding = self.model.encode(

                [query],

                normalize_embeddings=True,

                convert_to_numpy=True

            )

            embedding = np.ascontiguousarray(
                embedding,
                dtype=np.float32
            )

            semantic_scores, semantic_indices = (
                self.index.search(
                    embedding,
                    self.index.ntotal
                )
            )

            semantic_map = {

                int(index): float(score)

                for index, score in zip(

                    semantic_indices[0],

                    semantic_scores[0]

                )

                if index >= 0

            }

            keyword_scores = self.bm25.get_scores(
                self.tokenize(query)
            )

            # Rank semantic candidates
            semantic_ranked = sorted(

                candidates,

                key=lambda i: semantic_map.get(i, -1),

                reverse=True

            )

            # Rank keyword candidates
            keyword_ranked = sorted(

                candidates,

                key=lambda i: keyword_scores[i],

                reverse=True

            )

            # Reciprocal Rank Fusion
            fusion_scores = {}

            for ranked_list in [
                semantic_ranked,
                keyword_ranked
            ]:

                for rank, index in enumerate(
                    ranked_list,
                    start=1
                ):

                    fusion_scores[index] = (

                        fusion_scores.get(index, 0)

                        + 1 / (60 + rank)

                    )

            ranked_candidates = sorted(

                fusion_scores,

                key=fusion_scores.get,

                reverse=True

            )[:20]

            # AI reranking
            pairs = [

                (
                    query,
                    self.records[index]["text"]
                )

                for index in ranked_candidates

            ]

            rerank_scores = self.reranker.predict(
                pairs
            )

        final_results = []

        for index, rerank_score in zip(

            ranked_candidates,

            rerank_scores

        ):

            record = self.records[index]

            final_results.append({

                **record,

                "similarity": round(
                    semantic_map.get(index, 0),
                    4
                ),

                "bm25_score": round(
                    float(keyword_scores[index]),
                    4
                ),

                "hybrid_score": round(
                    fusion_scores[index],
                    6
                ),

                "rerank_score": round(
                    float(rerank_score),
                    4
                )

            })

        final_results.sort(

            key=lambda item: item["rerank_score"],

            reverse=True

        )

        return final_results[:top_k]


    # ==========================================
    # DISEASE KNOWLEDGE RETRIEVAL
    # ==========================================

    def get_disease_knowledge(
        self,
        crop_name,
        disease_name
    ):

        query = (

            f"{crop_name} {disease_name} "

            "symptoms causes disease management "

            "treatment prevention cultural control"

        )

        return self.search(

            query=query,

            crop_name=crop_name,

            disease_name=disease_name,

            top_k=5

        )


    # ==========================================
    # BUILD LLM CONTEXT
    # ==========================================

    def build_context(self, results):

        sections = []

        for number, result in enumerate(
            results,
            start=1
        ):

            sections.append(

                f"[Source {number}]\n"

                f"Document: {result['source']}\n"

                f"Page: {result['page']}\n"

                f"Content: {result['text']}\n"

            )

        return "\n".join(sections)


knowledge_engine = KnowledgeEngine()