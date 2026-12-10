import os

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

from pathlib import Path
import json
import numpy as np
import tensorflow as tf
import matplotlib.pyplot as plt

from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    balanced_accuracy_score
)
from sklearn.utils.class_weight import compute_class_weight

from tensorflow import keras
from tensorflow.keras import layers


# CONFIGURATION

SEED = 42
IMG_SIZE = 160
BATCH_SIZE = 16
EPOCHS = 10

keras.utils.set_random_seed(SEED)

BASE_DIR = Path(__file__).resolve().parents[1]

DATASET_DIR = (
    Path.home()
    / "MLDatasets"
    / "PlantVillage"
)

SPLIT_DIR = (
    BASE_DIR
    / "datasets"
    / "raw"
    / "PlantVillage"
    / "splits"
)

MODEL_DIR = BASE_DIR / "models"
EVALUATION_DIR = BASE_DIR / "evaluation"

MODEL_DIR.mkdir(parents=True, exist_ok=True)
EVALUATION_DIR.mkdir(parents=True, exist_ok=True)


# SELECT CROPS

SELECTED_CROPS = [
    "Tomato",
    "Potato",
    "Pepper,_bell"
]


# LOAD OFFICIAL SPLITS

def load_split(filename):

    split_file = SPLIT_DIR / filename

    paths = []
    labels = []

    for line in split_file.read_text(
        encoding="utf-8"
    ).splitlines():

        line = line.strip()

        if not line:
            continue

        path = DATASET_DIR / line

        class_name = path.parent.name

        crop_name = class_name.split("___")[0]

        if crop_name not in SELECTED_CROPS:
            continue

        if not path.is_file():
            raise FileNotFoundError(path)

        paths.append(str(path))
        labels.append(class_name)

    return paths, labels


train_paths, train_labels = load_split(
    "color_train.txt"
)

test_paths, test_labels = load_split(
    "color_test.txt"
)


# CHECK SPLIT OVERLAP

overlap = set(train_paths) & set(test_paths)

if overlap:
    raise ValueError("Train-test image overlap detected")


# CLASS ENCODING

class_names = sorted(set(train_labels))

class_to_id = {
    name: i
    for i, name in enumerate(class_names)
}

NUM_CLASSES = len(class_names)

train_labels = np.array([
    class_to_id[name]
    for name in train_labels
])

test_labels = np.array([
    class_to_id[name]
    for name in test_labels
])


# VALIDATION SPLIT

train_paths, val_paths, train_labels, val_labels = (
    train_test_split(
        train_paths,
        train_labels,
        test_size=0.15,
        random_state=SEED,
        stratify=train_labels
    )
)

print("\nDATASET INFORMATION")

print("Training images:", len(train_paths))
print("Validation images:", len(val_paths))
print("Testing images:", len(test_paths))
print("Total classes:", NUM_CLASSES)

for i, name in enumerate(class_names):
    print(i, name)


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


# CREATE TENSORFLOW DATASETS

def create_dataset(paths, labels, training=False):

    dataset = tf.data.Dataset.from_tensor_slices(
        (paths, labels)
    )

    if training:

        dataset = dataset.shuffle(
            buffer_size=2048,
            seed=SEED
        )

    dataset = dataset.map(
        load_image,
        num_parallel_calls=tf.data.AUTOTUNE
    )

    dataset = dataset.batch(BATCH_SIZE)

    return dataset.prefetch(tf.data.AUTOTUNE)


train_ds = create_dataset(
    train_paths,
    train_labels,
    training=True
)

val_ds = create_dataset(
    val_paths,
    val_labels
)

test_ds = create_dataset(
    test_paths,
    test_labels
)


# CLASS WEIGHTS

weights = compute_class_weight(
    class_weight="balanced",
    classes=np.arange(NUM_CLASSES),
    y=train_labels
)

class_weights = {
    i: float(weight)
    for i, weight in enumerate(weights)
}


# DATA AUGMENTATION

augmentation = keras.Sequential([
    layers.RandomFlip("horizontal"),
    layers.RandomRotation(0.10),
    layers.RandomZoom(0.10)
])


# MOBILENETV2 BASE MODEL

base_model = keras.applications.MobileNetV2(
    input_shape=(IMG_SIZE, IMG_SIZE, 3),
    include_top=False,
    weights="imagenet"
)

