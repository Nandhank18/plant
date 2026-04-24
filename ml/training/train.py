import os
import json
import logging
import yaml
import numpy as np
import tensorflow as tf

from tensorflow.keras.applications import MobileNetV2
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input
from tensorflow.keras.preprocessing.image import ImageDataGenerator
from tensorflow.keras.callbacks import ModelCheckpoint, EarlyStopping, ReduceLROnPlateau

# ── LOAD CONFIG ──────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(BASE_DIR, "config.yaml")

with open(CONFIG_PATH, "r") as f:
    config = yaml.safe_load(f)

# Resolve paths
DATASET_PATH = os.path.join(BASE_DIR, config["paths"]["dataset"])
DEPLOY_MODEL_DIR = os.path.join(BASE_DIR, config["paths"]["deploy_dir"])
EXPERIMENT_LOG_DIR = os.path.join(BASE_DIR, config["paths"]["logs_dir"])
MODEL_NAME = config["paths"]["model_name"]
CLASSES_NAME = config["paths"]["classes_name"]

IMG_SIZE = tuple(config["model"]["input_shape"][:2])
BATCH_SIZE = config["training"]["batch_size"]
EPOCHS_INITIAL = config["training"]["epochs_initial"]
EPOCHS_FINE_TUNE = config["training"]["epochs_fine_tune"]

os.makedirs(DEPLOY_MODEL_DIR, exist_ok=True)
os.makedirs(EXPERIMENT_LOG_DIR, exist_ok=True)

# ── LOGGING ─────────────────────────────
logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
logger = logging.getLogger(__name__)

def train():
    logger.info("Loading dataset...")

    datagen = ImageDataGenerator(
        preprocessing_function=preprocess_input,
        validation_split=config["training"]["validation_split"],
        rotation_range=20,
        zoom_range=0.15,
        horizontal_flip=True,
        width_shift_range=0.1,
        height_shift_range=0.1
    )

    train_gen = datagen.flow_from_directory(
        DATASET_PATH,
        target_size=IMG_SIZE,
        batch_size=BATCH_SIZE,
        class_mode="categorical",
        subset="training",
        shuffle=True,
        seed=42
    )

    val_gen = datagen.flow_from_directory(
        DATASET_PATH,
        target_size=IMG_SIZE,
        batch_size=BATCH_SIZE,
        class_mode="categorical",
        subset="validation",
        shuffle=False
    )

    num_classes = train_gen.num_classes
    class_names = list(train_gen.class_indices.keys())

    # Save classes to deployment folder
    classes_path = os.path.join(DEPLOY_MODEL_DIR, CLASSES_NAME)
    with open(classes_path, "w") as f:
        json.dump(class_names, f, indent=4)

    logger.info(f"Classes detected: {num_classes}")

    # ── MODEL ─────────────────────────────
    logger.info(f"Building {config['model']['name']} model...")
    base_model = MobileNetV2(
        weights=config["model"]["weights"],
        include_top=False,
        input_shape=tuple(config["model"]["input_shape"])
    )
    base_model.trainable = False

    x = tf.keras.layers.GlobalAveragePooling2D()(base_model.output)
    x = tf.keras.layers.BatchNormalization()(x)
    x = tf.keras.layers.Dense(config["model"]["dense_units"], activation="relu")(x)
    x = tf.keras.layers.Dropout(config["model"]["dropout_rate"])(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax")(x)

    model = tf.keras.Model(inputs=base_model.input, outputs=outputs)

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=config["training"]["learning_rate_initial"]),
        loss="categorical_crossentropy",
        metrics=["accuracy"]
    )

    # ── CALLBACKS ─────────────────────────
    best_model_path = os.path.join(DEPLOY_MODEL_DIR, MODEL_NAME)
    
    callbacks = [
        ModelCheckpoint(best_model_path, monitor="val_accuracy", save_best_only=True, verbose=1),
        EarlyStopping(monitor="val_loss", patience=5, restore_best_weights=True),
        ReduceLROnPlateau(monitor="val_loss", patience=3, factor=0.5, verbose=1),
        tf.keras.callbacks.TensorBoard(log_dir=EXPERIMENT_LOG_DIR)
    ]

    # ── TRAIN PHASE 1 ─────────────────────
    logger.info("Phase 1: Training top layers...")
    model.fit(
        train_gen,
        validation_data=val_gen,
        epochs=EPOCHS_INITIAL,
        callbacks=callbacks
    )

    # ── FINE-TUNE ─────────────────────────
    logger.info("Phase 2: Fine-tuning...")
    base_model.trainable = True
    # Freeze the first 100 layers
    for layer in base_model.layers[:100]:
        layer.trainable = False

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=config["training"]["learning_rate_fine_tune"]),
        loss="categorical_crossentropy",
        metrics=["accuracy"]
    )

    model.fit(
        train_gen,
        validation_data=val_gen,
        epochs=EPOCHS_FINE_TUNE,
        callbacks=callbacks
    )

    logger.info(f"Training Complete. Model deployed at: {best_model_path}")


if __name__ == "__main__":
    train()