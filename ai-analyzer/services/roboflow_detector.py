"""
ONNX Runtime pothole detector for InfraSight.
Preserves the existing detect(base64_image) interface.
"""

import base64
import logging
import os
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

logger = logging.getLogger(__name__)

MODEL_PATH = Path(
    os.getenv(
        "YOLO_MODEL_PATH",
        str(Path(__file__).resolve().parents[1] / "weights" / "best.onnx")
    )
)

CONFIDENCE_THRESHOLD = float(os.getenv("YOLO_CONFIDENCE", "0.25"))
NMS_THRESHOLD = 0.70
INPUT_SIZE = 640

DEFAULT_CLASS_LABEL = os.getenv("YOLO_CLASS_LABEL", "Pothole")

_session = None


def _get_model():
    """Load ONNX model once and reuse it."""
    global _session

    if _session is None:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"ONNX model not found: {MODEL_PATH}")

        logger.info("Loading ONNX model: %s", MODEL_PATH)

        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1

        _session = ort.InferenceSession(
            str(MODEL_PATH),
            sess_options=options,
            providers=["CPUExecutionProvider"]
        )

        logger.info("ONNX model loaded successfully")

    return _session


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


def _preprocess(image):
    """Resize with letterboxing and prepare the ONNX input tensor."""
    height, width = image.shape[:2]

    scale = min(INPUT_SIZE / width, INPUT_SIZE / height)

    new_width = round(width * scale)
    new_height = round(height * scale)

    resized = cv2.resize(
        image,
        (new_width, new_height),
        interpolation=cv2.INTER_LINEAR
    )

    left = (INPUT_SIZE - new_width) // 2
    top = (INPUT_SIZE - new_height) // 2

    canvas = np.full(
        (INPUT_SIZE, INPUT_SIZE, 3),
        114,
        dtype=np.uint8
    )

    canvas[
        top:top + new_height,
        left:left + new_width
    ] = resized

    # BGR to RGB, HWC to CHW, uint8 to normalized float32
    tensor = canvas[:, :, ::-1].transpose(2, 0, 1)
    tensor = np.ascontiguousarray(
        tensor[None],
        dtype=np.float32
    ) / 255.0

    return tensor, scale, left, top


def detect(base64_image):
    """
    Detect potholes using ONNX Runtime.

    Returns the same response structure expected by routes/analyze.py.
    """
    image = _decode_image(base64_image)

    image_height, image_width = image.shape[:2]

    session = _get_model()

    tensor, scale, pad_x, pad_y = _preprocess(image)

    input_name = session.get_inputs()[0].name

    output = session.run(
        None,
        {input_name: tensor}
    )[0]

    # Exported model output: [1, 5, 8400]
    # Channels: center_x, center_y, width, height, confidence
    detections = output[0].T
    logger.info("DEBUG: Output shape=%s, max confidence=%.6f", output.shape, float(np.max(detections[:, 4])))
    boxes_for_nms = []
    scores = []
    original_boxes = []

    for detection in detections:
        center_x, center_y, box_width, box_height, confidence = detection

        confidence = float(confidence)

        if confidence < CONFIDENCE_THRESHOLD:
            continue

        # Remove letterbox padding and scale to original image coordinates
        x_center = (float(center_x) - pad_x) / scale
        y_center = (float(center_y) - pad_y) / scale
        width = float(box_width) / scale
        height = float(box_height) / scale

        x1 = max(0.0, x_center - width / 2)
        y1 = max(0.0, y_center - height / 2)
        x2 = min(float(image_width), x_center + width / 2)
        y2 = min(float(image_height), y_center + height / 2)

        width = max(0.0, x2 - x1)
        height = max(0.0, y2 - y1)

        if width <= 0 or height <= 0:
            continue

        boxes_for_nms.append([
            int(round(x1)),
            int(round(y1)),
            int(round(width)),
            int(round(height))
        ])

        scores.append(confidence)

        original_boxes.append({
            "x": (x1 + x2) / 2,
            "y": (y1 + y2) / 2,
            "width": width,
            "height": height
        })

    predictions = []

    if boxes_for_nms:
        kept_indices = cv2.dnn.NMSBoxes(
            boxes_for_nms,
            scores,
            CONFIDENCE_THRESHOLD,
            NMS_THRESHOLD
        )

        if len(kept_indices) > 0:
            for index in np.array(kept_indices).flatten():
                predictions.append({
                    "class": DEFAULT_CLASS_LABEL,
                    "confidence": scores[int(index)],
                    "bbox": original_boxes[int(index)],
                    "polygon": []
                })

    predictions.sort(
        key=lambda prediction: prediction["confidence"],
        reverse=True
    )

    logger.info(
        "ONNX detection completed: %d detection(s)",
        len(predictions)
    )

    return {
        "damageDetected": len(predictions) > 0,
        "predictions": predictions,
        "imageWidth": image_width,
        "imageHeight": image_height,
        "message": (
            "Pothole detected"
            if predictions
            else "No pothole detected"
        )
    }
