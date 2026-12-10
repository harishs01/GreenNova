import random
import copy
import json
from pathlib import Path

import numpy as np
import pandas as pd

import torch
import torch.nn as nn
import torch.nn.functional as F

from torch.utils.data import (
    Dataset,
    DataLoader,
    WeightedRandomSampler
)

from torchvision import models, transforms
from PIL import Image

from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score
from tqdm import tqdm


# ==========================================
# CONFIGURATION
# ==========================================

SEED = 42
IMG_SIZE = 224
BATCH_SIZE = 16

HEAD_EPOCHS = 5
FINE_TUNE_EPOCHS = 10

SAMPLES_PER_EPOCH = 4000

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

BASE_DIR = Path(__file__).resolve().parents[1]

DATA_DIR = BASE_DIR / "datasets" / "processed"
MODEL_DIR = BASE_DIR / "models"
EVAL_DIR = BASE_DIR / "evaluation"

MODEL_DIR.mkdir(exist_ok=True)
EVAL_DIR.mkdir(exist_ok=True)

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

print("Training device:", DEVICE)


# ==========================================
# LOAD DATASET
# ==========================================

df = pd.read_csv(DATA_DIR / "disease_train.csv")

with open(MODEL_DIR / "disease_classes.json") as f:
    CLASS_NAMES = json.load(f)

NUM_CLASSES = len(CLASS_NAMES)

class_mapping = {
    name: i for i, name in enumerate(CLASS_NAMES)
}

df["class_id"] = df["class_name"].map(class_mapping)

assert df["class_id"].notna().all()

df["class_id"] = df["class_id"].astype(int)

print("Total images:", len(df))
print("Total classes:", NUM_CLASSES)


# ==========================================
# TRAIN / VALIDATION SPLIT
# ==========================================

train_parts = []
val_parts = []

for _, group in df.groupby(["source", "class_id"]):

    if len(group) < 5:
        train_parts.append(group)
        continue

    train_group, val_group = train_test_split(
        group,
        test_size=0.15,
        random_state=SEED
    )

    train_parts.append(train_group)
    val_parts.append(val_group)

train_df = pd.concat(train_parts).reset_index(drop=True)
val_df = pd.concat(val_parts).reset_index(drop=True)

# Real-world validation
val_df = val_df[
    val_df["source"].str.lower() == "plantdoc"
].reset_index(drop=True)

assert len(val_df) > 0, "PlantDoc validation data missing"

print("Training images:", len(train_df))
print("Real-world validation images:", len(val_df))


# ==========================================
# IMAGE TRANSFORMATIONS
# ==========================================