base_model.trainable = False


# BUILD MODEL

inputs = keras.Input(
    shape=(IMG_SIZE, IMG_SIZE, 3)
)

x = augmentation(inputs)

# Convert pixel values from 0-255 to -1 to 1

x = layers.Rescaling(
    scale=1.0 / 127.5,
    offset=-1
)(x)

x = base_model(x, training=False)

x = layers.GlobalAveragePooling2D()(x)

x = layers.Dense(
    128,
    activation="relu"
)(x)

x = layers.Dropout(0.30)(x)

outputs = layers.Dense(
    NUM_CLASSES,
    activation="softmax"
)(x)

model = keras.Model(inputs, outputs)


# COMPILE MODEL

model.compile(
    optimizer=keras.optimizers.Adam(
        learning_rate=0.001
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
        filepath=str(
            MODEL_DIR / "plant_disease_model.keras"
        ),
        monitor="val_loss",
        save_best_only=True
    ),

    keras.callbacks.ReduceLROnPlateau(
        monitor="val_loss",
        factor=0.5,
        patience=2,
        min_lr=0.00001
    ),

    keras.callbacks.CSVLogger(
        str(EVALUATION_DIR / "disease_training.csv")
    )
]


# TRAIN MODEL

print("\nSTARTING DISEASE MODEL TRAINING")

history = model.fit(
    train_ds,
    validation_data=val_ds,
    epochs=EPOCHS,
    class_weight=class_weights,
    callbacks=callbacks
)


# LOAD BEST MODEL

model = keras.models.load_model(
    MODEL_DIR / "plant_disease_model.keras"
)


# EVALUATE MODEL

test_loss, test_accuracy = model.evaluate(
    test_ds
)

print("\nMODEL PERFORMANCE")

print("Test Accuracy:", test_accuracy)
print("Test Loss:", test_loss)


# PREDICTIONS

probabilities = model.predict(test_ds)

predictions = np.argmax(
    probabilities,
    axis=1
)

balanced_accuracy = balanced_accuracy_score(
    test_labels,
    predictions
)

print("Balanced Accuracy:", balanced_accuracy)

report = classification_report(
    test_labels,
    predictions,
    labels=np.arange(NUM_CLASSES),
    target_names=class_names,
    zero_division=0
)

print("\nCLASSIFICATION REPORT")

print(report)


# SAVE CONFUSION MATRIX

cm = confusion_matrix(
    test_labels,
    predictions,
    labels=np.arange(NUM_CLASSES)
)

np.save(
    EVALUATION_DIR / "disease_confusion_matrix.npy",
    cm
)


# SAVE CLASS LABELS

with open(
    MODEL_DIR / "disease_classes.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        class_names,
        file,
        indent=4
    )


# SAVE EVALUATION REPORT

with open(
    EVALUATION_DIR / "disease_model_report.txt",
    "w",
    encoding="utf-8"
) as file:

    file.write(
        f"Test Accuracy: {test_accuracy}\n"
    )

    file.write(
        f"Balanced Accuracy: {balanced_accuracy}\n"
    )

    file.write(
        f"Test Loss: {test_loss}\n\n"
    )

    file.write(report)


# ACCURACY GRAPH

plt.figure(figsize=(10, 6))

plt.plot(
    history.history["accuracy"],
    label="Training Accuracy"
)

plt.plot(
    history.history["val_accuracy"],
    label="Validation Accuracy"
)

plt.xlabel("Epoch")
plt.ylabel("Accuracy")
plt.title("Plant Disease Model Accuracy")
plt.legend()
plt.grid(True)
plt.tight_layout()

plt.savefig(
    EVALUATION_DIR / "disease_accuracy.png"
)

plt.close()


# LOSS GRAPH

plt.figure(figsize=(10, 6))

plt.plot(
    history.history["loss"],
    label="Training Loss"
)

plt.plot(
    history.history["val_loss"],
    label="Validation Loss"
)

plt.xlabel("Epoch")
plt.ylabel("Loss")
plt.title("Plant Disease Model Loss")
plt.legend()
plt.grid(True)
plt.tight_layout()

plt.savefig(
    EVALUATION_DIR / "disease_loss.png"
)

plt.close()

print("\nDisease model saved successfully!")