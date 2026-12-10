import os

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

from pathlib import Path
import json
import math

import pandas as pd
import numpy as np
import tensorflow as tf

from tensorflow import keras
from tensorflow.keras import layers
from sklearn.model_selection import train_test_split


# CONFIGURATION

SEED = 42
IMG_SIZE = 160
BATCH_SIZE = 16
EPOCHS = 10
SAMPLES_PER_EPOCH = 4000
LEARNING_RATE = 0.00001

keras.utils.set_random_seed(SEED)

BASE_DIR = Path(__file__).resolve().parents[1]

DATA_DIR = BASE_DIR / "datasets" / "processed"
MODEL_DIR = BASE_DIR / "models"
EVAL_DIR = BASE_DIR / "evaluation"

EVAL_DIR.mkdir(exist_ok=True)

V1_PATH = MODEL_DIR / "plant_disease_model.keras"
V2_PATH = MODEL_DIR / "plant_disease_v2.keras"

CLASSES_PATH = MODEL_DIR / "disease_classes.json"


# LOAD CLASS LABELS

with open(CLASSES_PATH, encoding="utf-8") as f:
    class_names = json.load(f)

NUM_CLASSES = len(class_names)


# LOAD TRAINING MANIFEST

df = pd.read_csv(DATA_DIR / "disease_train.csv")

pv = df[df["source"] == "PlantVillage"].copy()

pd_data = df[df["source"] == "PlantDoc"].copy()

print("PlantVillage images:", len(pv))
print("PlantDoc images:", len(pd_data))


# CREATE VALIDATION SPLIT
# Keep official test images untouched

def split_data(data):

    train_parts = []
    val_parts = []

    for label, group in data.groupby("class_id"):

        if len(group) < 5:
            train_parts.append(group)
            continue

        train, val = train_test_split(
            group,
            test_size=0.15,
            random_state=SEED
        )

        train_parts.append(train)
        val_parts.append(val)

    return (
        pd.concat(train_parts, ignore_index=True),
        pd.concat(val_parts, ignore_index=True)
    )


pv_train, pv_val = split_data(pv)

pd_train, pd_val = split_data(pd_data)

validation_df = pd.concat(
    [pv_val, pd_val],
    ignore_index=True
)

print("\nTRAINING SPLIT")

print("PlantVillage train:", len(pv_train))
print("PlantDoc train:", len(pd_train))
print("PlantVillage validation:", len(pv_val))
print("PlantDoc validation:", len(pd_val))


# IMAGE PREPROCESSING

def load_image(path, label):

    image = tf.io.read_file(path)

    image = tf.io.decode_image(
        image,
        channels=3,
        expand_animations=False
    )

    image.set_shape([None, None, 3])

    image = tf.image.resize(
        image,
        [IMG_SIZE, IMG_SIZE]
    )

    image = tf.cast(image, tf.float32)

    return image, label


# CREATE TENSORFLOW DATASET

def create_dataset(data, training=False):

    paths = data["image_path"].astype(str).tolist()

    labels = data["class_id"].astype("int32").tolist()

    dataset = tf.data.Dataset.from_tensor_slices(
        (paths, labels)
    )

    if training:

        dataset = dataset.shuffle(
            min(len(data), 4096),
            seed=SEED,
            reshuffle_each_iteration=True
        )

        dataset = dataset.repeat()

    dataset = dataset.map(
        load_image,
        num_parallel_calls=tf.data.AUTOTUNE
    )

    return dataset


# SOURCE BALANCED TRAINING

pv_dataset = create_dataset(
    pv_train,
    training=True
)

pd_dataset = create_dataset(
    pd_train,
    training=True
)

train_dataset = tf.data.Dataset.sample_from_datasets(
    [pv_dataset, pd_dataset],
    weights=[0.5, 0.5],
    seed=SEED
)

train_dataset = train_dataset.batch(
    BATCH_SIZE
).prefetch(tf.data.AUTOTUNE)


# REAL-WORLD VALIDATION

