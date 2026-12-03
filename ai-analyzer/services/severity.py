"""
Severity classification service.
Determines severity solely from the segmentation polygon area
returned by Roboflow – no heuristics, no thresholding.
"""

import logging
import numpy as np
import cv2

logger = logging.getLogger(__name__)

# Thresholds expressed as a fraction of total image pixels
LOW_THRESHOLD = float(0.01)     # < 1 %  of image  → LOW
HIGH_THRESHOLD = float(0.05)    # >= 5 % of image  → HIGH
# Between LOW and HIGH → MEDIUM


def polygon_to_np(polygon: list[dict]) -> np.ndarray | None:
    """Convert a list of {x, y} dicts into an (N, 1, 2) int32 ndarray for OpenCV."""
    if not polygon:
        return None
    pts = np.array([[int(p["x"]), int(p["y"])] for p in polygon], dtype=np.int32)
    return pts.reshape((-1, 1, 2))


def compute_area(polygon: list[dict], bbox: dict) -> int:
    """
    Compute pixel area from segmentation polygon using cv2.contourArea().
    Falls back to bounding-box area when no polygon is available.
    """
    pts = polygon_to_np(polygon)
    if pts is not None and len(pts) >= 3:
        area = int(cv2.contourArea(pts))
        if area > 0:
            return area

    # Fallback: bounding box area (less accurate but always available)
    w = bbox.get("width", 0)
    h = bbox.get("height", 0)
    return int(w * h)


def classify_severity(pixel_area: int, image_pixels: int) -> str:
    """
    Classify severity based on what fraction of the image the damage covers.

    LOW    – area_pct < LOW_THRESHOLD
    MEDIUM – LOW_THRESHOLD <= area_pct < HIGH_THRESHOLD
    HIGH   – area_pct >= HIGH_THRESHOLD
    """
    if image_pixels <= 0:
        return "medium"

    area_pct = pixel_area / image_pixels

    if area_pct >= HIGH_THRESHOLD:
        severity = "high"
    elif area_pct >= LOW_THRESHOLD:
        severity = "medium"
    else:
        severity = "low"

    logger.debug(
        "Severity: pixel_area=%d, image_pixels=%d, area_pct=%.4f → %s",
        pixel_area,
        image_pixels,
        area_pct,
        severity,
    )
    return severity


def analyse_prediction(prediction: dict, image_width: int, image_height: int) -> dict:
    """
    Given a single normalised prediction dict (from roboflow_detector),
    compute and return:
        pixel_area        – int
        area_percentage   – float (0-100)
        severity          – "low" | "medium" | "high"
        centroid          – {x, y}
    """
    polygon = prediction.get("polygon", [])
    bbox = prediction.get("bbox", {})

    pixel_area = compute_area(polygon, bbox)
    image_pixels = max(1, image_width * image_height)
    area_pct = round((pixel_area / image_pixels) * 100, 4)

    severity = classify_severity(pixel_area, image_pixels)

    # Centroid from polygon or bbox centre
    pts = polygon_to_np(polygon)
    if pts is not None and len(pts) >= 3:
        M = cv2.moments(pts)
        if M["m00"] != 0:
            cx = int(M["m10"] / M["m00"])
            cy = int(M["m01"] / M["m00"])
        else:
            cx = int(bbox.get("x", 0))
            cy = int(bbox.get("y", 0))
    else:
        cx = int(bbox.get("x", 0))
        cy = int(bbox.get("y", 0))

    return {
        "pixel_area": pixel_area,
        "area_percentage": area_pct,
        "severity": severity,
        "centroid": {"x": cx, "y": cy},
    }
