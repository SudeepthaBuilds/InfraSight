
"""
YOLO-based pothole detector for InfraSight.
Preserves the existing detect(base64_image) interface.
"""

import base64
import logging
import os
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO

logger = logging.getLogger(__name__)

# Model configuration
MODEL_PATH = Path(
    os.getenv(
        "YOLO_MODEL_PATH",
        str(Path(__file__).resolve().parents[1] / "weights" / "best.pt")
    )
)

CONFIDENCE_THRESHOLD = float(os.getenv("YOLO_CONFIDENCE", "0.25"))

# Your trained model currently has class ID 0.
# Your test confirmed that it detects a pothole.
DEFAULT_CLASS_LABEL = os.getenv("YOLO_CLASS_LABEL", "Pothole")

_model = None


def _get_model():
    """Load YOLO model once and reuse it."""
    global _model

    if _model is None:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"YOLO model not found: {MODEL_PATH}"
            )

        logger.info("Loading YOLO model: %s", MODEL_PATH)
        _model = YOLO(str(MODEL_PATH))
        logger.info("YOLO model loaded successfully")

    return _model


def _decode_image(base64_image):
    """Decode base64 image into an OpenCV BGR image."""

    if not base64_image:
        raise ValueError("Image data is empty")

    if "," in base64_image:
        base64_image = base64_image.split(",", 1)[1]

    try:
        image_bytes = base64.b64decode(base64_image)
    except Exception as exc:
        raise ValueError("Invalid base64 image") from exc

    image_array = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(image_array, cv2.IMREAD_COLOR)

    if image is None:
        raise ValueError("Unable to decode the uploaded image")

    return image


def detect(base64_image):
    """
    Detect potholes using the trained YOLO model.

    Returns the same response structure expected by
    routes/analyze.py.
    """

    image = _decode_image(base64_image)

    image_height, image_width = image.shape[:2]

    model = _get_model()

    results = model.predict(
        source=image,
        conf=CONFIDENCE_THRESHOLD,
        verbose=False
    )

    predictions = []

    if results and results[0].boxes is not None:
        boxes = results[0].boxes

        xywh = boxes.xywh.cpu().numpy()
        confidences = boxes.conf.cpu().numpy()
        class_ids = boxes.cls.cpu().numpy().astype(int)

        for bbox, confidence, class_id in zip(
            xywh, confidences, class_ids
        ):
            center_x, center_y, width, height = bbox

            model_name = str(
                model.names.get(class_id, class_id)
                if isinstance(model.names, dict)
                else model.names[class_id]
            )

            # The trained model's class is stored as "0".
            # Use the confirmed pothole label for this model.
            label = (
                DEFAULT_CLASS_LABEL
                if model_name == "0"
                else model_name
            )

            predictions.append({
                "class": label,
                "confidence": float(confidence),
                "bbox": {
                    "x": float(center_x),
                    "y": float(center_y),
                    "width": float(width),
                    "height": float(height)
                },
                "polygon": []
            })

    damage_detected = len(predictions) > 0

    logger.info(
        "YOLO detection completed: %d detection(s)",
        len(predictions)
    )

    return {
        "damageDetected": damage_detected,
        "predictions": predictions,
        "imageWidth": image_width,
        "imageHeight": image_height,
        "message": (
            "Pothole detected"
            if damage_detected
            else "No pothole detected"
        )
    }
