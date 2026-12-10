from pathlib import Path
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline

BASE_DIR = Path(__file__).resolve().parents[1]

RAW_DIR = BASE_DIR / "datasets" / "raw"

TARGET = "Irrigation_Need"


def load_irrigation_data():

    dataset_path = RAW_DIR / "irrigation_prediction.csv"

    if not dataset_path.exists():
        dataset_path = RAW_DIR / "irrigation.csv"

    if not dataset_path.exists():
        raise FileNotFoundError(
            "Irrigation dataset not found!"
        )

    df = pd.read_csv(dataset_path)

    df.columns = df.columns.str.strip()

    df = df.drop_duplicates()

    df = df.dropna(subset=[TARGET])

    df[TARGET] = df[TARGET].str.strip().str.upper()

    X = df.drop(columns=[TARGET])
    y = df[TARGET]

    return X, y


def build_preprocessor(X):

    categorical_columns = X.select_dtypes(
        include=["object", "category", "string"]
    ).columns.tolist()

    numerical_columns = X.select_dtypes(
        include=["number"]
    ).columns.tolist()

    numerical_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median"))
    ])

    categorical_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("encoder", OneHotEncoder(handle_unknown="ignore"))
    ])

    preprocessor = ColumnTransformer([
        ("numerical", numerical_pipeline, numerical_columns),
        ("categorical", categorical_pipeline, categorical_columns)
    ])

    return preprocessor