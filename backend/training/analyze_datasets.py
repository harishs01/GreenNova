from pathlib import Path
import pandas as pd

BASE_DIR = Path(__file__).resolve().parents[1]
DATASET_DIR = BASE_DIR / "datasets" / "raw"

files = list(DATASET_DIR.glob("*.csv"))

if not files:
    print("No CSV datasets found!")
    exit()

for file in files:

    print("\n" + "=" * 70)
    print("DATASET:", file.name)
    print("=" * 70)

    try:
        df = pd.read_csv(file, low_memory=False)

        print("\n1. DATASET SHAPE")
        print("Total rows:", df.shape[0])
        print("Total columns:", df.shape[1])

        print("\n2. COLUMN NAMES")
        for column in df.columns:
            print(column)

        print("\n3. FIRST 5 ROWS")
        print(df.head().to_string())

        print("\n4. DATA TYPES")
        print(df.dtypes)

        print("\n5. MISSING VALUES")
        print(df.isnull().sum())

        print("\n6. DUPLICATE ROWS")
        print(df.duplicated().sum())

        print("\n7. UNIQUE VALUE COUNTS")
        print(df.nunique())

        print("\n8. CATEGORICAL VALUES")

        for column in df.columns:

            if df[column].nunique() <= 20:

                print(f"\nColumn: {column}")
                print(df[column].value_counts(dropna=False))

        print("\n9. STATISTICAL SUMMARY")
        print(df.describe(include="all").to_string())

        print("\nAnalysis completed successfully!")

    except Exception as e:
        print("ERROR:", e)