val_dataset = create_dataset(pd_val)

val_dataset = val_dataset.batch(
    BATCH_SIZE
).prefetch(tf.data.AUTOTUNE)


# LOAD EXISTING MODEL

print("\nLoading MobileNetV2 V1...")

old_model = keras.models.load_model(
    V1_PATH,
    compile=False
)

if old_model.output_shape[-1] != NUM_CLASSES:
    raise ValueError("Model class count mismatch")


# FIND MOBILENETV2 BASE

base_model = None

for layer in old_model.layers:

    if isinstance(layer, keras.Model):

        if "mobilenet" in layer.name.lower():

            base_model = layer
            break

if base_model is None:
    raise ValueError("MobileNetV2 base model not found")

print("Base model:", base_model.name)


# UNFREEZE LAST 30 LAYERS

old_model.trainable = True

base_model.trainable = True

for layer in base_model.layers:

    layer.trainable = False

for layer in base_model.layers[-30:]:

    if not isinstance(
        layer,
        layers.BatchNormalization
    ):

        layer.trainable = True


# ADD REAL-WORLD DATA AUGMENTATION

augmentation = keras.Sequential([
    layers.RandomBrightness(
        factor=0.15,
        value_range=(0, 255)
    ),
    layers.RandomContrast(0.20)
], name="real_world_augmentation")


# BUILD V2 MODEL

inputs = keras.Input(
    shape=(IMG_SIZE, IMG_SIZE, 3)
)

x = augmentation(inputs)

outputs = old_model(x)

model = keras.Model(
    inputs,
    outputs,
    name="GreenNova_Disease_V2"
)


# COMPILE

model.compile(
    optimizer=keras.optimizers.Adam(
        learning_rate=LEARNING_RATE
    ),
    loss="sparse_categorical_crossentropy",
    metrics=["accuracy"]
)

model.summary()


# CALLBACKS

callbacks = [

    keras.callbacks.EarlyStopping(
        monitor="val_loss",
        patience=3,
        restore_best_weights=True
    ),

    keras.callbacks.ModelCheckpoint(
        str(V2_PATH),
        monitor="val_loss",
        save_best_only=True,
        verbose=1
    ),

    keras.callbacks.ReduceLROnPlateau(
        monitor="val_loss",
        factor=0.5,
        patience=2,
        min_lr=0.000001
    ),

    keras.callbacks.CSVLogger(
        str(EVAL_DIR / "disease_v2_training.csv")
    )
]


# FINE-TUNING

steps_per_epoch = math.ceil(
    SAMPLES_PER_EPOCH / BATCH_SIZE
)

print("\n" + "=" * 60)
print("STARTING DISEASE MODEL V2 FINE-TUNING")
print("=" * 60)

print("Epochs:", EPOCHS)
print("Steps per epoch:", steps_per_epoch)
print("Batch size:", BATCH_SIZE)
print("Learning rate:", LEARNING_RATE)

history = model.fit(
    train_dataset,
    validation_data=val_dataset,
    epochs=EPOCHS,
    steps_per_epoch=steps_per_epoch,
    callbacks=callbacks
)


# LOAD BEST MODEL

best_model = keras.models.load_model(
    V2_PATH,
    compile=False
)

best_model.compile(
    optimizer="adam",
    loss="sparse_categorical_crossentropy",
    metrics=["accuracy"]
)


# VALIDATE BOTH DATA SOURCES

for source, data in [
    ("PlantVillage", pv_val),
    ("PlantDoc", pd_val)
]:

    dataset = create_dataset(data).batch(BATCH_SIZE)

    loss, accuracy = best_model.evaluate(
        dataset,
        verbose=0
    )

    print(f"\n{source} Validation")
    print(f"Loss: {loss:.4f}")
    print(f"Accuracy: {accuracy * 100:.2f}%")


print("\n" + "=" * 60)
print("FINE-TUNING COMPLETED")
print("=" * 60)

print("V2 Model:", V2_PATH)
print("Original V1 model preserved.")