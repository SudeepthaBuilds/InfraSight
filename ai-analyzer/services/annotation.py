"""
Annotation service.
Uses OpenCV ONLY to draw overlays on images that already have
Roboflow predictions.  Never classifies or detects anything.

Allowed operations:
  - Drawing segmentation polygons
  - Drawing bounding boxes
  - Drawing centroids
  - Adding text labels
  - Encoding annotated image to base64 JPEG
"""

import base64
import logging

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Colour palette per severity
SEVERITY_COLOURS = {
    "high": (60, 60, 220),     # BGR – red
    "medium": (30, 165, 255),  # BGR – orange
    "low": (50, 200, 80),      # BGR – green
}

DEFAULT_COLOUR = (180, 130, 255)  # purple fallback


def _severity_colour(severity: str):
    return SEVERITY_COLOURS.get(severity.lower(), DEFAULT_COLOUR)


def annotate(
    image_np: np.ndarray,
    predictions: list[dict],
    severities: list[str],
) -> np.ndarray:
    """
    Draw Roboflow predictions onto *image_np*.

    Parameters
    ----------
    image_np    : BGR image as numpy array
    predictions : list of prediction dicts from roboflow_detector
    severities  : list of severity strings (aligned with predictions)

    Returns
    -------
    Annotated BGR image (same shape as input).
    """
    annotated = image_np.copy()
    img_h, img_w = annotated.shape[:2]

    for pred, severity in zip(predictions, severities):
        colour = _severity_colour(severity)
        polygon = pred.get("polygon", [])
        bbox = pred.get("bbox", {})
        label = pred.get("class", "pothole")
        conf = pred.get("confidence", 0.0)

        # ── Draw segmentation polygon ──────────────────────────────
        if polygon and len(polygon) >= 3:
            pts = np.array([[int(p["x"]), int(p["y"])] for p in polygon], dtype=np.int32)

            # Filled semi-transparent overlay
            overlay = annotated.copy()
            cv2.fillPoly(overlay, [pts], colour)
            cv2.addWeighted(overlay, 0.25, annotated, 0.75, 0, annotated)

            # Polygon outline
            cv2.polylines(annotated, [pts], isClosed=True, color=colour, thickness=2)

        # ── Draw bounding box ──────────────────────────────────────
        if bbox:
            cx = int(bbox.get("x", 0))
            cy = int(bbox.get("y", 0))
            bw = int(bbox.get("width", 0))
            bh = int(bbox.get("height", 0))
            x1 = max(0, cx - bw // 2)
            y1 = max(0, cy - bh // 2)
            x2 = min(img_w, cx + bw // 2)
            y2 = min(img_h, cy + bh // 2)
            cv2.rectangle(annotated, (x1, y1), (x2, y2), colour, 1)

            # Centroid dot
            cv2.circle(annotated, (cx, cy), 4, colour, -1)

            # Label
            text = f"{label.upper()}  {conf * 100:.1f}%  {severity.upper()}"
            font = cv2.FONT_HERSHEY_SIMPLEX
            font_scale = 0.45
            thickness = 1
            (tw, th), baseline = cv2.getTextSize(text, font, font_scale, thickness)
            tx = max(0, x1)
            ty = max(th + baseline + 2, y1 - 4)
            # Background pill
            cv2.rectangle(
                annotated,
                (tx, ty - th - baseline - 2),
                (tx + tw + 6, ty + 2),
                colour,
                -1,
            )
            cv2.putText(
                annotated,
                text,
                (tx + 3, ty - baseline),
                font,
                font_scale,
                (255, 255, 255),
                thickness,
                cv2.LINE_AA,
            )

    return annotated


def encode_to_base64(image_np: np.ndarray, quality: int = 85) -> str:
    """Encode a BGR numpy image to a base64 JPEG data-URI string."""
    encode_params = [cv2.IMWRITE_JPEG_QUALITY, quality]
    success, buffer = cv2.imencode(".jpg", image_np, encode_params)
    if not success:
        logger.error("cv2.imencode failed")
        return ""
    b64 = base64.b64encode(buffer).decode("utf-8")
    return f"data:image/jpeg;base64,{b64}"


def decode_base64_image(base64_str: str) -> np.ndarray | None:
    """Decode a base64 data-URI or raw base64 string into a BGR numpy array."""
    try:
        if "," in base64_str:
            base64_str = base64_str.split(",", 1)[1]
        img_bytes = base64.b64decode(base64_str)
        arr = np.frombuffer(img_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        return img
    except Exception as exc:
        logger.error("Failed to decode base64 image: %s", exc)
        return None