train_transform = transforms.Compose([

    transforms.RandomResizedCrop(
        IMG_SIZE,
        scale=(0.70, 1.0)
    ),

    transforms.RandomHorizontalFlip(),

    transforms.RandomRotation(20),

    transforms.ColorJitter(
        brightness=0.25,
        contrast=0.25,
        saturation=0.15,
        hue=0.03
    ),

    transforms.ToTensor(),

    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

val_transform = transforms.Compose([

    transforms.Resize((IMG_SIZE, IMG_SIZE)),

    transforms.ToTensor(),

    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])


# ==========================================
# CUSTOM DATASET
# ==========================================

class DiseaseDataset(Dataset):

    def __init__(self, dataframe, transform):
        self.df = dataframe
        self.transform = transform

    def __len__(self):
        return len(self.df)

    def __getitem__(self, index):

        row = self.df.iloc[index]

        with Image.open(row["image_path"]) as img:
            image = img.convert("RGB")

        image = self.transform(image)

        label = int(row["class_id"])

        return image, label


train_dataset = DiseaseDataset(
    train_df,
    train_transform
)

val_dataset = DiseaseDataset(
    val_df,
    val_transform
)


# ==========================================
# SOURCE + CLASS BALANCING
# ==========================================

weights = np.zeros(len(train_df), dtype=np.float64)

for source, source_group in train_df.groupby("source"):

    counts = source_group["class_id"].value_counts()

    source_weights = source_group["class_id"].map(
        lambda c: 1.0 / np.sqrt(counts[c])
    ).to_numpy()

    source_weights /= source_weights.sum()

    weights[source_group.index] = source_weights

sampler = WeightedRandomSampler(
    weights=torch.as_tensor(weights, dtype=torch.double),
    num_samples=SAMPLES_PER_EPOCH,
    replacement=True
)

train_loader = DataLoader(
    train_dataset,
    batch_size=BATCH_SIZE,
    sampler=sampler,
    num_workers=0
)

val_loader = DataLoader(
    val_dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0
)


# ==========================================
# FOCAL LOSS
# ==========================================

class FocalLoss(nn.Module):

    def __init__(self, gamma=2.0):
        super().__init__()
        self.gamma = gamma

    def forward(self, logits, targets):

        ce_loss = F.cross_entropy(
            logits,
            targets,
            reduction="none"
        )

        pt = torch.exp(-ce_loss)

        loss = (1 - pt) ** self.gamma * ce_loss

        return loss.mean()


criterion = FocalLoss(gamma=2.0)


# ==========================================
# EFFICIENTNET B0 MODEL
# ==========================================

model = models.efficientnet_b0(
    weights=models.EfficientNet_B0_Weights.DEFAULT
)

# Freeze pretrained feature extractor
for param in model.features.parameters():
    param.requires_grad = False

in_features = model.classifier[1].in_features

model.classifier = nn.Sequential(
    nn.Dropout(0.3),
    nn.Linear(in_features, NUM_CLASSES)
)

model = model.to(DEVICE)

print("EfficientNetB0 loaded successfully")


# ==========================================
# TRAINING FUNCTION
# ==========================================

def train_epoch(optimizer):

    model.train()

    # Keep frozen feature blocks in evaluation mode
    for block in model.features:
        if not any(p.requires_grad for p in block.parameters()):
            block.eval()

    # Keep BatchNorm statistics stable
    for module in model.features.modules():
        if isinstance(module, nn.BatchNorm2d):
            module.eval()

    total_loss = 0
    correct = 0
    total = 0

    progress = tqdm(train_loader, desc="Training")

    for images, labels in progress:

        images = images.to(DEVICE)
        labels = labels.to(DEVICE)

        optimizer.zero_grad()

        outputs = model(images)

        loss = criterion(outputs, labels)

        loss.backward()
        optimizer.step()

        total_loss += loss.item() * labels.size(0)

        predictions = outputs.argmax(dim=1)

        correct += (predictions == labels).sum().item()
        total += labels.size(0)

        progress.set_postfix(
            loss=f"{total_loss / total:.4f}",
            accuracy=f"{correct / total:.4f}"
        )

    return total_loss / total, correct / total


# ==========================================
# VALIDATION FUNCTION
# ==========================================

def validate():

    model.eval()

    predictions = []
    targets = []

    total_loss = 0
    total = 0

    with torch.no_grad():

        for images, labels in tqdm(
            val_loader,
            desc="Validating"
        ):

            images = images.to(DEVICE)
            labels = labels.to(DEVICE)

            outputs = model(images)

            loss = criterion(outputs, labels)

            total_loss += loss.item() * labels.size(0)
            total += labels.size(0)

            predicted = outputs.argmax(dim=1)

            predictions.extend(predicted.cpu().tolist())
            targets.extend(labels.cpu().tolist())

    accuracy = accuracy_score(targets, predictions)

    macro_f1 = f1_score(
        targets,
        predictions,
        labels=np.unique(targets),
        average="macro",
        zero_division=0
    )

    return total_loss / total, accuracy, macro_f1


# ==========================================
# TRAINING CONTROLLER
# ==========================================

best_f1 = -1
best_state = None
history = []


def run_training(epochs, learning_rate, stage):

    global best_f1, best_state

    optimizer = torch.optim.AdamW(
        filter(
            lambda p: p.requires_grad,
            model.parameters()
        ),
        lr=learning_rate,
        weight_decay=1e-4
    )

    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer,
        mode="max",
        factor=0.5,
        patience=2
    )

    patience = 4
    no_improvement = 0
    stage_best = -1

    for epoch in range(epochs):

        print("\n" + "=" * 55)
        print(f"{stage} | Epoch {epoch + 1}/{epochs}")
        print("=" * 55)

        train_loss, train_acc = train_epoch(optimizer)

        val_loss, val_acc, val_f1 = validate()

        scheduler.step(val_f1)

        print(f"Train Loss: {train_loss:.4f}")
        print(f"Train Accuracy: {train_acc:.4f}")
        print(f"PlantDoc Val Loss: {val_loss:.4f}")
        print(f"PlantDoc Val Accuracy: {val_acc:.4f}")
        print(f"PlantDoc Val Macro F1: {val_f1:.4f}")

        history.append({
            "stage": stage,
            "epoch": epoch + 1,
            "train_loss": train_loss,
            "train_accuracy": train_acc,
            "val_loss": val_loss,
            "val_accuracy": val_acc,
            "val_macro_f1": val_f1
        })

        pd.DataFrame(history).to_csv(
            EVAL_DIR / "disease_v3_training.csv",
            index=False
        )

        if val_f1 > best_f1:

            best_f1 = val_f1

            best_state = copy.deepcopy(
                model.state_dict()
            )

            torch.save({
                "model_state_dict": best_state,
                "class_names": CLASS_NAMES,
                "architecture": "efficientnet_b0",
                "image_size": IMG_SIZE,
                "best_macro_f1": best_f1
            }, MODEL_DIR / "plant_disease_v3.pth")

            print("Best V3 model saved!")

        if val_f1 > stage_best:
            stage_best = val_f1
            no_improvement = 0
        else:
            no_improvement += 1

        if no_improvement >= patience:
            print("Early stopping triggered")
            break


# ==========================================
# STAGE 1: TRAIN CLASSIFICATION HEAD
# ==========================================

print("\nSTAGE 1: Classification head training")

run_training(
    epochs=HEAD_EPOCHS,
    learning_rate=0.001,
    stage="Head Training"
)

model.load_state_dict(best_state)


# ==========================================
# STAGE 2: FINE-TUNING
# ==========================================

print("\nSTAGE 2: Fine-tuning EfficientNetB0")

for block in model.features[-3:]:
    for param in block.parameters():
        param.requires_grad = True

for module in model.features.modules():
    if isinstance(module, nn.BatchNorm2d):
        for param in module.parameters():
            param.requires_grad = False

run_training(
    epochs=FINE_TUNE_EPOCHS,
    learning_rate=0.00001,
    stage="Fine Tuning"
)

model.load_state_dict(best_state)

print("\n" + "=" * 55)
print("V3 TRAINING COMPLETED")
print("=" * 55)

print(f"Best Validation Macro F1: {best_f1:.4f}")

print(
    "Model saved:",
    MODEL_DIR / "plant_disease_v3.pth"
)